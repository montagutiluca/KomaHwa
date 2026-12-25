import type { Sito } from './tipi.ts'

/** Come si sceglie quando la persona non indica un sito. `comoda`: nell'app si chiama "Migliore quality of life". */
export type Automatica = 'comoda' | 'qualita'
export const AUTOMATICHE = ['comoda', 'qualita'] as const
export type VoceFonte = { sito: Sito; /** capitoli gratuiti nelle lingue seguite */ liberi: number; mano: boolean; /** non è più fra le fonti dell'app */ tolta?: boolean; voto: { punteggio: number; incompleta: boolean } | null }

// Chi ha almeno il 90% dei capitoli della più fornita conta come alla pari: per pochi capitoli in meno vale la qualità.
const QUASI_TUTTI = 0.9

/** Dalla preferita all'ultima. Le voci arrivano nell'ordine dei collegamenti, che decide a parità. Usata dal motore per scaricare e dalla scheda per mostrare la stessa scelta. */
export function ordinaFonti<T extends VoceFonte>(voci: T[], fonte: Sito | null, automatica: Automatica): T[] {
  if (fonte !== null) return voci.toSorted((a, b) => Number(b.sito === fonte) - Number(a.sito === fonte))
  const voto = (v: T) => !v.voto ? -1 : v.voto.incompleta ? v.voto.punteggio - 1000 : v.voto.punteggio, livello = (v: T) => v.tolta || !v.liberi ? 0 : v.mano ? 1 : 2
  if (automatica === 'qualita') return voci.toSorted((a, b) => Number(!!a.tolta) - Number(!!b.tolta) || voto(b) - voto(a))
  const massimo = (l: number) => Math.max(...voci.filter((v) => livello(v) === l).map((v) => v.liberi)), tanti = (v: T) => v.liberi >= QUASI_TUTTI * massimo(livello(v))
  return voci.toSorted((a, b) => livello(b) - livello(a) || Number(tanti(b)) - Number(tanti(a)) || (tanti(a) ? 0 : b.liberi - a.liberi) || voto(b) - voto(a))
}
