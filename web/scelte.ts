import type { RigaAnteprima } from '../motore/importa.ts'
import type { SerieTrovata } from '../comune/tipi.ts'

export type Trovata = SerieTrovata & { serie?: number; simile?: { id: number; titolo: string } }

/** Una voce proposta o scelta su un sito. Chi la toglie la vede ancora, spenta. `dubbia`: è uguale solo un titolo alternativo e nessuno ha ancora deciso. */
export type Scelta = { t: Trovata; si: boolean; dubbia?: boolean }
export type Riga = RigaAnteprima & { scelta: boolean; aParte: boolean; fonti: Record<string, Scelta>; candidate: Trovata[]; /** siti con più voci dello stesso nome */ piu: string[] }

export const controllare = (r: Riga) => r.problemi.length > 0 || !!r.gia && !r.gia.certa
export const attive = (r: Riga) => Object.values(r.fonti).filter((f) => f.si)
export const occupati = (r: Riga) => [...new Set([...(r.fonte ? [r.fonte.sito] : []), ...(r.gia?.siti ?? [])])]
export const incerti = (r: Riga) => r.piu.filter((k) => !r.fonti[k])
export const scegliere = (r: Riga) => r.titolo !== '' && (incerti(r).length > 0 || Object.values(r.fonti).some((f) => f.dubbia) || !attive(r).length && occupati(r).length < 2)
export const senzaFonte = (r: Riga) => !attive(r).length && !occupati(r).length

const spuntata = (r: Riga) => r.scelta && r.titolo !== ''
/** Quelle che si importano tutte insieme: non aspettano nessuna decisione. */
export const pronte = (righe: Riga[], finita: (r: Riga) => boolean) => righe.filter((r) => spuntata(r) && finita(r) && !scegliere(r) && !controllare(r) && !senzaFonte(r))
/** Quelle che aspettano una decisione: insieme si importano solo chiedendolo apposta. */
export const indecise = (righe: Riga[], finita: (r: Riga) => boolean, quali: 'scegliere' | 'controllare') => righe.filter((r) => spuntata(r) && finita(r) && (quali === 'scegliere' ? scegliere(r) : controllare(r)))
/** Se l'elenco si può chiudere, date le serie non ancora importate. Una senza spunta può essere solo rimandata: chiudendo si perdono le sue scelte. */
export const chiusura = (restano: Riga[]): 'no' | 'a richiesta' | 'da sola' => restano.some(spuntata) ? 'no' : restano.some((r) => r.titolo !== '') ? 'a richiesta' : 'da sola'
