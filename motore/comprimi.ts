import type { DatabaseSync } from 'node:sqlite'
import { risparmio } from '../comune/compressione.ts'
import { ErroreUtente } from '../comune/errore.ts'
import { transazione } from './db.ts'
import type { Tagli } from './tagli.ts'

export type Originali = 'cestino' | 'elimina'
export type Automatica = Originali | 'no'
export type Giro = { /** da guardare in tutto */ pagine: number; fatte: number; lasciate: number; /** byte prima e dopo, delle convertite */ da: number; a: number; originali: Originali; finito?: number }
export type StatoCompressione = { giro: Giro | null; pausa: boolean; auto: Automatica; /** pagine in coda oltre alle serie scelte */ altre: number; /** cosa si sta aspettando */ attesa: 'computer' | 'lettura' | null; ora: { titolo: string; numero: string } | null; /** secondi */ mancano: number | null }
export type PaginaDaFare = { id: number; impronta: string; larghezza: number; altezza: number; byte: number }
export type SerieSpazio = { id: number; titolo: string; capitoli: number; byte: number; copertina: string | null; /** pagine convertibili */ pagine: number; /** stima dei byte che si liberano */ libera: number; inCoda: boolean }
export interface Compressione {
  stato(): StatoCompressione
  spazio(): { usato: number; capitoli: number; libera: number; serie: SerieSpazio[] }
  /** Mette in coda le pagine JPEG e PNG delle serie. Quante sono. */
  aggiungi(serie: number[], originali: Originali): number
  /** Un capitolo nuovo o appena ritagliato: si comprime man mano, se la voce è accesa. */
  arrivata(copia: number): void
  automatica(a: Automatica): void
  sospendi(si: boolean): void
  /** Toglie le serie scelte dalla coda e il riepilogo. Le pagine già convertite restano. */
  ferma(): void
  /** Il lavoro per un computer. `tra`: quando richiedere, in millisecondi. */
  prendi(chi: string, posti: number, soloScelte: boolean): { pagine: PaginaDaFare[]; /** scelte da chi legge: può usare più processore */ svelto: boolean; tra?: number }
  consegna(pagina: number, impronta: string, parti: Uint8Array[]): Promise<void>
  /** La pagina non si alleggerisce o non si apre: resta com'è e non si riprova. */
  lascia(pagina: number, impronta: string): void
}

const MINUTO = 60_000, PRESTITO = 90_000, TURNO = 60_000, LETTURA = 15 * MINUTO
const GIRO = 'comprimi:giro', PAUSA = 'comprimi:pausa', AUTO = 'comprimi:auto'
const DA_FARE = "(p.file LIKE '%.jpg' OR p.file LIKE '%.png') AND p.lasciata = 0"

/** Il lavoro pesante lo fa il browser di un computer: qui stanno la coda, i turni e la sostituzione dei file. */
export function creaCompressione({ db, tagli, ora, cambiata }: { db: DatabaseSync; tagli: Tagli; ora(): number; cambiata(): void }): Compressione {
  const date = new Map<number, number>(), tempi: number[] = []; let turno = { chi: '', fino: 0 }
  const leggi = (k: string) => db.prepare('SELECT valore FROM impostazione WHERE chiave = ?').get(k)?.valore as string | undefined
  const scrivi = (k: string, v: string | null) => { if (v === null) db.prepare('DELETE FROM impostazione WHERE chiave = ?').run(k); else db.prepare('INSERT OR REPLACE INTO impostazione VALUES (?, ?)').run(k, v) }
  const giro = () => JSON.parse(leggi(GIRO) ?? 'null') as Giro | null, auto = () => (leggi(AUTO) ?? 'cestino') as Automatica, pausa = () => leggi(PAUSA) !== undefined
  const conta = (q: string, ...a: (string | number)[]) => Number(db.prepare(q).get(...a)!.n)
  const inCoda = (a: 0 | 1) => conta(`SELECT count(*) n FROM comprimi z JOIN copia k ON k.id = z.copia AND k.stato = 'archiviata' JOIN pagina p ON p.copia = z.copia WHERE z.auto = ? AND ${DA_FARE}`, a)
  // Una pagina che cambia mentre la si guarda farebbe saltare il lettore, e un ritaglio in corso verrebbe rifiutato.
  const LETTE = 'SELECT c.serie, max(o.quando) quando FROM posizione o JOIN capitolo c ON c.id = o.capitolo WHERE o.quando > ? GROUP BY c.serie'
  const primaPagina = (letta: boolean) => db.prepare(`SELECT s.titolo, c.numero, l.quando FROM comprimi z JOIN copia k ON k.id = z.copia AND k.stato = 'archiviata' JOIN capitolo c ON c.id = k.capitolo JOIN serie s ON s.id = c.serie LEFT JOIN (${LETTE}) l ON l.serie = c.serie
    WHERE EXISTS (SELECT 1 FROM pagina p WHERE p.copia = z.copia AND ${DA_FARE}) AND l.serie IS ${letta ? 'NOT ' : ''}NULL ORDER BY z.auto, z.aggiuntaIl, c.serie, c.ordine LIMIT 1`).get(ora() - LETTURA) as { titolo: string; numero: string; quando: number } | undefined

  /** Dopo ogni pagina: conti, coda e fine del lavoro. */
  function segna(copia: number, id: number, f: (g: Giro) => void) {
    date.delete(id); turno.fino = ora() + TURNO; tempi.push(ora()); if (tempi.length > 40) tempi.shift()
    transazione(db, () => {
      const g = giro(), sua = db.prepare('SELECT auto FROM comprimi WHERE copia = ?').get(copia)
      db.prepare(`DELETE FROM comprimi WHERE copia = ? AND NOT EXISTS (SELECT 1 FROM pagina p WHERE p.copia = ? AND ${DA_FARE})`).run(copia, copia)
      if (g && sua?.auto === 0) { f(g); if (!inCoda(0)) g.finito = ora(); scrivi(GIRO, JSON.stringify(g)) }
    })
    cambiata()
  }
  const riga = (id: number) => db.prepare('SELECT p.copia, p.byte, p.impronta, z.originali FROM pagina p LEFT JOIN comprimi z ON z.copia = p.copia WHERE p.id = ?').get(id) as { copia: number; byte: number; impronta: string; originali: Originali | null } | undefined

  return {
    stato() {
      const g = giro(), scelte = inCoda(0), altre = inCoda(1), prossima = scelte + altre ? primaPagina(false) : undefined, dt = tempi.length > 5 && ora() - tempi.at(-1)! < MINUTO ? (tempi.at(-1)! - tempi[0]!) / (tempi.length - 1) : null
      return { giro: g, pausa: pausa(), auto: auto(), altre, attesa: !(scelte + altre) || pausa() ? null : !prossima ? 'lettura' : turno.fino > ora() ? null : 'computer', ora: prossima ? { titolo: prossima.titolo, numero: prossima.numero } : null, mancano: dt === null || !scelte ? null : Math.round(scelte * dt / 1000) }
    },
    spazio() {
      const serie = new Map<number, SerieSpazio>()
      for (const x of db.prepare(`SELECT s.id, s.titolo, s.copertina, count(DISTINCT k.id) capitoli, sum(p.byte) byte, max(z.copia IS NOT NULL) coda FROM pagina p JOIN copia k ON k.id = p.copia JOIN capitolo c ON c.id = k.capitolo JOIN serie s ON s.id = c.serie LEFT JOIN comprimi z ON z.copia = k.id WHERE k.stato = 'archiviata' GROUP BY s.id`).all()) serie.set(Number(x.id), { id: Number(x.id), titolo: String(x.titolo), copertina: x.copertina as string | null, capitoli: Number(x.capitoli), byte: Number(x.byte), pagine: 0, libera: 0, inCoda: x.coda === 1 })
      for (const p of db.prepare(`SELECT c.serie, p.larghezza l, p.altezza h, p.byte FROM pagina p JOIN copia k ON k.id = p.copia JOIN capitolo c ON c.id = k.capitolo WHERE k.stato = 'archiviata' AND ${DA_FARE}`).iterate()) { const s = serie.get(Number(p.serie))!; s.pagine++; s.libera += risparmio(Number(p.l), Number(p.h), Number(p.byte)) }
      const righe = [...serie.values()].sort((a, b) => b.libera - a.libera || b.byte - a.byte), somma = (k: 'byte' | 'capitoli' | 'libera') => righe.reduce((n, s) => n + s[k], 0)
      return { usato: somma('byte'), capitoli: somma('capitoli'), libera: somma('libera'), serie: righe }
    },
    aggiungi(serie, originali) {
      const n = transazione(db, () => {
        const g = giro(), prima = g && !g.finito ? inCoda(0) : 0
        for (const s of serie) db.prepare(`INSERT INTO comprimi (copia, auto, originali, aggiuntaIl) SELECT k.id, 0, ?, ? FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE c.serie = ? AND k.stato = 'archiviata' AND EXISTS (SELECT 1 FROM pagina p WHERE p.copia = k.id AND ${DA_FARE})
          ON CONFLICT (copia) DO UPDATE SET auto = 0, originali = excluded.originali`).run(originali, ora(), s)
        const n = inCoda(0) - prima
        if (n > 0) scrivi(GIRO, JSON.stringify(g && !g.finito ? { ...g, pagine: g.pagine + n, originali } : { pagine: n, fatte: 0, lasciate: 0, da: 0, a: 0, originali } satisfies Giro))
        return n
      })
      if (n) { scrivi(PAUSA, null); cambiata() }
      return n
    },
    arrivata(copia) {
      const a = auto(); if (a === 'no') return
      if (db.prepare(`INSERT INTO comprimi (copia, auto, originali, aggiuntaIl) SELECT ?1, 1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM pagina p WHERE p.copia = ?1 AND ${DA_FARE}) ON CONFLICT (copia) DO NOTHING`).run(copia, a, ora()).changes) cambiata()
    },
    automatica(a) { scrivi(AUTO, a); if (a === 'no') db.prepare('DELETE FROM comprimi WHERE auto = 1').run(); else db.prepare('UPDATE comprimi SET originali = ? WHERE auto = 1').run(a); cambiata() },
    sospendi(si) { scrivi(PAUSA, si ? '1' : null); cambiata() },
    ferma() { transazione(db, () => { db.prepare('DELETE FROM comprimi WHERE auto = 0').run(); scrivi(GIRO, null); scrivi(PAUSA, null) }); cambiata() },
    prendi(chi, posti, soloScelte) {
      const t = ora(), niente = { pagine: [], svelto: false }
      if (pausa()) return niente
      if (turno.chi !== chi && turno.fino > t) return { ...niente, tra: turno.fino - t + 1000 }
      for (const [id, fino] of date) if (fino <= t) date.delete(id)
      const pagine = db.prepare(`SELECT p.id, p.impronta, p.larghezza, p.altezza, p.byte, z.auto FROM comprimi z JOIN copia k ON k.id = z.copia AND k.stato = 'archiviata' JOIN capitolo c ON c.id = k.capitolo JOIN pagina p ON p.copia = z.copia
        WHERE ${DA_FARE} AND z.auto <= ? AND c.serie NOT IN (SELECT serie FROM (${LETTE})) AND p.id NOT IN (SELECT value FROM json_each(?)) ORDER BY z.auto, z.aggiuntaIl, c.serie, c.ordine, p.copia, p.ordine LIMIT ?`).all(soloScelte ? 0 : 1, t - LETTURA, JSON.stringify([...date.keys()]), posti) as (PaginaDaFare & { auto: number })[]
      if (!pagine.length) { const l = primaPagina(true); return l ? { ...niente, tra: Math.max(1000, l.quando + LETTURA - t + 1000) } : date.size ? { ...niente, tra: PRESTITO } : niente }
      const nuovo = turno.chi !== chi || turno.fino <= t; turno = { chi, fino: t + TURNO }; if (nuovo) cambiata()
      for (const p of pagine) date.set(p.id, t + PRESTITO)
      return { pagine: pagine.map(({ auto: _, ...p }) => p), svelto: pagine[0]!.auto === 0 }
    },
    async consegna(id, impronta, parti) {
      const p = riga(id); if (!p) throw Object.assign(new Error('pagina'), { statusCode: 404 })
      const a = await tagli.comprimi(id, impronta, parti, p.originali ?? 'cestino')
      segna(p.copia, id, (g) => { g.fatte++; g.da += p.byte; g.a += a })
    },
    lascia(id, impronta) {
      const p = riga(id); if (!p || p.impronta !== impronta) throw new ErroreUtente('La pagina è cambiata nel frattempo')
      db.prepare('UPDATE pagina SET lasciata = 1 WHERE id = ?').run(id); segna(p.copia, id, (g) => { g.lasciate++ })
    },
  }
}
