import type { InfoSerie } from './tipi.ts'

/** Le informazioni di più fonti in una scheda sola: ogni voce viene dalla fonte più completa che ce l'ha. */
export function unisciInfo(voci: { nome: string; info: InfoSerie }[]): (InfoSerie & { da: string[] }) | null {
  const peso = (i: InfoSerie) => Object.keys(i).length * 100 + Math.min(i.tag?.length ?? 0, 99), da = new Set<string>(), r: Record<string, unknown> = {}
  for (const { nome, info } of voci.toSorted((a, b) => peso(b.info) - peso(a.info))) for (const [k, v] of Object.entries(info)) if (!(k in r)) { r[k] = v; da.add(nome) }
  return da.size ? { ...r as InfoSerie, da: [...da] } : null
}
