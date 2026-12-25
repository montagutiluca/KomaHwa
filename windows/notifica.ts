import type { Novita } from '../motore/uscite.ts'

const numeri = (n: string[]) => n.length === 1 ? n[0]! : n.length === 2 ? `${n[0]} e ${n[1]}` : `dal ${n[0]} al ${n.at(-1)}`
/** Una sola notifica per controllo, qualunque sia il numero di capitoli. */
export function testoNotifica(n: Novita[]): { titolo: string; testo: string; vai: string } | null {
  const serie = [...Map.groupBy(n, (x) => x.serie).values()].map((c) => c.toSorted((a, b) => Number(a.numero) - Number(b.numero))), prima = serie[0]
  if (!prima) return null
  if (serie.length === 1) {
    const c = prima[0]!, pronto = prima.length === 1 && c.stato === 'archiviata'
    return { titolo: c.titolo, testo: `${prima.length === 1 ? 'Capitolo' : 'Capitoli'} ${numeri(prima.map((x) => x.numero))}`, vai: pronto ? `/leggi/${c.serie}/${c.capitolo}` : `/serie/${c.serie}` }
  }
  const mostra = serie.length > 4 ? serie.slice(0, 3) : serie
  return { titolo: `${n.length} nuovi capitoli`, testo: [...mostra.map((c) => `${c[0]!.titolo}: ${numeri(c.map((x) => x.numero))}`), ...(serie.length > mostra.length ? [`e altre ${serie.length - mostra.length} serie`] : [])].join('\n'), vai: '/novita' }
}
