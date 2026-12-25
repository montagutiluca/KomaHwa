import { PREDEFINITI, type Azione, type Tasti } from './tasti.ts'

export type Preferenze = { largo: number; luce: number; /** pixel al secondo */ passo: number; avanza: 'basso' | 'lato' | 'nascosto' }
type Deposito = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export const STANDARD: Preferenze = { largo: 800, luce: 100, passo: 80, avanza: 'basso' }
export const LIMITI = { largo: [320, 1400], luce: [30, 100], passo: [20, 400] } as const
const NOME = 'kh_lettore', di = (serie: number | null) => serie === null ? NOME : `${NOME}_${serie}`

function grezzo(d: Deposito, k: string): Record<string, unknown> | null {
  try { const x = JSON.parse(d.getItem(k) ?? 'null'); return x && typeof x === 'object' ? x : null } catch { return null }
}
const scrivi = (d: Deposito, k: string, v: unknown) => { try { d.setItem(k, JSON.stringify(v)) } catch { /* spazio del browser pieno o vietato: vale fino alla chiusura */ } }

export function leggiPreferenze(d: Deposito, serie: number): Preferenze & { propria: boolean } {
  const sua = grezzo(d, di(serie)), x = sua ?? grezzo(d, NOME) ?? {}
  const n = (k: keyof typeof LIMITI) => { const v = x[k]; return typeof v === 'number' && Number.isFinite(v) ? Math.min(LIMITI[k][1], Math.max(LIMITI[k][0], v)) : STANDARD[k] }
  return { largo: n('largo'), luce: n('luce'), passo: n('passo'), avanza: (['basso', 'lato', 'nascosto'] as const).find((a) => a === x.avanza) ?? STANDARD.avanza, propria: sua !== null }
}
export const salvaPreferenze = (d: Deposito, serie: number | null, { largo, luce, passo, avanza }: Preferenze) => scrivi(d, di(serie), { largo, luce, passo, avanza })
export const togliPreferenze = (d: Deposito, serie: number) => { try { d.removeItem(di(serie)) } catch { /* come sopra */ } }

export function leggiTasti(d: Deposito): Tasti {
  const x = grezzo(d, 'kh_tasti') ?? {}, presi = Object.values(x)
  return Object.fromEntries(Object.entries(PREDEFINITI).map(([a, k]) => [a, typeof x[a] === 'string' ? x[a] : presi.includes(k) ? '' : k])) as Record<Azione, string>
}
export const salvaTasti = (d: Deposito, t: Tasti) => scrivi(d, 'kh_tasti', t)
