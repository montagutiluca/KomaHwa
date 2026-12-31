import type { DatabaseSync } from 'node:sqlite'
import type { Libreria } from './libreria.ts'

const GIORNO = 86_400_000, due = (n: number) => String(n).padStart(2, '0')
/** Senza uscite da così tanto una serie è ferma. */
export const FERMA = 21 * GIORNO
/** I giorni sono quelli del calendario di chi legge: contarli così non sbaglia quando cambia l'ora legale. */
const numeroGiorno = (t: number) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / GIORNO }
const chiave = (giorno: number) => new Date(giorno * GIORNO).toISOString().slice(0, 10)

/** Ogni quanti giorni esce, se le ultime uscite hanno un ritmo: servono almeno quattro intervalli, e sei su dieci vicini a quello di mezzo. */
export function ritmo(uscite: number[]): number | null {
  const g = [...new Set(uscite.map(numeroGiorno))].sort((a, b) => b - a).slice(0, 9), intervalli = g.slice(1).map((x, i) => g[i]! - x).sort((a, b) => a - b)
  if (intervalli.length < 4) return null
  const m = intervalli[intervalli.length >> 1]!, vicini = intervalli.filter((x) => Math.abs(x - m) <= Math.max(1, m / 4)).length
  return m <= 28 && vicini >= intervalli.length * .6 ? m : null
}

export type Prevista = { serie: number; titolo: string; copertina: string | null; /** il numero probabile */ capitolo: string; /** giorni */ ogni: number; /** anno-mese-giorno */ il: string }
export type Arrivo = { previste: Prevista[]; senzaRitmo: { serie: number; titolo: string }[] }
/** Quando è probabile il prossimo capitolo delle serie in lettura che escono ancora. */
export function arrivo(db: DatabaseSync, adesso: number): Arrivo {
  const serie = new Map<number, { titolo: string; copertina: string | null; ultimo: number; uscite: number[] }>()
  for (const r of db.prepare(`SELECT s.id, s.titolo, s.copertina, c.uscitoIl, c.ordine FROM serie s JOIN capitolo c ON c.serie = s.id WHERE s.stato = 'lettura' AND c.scartatoIl IS NULL`).iterate() as Iterable<{ id: number; titolo: string; copertina: string | null; uscitoIl: number | null; ordine: number }>) {
    const s = serie.get(r.id) ?? { titolo: r.titolo, copertina: r.copertina, ultimo: 0, uscite: [] }; serie.set(r.id, s)
    s.ultimo = Math.max(s.ultimo, r.ordine); if (r.uscitoIl !== null && r.uscitoIl <= adesso) s.uscite.push(r.uscitoIl)
  }
  const a: Arrivo = { previste: [], senzaRitmo: [] }
  for (const [id, s] of serie) {
    const ultima = s.uscite.reduce((x, y) => Math.max(x, y), 0); if (adesso - ultima > FERMA) continue
    const ogni = ritmo(s.uscite)
    if (ogni === null) a.senzaRitmo.push({ serie: id, titolo: s.titolo })
    else a.previste.push({ serie: id, titolo: s.titolo, copertina: s.copertina, capitolo: String(Math.floor(s.ultimo) + 1), ogni, il: chiave(numeroGiorno(ultima) + ogni) })
  }
  const nome = (x: { titolo: string }, y: { titolo: string }) => x.titolo.localeCompare(y.titolo, 'it')
  a.previste.sort((x, y) => x.il.localeCompare(y.il) || nome(x, y)); a.senzaRitmo.sort(nome); return a
}

export type Conto = { il: string; letti: number }
export type Statistiche = {
  /** letti qui, uno per uno */ letti: number; dal: number | null; settimana: number; /** importati o segnati in blocco */ esclusi: number; giorni: Conto[]; mesi: Conto[]
  inPari: number; inLettura: number; archiviati: number; byte: number; piuLetti: { serie: number; titolo: string; letti: number }[]; spazio: { serie: number; titolo: string; byte: number }[]
}
export function statistiche(db: DatabaseSync, libreria: Pick<Libreria, 'elenco'>, adesso: number): Statistiche {
  // Importando o segnando in blocco, più capitoli della stessa serie prendono lo stesso istante; prima di aggiungere la serie nessuno l'ha letta qui.
  const letti = db.prepare(`SELECT c.serie, s.titolo, min(c.lettoIl) il FROM capitolo c JOIN serie s ON s.id = c.serie WHERE c.lettoIl IS NOT NULL AND c.lettoIl >= coalesce(s.aggiuntaIl, 0) GROUP BY c.serie, c.lettoIl HAVING count(*) = 1`).all() as { serie: number; titolo: string; il: number }[]
  const uno = (q: string) => Number(Object.values(db.prepare(q).get()!)[0]), oggi = numeroGiorno(adesso), d = new Date(adesso)
  const giorni = Array.from({ length: 30 }, (_, i) => ({ il: chiave(oggi - 29 + i), letti: 0 })), mesi = Array.from({ length: 12 }, (_, i) => { const m = new Date(d.getFullYear(), d.getMonth() - 11 + i, 1); return { il: `${m.getFullYear()}-${due(m.getMonth() + 1)}`, letti: 0 } })
  const perGiorno = new Map(giorni.map((g) => [g.il, g])), perMese = new Map(mesi.map((m) => [m.il, m])), perSerie = new Map<number, { serie: number; titolo: string; letti: number }>()
  for (const l of letti) {
    const k = chiave(numeroGiorno(l.il)), g = perGiorno.get(k), m = perMese.get(k.slice(0, 7)); if (m) m.letti++
    if (g) { g.letti++; const s = perSerie.get(l.serie) ?? { serie: l.serie, titolo: l.titolo, letti: 0 }; s.letti++; perSerie.set(l.serie, s) }
  }
  const inLettura = libreria.elenco({ ordine: 'titolo' }).filter((r) => r.stato === 'lettura' && r.ultimo !== undefined)
  const spazio = db.prepare('SELECT s.id serie, s.titolo, sum(p.byte) byte FROM pagina p JOIN copia k ON k.id = p.copia JOIN capitolo c ON c.id = k.capitolo JOIN serie s ON s.id = c.serie GROUP BY s.id ORDER BY byte DESC, s.titolo').all() as Statistiche['spazio']
  return {
    letti: letti.length, dal: letti.length ? letti.reduce((x, l) => Math.min(x, l.il), Infinity) : null, settimana: giorni.slice(-7).reduce((n, g) => n + g.letti, 0), esclusi: uno('SELECT count(*) FROM capitolo WHERE lettoIl IS NOT NULL') - letti.length, giorni, mesi,
    inPari: inLettura.filter((r) => r.daLeggere === 0).length, inLettura: inLettura.length, archiviati: uno("SELECT count(DISTINCT capitolo) FROM copia WHERE stato = 'archiviata'"), byte: spazio.reduce((n, s) => n + s.byte, 0),
    piuLetti: [...perSerie.values()].sort((x, y) => y.letti - x.letti || x.titolo.localeCompare(y.titolo, 'it')).slice(0, 5), spazio: spazio.map((s) => ({ ...s })),
  }
}
