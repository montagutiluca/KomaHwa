import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { ErroreUtente } from '../comune/errore.ts'
import { ammesso } from '../comune/indirizzo.ts'
import { numeroPulito } from '../comune/numero.ts'
import type { CapitoloTrovato, DatiCapitolo, Lingua, PaginaSalvata, SerieTrovata, Sito } from '../comune/tipi.ts'
import type { PaginaVista } from '../fonti/tipi.ts'
import { registraPagine, type Archivio } from './archivio.ts'
import { datiSerie, type Coda } from './coda.ts'
import type { Copertine } from './copertine.ts'
import type { Fonti } from './fonti.ts'
import { misura } from './immagini.ts'
import type { Libreria } from './libreria.ts'

/** Una pagina com'è nella finestra aperta dalla persona. */
export type Vista = { sito: Sito; indirizzo: string; html: string }
type Simile = { id: number; titolo: string }
export type Guardata =
  | { tipo: 'altro'; motivo?: string; scorri?: string }
  | { tipo: 'serie'; titolo: string; capitoli: number; serie?: number; nuovi?: number; simile?: Simile; /** da mandare: la serie è seguita ma l'immagine non c'è ancora */ copertina?: string }
  | { tipo: 'capitolo'; titolo: string; numero: string; pagine: number; /** il capitolo, se è già nell'archivio */ salvato?: number; serie?: number; simile?: Simile }
export type Salvato = { copia: number; capitolo: number; serie: number; /** da mandare: nella cartella dati non c'è ancora */ copertina?: string }
export interface Consegna {
  /** Cosa si può salvare. Se è la pagina di una serie seguita, ne aggiorna i capitoli. */
  guarda(v: Vista): Promise<Guardata>
  /** Aggiunge o collega la serie della pagina. */
  serie(v: Vista): Promise<{ serie: number; copertina?: string }>
  apri(v: Vista): Promise<{ id: string; pagine: string[] }>
  scrivi(id: string, n: number, b: Uint8Array): Promise<void>
  /** Finché mancano pagine non cambia nulla in libreria né nell'archivio. */
  fine(id: string): Promise<Salvato | { mancano: number[] }>
  copertina(serie: number, b: Uint8Array): Promise<void>
  svuota(): Promise<void>
}
type Capitolo = Extract<PaginaVista, { tipo: 'capitolo' }>
type Aperta = { sito: Sito; p: Capitolo; arrivate: Set<number>; ultima: number; chiude?: Promise<Salvato | { mancano: number[] }> }
const ORA = 3600_000, PAGINE = 500, APERTE = 10

export function creaConsegna({ db, archivio, libreria, coda, fonti, copertine, ora, cartella, archiviato, aggiorna }: { aggiorna(serie: number): Promise<{ nuovi: number[] }>; archiviato(serie: number, lingua: Lingua, copia: number): void; db: DatabaseSync; archivio: Archivio; libreria: Libreria; coda: Pick<Coda, 'togli'>; fonti: Fonti; copertine: Copertine; ora(): number; cartella: string }): Consegna {
  const aperte = new Map<string, Aperta>(), qui = (id: string, n?: number) => n === undefined ? join(cartella, id) : join(cartella, id, String(n))
  const cattura = (s: Sito) => { const c = fonti.cattura(s); if (!c) throw new ErroreUtente('Questo sito non si salva a mano'); return c }
  /** Il numero di un capitolo già in elenco vale più di quello scritto nella pagina, dove manca il resto dell'elenco. */
  function leggi(v: Vista): PaginaVista {
    const p = cattura(v.sito).leggi(v.html, v.indirizzo); if (p.tipo !== 'capitolo') return p
    const n = db.prepare('SELECT c.numero FROM copia k JOIN capitolo c ON c.id = k.capitolo JOIN collegamento l ON l.serie = c.serie AND l.sito = k.sito WHERE k.sito = ? AND k.ref = ? AND l.ref = ? LIMIT 1').get(v.sito, p.capitolo.ref, p.serie.ref)?.numero
    return n === undefined ? p : { ...p, capitolo: { ...p.capitolo, numero: String(n) } }
  }
  /** Se il sito si segue da solo, l'elenco completo viene da lì. */
  const capitoliDi = async (serie: number, sito: Sito, c: CapitoloTrovato[]) => fonti.sorgenti.has(sito) ? (await aggiorna(serie)).nuovi : libreria.aggiornaCapitoli(serie, sito, c).nuovi
  const mia = (s: SerieTrovata) => db.prepare('SELECT serie FROM collegamento WHERE sito = ? AND ref = ?').get(s.sito, s.ref)?.serie as number | undefined
  /** `serie` se è già collegata, altrimenti quella con lo stesso titolo. */
  const posto = (s: SerieTrovata): { serie?: number; simile?: Simile } => { const id = mia(s); if (id !== undefined) return { serie: id }; const simile = libreria.simile(s); return simile ? { simile } : {} }
  const archiviata = (serie: number, sito: Sito, c: Capitolo['capitolo']) => db.prepare("SELECT k.id copia, c.id capitolo FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE c.serie = ? AND c.numero = ? AND k.sito = ? AND k.lingua = ? AND k.stato = 'archiviata'").get(serie, numeroPulito(c.numero), sito, c.lingua ?? 'en') as { copia: number; capitolo: number } | undefined
  function inLibreria(s: SerieTrovata): number {
    const { serie, simile } = posto(s)
    if (serie !== undefined) { libreria.completa(serie, s); return serie }
    if (simile) { libreria.collega(simile.id, s); libreria.completa(simile.id, s); return simile.id }
    const nuova = libreria.aggiungi(s, 'avvisa'); libreria.completa(nuova, s); return nuova
  }
  /** Quale copertina manca, prima quella in uso e poi quella del sito aperto: è l'indirizzo a cui salvare l'immagine che arriva. */
  const attese = new Map<number, string>()
  async function conCopertina(serie: number, sito: Sito) {
    const sua = db.prepare('SELECT copertina FROM collegamento WHERE serie = ? AND sito = ?').get(serie, sito)?.copertina as string | null | undefined
    const dalSito = (u: string) => URL.canParse(u) && fonti.elenco().some((f) => f.modo === 'mano' && f.domini && ammesso(new URL(u), f.domini))
    for (const u of [await copertine.manca(serie), sua && !await copertine.salvata(serie, sua) ? sua : null]) if (u && dalSito(u)) { attese.set(serie, u); return { copertina: u } }
    return {}
  }
  async function butta(id: string) { aperte.delete(id); await rm(qui(id), { recursive: true, force: true, maxRetries: 5 }) }
  async function aperta(id: string): Promise<Aperta> {
    for (const [k, a] of aperte) if (ora() - a.ultima > ORA && !a.chiude) await butta(k)
    const a = aperte.get(id)
    if (!a) throw new ErroreUtente('Il salvataggio è scaduto: premi di nuovo "Salva capitolo"')
    a.ultima = ora(); return a
  }

  async function concludi(id: string, a: Aperta): Promise<Salvato | { mancano: number[] }> {
    const mancano = a.p.pagine.flatMap((_, i) => a.arrivate.has(i) ? [] : [i])
    if (mancano.length) return { mancano }
    const { capitolo: c } = a.p, numero = numeroPulito(c.numero)
    if (!await archivio.pronto()) throw new ErroreUtente('Cartella dell’archivio non raggiungibile: ricollega il disco e riprova')
    const serie = inLibreria(a.p.serie), gia = archiviata(serie, a.sito, c)
    if (gia) { await butta(id); return { ...gia, serie } }
    const copia = libreria.registra(serie, a.sito, c), k = await archivio.prepara(datiSerie(db, serie), numero, a.sito, c.lingua)
    try {
      db.prepare('UPDATE serie SET cartella = ? WHERE id = ?').run(k.cartellaSerie, serie)
      const pagine: PaginaSalvata[] = []
      for (const i of a.p.pagine.keys()) pagine.push(await k.scrivi(i, await readFile(qui(id, i))))
      const d: DatiCapitolo = { numero, sito: a.sito, lingua: c.lingua ?? 'en', ref: c.ref, indirizzo: c.indirizzo, pagine, ...(c.gruppo && { gruppo: c.gruppo }), ...(c.titolo && { titolo: c.titolo }), ...(c.uscitoIl && { uscitoIl: c.uscitoIl }) }
      registraPagine(db, copia.copia, await k.concludi(d), d)
    } catch (e) { await k.annulla(); throw e }
    // Chi aspettava lo stesso capitolo da un'altra sorgente ne farebbe un doppione.
    for (const x of db.prepare("SELECT id FROM copia WHERE capitolo = ? AND lingua = ? AND stato IN ('in coda', 'errore')").all(copia.capitolo, c.lingua ?? 'en')) coda.togli(Number(x.id))
    archiviato(serie, c.lingua ?? 'en', copia.copia)
    await butta(id); return { ...copia, serie, ...await conCopertina(serie, a.sito) }
  }

  return {
    async guarda(v) {
      const p = leggi(v)
      if (p.tipo === 'altro') return p
      const s = posto(p.serie)
      if (p.tipo === 'capitolo') { const gia = s.serie === undefined ? undefined : archiviata(s.serie, v.sito, p.capitolo); return { tipo: 'capitolo', titolo: p.serie.titolo, numero: numeroPulito(p.capitolo.numero), pagine: p.pagine.length, ...(gia && { salvato: gia.capitolo }), ...s } }
      if (s.serie === undefined) return { tipo: 'serie', titolo: p.serie.titolo, capitoli: p.capitoli.length, ...s }
      libreria.completa(s.serie, p.serie) // chi viene da un'importazione ha solo l'indirizzo
      return { tipo: 'serie', titolo: p.serie.titolo, capitoli: p.capitoli.length, ...s, nuovi: (await capitoliDi(s.serie, v.sito, p.capitoli)).length, ...await conCopertina(s.serie, v.sito) }
    },
    async serie(v) {
      const p = leggi(v)
      if (p.tipo !== 'serie') throw new ErroreUtente('Apri la pagina della serie per aggiungerla')
      const serie = inLibreria(p.serie); await capitoliDi(serie, v.sito, p.capitoli)
      return { serie, ...await conCopertina(serie, v.sito) }
    },
    async apri(v) {
      const { domini } = cattura(v.sito), p = leggi(v)
      if (p.tipo !== 'capitolo') throw new ErroreUtente(p.tipo === 'altro' && p.motivo || 'Apri un capitolo per salvarlo')
      if (!p.pagine.length || p.pagine.length > PAGINE) throw new ErroreUtente(`Il capitolo ha ${p.pagine.length} pagine: se ne possono salvare da 1 a ${PAGINE}`)
      if (!p.pagine.every((x) => URL.canParse(x.url) && ammesso(new URL(x.url), domini))) throw new ErroreUtente('Le immagini arrivano da un indirizzo non previsto')
      const s = mia(p.serie)
      if (s !== undefined && archiviata(s, v.sito, p.capitolo)) throw new ErroreUtente(`Il capitolo ${numeroPulito(p.capitolo.numero)} è già nell’archivio`)
      // Troppe aperte: esce la più ferma, non quelle che si stanno salvando adesso.
      for (const [k, a] of [...aperte].sort((x, y) => x[1].ultima - y[1].ultima)) if (!a.chiude && (aperte.size >= APERTE || ora() - a.ultima > ORA)) await butta(k)
      const id = randomBytes(12).toString('hex')
      await mkdir(qui(id), { recursive: true }); aperte.set(id, { sito: v.sito, p, arrivate: new Set(), ultima: ora() })
      return { id, pagine: p.pagine.map((x) => x.url) }
    },
    async scrivi(id, n, b) {
      const a = await aperta(id), p = a.p.pagine[n], m = misura(b)
      if (!p || a.chiude) throw new ErroreUtente('Pagina non prevista')
      if (!m) throw new ErroreUtente(`La pagina ${n + 1} non è un'immagine valida`)
      if ((p.larghezza && p.larghezza !== m.larghezza) || (p.altezza && p.altezza !== m.altezza)) throw new ErroreUtente(`La pagina ${n + 1} è ${m.larghezza}×${m.altezza} invece di ${p.larghezza}×${p.altezza}`)
      await writeFile(qui(id, n), b); a.arrivate.add(n)
    },
    async fine(id) { const a = await aperta(id); return a.chiude ??= concludi(id, a).finally(() => { delete a.chiude }) },
    copertina: (serie, b) => { if (!misura(b)) throw new ErroreUtente('La copertina non è un’immagine valida'); const u = attese.get(serie); attese.delete(serie); return copertine.scrivi(serie, b, u) },
    async svuota() { aperte.clear(); await rm(cartella, { recursive: true, force: true, maxRetries: 5 }); await mkdir(cartella, { recursive: true }) },
  }
}
