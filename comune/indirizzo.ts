/** Solo https e solo i domini previsti; '*.x' vale per i sottodomini. */
export const ammesso = (u: URL, domini: string[]) => u.protocol === 'https:' && domini.some((d) => d.startsWith('*.') ? u.hostname.endsWith(d.slice(1)) : u.hostname === d)

/** Lo stesso indirizzo in https, se è di un dominio previsto: alcuni siti rimandano a http per sbaglio. */
export function cifrato(indirizzo: string, domini: string[]): string | undefined {
  if (!URL.canParse(indirizzo)) return
  const u = new URL(indirizzo)
  if (u.protocol !== 'http:' || u.port || u.username || u.password) return
  u.protocol = 'https:'
  return ammesso(u, domini) ? u.href : undefined
}
