import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Ic } from '../base.tsx'
import { creaSveglia } from './sveglia.ts'

const POSTO = 'kh_barra'
type Posto = { x: number; y: number } // 0..1 dello spazio libero: resta dentro lo schermo a ogni misura
const dentro = (n: number) => Math.min(1, Math.max(0, n))
function posto(): Posto { try { const p = JSON.parse(localStorage.getItem(POSTO) ?? ''); if (Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: dentro(p.x), y: dentro(p.y) } } catch { /* mai spostata */ } return { x: 1, y: 1 } }

/** Fa scorrere la pagina; chi legge può comunque scorrere a mano nello stesso momento. */
export function useScorrimento(va: boolean, passo: number, arrivato: () => boolean, ferma: () => void) {
  const v = useRef(passo); v.current = passo
  useEffect(() => {
    if (!va) return
    let prima = performance.now(), y = scrollY, tenuto = false, giro = 0
    const tieni = () => { tenuto = true }, lascia = () => { tenuto = false }
    const passoDopo = (t: number) => {
      const dt = Math.min(100, t - prima); prima = t
      if (!tenuto) {
        if (Math.abs(scrollY - y) > 2) y = scrollY
        const fondo = document.documentElement.scrollHeight - innerHeight
        y = Math.min(fondo, y + dt / 1000 * v.current); scrollTo({ top: y, behavior: 'instant' })
        if (y >= fondo && arrivato()) return ferma()
      }
      giro = requestAnimationFrame(passoDopo)
    }
    giro = requestAnimationFrame(passoDopo)
    addEventListener('touchstart', tieni, { passive: true }); addEventListener('touchend', lascia); addEventListener('touchcancel', lascia)
    return () => { cancelAnimationFrame(giro); removeEventListener('touchstart', tieni); removeEventListener('touchend', lascia); removeEventListener('touchcancel', lascia) }
  }, [va])
}

const MOSSE = ['scroll', 'pointerdown', 'keydown'] as const
/** Tiene acceso lo schermo mentre si legge. */
export function useSchermoAcceso() {
  useEffect(() => {
    if (!navigator.wakeLock) return // serve HTTPS
    const s = creaSveglia({ ora: Date.now, chiedi: () => navigator.wakeLock.request('screen') }), visibile = () => { if (document.visibilityState === 'visible') s.mossa(); else s.persa() }
    s.mossa(); const t = setInterval(s.guarda, 30_000)
    for (const m of MOSSE) addEventListener(m, s.mossa, { passive: true })
    document.addEventListener('visibilitychange', visibile)
    return () => { s.chiudi(); clearInterval(t); for (const m of MOSSE) removeEventListener(m, s.mossa); document.removeEventListener('visibilitychange', visibile) }
  }, [])
}

export function BarraAuto({ va, passo, cambia, scegli, chiudi }: { va: boolean; passo: number; cambia(va: boolean): void; scegli(passo: number): void; chiudi(): void }) {
  const [p, setP] = useState(posto), [ridotta, setRidotta] = useState(false), barra = useRef<HTMLDivElement>(null), presa = useRef<{ x: number; y: number; da: Posto } | null>(null)
  const metti = (n: Posto) => { const q = { x: dentro(n.x), y: dentro(n.y) }; setP(q); try { localStorage.setItem(POSTO, JSON.stringify(q)) } catch { /* vale fino alla chiusura */ } }
  const muovi = (e: PointerEvent) => {
    const g = presa.current, b = barra.current; if (!g || !b) return
    const c = b.parentElement!, lx = c.clientWidth - b.offsetWidth, ly = c.clientHeight - b.offsetHeight
    metti({ x: lx > 0 ? g.da.x + (e.clientX - g.x) / lx : 0, y: ly > 0 ? g.da.y + (e.clientY - g.y) / ly : 0 })
  }
  const frecce = (e: KeyboardEvent) => { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); metti({ x: p.x + d[0] * 0.05, y: p.y + d[1] * 0.05 }) } }
  const livello = Math.round(passo / 20)
  return <div className="campo-auto"><div className="auto" ref={barra} role="group" aria-label="Scorrimento automatico" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, transform: `translate(${-p.x * 100}%, ${-p.y * 100}%)` }}>
    <button className="b solo presa" aria-label="Sposta la barra: trascina o usa le frecce" onKeyDown={frecce} onPointerDown={(e) => { presa.current = { x: e.clientX, y: e.clientY, da: p }; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={muovi} onPointerUp={() => { presa.current = null }} onPointerCancel={() => { presa.current = null }}><Ic n="presa" /></button>
    <button className="b solo mite" aria-label={va ? 'Ferma lo scorrimento' : 'Avvia lo scorrimento'} onClick={() => cambia(!va)}><Ic n={va ? 'pausa' : 'leggi'} /></button>
    {!ridotta && <><button className="b solo" aria-label="Più piano" disabled={livello <= 1} onClick={() => scegli(passo - 20)}><Ic n="meno" /></button><span className="velocita" role="status"><span className="sr">Velocità </span>{livello}</span><button className="b solo" aria-label="Più veloce" disabled={livello >= 20} onClick={() => scegli(passo + 20)}><Ic n="piu" /></button></>}
    <button className="b solo" aria-expanded={!ridotta} aria-label={ridotta ? 'Allarga la barra' : 'Riduci la barra'} onClick={() => setRidotta(!ridotta)}><Ic n={ridotta ? 'avanti' : 'indietro'} /></button>
    {!ridotta && <button className="b solo" aria-label="Chiudi lo scorrimento automatico" onClick={chiudi}><Ic n="chiudi" /></button>}
  </div></div>
}
