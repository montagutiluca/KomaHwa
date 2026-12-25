import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Ic } from '../base.tsx'
import { LIMITI, type Preferenze } from './preferenze.ts'
import { AZIONI, cambiaTasto, nomeTasto, PREDEFINITI, type Azione, type Tasti } from './tasti.ts'

export type CapLettore = { id: number; numero: string; titolo: string | null; copia: number | null; letto: boolean; attesa: boolean; scaricabile: boolean; punto?: { pagina: number; frazione: number } }

export function Lato({ titolo, chiudi, children }: { titolo: string; chiudi(): void; children: ReactNode }) {
  const x = useRef<HTMLButtonElement>(null)
  useEffect(() => { const prima = document.activeElement as HTMLElement | null; x.current?.focus(); return () => { if (prima?.isConnected) prima.focus({ preventScroll: true }) } }, [])
  return <aside className="lato" role="dialog" aria-label={titolo}><div className="fila testa-lato"><h2>{titolo}</h2><button ref={x} className="b solo spinge" aria-label="Chiudi" onClick={chiudi}><Ic n="chiudi" /></button></div>{children}</aside>
}

export function ElencoCapitoli({ capitoli, qui, apri, scarica }: { capitoli: CapLettore[]; qui: number; apri(id: number): void; scarica(id: number): void }) {
  const mio = useRef<HTMLButtonElement>(null)
  useEffect(() => { mio.current?.scrollIntoView({ block: 'center' }) }, []) // le graffe servono: in Chrome restituisce una promessa
  return <ul className="capitoli-l">{capitoli.toReversed().map((c) => <li key={c.id}>
    <button className="riga-c" ref={c.id === qui ? mio : undefined} aria-current={c.id === qui || undefined} disabled={c.copia === null} onClick={() => apri(c.id)}><b>Capitolo {c.numero}</b><span className="sec">{c.id === qui ? 'stai leggendo' : c.copia === null ? c.attesa ? 'in download' : 'non scaricato' : c.letto ? 'letto' : c.punto ? 'a metà' : 'da leggere'}</span></button>
    {c.copia === null && c.scaricabile && !c.attesa && <button className="b solo" aria-label={`Scarica il capitolo ${c.numero}`} onClick={() => scarica(c.id)}><Ic n="scarica" /></button>}</li>)}</ul>
}

export type VoceTaglio = { chiave: string; testo: string; ripristina(): void }
export function Opzioni({ tagli, p, cambia, schermo, tasti, cambiaTasti }: { tagli: VoceTaglio[]; p: Preferenze & { propria: boolean }; cambia(x: Partial<Preferenze & { propria: boolean }>): void; schermo: number; tasti: Tasti; cambiaTasti(t: Tasti): void }) {
  const [attende, setAttende] = useState<Azione | null>(null), [no, setNo] = useState(''), massimo = Math.min(LIMITI.largo[1], Math.floor(schermo / 20) * 20)
  useEffect(() => {
    if (!attende) return
    const f = (e: KeyboardEvent) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return
      e.preventDefault(); e.stopImmediatePropagation()
      if (e.key === 'Escape') { setAttende(null); return }
      const t = e.ctrlKey || e.altKey || e.metaKey ? null : cambiaTasto(tasti, attende, e.key)
      if (!t) { setNo('Questo tasto serve al browser, scegline un altro.'); return }
      setNo(''); cambiaTasti(t); setAttende(null)
    }
    addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true)
  }, [attende, tasti])
  return <>
    {massimo > 420 ? <label>Larghezza <span className="sec">{Math.min(p.largo, massimo)} px</span><input type="range" min={LIMITI.largo[0]} max={massimo} step={20} value={Math.min(p.largo, massimo)} onChange={(e) => cambia({ largo: +e.target.value })} /></label> : <p className="sec" style={{ marginTop: 14 }}>Le pagine occupano già tutta la larghezza dello schermo.</p>}
    <label>Luminosità <span className="sec">{p.luce}%</span><input type="range" min={LIMITI.luce[0]} max={LIMITI.luce[1]} value={p.luce} onChange={(e) => cambia({ luce: +e.target.value })} /></label>
    <label>Velocità dello scorrimento <span className="sec">{Math.round(p.passo / 20)}</span><input type="range" min={LIMITI.passo[0]} max={LIMITI.passo[1]} step={20} value={p.passo} onChange={(e) => cambia({ passo: +e.target.value })} /></label>
    <fieldset><legend>Avanzamento</legend><div className="segmenti">{([['basso', 'In basso'], ['lato', 'A lato'], ['nascosto', 'Nascosto']] as const).map(([k, t]) => <button key={k} className="b" aria-pressed={p.avanza === k} onClick={() => cambia({ avanza: k })}>{t}</button>)}</div></fieldset>
    <label className="fila spunta"><input type="checkbox" checked={p.propria} onChange={(e) => cambia({ propria: e.target.checked })} /><span>Solo per questa serie</span></label>
    <h2 className="capo">Tagli del capitolo</h2>
    {tagli.length ? <ul className="tasti">{tagli.map((t) => <li key={t.chiave}><span>{t.testo}</span><button className="b bordo" aria-label={`Ripristina: ${t.testo}`} onClick={t.ripristina}>Ripristina</button></li>)}</ul> : <p className="sec">Nessuna parte nascosta. Usa le forbici in basso per toglierne una.</p>}
    <div className="tastiera"><h2 className="capo">Tasti</h2><p className="sec">Scegli un'azione, poi premi il tasto da usare. Esc annulla.</p><p className="sec" role="status" style={{ color: 'var(--avviso)' }}>{no}</p>
    <ul className="tasti">{(Object.keys(AZIONI) as Azione[]).map((a) => <li key={a}><span>{AZIONI[a]}</span><button className="b bordo" aria-pressed={attende === a} aria-label={`${AZIONI[a]}: ${nomeTasto(tasti[a])}. Cambia tasto`} onClick={() => { setNo(''); setAttende(attende === a ? null : a) }}>{attende === a ? 'Premi un tasto' : nomeTasto(tasti[a])}</button></li>)}</ul>
    <button className="b" style={{ marginTop: 10 }} onClick={() => { setAttende(null); cambiaTasti(PREDEFINITI) }}><Ic n="riprova" />Tasti di partenza</button></div>
  </>
}
