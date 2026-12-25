import { useEffect, useRef, useState } from 'react'
import type { Passo } from '../motore/ricerca.ts'
import { chiama, passi, testoErrore, type Trovata } from './api.ts'

export type StatoSito = Pick<Passo, 'stato' | 'messaggio'>
/** `siti` è vuoto quando si legge un indirizzo: lì non si cerca da nessuna parte. */
export type Ricerca = { trovate: Trovata[]; siti: Record<string, StatoSito> }
/** Cerca un titolo su tutti i siti, mostrando ogni risposta appena arriva, o riconosce un indirizzo. Una ricerca nuova ferma la vecchia. */
export function useRicerca() {
  const [r, setR] = useState<Ricerca | null>(null), [errore, setErrore] = useState(''), [cerca, setCerca] = useState(false), ferma = useRef<AbortController>(null)
  useEffect(() => () => ferma.current?.abort(), [])
  async function invia(q: string, siti: string[]) {
    ferma.current?.abort(); const c = ferma.current = new AbortController(), mia = () => !c.signal.aborted, indirizzo = /^https?:\/\//i.test(q)
    setCerca(true); setErrore(''); setR({ trovate: [], siti: indirizzo ? {} : Object.fromEntries(siti.map((k) => [k, { stato: 'cerco' }])) })
    try {
      if (indirizzo) { const t = await chiama<Trovata>('POST', '/api/riconosci', { indirizzo: q }); if (mia()) setR({ trovate: [t], siti: {} }) }
      else await passi<Passo<Trovata>>('/api/cerca?q=' + encodeURIComponent(q), c.signal, ({ sito, trovate = [], ...stato }) => { if (mia()) setR((x) => ({ trovate: [...x!.trovate, ...trovate], siti: { ...x!.siti, [sito]: stato } })) })
    } catch (x) {
      if (mia()) { setErrore(testoErrore(x)); setR((y) => y?.trovate.length ? y : null) }
    } finally { if (mia()) { setCerca(false); setR((y) => y && { ...y, siti: Object.fromEntries(Object.entries(y.siti).filter(([, s]) => s.stato !== 'cerco')) }) } } // a risposta interrotta nessuna rotella resta accesa
  }
  return { r, errore, cerca, invia }
}
