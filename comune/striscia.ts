import type { Punto, Segmento } from './tipi.ts'

export type Misura = { l: number; h: number }
/** Un pezzo di pagina sullo schermo. `h`: altezza originale della pagina intera, `scala`: pixel sullo schermo per pixel originale. */
export type Riquadro = Segmento & { alto: number; altezza: number; h: number; scala: number }

export function disponi(segmenti: Segmento[], misure: Map<number, Misura>, larghezza: number): Riquadro[] {
  let alto = 0
  return segmenti.map((s) => { const m = misure.get(s.pagina)!, scala = larghezza / m.l, x = { ...s, alto, altezza: (s.a - s.da) * scala, h: m.h, scala }; alto = x.alto + x.altezza; return x })
}
export const fine = (r: Riquadro[]) => { const u = r.at(-1); return u ? u.alto + u.altezza : 0 }

export function puntoA(r: Riquadro[], y: number): Punto {
  const x = r.find((q) => y < q.alto + q.altezza) ?? r.at(-1)
  return x ? { pagina: x.pagina, frazione: Math.min(x.a, x.da + Math.max(0, y - x.alto) / x.scala) / x.h } : { pagina: 0, frazione: 0 }
}
/** Un punto dentro una parte tolta va al primo punto visibile dopo. */
export function altezzaDi(r: Riquadro[], p: Punto): number {
  for (const x of r) {
    if (x.pagina > p.pagina) return x.alto
    const y = p.frazione * x.h
    if (x.pagina === p.pagina && y < x.a) return x.alto + Math.max(0, y - x.da) * x.scala
  }
  return fine(r)
}
/** Quelli entro due schermi da ciò che si vede. */
export const visibili = (r: Riquadro[], y: number, schermo: number) => r.filter((x) => x.alto + x.altezza > y - 2 * schermo && x.alto < y + 3 * schermo)
