export type Tema = 'sistema' | 'chiaro' | 'scuro'
const scuro = matchMedia('(prefers-color-scheme: dark)')
export const temaScelto = () => (localStorage.getItem('kh_tema') ?? 'sistema') as Tema
export function applicaTema(t: Tema) {
  if (t === 'sistema') localStorage.removeItem('kh_tema'); else localStorage.setItem('kh_tema', t)
  document.documentElement.dataset.tema = t === 'sistema' ? scuro.matches ? 'scuro' : 'chiaro' : t
  dispatchEvent(new Event('kh:tema'))
}
scuro.addEventListener('change', () => { if (temaScelto() === 'sistema') applicaTema('sistema') })
