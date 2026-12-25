import type { TaglioSalvato } from '../../comune/tipi.ts'

/** La fascia scelta, misurata dall'inizio del capitolo. */
export type Banda = { a: number; z: number }
const fra = (v: number, da: number, a: number) => Math.min(a, Math.max(da, v))
export const bordo = (f: Banda, quale: 'a' | 'z', v: number, tot: number, minimo: number): Banda => quale === 'a' ? { a: fra(v, 0, f.z - minimo), z: f.z } : { a: f.a, z: fra(v, f.a + minimo, tot) }
export const sposta = (f: Banda, d: number, tot: number): Banda => { const x = fra(d, -f.a, tot - f.z); return { a: f.a + x, z: f.z + x } }
export const tocco = (f: Banda, v: number, tot: number, minimo: number) => bordo(f, Math.abs(v - f.a) < Math.abs(v - f.z) ? 'a' : 'z', v, tot, minimo)

/** Una parte sola per pagina: comprende i pezzi già nascosti in mezzo alla fascia. */
export function daEliminare(tagli: TaglioSalvato[], altezze: number[]): (TaglioSalvato & { intera: boolean })[] {
  const m = new Map<number, TaglioSalvato>()
  for (const t of tagli) { const u = m.get(t.pagina); m.set(t.pagina, u ? { ...u, da: Math.min(u.da, t.da), a: Math.max(u.a, t.a) } : t) }
  return [...m.values()].map((t) => ({ ...t, intera: t.da === 0 && t.a === altezze[t.pagina] }))
}
