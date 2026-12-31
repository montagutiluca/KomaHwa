import type { Novita } from '../motore/uscite.ts'

export type RigaNovita = Pick<Novita, 'serie' | 'titolo' | 'copertina' | 'trovatoIl'> & { /** dal più vecchio */ capitoli: Novita[] }
const iniziale = (s: string) => s[0]!.toUpperCase() + s.slice(1)

export function perGiorno(n: Novita[], adesso = new Date()): { giorno: string; righe: RigaNovita[] }[] {
  const giorni = new Map<string, Map<number, RigaNovita>>(), chiave = (d: Date) => d.toLocaleDateString('sv'), oggi = chiave(adesso), ieri = chiave(new Date(adesso.getFullYear(), adesso.getMonth(), adesso.getDate() - 1))
  for (const x of [...n].sort((a, b) => b.trovatoIl - a.trovatoIl)) {
    const k = chiave(new Date(x.trovatoIl)), g = giorni.get(k) ?? new Map<number, RigaNovita>(); giorni.set(k, g)
    const r = g.get(x.serie) ?? { serie: x.serie, titolo: x.titolo, copertina: x.copertina, trovatoIl: x.trovatoIl, capitoli: [] }; g.set(x.serie, r); r.capitoli.push(x)
  }
  return [...giorni].map(([k, g]) => ({ giorno: k === oggi ? 'Oggi' : k === ieri ? 'Ieri' : iniziale(new Date(k + 'T12:00:00').toLocaleDateString('it', { weekday: 'long', day: 'numeric', month: 'long' })), righe: [...g.values()].map((r) => ({ ...r, capitoli: r.capitoli.sort((a, b) => Number.parseFloat(a.numero) - Number.parseFloat(b.numero)) })) }))
}
export const elencoNumeri = (n: string[]) => n.length === 1 ? `Capitolo ${n[0]}` : n.length > 4 ? `${n.length} capitoli, da ${n[0]} a ${n.at(-1)}` : `Capitoli ${n.slice(0, -1).join(', ')} e ${n.at(-1)}`
/** Un giorno (anno-mese-giorno) detto rispetto a oggi. */
export function quando(giorno: string, adesso = new Date()): string {
  const d = new Date(giorno + 'T12:00:00'), scarto = Math.round((d.getTime() - new Date(adesso.getFullYear(), adesso.getMonth(), adesso.getDate(), 12).getTime()) / 86_400_000)
  return scarto === 0 ? 'Oggi' : scarto === 1 ? 'Domani' : scarto === -1 ? 'Ieri' : iniziale(d.toLocaleDateString('it', { weekday: 'long', day: 'numeric', month: 'long' }))
}
