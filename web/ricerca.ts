import { useEffect, useRef, useState } from 'react'
import type { AltriNomi } from '../motore/altri-nomi.ts'
import { chiama, testoErrore, type Trovata } from './api.ts'

export type Ricerca = { trovate: Trovata[]; errori: { sito: string; messaggio: string }[]; altri?: AltriNomi }
/** Cerca un titolo o riconosce un indirizzo. Mostra subito i risultati, poi prova gli altri nomi della serie dove non è uscita. */
export function useRicerca() {
  const [r, setR] = useState<Ricerca | null>(null), [errore, setErrore] = useState(''), [cerca, setCerca] = useState(false), [ancora, setAncora] = useState(false), giro = useRef(0)
  useEffect(() => () => { giro.current++ }, [])
  async function invia(q: string) {
    const n = ++giro.current, mia = () => n === giro.current
    setCerca(true); setAncora(false); setErrore(''); setR(null)
    let prima: Ricerca
    try { prima = /^https?:\/\//i.test(q) ? { trovate: [await chiama<Trovata>('POST', '/api/riconosci', { indirizzo: q })], errori: [] } : await chiama<Ricerca>('GET', '/api/cerca?q=' + encodeURIComponent(q)) }
    catch (x) { if (mia()) { setErrore(testoErrore(x)); setCerca(false) } return }
    if (!mia()) return
    setR(prima); setCerca(false)
    if (!prima.altri) return
    setAncora(true)
    try { const { trovate } = await chiama<{ trovate: Trovata[] }>('POST', '/api/cerca/altri', prima.altri); if (mia() && trovate.length) setR({ ...prima, trovate: [...prima.trovate, ...trovate] }) } catch { /* restano i primi risultati */ } finally { if (mia()) setAncora(false) }
  }
  return { r, errore, cerca, ancora, invia }
}
