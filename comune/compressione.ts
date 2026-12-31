/** Oltre questa altezza una pagina si divide: Chrome non apre AVIF sopra i 32.768 px e quelle così alte occupano troppa memoria. */
export const ALTEZZA_MASSIMA = 16_383
const PIXEL = 17e6, SPOSTA = 1500, BIT = 0.6
/** Sotto questa differenza non vale la pena di ricomprimere. */
export const CONVIENE = 0.9

/** In quante parti dividere una pagina e quanto è alta ognuna. `rango`: quanto varia la riga `y`; si taglia dove varia meno. */
export function altezzeParti(l: number, h: number, rango: (y: number) => number): number[] {
  if (h <= ALTEZZA_MASSIMA) return [h]
  const n = Math.ceil(h / Math.min(16_000, 16e6 / l)), ideale = h / n, attorno = Math.min(SPOSTA, Math.floor((Math.min(ALTEZZA_MASSIMA, PIXEL / l) - ideale) / 2)), tagli = [0]
  for (let i = 1; i < n; i++) {
    const c = Math.round(ideale * i); let y = c, m = rango(c)
    for (let d = 1; d <= attorno && m > 0; d++) for (const z of [c - d, c + d]) { const r = rango(z); if (r < m) { m = r; y = z } }
    tagli.push(y)
  }
  return [...tagli.slice(1), h].map((y, i) => y - tagli[i]!)
}
/** Byte che si liberano convertendo la pagina in AVIF: sulle pagine vere il risultato sta intorno a 0,6 bit per pixel. */
export const risparmio = (l: number, h: number, byte: number) => { const dopo = Math.round(l * h * BIT / 8); return dopo < byte * CONVIENE ? byte - dopo : 0 }
