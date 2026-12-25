import { ErroreSorgente } from '../comune/errore.ts'
import { numeroPulito, perRicerca } from '../comune/numero.ts'
import type { SerieTrovata } from '../comune/tipi.ts'

// Attrezzi comuni alle piattaforme ufficiali: Tapas, Webtoon e Tappytoon.
const EPISODIO = /^(?:ep(?:isode|\.)?|ch(?:apter|\.)?)\s*(\d+(?:\.\d+)?)(?![\d.]*\d)/i
/** Il numero scritto nel titolo, se tutto l'elenco è in ordine: è quello usato dagli altri siti. Con più stagioni i numeri si ripetono e vale `posizioni`. */
export function numeraEpisodi(titoli: string[], posizioni: number[] = titoli.map((_, i) => i + 1)): string[] {
  const letti = titoli.map((t) => EPISODIO.exec(t.trim())?.[1]), numeri = letti.flatMap((n) => n === undefined ? [] : [Number(n)])
  if (numeri.length <= titoli.length / 2 || numeri.some((n, i) => i > 0 && n <= numeri[i - 1]!)) return posizioni.map(String)
  // Gli speciali dopo la fine ripartono da 1: continuano la serie, come fanno gli altri siti.
  const ultimo = letti.findLastIndex((n) => n !== undefined), coda = titoli.slice(ultimo + 1).map((t) => /\d+/.exec(t)?.[0])
  if (coda.length && coda.every((n, i) => Number(n) === i + 1)) coda.forEach((_, i) => { letti[ultimo + 1 + i] = String(Math.floor(numeri.at(-1)!) + i + 1) })
  // Prologhi e avvisi prendono un posto fra i vicini.
  const usati = new Set(numeri.map(String)); let prima = 0
  return letti.map((n) => {
    if (n !== undefined) { prima = Math.floor(Number(n)); return numeroPulito(n) }
    let x = String(prima); for (let i = 1; usati.has(x); i++) x = `${prima}.${i % 10 ? i : i + 1}`
    usati.add(x); return x
  })
}

const GIORNO = 86_400_000, PROVE = 4, parole = (t: string) => perRicerca(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
/** Alcuni indirizzi perdono l'articolo del titolo, altri no: nel confronto non conta. */
const senzaArticoli = (p: string[]) => { const r = p.filter((x) => !['a', 'an', 'the'].includes(x)); return r.length ? r : p }
/** Ricerca per i siti che la vietano ai programmi ma pubblicano la mappa delle serie: si aprono solo le poche che somigliano. */
export function creaMappa({ leggi, slug, serie, ora }: { leggi(): Promise<string>; /** con un gruppo: il riferimento */ slug: RegExp; serie(ref: string): Promise<SerieTrovata>; ora(): number }) {
  let mappa: { il: number; voci: { ref: string; parole: Set<string>; unita: string; nuda: string }[] } | undefined
  return async (testo: string): Promise<SerieTrovata[]> => {
    const tutte = parole(testo), unita = tutte.join(''), q = senzaArticoli(tutte), nuda = q.join(''); if (!unita) return []
    if (!mappa || ora() - mappa.il > GIORNO) {
      const voci = [...new Set([...(await leggi()).matchAll(slug)].map((m) => m[1]!))].map((ref) => { const p = parole(ref); return { ref, parole: new Set(p), unita: p.join(''), nuda: senzaArticoli(p).join('') } })
      if (!voci.length) throw new ErroreSorgente('formato', 'La mappa del sito non ha il formato previsto')
      mappa = { il: ora(), voci }
    }
    const uguale = (v: { unita: string; nuda: string }) => v.unita === unita ? 2 : v.nuda === nuda ? 1 : 0
    const simili = mappa.voci.filter((v) => uguale(v) || q.every((p) => v.parole.has(p))).sort((a, b) => uguale(b) - uguale(a) || a.unita.length - b.unita.length).slice(0, PROVE), trovate: SerieTrovata[] = []
    for (const v of simili) try { trovate.push(await serie(v.ref)) } catch (e) { if (!(e instanceof ErroreSorgente) || e.motivo !== 'formato') throw e } // tolta dal sito dopo la mappa
    return trovate
  }
}
export const soloAMano = (nome: string) => new ErroreSorgente('formato', `I capitoli di ${nome} si salvano a mano: apri il capitolo sul sito`)
