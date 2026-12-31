/** Le righe del grafico: poche, intere e tonde, da zero a poco sopra il massimo. */
export function tacche(massimo: number): number[] {
  const m = Math.max(1, massimo); let passo = 1
  for (let base = 1; ; base *= 10) { const p = [1, 2, 5].map((x) => x * base).find((x) => m / x <= 3); if (p) { passo = p; break } }
  return Array.from({ length: Math.ceil(m / passo) + 1 }, (_, i) => i * passo)
}
