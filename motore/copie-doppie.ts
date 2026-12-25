import type { DatabaseSync } from 'node:sqlite'
import { ErroreUtente } from '../comune/errore.ts'
import type { Lingua, Sito } from '../comune/tipi.ts'
import type { Archivio } from './archivio.ts'
import { transazione } from './db.ts'
import type { Lettura } from './lettura.ts'
import { misureDi, punteggi } from './qualita.ts'

export type CopiaDoppia = { id: number; sito: Sito; gruppo: string; pagine: number; larghezza: number; byte: number; punteggio: number; incompleta: boolean; tagli: number }
/** Lo stesso capitolo archiviato più volte nella stessa lingua: la prima copia è quella proposta. */
export type Doppione = { capitolo: number; numero: string; lingua: Lingua; migliore: number; copie: CopiaDoppia[] }
export interface Doppie {
  elenco(serie: number): Doppione[]
  /** Tiene le copie indicate e sposta nel Cestino le altre dello stesso capitolo e lingua. */
  tieni(serie: number, copie: number[]): Promise<{ tolte: number; byte: number; errori: string[] }>
}

/** Dalla migliore alla peggiore, con le misure delle pagine già in archivio: non si scarica nulla. */
export function classifica(db: DatabaseSync, copie: number[]): Omit<CopiaDoppia, 'sito' | 'gruppo'>[] {
  const lette = copie.flatMap((id) => {
    const m = misureDi(db, id)
    if (!m) return []
    return [{ id, m, byte: Number(db.prepare('SELECT sum(byte) n FROM pagina WHERE copia = ?').get(id)!.n), tagli: Number(db.prepare('SELECT count(*) n FROM taglio t JOIN pagina p ON p.id = t.pagina WHERE p.copia = ?').get(id)!.n) }]
  })
  if (!lette.length) return []
  const voti = punteggi(lette.map((x) => x.m))
  return lette.map((x, i) => ({ id: x.id, pagine: x.m.pagine, larghezza: x.m.larghezza, byte: x.byte, tagli: x.tagli, ...voti[i]! }))
    .sort((a, b) => Number(a.incompleta) - Number(b.incompleta) || b.punteggio - a.punteggio || b.tagli - a.tagli || a.id - b.id)
}

export function creaDoppie({ db, archivio, lettura, manuale }: { db: DatabaseSync; archivio: Pick<Archivio, 'cestina' | 'intero'>; lettura: Lettura; manuale(sito: Sito): boolean }): Doppie {
  const elenco = (serie: number): Doppione[] => {
    const righe = db.prepare(`SELECT k.id, k.sito, k.gruppo, k.lingua, k.capitolo, c.numero FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE c.serie = ? AND c.scartatoIl IS NULL AND k.stato = 'archiviata'
      AND EXISTS (SELECT 1 FROM copia x WHERE x.capitolo = k.capitolo AND x.lingua = k.lingua AND x.stato = 'archiviata' AND x.id <> k.id) ORDER BY c.ordine DESC, c.id DESC, k.id`).all(serie) as { id: number; sito: Sito; gruppo: string; lingua: Lingua; capitolo: number; numero: string }[]
    return [...Map.groupBy(righe, (r) => `${r.capitolo}/${r.lingua}`).values()].flatMap((g) => {
      const copie = classifica(db, g.map((x) => x.id)).map((k) => { const { sito, gruppo } = g.find((x) => x.id === k.id)!; return { ...k, sito, gruppo } }), { capitolo, numero, lingua } = g[0]!
      return copie.length > 1 ? [{ capitolo, numero, lingua, migliore: copie[0]!.id, copie }] : []
    })
  }
  // Una richiesta alla volta: due insieme potrebbero togliere ognuna la copia tenuta dall'altra.
  let turno: Promise<unknown> = Promise.resolve()
  async function togli(serie: number, tenute: Set<number>) {
    const r = { tolte: 0, byte: 0, errori: [] as string[] }
    for (const g of elenco(serie)) {
      const tenuta = g.copie.find((k) => tenute.has(k.id))
      if (!tenuta || g.copie.every((k) => tenute.has(k.id))) continue
      const c = db.prepare('SELECT cartella FROM copia WHERE id = ?').get(tenuta.id)!.cartella as string
      if (!await archivio.intero(c).catch(() => false)) { r.errori.push(`Capitolo ${g.numero}: alla copia da tenere mancano dei file, non ho tolto nulla`); continue }
      for (const k of g.copie) if (!tenute.has(k.id)) try {
        const { cartella } = db.prepare('SELECT cartella FROM copia WHERE id = ?').get(k.id) as { cartella: string }
        await archivio.cestina(cartella) // prima i file: se non si spostano, in libreria non cambia nulla
        transazione(db, () => {
          lettura.passa(g.capitolo, k.id, tenuta.id)
          db.prepare('DELETE FROM pagina WHERE copia = ?').run(k.id)
          db.prepare('UPDATE copia SET stato = ?, cartella = NULL WHERE id = ?').run(manuale(k.sito) ? 'da salvare a mano' : 'disponibile', k.id)
        })
        r.tolte++; r.byte += k.byte
      } catch (e) { r.errori.push(`Capitolo ${g.numero}: ${e instanceof Error ? e.message : e}`) }
    }
    return r
  }
  return {
    elenco,
    tieni(serie, copie) {
      if (!copie.length) throw new ErroreUtente('Scegli almeno una copia da tenere')
      const p = turno.then(() => togli(serie, new Set(copie))); turno = p.catch(() => {}); return p
    },
  }
}
