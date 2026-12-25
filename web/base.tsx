import { Component, createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react'
import type { Lingua } from '../comune/tipi.ts'
import { TRATTI } from './tratti.ts'
import { testoErrore } from './api.ts'
import { app } from './app.ts'
import { indirizzoCopertina } from './testi.ts'

export type Icona = keyof typeof TRATTI
export const Ic = ({ n }: { n: Icona }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: TRATTI[n] }} />
export const Marchio = ({ className }: { className?: string }) => <svg className={className} viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="112" fill="var(--logo-fondo)" /><path fill="var(--logo-segno)" d="M88 84h336v40H276v42h-40v-42H88zM160 182h88v88h-88zM264 182h88v88h-88zM160 286h88v88h-88zM264 286h88v88h-88zM88 182h40v220h256V182h40v260H88z" /></svg>

// ---- Navigazione
const cambia = 'kh:vai'
export function vai(a: string, sostituisci = false) { history[sostituisci ? 'replaceState' : 'pushState'](null, '', a); dispatchEvent(new Event(cambia)) }
/** La libreria com'era quando l'hai lasciata, con filtri e ricerca. */
export const ricordaLibreria = (filtri: string) => { try { sessionStorage.setItem('kh:libreria', filtri) } catch { /* memoria negata: si torna alla libreria senza filtri */ } }
export const indirizzoLibreria = () => { try { return '/' + (sessionStorage.getItem('kh:libreria') ?? '') } catch { return '/' } }
export function useIndirizzo(): URL {
  const h = useSyncExternalStore((f) => { addEventListener('popstate', f); addEventListener(cambia, f); return () => { removeEventListener('popstate', f); removeEventListener(cambia, f) } }, () => location.href)
  return new URL(h)
}
/** `sostituisci`: la schermata che si lascia non resta nella cronologia. */
export function A({ href, onClick, sostituisci, ...p }: ComponentProps<'a'> & { href: string; sostituisci?: boolean }) {
  return <a href={href} {...p} onClick={(e) => { onClick?.(e); if (!e.defaultPrevented && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); vai(href, sostituisci); scrollTo(0, 0) } }} />
}

/** Un errore imprevisto non lascia la pagina bianca. */
export class Riparo extends Component<{ children: ReactNode }, { rotto: boolean }> {
  state = { rotto: false }
  static getDerivedStateFromError() { return { rotto: true } }
  render() { return this.state.rotto ? <main className="vuoto" style={{ paddingTop: '30dvh' }}><h1>Qualcosa si è inceppato</h1><p>Libreria, capitoli e punto di lettura sono al sicuro. Ricarica la pagina per continuare.</p><div className="fila" style={{ justifyContent: 'center' }}><button className="b pieno" onClick={() => location.reload()}><Ic n="riprova" />Ricarica</button><a className="b bordo" href="/">Vai alla libreria</a></div></main> : this.props.children }
}

// ---- Messaggi, con annullamento
type Messaggio = { n: number; testo: string; errore?: boolean; annulla?: () => void }
const Avvisi = createContext<(testo: string, o?: { errore?: boolean; annulla?: () => void }) => void>(() => {})
export const useAvviso = () => useContext(Avvisi)
export function ConAvvisi({ children }: { children: ReactNode }) {
  const [m, setM] = useState<Messaggio | null>(null), n = useRef(0)
  useEffect(() => {
    if (!m) return
    const t = setTimeout(() => setM(null), m.errore ? 10_000 : 7000)
    const z = (e: KeyboardEvent) => { if (e.ctrlKey && e.key === 'z' && m.annulla && !(e.target as HTMLElement).matches('input, textarea')) { e.preventDefault(); m.annulla(); setM(null) } }
    addEventListener('keydown', z); return () => { clearTimeout(t); removeEventListener('keydown', z) }
  }, [m])
  const [avvisa] = useState(() => (testo: string, o: { errore?: boolean; annulla?: () => void } = {}) => setM({ n: ++n.current, testo, ...o }))
  return <Avvisi value={avvisa}>{children}<div role="status" aria-live="polite">{m && <div className="messaggio" key={m.n}><span>{m.testo}</span>{m.annulla ? <button className="b" onClick={() => { m.annulla!(); setM(null) }}>Annulla</button> : <button className="b solo" aria-label="Chiudi il messaggio" onClick={() => setM(null)}><Ic n="chiudi" /></button>}</div>}</div></Avvisi>
}
/** Esegue un'azione, tenendo conto dell'attesa e mostrando l'errore. */
export function useAzione() {
  const avviso = useAvviso(), [attesa, setAttesa] = useState(false), vivo = useRef(true)
  useEffect(() => { vivo.current = true; return () => { vivo.current = false } }, [])
  return { attesa, async fai(f: () => Promise<unknown>): Promise<boolean> { setAttesa(true); try { await f(); return true } catch (e) { avviso(testoErrore(e).replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, ''), { errore: true }); return false } finally { if (vivo.current) setAttesa(false) } } }
}

/** Un sito da salvare a mano: nell'app si apre nella sua finestra, nel browser in un'altra scheda. */
export function ApriSito({ sito, href, ...p }: ComponentProps<'a'> & { sito: string; href: string }) {
  const { fai } = useAzione()
  return <a href={href} target="_blank" rel="noreferrer noopener" {...p} onClick={(e) => { if (app) { e.preventDefault(); void fai(() => app!.apriSito(sito, href)) } }} />
}

export function Finestra({ titolo, chiudi, children, className }: { titolo: string; chiudi(): void; children: ReactNode; className?: string }) {
  const d = useRef<HTMLDialogElement>(null)
  useEffect(() => { const x = d.current!, prima = document.activeElement; x.showModal(); x.querySelector<HTMLElement>('[data-fuoco], .scelte input:checked')?.focus(); return () => { x.close(); setTimeout(() => { if (prima instanceof HTMLElement && document.activeElement === document.body) prima.focus() }) } }, []) // chiusa la finestra si torna al pulsante che l'ha aperta
  return <dialog ref={d} className={className} aria-label={titolo} onCancel={(e) => { e.preventDefault(); chiudi() }} onClick={(e) => { if (e.target === d.current) { const r = d.current.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) chiudi() } }}>
    <div className="fila"><h2>{titolo}</h2><button className="b solo spinge" onClick={chiudi} aria-label="Chiudi"><Ic n="chiudi" /></button></div>{children}</dialog>
}

export const Segnaposto = () => <svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="300" fill="var(--tenue)" /><g fill="var(--bordo)"><path d="M14 14H186V120L14 150Z" /><path d="M14 164L108 148V286H14Z" /><path d="M122 145L186 134V286H122Z" /></g></svg>
export function Copertina({ s }: { s: { id: number; titolo: string; copertina?: string | null } }) {
  const [rotta, setRotta] = useState(false)
  if (s.copertina && !rotta) return <img src={indirizzoCopertina(s)} alt="" loading="lazy" decoding="async" onError={() => setRotta(true)} />
  return <Segnaposto />
}

export const Errore = ({ testo, rileggi }: { testo: string; rileggi(): void }) => <div className="nota err" role="alert"><Ic n="attenzione" /><span>{testo}</span><button className="b spinge" onClick={rileggi}><Ic n="riprova" />Riprova</button></div>
export const Ossa = ({ n = 6 }: { n?: number }) => <div className="elenco" aria-busy="true" aria-label="Caricamento">{Array.from({ length: n }, (_, i) => <div className="ossa" key={i} />)}</div>

// ---- Testi
export const NOME_LINGUA: Record<Lingua, string> = { it: 'Italiano', en: 'Inglese' }
export const SCARICA = { nuovi: 'Scarica solo i nuovi', tutto: 'Scarica tutto', avvisa: 'Avvisa soltanto' }
export const capitoli = (n: number) => `${n.toLocaleString('it')} ${n === 1 ? 'capitolo' : 'capitoli'}`
export const peso = (b: number) => { const u = ['byte', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1024 && i < 4) { b /= 1024; i++ } return `${b.toLocaleString('it', { maximumFractionDigits: b < 10 && i > 1 ? 1 : 0 })} ${u[i]}` }
const REL = new Intl.RelativeTimeFormat('it', { numeric: 'auto' })
export function quando(t: number): string {
  const s = (t - Date.now()) / 1000, a = Math.abs(s)
  for (const [u, n] of [['year', 31557600], ['month', 2629800], ['day', 86400], ['hour', 3600], ['minute', 60]] as const) if (a >= n) return REL.format(Math.round(s / n), u)
  return 'adesso'
}
