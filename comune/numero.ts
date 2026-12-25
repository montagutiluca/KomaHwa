/** "139.00" -> "139", "139.50" -> "139.5", "0139" -> "139". Ciò che non è un numero resta com'è. */
export function numeroPulito(n: string | number): string {
  const s = String(n).trim()
  return /^\d+(\.\d+)?$/.test(s) ? s.replace(/^0+(?=\d)/, '').replace(/\.0+$|(\.\d*?[1-9])0+$/, '$1') : s
}

/** Testo per confronti e ricerche: senza accenti, maiuscole e doppi spazi. */
export const perRicerca = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
