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

const VALIDE = 14 * 86_400_000, RIPROVA = 3600_000
/** Nome e informazioni secondo ogni sorgente attiva della serie: ognuna si rilegge ogni due settimane. Vero se è arrivato qualcosa. */
export function creaInformazioni({ db, libreria, sorgenti, coda, ora }: { db: DatabaseSync; libreria: Libreria; sorgenti: Map<Sito, Sorgente>; coda: Coda; ora(): number }) {
  const mute = new Map<number, number>(), inCorso = new Map<number, Promise<boolean>>()
  async function leggi(serie: number, salta: Set<Sito>): Promise<boolean> {
    const pause = new Set(coda.stato().pause.map((p) => p.sito))
    const l = (db.prepare('SELECT id, sito, ref, infoIl FROM collegamento WHERE serie = ? ORDER BY ordine').all(serie) as { id: number; sito: Sito; ref: string; infoIl: number | null }[]).filter((x) => sorgenti.has(x.sito) && !pause.has(x.sito) && !salta.has(x.sito) && ora() - (x.infoIl ?? -Infinity) >= VALIDE && ora() - (mute.get(x.id) ?? -Infinity) >= RIPROVA)
    const e = await Promise.all(l.map(async (x) => {
      const s = await conPausa(coda, x.sito, () => sorgenti.get(x.sito)!.serie(x.ref))
      if (!db.isOpen) return false // il programma si è chiuso intanto
      if (fallito(s)) { mute.set(x.id, ora()); return false }
      libreria.completa(serie, s); db.prepare('UPDATE collegamento SET infoIl = ? WHERE id = ?').run(ora(), x.id); return true // anche se non dice nulla: non si richiede a ogni controllo
    }))
    return e.includes(true)
  }
  return (serie: number, salta = new Set<Sito>()): Promise<boolean> => {
    const gia = inCorso.get(serie); if (gia) return gia
    const p = leggi(serie, salta).finally(() => { inCorso.delete(serie) }); inCorso.set(serie, p); return p
  }
}

/** Legge tutte le sorgenti attive di una serie, poi aggiorna in una volta sola: così si accoda la copia migliore. */
export const creaAggiornamento = ({ db, libreria, sorgenti, coda, informazioni }: { db: DatabaseSync; libreria: Libreria; sorgenti: Map<Sito, Sorgente>; coda: Coda; informazioni?: ReturnType<typeof creaInformazioni> }) => async (serie: number, /** collegamenti da non leggere questa volta */ salta?: (l: Collegato) => boolean): Promise<{ nuovi: number[]; errori: ErroreSito[]; lette: number }> => {
  const pause = new Set(coda.stato().pause.map((p) => p.sito))
  const l = (db.prepare('SELECT sito, ref, aggiornatoIl FROM collegamento WHERE serie = ? ORDER BY ordine').all(serie) as Collegato[]).filter((x) => sorgenti.has(x.sito) && !pause.has(x.sito) && !salta?.(x))
  const esiti = await Promise.all(l.map(({ sito, ref }) => conPausa(coda, sito, async () => ({ sito, capitoli: await sorgenti.get(sito)!.capitoli(ref) }))))
  const buoni = esiti.flatMap((x) => fallito(x) ? [] : [x])
  const nuovi = buoni.length ? libreria.aggiorna(serie, buoni).nuovi : []
  await informazioni?.(serie, new Set(esiti.filter(fallito).map((x) => x.sito)))
  return { nuovi, errori: esiti.filter(fallito), lette: buoni.length }
}
