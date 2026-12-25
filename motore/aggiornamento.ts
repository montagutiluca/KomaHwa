import type { DatabaseSync } from 'node:sqlite'
import { erroreSorgente } from '../comune/errore.ts'
import type { Sito } from '../comune/tipi.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import type { Coda } from './coda.ts'
import type { Libreria } from './libreria.ts'

export type ErroreSito = { sito: Sito; messaggio: string }
/** Esegue `f` e, se il sito rifiuta le richieste, lo mette in pausa. */
export async function conPausa<T>(coda: Coda, sito: Sito, f: () => Promise<T>): Promise<T | ErroreSito> {
  try { return await f() } catch (e) {
    const x = erroreSorgente(e)
    if (!x) console.error(`Fonte ${sito}:`, e)
    if (x?.motivo === 'bloccata') coda.pausa(sito, x.message)
    return { sito, messaggio: x?.message ?? 'Risposta non prevista dal sito' }
  }
}
type Collegato = { sito: Sito; ref: string; aggiornatoIl: number | null }
export const fallito = (x: unknown): x is ErroreSito => typeof x === 'object' && x !== null && 'messaggio' in x

/** Legge tutte le sorgenti attive di una serie, poi aggiorna in una volta sola: così si accoda la copia migliore. */
export const creaAggiornamento = ({ db, libreria, sorgenti, coda }: { db: DatabaseSync; libreria: Libreria; sorgenti: Map<Sito, Sorgente>; coda: Coda }) => async (serie: number, /** collegamenti da non leggere questa volta */ salta?: (l: Collegato) => boolean): Promise<{ nuovi: number[]; errori: ErroreSito[]; lette: number }> => {
  const pause = new Set(coda.stato().pause.map((p) => p.sito))
  const l = (db.prepare('SELECT sito, ref, aggiornatoIl FROM collegamento WHERE serie = ? ORDER BY ordine').all(serie) as Collegato[]).filter((x) => sorgenti.has(x.sito) && !pause.has(x.sito) && !salta?.(x))
  const esiti = await Promise.all(l.map(({ sito, ref }) => conPausa(coda, sito, async () => ({ sito, capitoli: await sorgenti.get(sito)!.capitoli(ref) }))))
  const buoni = esiti.flatMap((x) => fallito(x) ? [] : [x])
  return { nuovi: buoni.length ? libreria.aggiorna(serie, buoni).nuovi : [], errori: esiti.filter(fallito), lette: buoni.length }
}
