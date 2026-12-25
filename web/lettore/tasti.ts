export const AZIONI = {
  comandi: 'Mostra o nascondi i comandi', auto: 'Avvia o ferma lo scorrimento', veloce: 'Scorri più veloce', lento: 'Scorri più piano', prec: 'Capitolo precedente', succ: 'Capitolo successivo',
  capitoli: 'Elenco dei capitoli', opzioni: 'Impostazioni del lettore', intero: 'Schermo intero', largo: 'Pagina più larga', stretto: 'Pagina più stretta', ritaglia: 'Ritaglia',
}
export type Azione = keyof typeof AZIONI
export type Tasti = Record<Azione, string>
export const PREDEFINITI: Tasti = { comandi: 'm', auto: ' ', veloce: '.', lento: ',', prec: 'ArrowLeft', succ: 'ArrowRight', capitoli: 'c', opzioni: 'o', intero: 'f', largo: '+', stretto: '-', ritaglia: 'r' }

const normale = (k: string) => k.length === 1 ? k.toLowerCase() : k
// Servono al browser, a chi usa la tastiera per muoversi o allo scorrimento.
const RISERVATI = /^(Tab|Escape|Enter|Shift|Control|Alt|AltGraph|Meta|CapsLock|Dead|Process|Unidentified|ArrowUp|ArrowDown|PageUp|PageDown|Home|End|F\d+)$/

export function azioneDi(t: Tasti, e: { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean }): Azione | null {
  if (!e.key || e.ctrlKey || e.altKey || e.metaKey) return null
  const k = normale(e.key)
  return (Object.keys(t) as Azione[]).find((a) => t[a] === k) ?? null
}
/** null se il tasto non si può assegnare. Un tasto vale per una sola azione. */
export function cambiaTasto(t: Tasti, azione: Azione, key: string): Tasti | null {
  if (!key || RISERVATI.test(key)) return null
  const k = normale(key), x = { ...t }
  for (const a of Object.keys(x) as Azione[]) if (x[a] === k) x[a] = ''
  x[azione] = k; return x
}
const NOMI: Record<string, string> = { '': 'Nessuno', ' ': 'Spazio', ArrowLeft: 'Freccia sinistra', ArrowRight: 'Freccia destra', Backspace: 'Indietro', Delete: 'Canc', Insert: 'Ins' }
export const nomeTasto = (k: string) => NOMI[k] ?? (k.length === 1 ? k.toUpperCase() : k)
