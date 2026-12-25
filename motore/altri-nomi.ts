import type { SerieTrovata, Sito } from '../comune/tipi.ts'
import { chiaveTitolo } from './libreria.ts'

const NOMI = 6, LATINO = /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]+$/u
const nomiDi = (t: SerieTrovata) => [t.titolo, ...t.titoliAlt]
export type AltriNomi = { nomi: string[]; siti: Sito[] }

/** Le serie che hanno, come titolo o fra gli alternativi, uno di questi nomi. */
export function conNome<T extends SerieTrovata>(trovate: T[], nomi: string[]): T[] {
  const k = new Set(nomi.map(chiaveTitolo).filter(Boolean)); return trovate.filter((t) => nomiDi(t).some((n) => k.has(chiaveTitolo(n))))
}
/** Gli altri nomi delle serie trovate con quello cercato: prima i titoli principali, poi quelli noti a più siti. */
export function nomiNoti(q: string, trovate: SerieTrovata[]): string[] {
  const voci = new Map<string, { nome: string; principale: boolean; fonti: Set<Sito> }>()
  for (const t of conNome(trovate, [q])) for (const [i, nome] of nomiDi(t).entries()) {
    const k = chiaveTitolo(nome); if (!k || k === chiaveTitolo(q) || !LATINO.test(nome)) continue
    const v = voci.get(k) ?? { nome: nome.trim(), principale: false, fonti: new Set() }; voci.set(k, v); v.principale ||= i === 0; v.fonti.add(t.sito)
  }
  return [...voci.values()].sort((a, b) => Number(b.principale) - Number(a.principale) || b.fonti.size - a.fonti.size).slice(0, NOMI).map((v) => v.nome)
}
/** Alcuni siti conoscono un nome solo: dove non è uscito nulla si provano gli altri. */
export function altriNomi(q: string, trovate: SerieTrovata[], siti: Sito[]): AltriNomi | undefined {
  const nomi = nomiNoti(q, trovate)
  const gia = new Set(conNome(trovate, [q, ...nomi]).map((t) => t.sito)), restano = siti.filter((s) => !gia.has(s))
  return nomi.length && restano.length ? { nomi, siti: restano } : undefined
}
/** Un nome alla volta, finché uno corrisponde. `cerca` dà null se il sito non risponde; un sito lento non trattiene gli altri oltre `entro`. */
export async function provaNomi(nomi: string[], cerca: (n: string) => Promise<SerieTrovata[] | null>, entro = 12_000): Promise<SerieTrovata[]> {
  let scaduto = false, t: NodeJS.Timeout | undefined
  const giro = async () => { for (const n of nomi) { if (scaduto) break; const x = await cerca(n); if (!x) break; const buone = conNome(x, nomi); if (buone.length) return buone } return [] }
  try { return await Promise.race([giro(), new Promise<SerieTrovata[]>((ok) => { t = setTimeout(() => { scaduto = true; ok([]) }, entro) })]) } finally { clearTimeout(t) }
}
