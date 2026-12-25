import { useEffect, useRef, useState, type KeyboardEvent as Tastiera, type PointerEvent as Puntatore } from 'react'
import { Finestra, Ic } from '../base.tsx'
import { bordo, sposta, tocco, type Banda } from './banda.ts'

export type Modo = 'nascondi' | 'elimina'
type Presa = { tipo: 'a' | 'z'; /** distanza fra il dito e il bordo */ d: number } | { tipo: 'tutto'; v: number; f: Banda } | { tipo: 'nuova'; v: number; mossa: boolean }

/** La fascia sopra le pagine. Le misure sono in pixel dello schermo dall'inizio del capitolo; `punto`: quanti ne occupa un pixel del file. */
export function Fascia({ f, tot, punto, pixel, cambia, conferma }: { f: Banda; tot: number; punto: number; pixel: number; cambia(f: Banda): void; conferma(): void }) {
  const campo = useRef<HTMLDivElement>(null), presa = useRef<Presa | null>(null), y = useRef(0), toccato = useRef(false), S = useRef({ f, tot, cambia }), minimo = Math.max(2, 4 * punto)
  S.current = { f, tot, cambia }
  useEffect(() => { campo.current!.querySelector<HTMLElement>('.man')!.focus({ preventScroll: true }) }, [])
  const dove = () => Math.min(S.current.tot, Math.max(0, y.current - campo.current!.getBoundingClientRect().top))
  function muovi() {
    const q = presa.current, { f, tot, cambia } = S.current, v = dove(); if (!q) return
    if (q.tipo === 'tutto') cambia(sposta(q.f, v - q.v, tot))
    else if (q.tipo === 'nuova') { if (q.mossa ||= Math.abs(v - q.v) > 5) cambia({ a: Math.min(tot - minimo, v, q.v), z: Math.max(v, q.v, Math.min(v, q.v) + minimo) }) }
    else cambia(bordo(f, q.tipo, v - q.d, tot, minimo))
  }
  // Vicino ai bordi dello schermo le pagine scorrono da sole, così una fascia può superare lo schermo.
  // Gira solo mentre si trascina: un ciclo sempre acceso rallenta di secondi la compressione delle immagini.
  const [trascina, setTrascina] = useState(false)
  useEffect(() => {
    if (!trascina) return
    let n = 0
    const passo = () => {
      n = requestAnimationFrame(passo); const q = presa.current; if (!q || (q.tipo === 'nuova' && !q.mossa)) return
      const giu = document.querySelector('.pan-taglio')?.getBoundingClientRect().top ?? innerHeight, d = y.current < 90 ? y.current - 90 : y.current > giu - 50 ? y.current - giu + 50 : 0
      if (d) { scrollBy({ top: Math.max(-18, Math.min(18, d / 3)), behavior: 'instant' }); muovi() }
    }
    n = requestAnimationFrame(passo); return () => cancelAnimationFrame(n)
  }, [trascina])
  function prendi(e: Puntatore) {
    if (e.button !== 0) return
    y.current = e.clientY; const t = e.target as HTMLElement, m = t.closest<HTMLElement>('.man'), v = dove()
    if (m) { const q = m.dataset.b as 'a' | 'z'; presa.current = { tipo: q, d: v - f[q] }; m.focus({ preventScroll: true }) }
    else if (e.pointerType !== 'mouse') return // col dito fuori dai bordi si scorre
    else presa.current = t.closest('.fascia') ? { tipo: 'tutto', v, f } : { tipo: 'nuova', v, mossa: false }
    setTrascina(true); campo.current!.setPointerCapture(e.pointerId); e.preventDefault()
  }
  const lascia = () => { const q = presa.current; presa.current = null; setTrascina(false); return q }
  const tasto = (e: Tastiera) => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); conferma(); return }
    const q = (e.target as HTMLElement).dataset.b as 'a' | 'z' | undefined, d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (!q || !d) return
    e.preventDefault(); cambia(bordo(f, q, f[q] + d * punto * (e.shiftKey ? 10 : 1), tot, minimo)); (e.target as HTMLElement).scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }
  const man = (q: 'a' | 'z') => <div className={`man ${q}`} data-b={q} role="slider" tabIndex={0} aria-orientation="vertical" aria-label={q === 'a' ? 'Bordo superiore' : 'Bordo inferiore'} aria-valuemin={0} aria-valuemax={Math.round(tot / punto)} aria-valuenow={Math.round(f[q] / punto)} aria-valuetext={`${Math.round(f[q] / punto)} pixel dall’inizio del capitolo`}><span><Ic n="presa" /></span></div>
  return <div className="taglia" ref={campo} onClick={(e) => e.stopPropagation()} onPointerDown={prendi} onPointerMove={(e) => { y.current = e.clientY; if (presa.current) muovi() }}
    onPointerUp={(e) => { y.current = e.clientY; const q = lascia(); if (!q || (q.tipo === 'nuova' && !q.mossa)) toccato.current = true }} onPointerCancel={lascia} onLostPointerCapture={lascia}
    onClickCapture={(e) => { const t = toccato.current; toccato.current = false; if (t && !(e.target as HTMLElement).closest('.fascia')) { y.current = e.clientY; cambia(tocco(f, dove(), tot, minimo)) } }} onKeyDown={tasto}>
    <div className="fascia" style={{ top: f.a, height: f.z - f.a }}>{man('a')}<span className="misura" role="status">{pixel.toLocaleString('it')} px</span>{man('z')}</div></div>
}

export function PannelloTaglio({ modo, setModo, pagina, attesa, vuota, annulla, conferma, immagine }: { modo: Modo; setModo(m: Modo): void; pagina: number; attesa: string | null; vuota: boolean; annulla(): void; conferma(): void; immagine(): void }) {
  const [chiede, setChiede] = useState(false), si = useRef(() => {})
  si.current = () => modo === 'elimina' ? setChiede(true) : conferma()
  useEffect(() => { const f = () => si.current(); addEventListener('kh:conferma-taglio', f); return () => removeEventListener('kh:conferma-taglio', f) }, [])
  return <footer className="giu pan-taglio" aria-label="Ritaglio"><div>
    <fieldset className="modo" disabled={!!attesa}><legend className="sr">Cosa fare della parte scelta</legend>
      {([['nascondi', 'Nascondi', 'Il file non cambia'], ['elimina', 'Elimina dal file', 'Originale nel Cestino']] as const).map(([k, t, s]) => <label key={k}><input type="radio" name="modo-taglio" checked={modo === k} onChange={() => setModo(k)} /><span>{t}<small>{s}</small></span></label>)}</fieldset>
    <button className="b tutta" disabled={!!attesa} onClick={immagine} ><Ic n="occhio" /><span>Nascondi l’immagine in tutta la serie<small>Pagina {pagina + 1}, quella al centro della fascia</small></span></button>
    <button className="b bordo spinge" disabled={!!attesa} onClick={annulla}>Annulla</button><button className={`b ${modo === 'elimina' ? 'rosso' : 'pieno'}`} disabled={!!attesa || vuota} onClick={() => si.current()}><Ic n={modo === 'elimina' ? 'cestino' : 'forbici'} />{modo === 'elimina' ? 'Elimina…' : 'Conferma'}</button>
    {attesa && <p className="sec" role="status" style={{ flexBasis: '100%' }}>{attesa}</p>}</div>
    {chiede && <Finestra titolo="Eliminare la parte selezionata dal file?" className="conferma" chiudi={() => setChiede(false)}><p>Le parti selezionate vengono eliminate dai file. L’originale va nel Cestino: se lo svuoti non potrai recuperarlo.</p><div className="piede"><button className="b bordo" data-fuoco onClick={() => setChiede(false)}>Annulla</button><button className="b rosso" onClick={() => { setChiede(false); conferma() }}><Ic n="cestino" />Elimina dal file</button></div></Finestra>}
  </footer>
}
export const chiediConferma = () => dispatchEvent(new Event('kh:conferma-taglio'))
