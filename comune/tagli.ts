import type { Riquadro } from './striscia.ts'
import type { Segmento, TaglioSalvato } from './tipi.ts'

type Parte = { da: number; a: number }
/** In ordine, senza sovrapposizioni. */
export function unisci<T extends TaglioSalvato>(t: T[]): TaglioSalvato[] {
  const r: TaglioSalvato[] = []
  for (const { pagina, da, a } of [...t].sort((x, y) => x.pagina - y.pagina || x.da - y.da)) {
    const u = r.at(-1)
    if (u && u.pagina === pagina && da <= u.a) u.a = Math.max(u.a, a); else r.push({ pagina, da, a })
  }
  return r
}
/** Le parti che restano visibili. */
export function segmenti(pagine: { altezza: number; nascosta?: boolean }[], tagli: TaglioSalvato[]): Segmento[] {
  const uniti = unisci(tagli)
  return pagine.flatMap(({ altezza, nascosta }, pagina) => {
    if (nascosta) return []
    const r: Segmento[] = []; let da = 0
    for (const t of uniti) if (t.pagina === pagina) { if (t.da > da) r.push({ pagina, da, a: Math.min(t.da, altezza) }); da = Math.max(da, t.a) }
    if (da < altezza) r.push({ pagina, da, a: altezza })
    return r
  })
}
/** Dalla fascia scelta sullo schermo ai pixel originali, pagina per pagina. */
export const fascia = (r: Riquadro[], y1: number, y2: number): TaglioSalvato[] => r.flatMap((x) => {
  const da = Math.round(x.da + Math.max(0, y1 - x.alto) / x.scala), a = Math.round(Math.min(x.a, x.da + (y2 - x.alto) / x.scala))
  return a > da ? [{ pagina: x.pagina, da, a }] : []
})
/** Dove finisce un'altezza della pagina dopo aver tolto delle parti dal file. */
export const dopoEliminazione = (y: number, tolti: Parte[]) => y - tolti.reduce((n, t) => n + Math.max(0, Math.min(y, t.a) - t.da), 0)
export const spostaTagli = <T extends Parte>(tagli: T[], tolti: Parte[]): T[] => tagli.map((t) => ({ ...t, da: dopoEliminazione(t.da, tolti), a: dopoEliminazione(t.a, tolti) })).filter((t) => t.a > t.da)
