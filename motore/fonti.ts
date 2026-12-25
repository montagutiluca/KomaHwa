import { sign, verify, type KeyObject } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ammesso } from '../comune/indirizzo.ts'
import { ErroreUtente } from '../comune/errore.ts'
import { sitoValido, type Sito } from '../comune/tipi.ts'
import type { Cattura, Contesto, Fonte, Pacchetto, Sorgente } from '../fonti/tipi.ts'

export type { Pacchetto } from '../fonti/tipi.ts'
export const CONTRATTO = 1
export type InfoFonte = { id: Sito; nome: string; modo: 'auto' | 'mano'; /** siti che si aprono in una finestra: da dove si parte e dove si può navigare */ inizio?: string; domini?: string[]; logo?: string; /** a mano, ma ricerca e nuovi capitoli sono automatici */ segue?: true; /** l'estensione chiede le immagini dalla pagina aperta */ nellaPagina?: true }
export interface Fonti {
  /** Sempre lo stesso oggetto: gli aggiornamenti lo cambiano sul posto. */
  sorgenti: Map<Sito, Sorgente>
  /** Quelle da cui si scaricano i capitoli. Anche questo è sempre lo stesso oggetto. */
  scaricabili: Map<Sito, Sorgente>
  elenco(): InfoFonte[]
  manuale(sito: Sito): boolean
  cattura(sito: Sito): Cattura | undefined
  stato(): { versione: string; origine: 'app' | 'pacchetto'; precedente?: string }
  carica(): Promise<void>
  installa(file: Uint8Array): Promise<{ versione: string; aggiunte: string[]; tolte: string[] }>
  precedente(): Promise<void>
}
type File = { formato: string; versione: string; contratto: number; codice: string; firma: string }
type Scelta = { attiva: string | null; precedente: string | null }

const FORMATO = 'komahwa-fonti', VERSIONE = /^\d+(\.\d+){2,3}$/, MASSIMO = 5 * 1024 ** 2
const daFirmare = (f: Omit<File, 'firma'>) => Buffer.from(JSON.stringify([f.formato, f.versione, f.contratto, f.codice]))
function confronta(a: string, b: string) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < 4; i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d }
  return 0
}

export function firmaPacchetto(p: { versione: string; contratto: number; codice: string }, privata: KeyObject): Uint8Array {
  const f = { formato: FORMATO, ...p }
  return Buffer.from(JSON.stringify({ ...f, firma: sign(null, daFirmare(f), privata).toString('base64') }))
}

export const sorgentiDi = (p: Pacchetto, c: Contesto) => new Map(p.fonti.flatMap((f) => f.crea ? [[f.id, f.crea(c)] as const] : []))

const cattureDi = (p: Pacchetto, c: Contesto) => new Map(p.fonti.flatMap((f) => f.modo === 'mano' && f.cattura ? [[f.id, f.cattura(c)] as const] : []))

export function creaFonti(o: { cartella: string; base: Pacchetto; chiave: KeyObject | null; contesto: Contesto; cambiate?(): void }): Fonti {
  const sorgenti = new Map<Sito, Sorgente>(), scaricabili = new Map<Sito, Sorgente>(), catture = new Map<Sito, Cattura>(), percorso = (v: string) => join(o.cartella, v + '.khfonti'), SCELTA = join(o.cartella, 'attivo.json')
  let attuale = o.base, scelta: Scelta = { attiva: null, precedente: null }, turno: Promise<unknown> = Promise.resolve()

  /** Firma e contratto prima di eseguire qualunque cosa, poi il contenuto. */
  async function leggi(b: Uint8Array): Promise<{ p: Pacchetto; s: Map<Sito, Sorgente> }> {
    let f: File
    try { if (b.length > MASSIMO) throw 0; f = JSON.parse(Buffer.from(b).toString()) } catch { throw new ErroreUtente('Il file non è un pacchetto di fonti') }
    if (f?.formato !== FORMATO || typeof f.codice !== 'string' || typeof f.versione !== 'string' || !VERSIONE.test(f.versione)) throw new ErroreUtente('Il file non è un pacchetto di fonti')
    if (!o.chiave) throw new ErroreUtente('Questa versione di KomaHwa non può ancora installare pacchetti')
    if (typeof f.firma !== 'string' || !verify(null, daFirmare(f), o.chiave, Buffer.from(f.firma, 'base64'))) throw new ErroreUtente('La firma del pacchetto non è valida: il file è stato modificato o non viene da KomaHwa')
    if (f.contratto > CONTRATTO) throw new ErroreUtente('Serve una versione più recente di KomaHwa per usare queste fonti')
    try {
      const p = (await import(`data:text/javascript;base64,${Buffer.from(f.codice).toString('base64')}`)).default as Pacchetto
      const buona = (x: Fonte) => (x.logo === undefined || /^data:image\/(webp|png);base64,[\w+/=]{1,40000}$/.test(x.logo)) && sitoValido(x.id) && typeof x.nome === 'string' && x.nome && (x.modo === 'mano' || (x.modo === 'auto' && typeof x.crea === 'function'))
      if (p.versione !== f.versione || !p.fonti.length || !p.fonti.every(buona) || new Set(p.fonti.map((x) => x.id)).size !== p.fonti.length) throw new Error('contenuto incoerente')
      const s = sorgentiDi(p, o.contesto)
      for (const [id, x] of s) if (x.sito !== id) throw new Error('contenuto incoerente')
      for (const x of cattureDi(p, o.contesto).values()) if (!x.domini?.length || typeof x.leggi !== 'function' || !URL.canParse(x.inizio) || !ammesso(new URL(x.inizio), x.domini)) throw new Error('contenuto incoerente')
      return { p, s }
    } catch (e) { throw new ErroreUtente(`Il pacchetto non è valido: ${e instanceof Error ? e.message : e}`) }
  }
  function applica(p: Pacchetto, s: Map<Sito, Sorgente>) {
    attuale = p; sorgenti.clear(); scaricabili.clear(); catture.clear()
    for (const [k, v] of cattureDi(p, o.contesto)) catture.set(k, v)
    for (const [k, v] of s) { sorgenti.set(k, v); if (p.fonti.some((f) => f.id === k && f.modo === 'auto')) scaricabili.set(k, v) }
    o.cambiate?.()
  }
  async function scrivi(file: string, b: Uint8Array | string) { const t = file + '.tmp'; await writeFile(t, b); await rename(t, file) }
  async function ricorda(x: Scelta) {
    await scrivi(SCELTA, JSON.stringify(x)); scelta = x
    for (const n of await readdir(o.cartella)) { const v = /^(.+)\.khfonti$/.exec(n)?.[1]; if (v && v !== x.attiva && v !== x.precedente) await rm(join(o.cartella, n), { force: true }) }
  }
  const inFila = <T>(f: () => Promise<T>): Promise<T> => { const p = turno.then(f); turno = p.catch(() => {}); return p }

  return {
    sorgenti, scaricabili,
    elenco: () => attuale.fonti.map(({ id, nome, modo, logo }) => { const c = catture.get(id); return { id, nome, modo, ...(logo && { logo }), ...(c && { inizio: c.inizio, domini: c.domini }), ...(c?.nellaPagina && { nellaPagina: true as const }), ...(modo === 'mano' && sorgenti.has(id) && { segue: true as const }) } }),
    cattura: (sito) => catture.get(sito),
    manuale: (sito) => attuale.fonti.some((f) => f.id === sito && f.modo === 'mano'),
    stato: () => ({ versione: attuale.versione, origine: attuale === o.base ? 'app' : 'pacchetto', ...(attuale !== o.base && { precedente: scelta.precedente ?? o.base.versione }) }),

    carica: () => inFila(async () => {
      try { const j = JSON.parse(await readFile(SCELTA, 'utf8')) as Scelta, v = (x: unknown) => typeof x === 'string' && VERSIONE.test(x) ? x : null; scelta = { attiva: v(j.attiva), precedente: v(j.precedente) } } catch { /* mai installato nulla */ }
      for (const v of [scelta.attiva, scelta.precedente]) {
        if (!v || confronta(v, o.base.versione) <= 0) continue
        try { const { p, s } = await leggi(await readFile(percorso(v))); if (v !== scelta.attiva) scelta = { attiva: v, precedente: null }; return applica(p, s) } catch (e) { console.error(`Fonti ${v}:`, e instanceof Error ? e.message : e) }
      }
      applica(o.base, sorgentiDi(o.base, o.contesto))
    }),

    installa: (file) => inFila(async () => {
      const { p, s } = await leggi(file), d = confronta(p.versione, attuale.versione)
      if (d === 0) throw new ErroreUtente(`La versione ${p.versione} è già installata`)
      if (d < 0) throw new ErroreUtente(`La versione ${p.versione} è più vecchia di quella in uso, ${attuale.versione}`)
      const prima = attuale.fonti, senza = (a: Fonte[], b: Fonte[]) => a.filter((x) => !b.some((y) => y.id === x.id)).map((x) => x.nome)
      await mkdir(o.cartella, { recursive: true })
      await scrivi(percorso(p.versione), file)
      await ricorda({ attiva: p.versione, precedente: attuale === o.base ? null : attuale.versione })
      applica(p, s)
      return { versione: p.versione, aggiunte: senza(p.fonti, prima), tolte: senza(prima, p.fonti) }
    }),

    precedente: () => inFila(async () => {
      if (attuale === o.base) throw new ErroreUtente('Nessuna versione precedente')
      if (scelta.precedente) {
        const { p, s } = await leggi(await readFile(percorso(scelta.precedente)))
        await ricorda({ attiva: p.versione, precedente: null }); applica(p, s)
      } else { await ricorda({ attiva: null, precedente: null }); applica(o.base, sorgentiDi(o.base, o.contesto)) }
    }),
  }
}
