import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { backup, type DatabaseSync } from 'node:sqlite'
import { ErroreUtente } from '../comune/errore.ts'
import { numeroPulito } from '../comune/numero.ts'
import { erroreSorgente } from '../comune/errore.ts'
import type { SerieTrovata, Sito } from '../comune/tipi.ts'
import { conPausa, fallito, type creaAggiornamento, type ErroreSito } from './aggiornamento.ts'
import type { Coda } from './coda.ts'
import { transazione } from './db.ts'
import type { Fonti } from './fonti.ts'
import { chiaveTitolo, titoliDi, type Libreria, type ModoScarica, type StatoLettura } from './libreria.ts'

type Dati = { titolo: string; stato: StatoLettura; voto?: number; letto?: string; lettoIl?: number; note?: string; etichette: string[]; /** nome del sito secondo Kenmei */ sito?: string; indirizzo?: string }
export type RigaKenmei = Dati & { riga: number; /** cosa non si è capito: il resto della riga vale */ problemi: string[] }
export type RigaAnteprima = RigaKenmei & {
  fonte?: { sito: Sito; ref: string; nome: string; modo: 'auto' | 'mano' }
  /** `certa`: stesso indirizzo. Altrimenti ha solo lo stesso titolo. */
  gia?: { id: number; titolo: string; letto?: string; certa: boolean; /** già collegati */ siti: Sito[] }
}
/** `salta`: siti da non interrogare, perché la serie ce li ha già. */
export type DaCercare = { riga: number; titolo: string; salta: Sito[] }
/** `esatte`: stesso titolo, a parte maiuscole, accenti e punteggiatura; se non c'è, stesso titolo alternativo. */
export type TrovateRiga = { riga: number; sito: Sito; /** solo un titolo alternativo è uguale: può essere un'opera collegata, decide la persona */ alternativo?: true; esatte: SerieTrovata[]; simili: SerieTrovata[] }
export type StatoRicerca = { inCorso: boolean; fatte: number; totale: number; errori: ErroreSito[]; trovate: TrovateRiga[] }
export type Voce = Dati & { /** serie nuova anche se ce n'è una con lo stesso titolo */ aParte?: boolean; /** indirizzi della serie su altri siti, scelti nell'anteprima */ altre?: string[] }
export type EsitoImportazione = { nuove: number; unite: number; avanzate: number; /** fonti collegate */ collegate: number; senzaSorgente: number }
export type StatoImportazione = { inCorso: boolean; fatte: number; totale: number; errori: ErroreSito[] }
export interface Importazione {
  anteprima(testo: string): RigaAnteprima[]
  importa(voci: Voce[], scarica: ModoScarica): Promise<EsitoImportazione>
  stato(): StatoImportazione
  /** Cerca ogni titolo su tutte le fonti, in sottofondo. Ferma la ricerca di prima; senza righe la chiude. */
  cerca(righe: DaCercare[]): void
  /** I risultati dal numero `da` in poi. */
  ricerca(da: number): StatoRicerca
  /** Copertine e capitoli che mancano ancora, per esempio dopo un riavvio. */
  avvia(): void
  ferma(): Promise<void>
}

const STATI: Record<string, StatoLettura> = { reading: 'lettura', plan_to_read: 'daLeggere', on_hold: 'pausa', completed: 'completata', dropped: 'abbandonata' }
const NON_KENMEI = 'Questo file non è l’elenco esportato da Kenmei: scegli il file .csv scaricato da lì', TENTATIVI = 3, SIMILI = 4, LENTA = 8000

/** Un campo tra virgolette può contenere virgole, virgolette raddoppiate e a capo. */
function leggiCsv(testo: string): string[][] {
  const righe: string[][] = []
  let riga: string[] = [], campo = '', dentro = false
  const chiudi = () => { riga.push(campo); campo = ''; if (riga.length > 1 || riga[0]) righe.push(riga); riga = [] }
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i]!
    if (dentro) { if (c !== '"') campo += c; else if (testo[i + 1] === '"') { campo += c; i++ } else dentro = false }
    else if (c === '"' && !campo) dentro = true
    else if (c === ',') { riga.push(campo); campo = '' }
    else if (c === '\n') chiudi()
    else if (c !== '\r') campo += c
  }
  if (dentro) throw new ErroreUtente(NON_KENMEI)
  chiudi()
  return righe
}

export function leggiKenmei(testo: string): RigaKenmei[] {
  const [testa = [], ...righe] = leggiCsv(testo.replace(/^\ufeff/, '')), posto = (n: string) => testa.indexOf(n)
  if (!righe.length || ['title', 'status', 'last_chapter_read'].some((n) => posto(n) < 0)) throw new ErroreUtente(NON_KENMEI)
  return righe.map((r, i) => {
    const di = (n: string) => (r[posto(n)] ?? '').trim(), problemi: string[] = [], x: RigaKenmei = { riga: i + 1, titolo: di('title').replace(/\s+/g, ' ').slice(0, 500), stato: STATI[di('status')] ?? 'daLeggere', etichette: [...new Set(di('tags').split(',').map((t) => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 30), problemi }
    if (!x.titolo) problemi.push('Manca il titolo')
    if (!STATI[di('status')]) problemi.push(`Stato "${di('status')}" non riconosciuto`)
    const v = Math.round(Number(di('score')) * 2) / 2
    if (di('score')) if (v >= 1 && v <= 10) x.voto = v; else problemi.push(`Voto "${di('score')}" non valido`)
    if (di('last_chapter_read')) if (/^\d+(\.\d+)?$/.test(di('last_chapter_read'))) x.letto = numeroPulito(di('last_chapter_read')); else problemi.push(`Capitolo "${di('last_chapter_read')}" non riconosciuto`)
    if (di('last_read_at')) { const t = Date.parse(di('last_read_at').replace(/^(\S+) (\S+) UTC$/, '$1T$2Z')); if (t > 0) x.lettoIl = t; else problemi.push('Data di lettura non riconosciuta') }
    if (di('notes')) x.note = di('notes').slice(0, 4000)
    if (di('tracked_site')) x.sito = di('tracked_site').slice(0, 100)
    if (di('series_url')) if (/^https?:\/\/\S+$/.test(di('series_url')) && di('series_url').length <= 500) x.indirizzo = di('series_url'); else problemi.push('Indirizzo della serie non valido')
    return x
  })
}

export function creaImportazione({ db, libreria, fonti, coda, aggiorna, ora, copie, cambiata }: { db: DatabaseSync; libreria: Libreria; fonti: Fonti; coda: Coda; aggiorna: ReturnType<typeof creaAggiornamento>; ora(): number; /** cartella delle copie del database */ copie: string; /** `serie`: sono cambiate le serie */ cambiata(): void }): Importazione {
  const fila = new Set<number>(), errori = new Map<Sito, string>()
  let corso: Promise<void> | null = null, chiusa = false, fatte = 0, totale = 0

  function fonteDi(indirizzo: string | undefined): RigaAnteprima['fonte'] {
    if (indirizzo) for (const { id, nome, modo } of fonti.elenco()) { const ref = (fonti.sorgenti.get(id) ?? fonti.cattura(id))?.riconosci?.(indirizzo); if (ref) return { sito: id, ref, nome, modo } }
    return undefined
  }
  const collegata = (f: { sito: Sito; ref: string }) => db.prepare('SELECT serie FROM collegamento WHERE sito = ? AND ref = ?').get(f.sito, f.ref)?.serie as number | undefined
  const trovata = (v: Dati, f: NonNullable<RigaAnteprima['fonte']>) => ({ sito: f.sito, ref: f.ref, titolo: v.titolo, titoliAlt: [], indirizzo: v.indirizzo! })
  const simile = (v: Dati, f: RigaAnteprima['fonte'], titoli = titoliDi(db)) => f ? libreria.simile(trovata(v, f), titoli)?.id : titoli.get(chiaveTitolo(v.titolo))?.id

  /** Titolo e copertina vengono dalla pagina della serie; i capitoli da tutte le sorgenti. */
  async function completa(serie: number) {
    if (db.prepare('SELECT 1 FROM serie WHERE id = ? AND copertina IS NULL').get(serie)) for (const l of db.prepare('SELECT sito, ref FROM collegamento WHERE serie = ? ORDER BY ordine').all(serie) as { sito: Sito; ref: string }[]) {
      const s = fonti.sorgenti.get(l.sito)
      if (!s || coda.stato().pause.some((p) => p.sito === l.sito)) continue
      const x = await conPausa(coda, l.sito, () => s.serie(l.ref))
      if (chiusa) return
      if (fallito(x)) errori.set(x.sito, x.messaggio); else { libreria.completa(serie, x); if (x.copertina) break }
    }
    for (const e of (await aggiorna(serie)).errori) errori.set(e.sito, e.messaggio)
  }
  const primoSito = (serie: number) => db.prepare('SELECT sito FROM collegamento WHERE serie = ? ORDER BY ordine').all(serie).map((l) => String(l.sito)).find((x) => fonti.sorgenti.has(x))
  let giro: { fatte: number; totale: number; errori: Map<Sito, string>; trovate: TrovateRiga[]; siti: number } | null = null, ricerche: Promise<unknown> = Promise.resolve()
  function cerca(righe: DaCercare[]) {
    if (chiusa) return
    const pause = new Set(coda.stato().pause.map((p) => p.sito)), lavori = [...fonti.sorgenti].filter(([k]) => !pause.has(k)).map(([sito, s]) => ({ sito, s, righe: righe.filter((r) => !r.salta.includes(sito)) })).filter((l) => l.righe.length)
    const g = giro = { fatte: 0, totale: lavori.reduce((n, l) => n + l.righe.length, 0), errori: new Map<Sito, string>(), trovate: [] as TrovateRiga[], siti: lavori.length }
    ricerche = Promise.all(lavori.map(async ({ sito, s, righe }) => {
      let male = 0, lente = 0, fatte = 0; const viste = new Map<string, SerieTrovata[]>()
      for (const r of righe) {
        if (chiusa || giro !== g) return
        const k = chiaveTitolo(r.titolo), via = ora(), x = viste.get(k) ?? await conPausa(coda, sito, () => s.cerca(r.titolo))
        if (fallito(x)) { g.errori.set(sito, x.messaggio); if (++male === TENTATIVI || coda.stato().pause.some((p) => p.sito === sito)) break } // a un sito in difficoltà non si insiste
        else {
          male = 0; viste.set(k, x); const buone = x.filter((t) => s.riconosci(t.indirizzo) === t.ref), uguale = (t: SerieTrovata) => k !== '' && [t.titolo, ...t.titoliAlt].some((y) => chiaveTitolo(y) === k)
          const uguali = buone.filter(uguale), stesso = uguali.filter((t) => chiaveTitolo(t.titolo) === k), esatte = stesso.length ? stesso : uguali, simili = buone.filter((t) => !esatte.includes(t)).slice(0, SIMILI); if (esatte.length || simili.length) g.trovate.push({ riga: r.riga, sito, ...(esatte.length && !stesso.length && { alternativo: true as const }), esatte, simili })
        }
        g.fatte++; fatte++
        if (fatte > 1 && ora() - via > LENTA && ++lente === TENTATIVI) { g.errori.set(sito, 'Risponde troppo lentamente: ricerca interrotta. Puoi cercare le singole serie.'); break } // la prima può leggere l'elenco intero
      }
      g.fatte += righe.length - fatte
    })).then((x) => x, (e) => console.error('Ricerca:', erroreSorgente(e)?.message ?? e)).finally(() => { g.siti = 0 })
  }
  function lavora(serie: number[]) {
    for (const s of serie) if (!fila.has(s)) { fila.add(s); totale++ }
    if (!fila.size || chiusa) return
    // Una fila per sito: uno lento non fa aspettare gli altri. Chi arriva durante il giro si prende subito dopo.
    corso ??= Promise.all([...Map.groupBy(fila, primoSito).values()].map(async (serie) => {
      for (const s of serie) {
        fila.delete(s); if (chiusa) return
        try { await completa(s) } catch (e) { if (!chiusa) console.error(`Importazione della serie ${s}:`, e) }
        fatte++; if (!chiusa) cambiata()
      }
    })).then(() => { corso = null; if (chiusa) return; cambiata(); if (fila.size) lavora([]) })
  }

  return {
    anteprima(testo) {
      const righe = leggiKenmei(testo), titoli = titoliDi(db), gia = new Map(libreria.elenco({ ordine: 'titolo' }).map((s) => [s.id, s]))
      return righe.map((r) => {
        const fonte = fonteDi(r.indirizzo), mia = fonte && collegata(fonte), s = gia.get(mia ?? simile(r, fonte, titoli) ?? 0)
        return { ...r, ...(fonte && { fonte }), ...(s && { gia: { id: s.id, titolo: s.titolo, ...(s.letto !== undefined && { letto: s.letto }), certa: mia !== undefined, siti: s.siti } }) }
      })
    },
    async importa(voci, scarica) {
      if (db.prepare('SELECT 1 FROM serie LIMIT 1').get()) { await mkdir(copie, { recursive: true }); await backup(db, join(copie, `prima-dell-importazione-${new Date(ora()).toISOString().replace(/[:.]/g, '-')}.db`)) }
      let fontiNuove = 0; const toccate = new Set<number>(), nuove = new Set<number>(), collegate = new Set<number>(), unite = new Set<number>(), avanzate = new Set<number>()
      transazione(db, () => {
        for (const v of voci) {
          const f = fonteDi(v.indirizzo), altre = (v.altre ?? []).map((u) => { const x = fonteDi(u); if (!x) throw new ErroreUtente(`Indirizzo non riconosciuto: ${u}`); return { ...x, indirizzo: u } }), mia = (f && collegata(f)) ?? (v.aParte ? undefined : simile(v, f))
          const da = f || altre.length || !v.indirizzo && !v.sito ? '' : `Da Kenmei: ${[v.sito, v.indirizzo].filter(Boolean).join(', ')}`
          const id = mia ?? Number(db.prepare('INSERT INTO serie (titolo, stato, note, scarica, aggiuntaIl) VALUES (?, ?, ?, ?, ?)').run(v.titolo, v.stato, [v.note, da].filter(Boolean).join('\n') || null, scarica, ora()).lastInsertRowid)
          if (f && collegata(f) === undefined) { libreria.collega(id, trovata(v, f)); collegate.add(id); fontiNuove++ }
          for (const x of altre) if (collegata(x) === undefined && !db.prepare('SELECT 1 FROM collegamento WHERE serie = ? AND sito = ?').get(id, x.sito)) { libreria.collega(id, { ...trovata(v, x), indirizzo: x.indirizzo }); collegate.add(id); fontiNuove++ }
          // In una serie che c'era già, quello che ha scritto la persona non si tocca.
          const s = db.prepare('SELECT voto, note, etichette FROM serie WHERE id = ?').get(id)!
          db.prepare('UPDATE serie SET voto = ?, note = ?, etichette = ? WHERE id = ?').run(s.voto ?? v.voto ?? null, s.note ?? v.note ?? null, JSON.stringify([...new Set([...JSON.parse(String(s.etichette)) as string[], ...v.etichette])]), id)
          const avanti = v.letto !== undefined && libreria.lettoFino(id, v.letto, v.lettoIl ?? ora())
          if (mia === undefined) nuove.add(id); else if (!nuove.has(id)) { unite.add(id); if (avanti) avanzate.add(id) }
          toccate.add(id)
        }
      })
      if (!corso) { fatte = totale = 0; errori.clear() }
      lavora([...toccate].filter((id) => collegate.has(id) || db.prepare('SELECT 1 FROM serie WHERE id = ? AND copertina IS NULL').get(id)).filter(primoSito)); cambiata()
      return { nuove: nuove.size, unite: unite.size, avanzate: avanzate.size, collegate: fontiNuove, senzaSorgente: [...toccate].filter((id) => !db.prepare('SELECT 1 FROM collegamento WHERE serie = ?').get(id)).length }
    },
    stato: () => ({ inCorso: corso !== null, fatte, totale, errori: [...errori].map(([sito, messaggio]) => ({ sito, messaggio })) }),
    cerca,
    ricerca: (da) => giro ? { inCorso: giro.siti > 0, fatte: giro.fatte, totale: giro.totale, errori: [...giro.errori].map(([sito, messaggio]) => ({ sito, messaggio })), trovate: giro.trovate.slice(da) } : { inCorso: false, fatte: 0, totale: 0, errori: [], trovate: [] },
    avvia: () => lavora(db.prepare('SELECT id FROM serie WHERE copertina IS NULL').all().map((x) => Number(x.id)).filter(primoSito)),
    async ferma() { chiusa = true; await Promise.all([corso?.catch(() => {}), ricerche]) },
  }
}
