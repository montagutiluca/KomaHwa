import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Posizione, Punto } from '../comune/tipi.ts'
import { chiama, testoErrore, useDati } from './api.ts'
import { A, Ic, useAvviso } from './base.tsx'
import { BarraAuto, useSchermoAcceso, useScorrimento } from './lettore/Auto.tsx'
import { ElencoCapitoli, Lato, Opzioni, type CapLettore, type VoceTaglio } from './lettore/Pannelli.tsx'
import { Fascia, PannelloTaglio, chiediConferma, type Modo } from './lettore/Ritaglio.tsx'
import { daEliminare, type Banda } from './lettore/banda.ts'
import { riscrivi } from './lettore/riscrivi.ts'
import { leggiPreferenze, leggiTasti, LIMITI, salvaPreferenze, salvaTasti, togliPreferenze, type Preferenze } from './lettore/preferenze.ts'
import { altezzaDi, disponi, fine, puntoA, visibili, type Riquadro } from '../comune/striscia.ts'
import { fascia, segmenti } from '../comune/tagli.ts'
import { azioneDi, nomeTasto, type Azione } from './lettore/tasti.ts'

type DatiLettore = { titolo: string; riprendi: Posizione | null; capitoli: CapLettore[] }
type Pagina = { id: number; larghezza: number; altezza: number; impronta: string; nascosta: boolean; tagli: { id: number; da: number; a: number }[] }
type Blocco = { cap: number; copia: number; pagine: Pagina[] }
type Disposto = Blocco & { r: Riquadro[]; /** dove cominciano le pagine */ sopra: number; fondo: number }
/** `fuori`: quanto lo sguardo sta sopra la prima pagina, dentro la fascia col numero del capitolo. */
type Qui = { cap: number; copia: number; punto: Punto; fuori: number; visto?: Punto }
/** Un numero è un'altezza sullo schermo dall'inizio del capitolo. */
type Meta = { cap: number; punto: Punto | 'inizio' | 'salvato' | number }

const FASCIA = 96
/** Il punto salvato è quello a un terzo dello schermo: è lì che si sta leggendo. */
const sguardo = () => innerHeight / 3
const vaiA = (y: number) => scrollTo({ top: y, behavior: 'instant' })

export function Lettore({ serie, capitolo }: { serie: number; capitolo?: number }) {
  const [manca, setManca] = useState(false), { dati, errore } = useDati<DatiLettore>(`/api/serie/${serie}/lettore`, manca ? ['serie', 'coda'] : ['serie'], true)
  const inizio = capitolo ?? dati?.riprendi?.capitolo, c = dati?.capitoli.find((x) => x.id === inizio)
  if (dati && c?.copia) return <Continuo serie={serie} dati={dati} inizio={c.id} scelto={capitolo !== undefined} setManca={setManca} />
  return <div className="lettore" data-tema="scuro"><main id="contenuto" className="vuoto" style={{ paddingTop: '30dvh' }}>{!dati && !errore ? <p role="status">Apro il capitolo…</p> : <><h1>{errore ? 'Non riesco ad aprire il lettore' : 'Questo capitolo non è nell’archivio'}</h1><p>{errore ?? 'Scaricalo dalla scheda della serie, poi torna qui.'}</p><A className="b pieno" sostituisci href={`/serie/${serie}`}>Vai alla serie</A></>}</main></div>
}

function Continuo({ serie, dati, inizio, scelto, setManca }: { serie: number; dati: DatiLettore; inizio: number; scelto: boolean; setManca(x: boolean): void }) {
  const { capitoli, titolo } = dati, avviso = useAvviso(), radice = useRef<HTMLDivElement>(null)
  const [blocchi, setBlocchi] = useState<Blocco[]>([]), [schermo, setSchermo] = useState(() => document.documentElement.clientWidth), [vista, setVista] = useState(0), [attuale, setAttuale] = useState(inizio), [errore, setErrore] = useState('')
  const [pref, setPref] = useState(() => leggiPreferenze(localStorage, serie)), [tasti, setTasti] = useState(() => leggiTasti(localStorage)), [comandi, setComandi] = useState(true), [lato, setLato] = useState<'capitoli' | 'opzioni' | null>(null), [auto, setAuto] = useState<'spento' | 'va' | 'fermo'>('spento'), [intero, setIntero] = useState(false)
  /** `f` è in larghezze di pagina: resta giusta se lo schermo cambia. */
  const [taglio, setTaglio] = useState<{ cap: number; f: Banda } | null>(null), [modo, setModo] = useState<Modo>(() => localStorage.getItem('kh_ritaglio') === 'elimina' ? 'elimina' : 'nascondi'), [lavora, setLavora] = useState<string | null>(null), rimetti = useRef(false)
  const largo = Math.min(pref.largo, schermo)
  const disposti = useMemo(() => {
    let y = 0
    return blocchi.map((b): Disposto => { const r = disponi(segmenti(b.pagine, b.pagine.flatMap((p, i) => p.tagli.map((t) => ({ pagina: i, da: t.da, a: t.a })))), new Map(b.pagine.map((p, i) => [i, { l: p.larghezza, h: p.altezza }])), largo), sopra = y + FASCIA; y = sopra + fine(r); return { ...b, r, sopra, fondo: y } })
  }, [blocchi, largo])

  // Tutto ciò che serve mentre si scorre sta in riferimenti: niente ridisegni a ogni movimento.
  const D = useRef(disposti), C = useRef(capitoli), meta = useRef<Meta | null>(null), qui = useRef<Qui | null>(null), conosciuto = useRef({ schermo, largo }), atteso = useRef(NaN), carica = useRef(0), aggiunge = useRef(false), punti = useRef(new Map<number, Punto>())
  const ripresa = useRef(history.state?.lettore === true), timer = useRef<ReturnType<typeof setTimeout>>(undefined), sporco = useRef(false), ora = useRef(0), zitto = useRef(false), corsa = useRef({ y: 0, n: 0 }), barra = useRef<HTMLElement>(null), perc = useRef<HTMLSpanElement>(null), vistaA = useRef(0), S = useRef({ lato, comandi, taglio }), erroreDopo = useRef(false)
  D.current = disposti; C.current = capitoli; S.current = { lato, comandi, taglio }

  // ---- Salvataggio
  const corpo = (q: Qui) => ({ capitolo: q.cap, copia: q.copia, ...q.punto, quando: ora.current = Math.max(Date.now(), ora.current + 1), ...(q.visto && { visto: q.visto }) })
  function invia(q: Qui) {
    punti.current.set(q.cap, q.punto)
    chiama('PUT', '/api/posizione', corpo(q)).then(() => { zitto.current = false }, (e) => { sporco.current = true; if (!zitto.current) { zitto.current = true; avviso(`Il punto di lettura non è stato salvato. ${testoErrore(e)}`, { errore: true }) } })
  }
  function salva() { clearTimeout(timer.current); timer.current = undefined; if (sporco.current && qui.current) { sporco.current = false; invia(qui.current) } }
  function saluta() { // la pagina sta sparendo: una richiesta normale verrebbe interrotta
    clearTimeout(timer.current); timer.current = undefined
    if (!sporco.current || !qui.current) return
    sporco.current = false
    const c = JSON.stringify(corpo(qui.current))
    if (!navigator.sendBeacon?.('/api/posizione', new Blob([c], { type: 'application/json' }))) void fetch('/api/posizione', { method: 'PUT', body: c, headers: { 'content-type': 'application/json' }, keepalive: true }).catch(() => {})
  }

  // ---- Dove sono
  function leggi(b: Disposto): Qui {
    const y = scrollY + sguardo() - b.sopra
    return { cap: b.cap, copia: b.copia, punto: puntoA(b.r, y), fuori: Math.min(0, y), visto: puntoA(b.r, scrollY + innerHeight - b.sopra) }
  }
  function mostra() { // barra, percentuale e pagine da tenere caricate
    const b = D.current.find((x) => x.cap === qui.current?.cap); if (!b) return
    const q = Math.min(1, Math.max(0, (scrollY + innerHeight - b.sopra) / Math.max(1, b.fondo - b.sopra)))
    barra.current?.style.setProperty('--fatto', String(q)); if (perc.current) perc.current.textContent = `${Math.round(q * 100)}%`
    if (Math.abs(scrollY - vistaA.current) > innerHeight / 2) { vistaA.current = scrollY; setVista(scrollY) }
  }
  function porta(m: Meta) {
    const b = D.current.find((x) => x.cap === m.cap); if (!b) return
    if (typeof m.punto === 'number') { vaiA(b.sopra + m.punto - sguardo()); qui.current = leggi(b); sporco.current = true; atteso.current = scrollY; vistaA.current = scrollY; setVista(scrollY); mostra(); salva(); return }
    let p = m.punto === 'salvato' ? punti.current.get(m.cap) ?? C.current.find((c) => c.id === m.cap)?.punto ?? 'inizio' : m.punto
    if (m.punto === 'salvato' && p !== 'inizio' && !ripresa.current && C.current.find((c) => c.id === m.cap)?.letto && altezzaDi(b.r, p) > fine(b.r) * 0.9) p = 'inizio' // già finito: si rilegge da capo
    ripresa.current = false
    vaiA(p === 'inizio' ? b.sopra - FASCIA : b.sopra + altezzaDi(b.r, p) - sguardo())
    segna(b.cap); qui.current = p === 'inizio' ? leggi(b) : { cap: b.cap, copia: b.copia, punto: p, fuori: 0 }
    atteso.current = scrollY; vistaA.current = scrollY; setVista(scrollY); corsa.current = { y: scrollY, n: 0 }; mostra()
  }
  const segna = (cap: number) => { setAttuale(cap); history.replaceState({ lettore: true }, '', `/leggi/${serie}/${cap}`) }

  function scorre() {
    // Al cambio di larghezza il browser scorre prima di avvisare: quel punto non è quello letto.
    if (document.documentElement.clientWidth !== conosciuto.current.schermo || !D.current.length || meta.current) return
    const mio = Math.abs(scrollY - atteso.current) < 1.5; atteso.current = NaN
    if (!mio) {
      const y = scrollY + sguardo(), i = Math.max(0, D.current.findLastIndex((b) => b.sopra - FASCIA <= y)), b = D.current[i]!, prima = qui.current
      if (prima && prima.cap !== b.cap) {
        const j = D.current.findIndex((x) => x.cap === prima.cap)
        for (const x of D.current.slice(j < 0 ? i : j, i)) { const f = puntoA(x.r, Infinity); invia({ cap: x.cap, copia: x.copia, punto: f, fuori: 0, visto: f }) } // superati scorrendo: finiti
        segna(b.cap)
      }
      qui.current = leggi(b); sporco.current = true; timer.current ??= setTimeout(salva, 2000)
      const d = scrollY - corsa.current.y; corsa.current = { y: scrollY, n: d > 0 ? corsa.current.n + d : 0 }
      if (corsa.current.n > 120 && S.current.comandi && !S.current.taglio && !S.current.lato && !(document.activeElement?.matches(':focus-visible') && document.activeElement.closest('.su, .giu'))) setComandi(false)
    }
    mostra(); allunga()
  }

  // ---- Capitoli
  const pagine = (copia: number) => chiama<Pagina[]>('GET', `/api/copie/${copia}/pagine`)
  async function apri(cap: number, punto: Meta['punto'] = 'salvato') {
    const c = C.current.find((x) => x.id === cap); if (!c?.copia) return
    if (qui.current) salva()
    setTaglio(null); setErrore(''); erroreDopo.current = false; const n = ++carica.current
    if (D.current.some((b) => b.cap === cap)) return porta({ cap, punto })
    try { const p = await pagine(c.copia); if (n !== carica.current) return; if (!p.length) throw new Error('Il capitolo non ha pagine'); meta.current = { cap, punto }; setBlocchi([{ cap, copia: c.copia, pagine: p }]) }
    catch (e) { if (n === carica.current) setErrore(testoErrore(e)) }
  }
  async function allunga() {
    const u = D.current.at(-1), dopo = u && C.current[C.current.findIndex((c) => c.id === u.cap) + 1]
    if (!u || !dopo?.copia || aggiunge.current || erroreDopo.current || u.fondo - scrollY > 4 * innerHeight) return
    aggiunge.current = true; const n = carica.current
    try { const p = await pagine(dopo.copia); if (n === carica.current && p.length) setBlocchi((x) => x.at(-1)?.cap === u.cap ? [...x, { cap: dopo.id, copia: dopo.copia!, pagine: p }] : x); else if (!p.length) throw new Error('Il capitolo non ha pagine') }
    catch (e) { erroreDopo.current = true; setErrore(testoErrore(e)) } finally { aggiunge.current = false }
  }
  useEffect(() => { const r = dati.riprendi; void apri(inizio, !scelto && r?.capitolo === inizio && (r.pagina > 0 || r.frazione > 0) ? { pagina: r.pagina, frazione: r.frazione } : 'salvato') }, [])

  useLayoutEffect(() => {
    const k = conosciuto.current, cambiata = rimetti.current || k.largo !== largo || k.schermo !== schermo; rimetti.current = false; conosciuto.current = { schermo, largo }
    if (meta.current) { const m = meta.current; meta.current = null; porta(m) }
    else if (cambiata && qui.current) { const q = qui.current, b = disposti.find((x) => x.cap === q.cap); if (b) { vaiA(b.sopra + altezzaDi(b.r, q.punto) + q.fuori - sguardo()); atteso.current = scrollY; vistaA.current = scrollY; setVista(scrollY); mostra() } }
  }, [disposti, schermo])
  useEffect(() => { void allunga() }, [disposti, capitoli])

  const F = useRef({ scorre, salva, saluta }); F.current = { scorre, salva, saluta }
  useEffect(() => {
    const s = () => F.current.scorre(), via = () => F.current.saluta(), nascosta = () => { if (document.visibilityState === 'hidden') via() }, pieno = () => setIntero(!!document.fullscreenElement)
    const o = new ResizeObserver(() => setSchermo(document.documentElement.clientWidth)); o.observe(radice.current!)
    const prima = history.scrollRestoration; history.scrollRestoration = 'manual'
    addEventListener('scroll', s, { passive: true }); addEventListener('pagehide', via); document.addEventListener('visibilitychange', nascosta); document.addEventListener('fullscreenchange', pieno)
    return () => { via(); o.disconnect(); history.scrollRestoration = prima; removeEventListener('scroll', s); removeEventListener('pagehide', via); document.removeEventListener('visibilitychange', nascosta); document.removeEventListener('fullscreenchange', pieno); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}) }
  }, [])

  // ---- Ritaglio
  const bt = taglio ? disposti.find((b) => b.cap === taglio.cap) : undefined, px = taglio && { a: taglio.f.a * largo, z: taglio.f.z * largo }, scelta = bt && px ? fascia(bt.r, px.a, px.z) : [], centro = bt && px ? puntoA(bt.r, (px.a + px.z) / 2).pagina : 0, scala = bt?.r[bt.r.length ? bt.r.findIndex((x) => x.pagina === centro) : 0]?.scala ?? 1
  /** Rilegge le pagine dopo una modifica. Con `y` si torna a quell'altezza, altrimenti al punto che si stava leggendo. */
  async function ricarica(y?: Meta) {
    const nuove = new Map(await Promise.all(D.current.map(async (b) => [b.copia, await pagine(b.copia)] as const)))
    const note = new Set(D.current.flatMap((b) => b.pagine.map((p) => p.impronta))), cambiate = [...nuove.values()].flat().filter((p) => !note.has(p.impronta))
    await Promise.race([Promise.all(cambiate.map((p) => { const i = new Image(); i.src = indirizzoPagina(p.id, p.impronta); pronte.add(p.impronta); return i.decode().catch(() => {}) })), new Promise((ok) => setTimeout(ok, 1500))]) // già pronte: nessun lampo nero
    if (y) meta.current = y; else rimetti.current = true
    setBlocchi((x) => x.map((b) => ({ ...b, pagine: nuove.get(b.copia) ?? b.pagine })))
  }
  const prova = async (f: () => Promise<unknown>) => { try { await f(); return true } catch (e) { avviso(testoErrore(e), { errore: true }); return false } }
  const ripristina = (ids: number[]) => void prova(async () => { try { for (const id of ids) await chiama('DELETE', `/api/tagli/${id}`) } finally { await ricarica() } })
  const mostraImmagine = (impronta: string) => void prova(async () => { await chiama('DELETE', `/api/serie/${serie}/immagini-nascoste/${impronta}`); await ricarica() })
  function ritaglia() {
    if (taglio) { if (!lavora) setTaglio(null); return }
    const b = D.current.find((x) => x.cap === qui.current?.cap), tot = b ? fine(b.r) : 0; if (!b || tot < 20) return
    setAuto('spento'); setLato(null); setComandi(true)
    const alta = Math.min(tot, innerHeight * 0.22), a = Math.min(tot - alta, Math.max(0, scrollY + innerHeight * 0.3 - b.sopra)); setTaglio({ cap: b.cap, f: { a: a / largo, z: (a + alta) / largo } })
  }
  async function confermaTaglio() {
    if (!bt || !px || !scelta.length || lavora) return
    if (modo === 'nascondi') {
      await prova(async () => {
        const { ids } = await chiama<{ ids: number[] }>('POST', '/api/tagli', { tagli: scelta.map((t) => ({ pagina: bt.pagine[t.pagina]!.id, da: t.da, a: t.a })) }); setTaglio(null); await ricarica()
        avviso('Parte nascosta. Il file non è cambiato.', { annulla: () => ripristina(ids) })
      }); return
    }
    const tolti = daEliminare(scelta, bt.pagine.map((p) => p.altezza)); let fatte = 0
    if (tolti.filter((t) => t.intera).length === bt.pagine.length) { avviso('Non si può eliminare tutto il capitolo da qui: usa la scheda della serie.', { errore: true }); return }
    try {
      for (const t of tolti) {
        const p = bt.pagine[t.pagina]!; setLavora(tolti.length > 1 ? `Pagina ${fatte + 1} di ${tolti.length}…` : 'Elimino la parte scelta…')
        if (t.intera) await chiama('DELETE', `/api/pagine/${p.id}`, undefined, { 'x-komahwa-impronta': p.impronta })
        else {
          const r = await fetch(indirizzoPagina(p.id, p.impronta)); if (!r.ok) throw new Error('Non riesco a leggere la pagina')
          await chiama('PUT', `/api/pagine/${p.id}/file`, await riscrivi(await r.blob(), [{ da: 0, a: t.da }, { da: t.a, a: p.altezza }].filter((x) => x.a > x.da)), { 'x-komahwa-impronta': p.impronta, 'x-komahwa-tolti': `${t.da}-${t.a}` })
        }
        fatte++
      }
      avviso(tolti.length > 1 ? 'Parte eliminata. Gli originali sono nel Cestino.' : 'Parte eliminata. L’originale è nel Cestino.')
    } catch (e) { avviso(`${fatte ? `Modificate ${fatte} pagine su ${tolti.length}. ` : ''}${testoErrore(e)}`, { errore: true }) }
    if (fatte) { const y = scrollY + sguardo() - bt.sopra; setTaglio(null); await prova(() => ricarica(fatte === tolti.length ? { cap: bt.cap, punto: y <= px.a ? y : y >= px.z ? y - px.z + px.a : px.a } : undefined)) }
    else await prova(() => ricarica()) // forse la pagina è stata compressa da un altro computer: ora il ritaglio riesce
    setLavora(null)
  }
  const nascondiImmagine = () => void prova(async () => { const p = bt!.pagine[centro]!; await chiama('POST', `/api/serie/${serie}/immagini-nascoste`, { impronta: p.impronta }); setTaglio(null); await ricarica(); avviso(`Pagina ${centro + 1} nascosta, in tutti i capitoli che hanno la stessa immagine.`, { annulla: () => mostraImmagine(p.impronta) }) })
  const voci: VoceTaglio[] = (blocchi.find((b) => b.cap === attuale)?.pagine ?? []).flatMap((p, i) => [...(p.nascosta ? [{ chiave: `i${p.id}`, testo: `Pagina ${i + 1}, in tutta la serie`, ripristina: () => mostraImmagine(p.impronta) }] : []), ...p.tagli.map((t) => ({ chiave: `t${t.id}`, testo: `Pagina ${i + 1}, ${(t.a - t.da).toLocaleString('it')} px`, ripristina: () => ripristina([t.id]) }))])

  // ---- Comandi
  const i = capitoli.findIndex((c) => c.id === attuale), c = capitoli[i], prec = capitoli[i - 1], succ = capitoli[i + 1], ultimo = blocchi.at(-1), iu = ultimo ? capitoli.findIndex((x) => x.id === ultimo.cap) : -1, dopo = iu < 0 ? undefined : capitoli[iu + 1], poi = dopo && !dopo.copia ? capitoli.slice(iu + 2).find((x) => x.copia) : undefined
  useEffect(() => { document.title = `Cap. ${c?.numero ?? ''} · ${titolo} · KomaHwa`; return () => { document.title = 'KomaHwa' } }, [c?.numero, titolo])
  useEffect(() => { setManca(!!dopo && !dopo.copia) }, [dopo?.copia, dopo?.id])
  const cambia = (x: Partial<Preferenze & { propria: boolean }>) => {
    if (x.propria === false) { togliPreferenze(localStorage, serie); setPref(leggiPreferenze(localStorage, serie)); return }
    const n = { ...pref, ...x }; salvaPreferenze(localStorage, n.propria ? serie : null, n); setPref(n)
  }
  const limita = (k: 'largo' | 'passo', v: number) => cambia({ [k]: Math.min(LIMITI[k][1], Math.max(LIMITI[k][0], v)) })
  const scarica = (id: number) => { chiama('POST', '/api/capitoli/scarica', { capitoli: [id] }).then(() => avviso('Aggiunto ai download.'), (e) => avviso(testoErrore(e), { errore: true })); setManca(true) }
  const schermoIntero = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}) }
  useSchermoAcceso()
  useScorrimento(auto === 'va', pref.passo, () => !aggiunge.current && !D.current.some((b) => b.fondo > scrollY + innerHeight), () => setAuto('fermo'))
  const fai: Record<Azione, () => void> = {
    comandi: () => setComandi(!comandi), auto: () => setAuto(auto === 'va' ? 'fermo' : 'va'), veloce: () => limita('passo', pref.passo + 20), lento: () => limita('passo', pref.passo - 20), prec: () => { if (prec?.copia) void apri(prec.id, 'inizio') }, succ: () => { if (succ?.copia) void apri(succ.id, 'inizio') },
    capitoli: () => setLato(lato === 'capitoli' ? null : 'capitoli'), opzioni: () => setLato(lato === 'opzioni' ? null : 'opzioni'), intero: schermoIntero, largo: () => limita('largo', largo + 40), stretto: () => limita('largo', largo - 40), ritaglia,
  }
  const T = useRef({ fai, tasti, taglia: !!taglio, annulla: ritaglia }); T.current = { fai, tasti, taglia: !!taglio, annulla: ritaglia }
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.defaultPrevented || t.matches?.('input, select, textarea') || document.querySelector('dialog[open]')) return
      if (T.current.taglia && e.key === 'Escape') { T.current.annulla(); return }
      if (e.key === 'Escape') { setLato(null); setAuto((a) => a === 'va' ? 'fermo' : a); return }
      if (e.key === ' ' && t.closest?.('button, a')) return
      const a = azioneDi(T.current.tasti, e); if (!a || (T.current.taglia && a !== 'ritaglia')) return
      e.preventDefault(); if (!e.repeat || ['veloce', 'lento', 'largo', 'stretto'].includes(a)) T.current.fai[a]()
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  const titoletto = (t: string, a: Azione) => tasti[a] ? `${t} (${nomeTasto(tasti[a])})` : t

  return <div className={`lettore ${comandi || taglio ? '' : 'nascosti'}`} data-tema="scuro" ref={radice}>
    <header className="su"><div><A className="b solo" sostituisci href={`/serie/${serie}`} aria-label="Torna alla serie"><Ic n="indietro" /></A><div className="nome"><h1>{titolo}</h1><p className="sec">Capitolo {c?.numero}{c?.titolo && `: ${c.titolo}`}</p></div>
      <button className="b spinge" title={titoletto('Capitoli', 'capitoli')} aria-expanded={lato === 'capitoli'} onClick={fai.capitoli}><Ic n="lista" /><span className="larga">Capitoli</span></button><button className="b solo" title={titoletto('Impostazioni', 'opzioni')} aria-label="Impostazioni del lettore" aria-expanded={lato === 'opzioni'} onClick={fai.opzioni}><Ic n="ruota" /></button></div></header>
    <main id="contenuto" tabIndex={-1}>
      <div className="striscia" style={{ width: largo }} onClick={() => lato ? setLato(null) : setComandi(!comandi)}>
        {disposti.map((b) => { const k = capitoli.find((x) => x.id === b.cap); return <section key={b.cap} aria-label={`Capitolo ${k?.numero}`} style={{ height: b.fondo - b.sopra + FASCIA }}>
          <h2 className="capo-cap" style={{ height: FASCIA }}>Capitolo {k?.numero}</h2>
          <div className="pagine-l" style={{ height: fine(b.r) }}>{visibili(b.r, vista - b.sopra, innerHeight).map((x) => <Foglio key={`${b.pagine[x.pagina]!.impronta}-${x.pagina}-${x.da}`} x={x} id={b.pagine[x.pagina]!.id} impronta={b.pagine[x.pagina]!.impronta} />)}
            {taglio && px && b.cap === taglio.cap && <Fascia f={px} tot={fine(b.r)} punto={scala} pixel={scelta.reduce((n, t) => n + t.a - t.da, 0)} cambia={(f) => setTaglio({ cap: b.cap, f: { a: f.a / largo, z: f.z / largo } })} conferma={chiediConferma} />}</div></section> })}
      </div>
      <div className="fine" role="status">{errore ? <><h2>Il capitolo non si apre</h2><p className="sec">{errore}</p><button className="b bordo" onClick={() => { setErrore(''); erroreDopo.current = false; blocchi.length ? void allunga() : void apri(inizio) }}><Ic n="riprova" />Riprova</button></>
        : !blocchi.length || dopo?.copia ? <p className="sec">{dopo ? `Carico il capitolo ${dopo.numero}…` : 'Apro il capitolo…'}</p>
        : !dopo ? <><h2>Sei in pari</h2><p className="sec">Il capitolo {capitoli[iu]?.numero} è l’ultimo uscito.</p><A className="b bordo" sostituisci href={`/serie/${serie}`}>Torna alla serie</A></>
        : <><h2>Il capitolo {dopo.numero} {dopo.attesa ? 'sta arrivando' : 'non è nell’archivio'}</h2><p className="sec">{dopo.attesa ? 'È nei download. Appena è pronto continua qui sotto.' : dopo.scaricabile ? 'Scaricalo: appena è pronto continua qui sotto.' : 'Per ora non si può scaricare gratis dalle tue sorgenti.'}</p><div className="fila" style={{ justifyContent: 'center' }}>{!dopo.attesa && dopo.scaricabile && <button className="b pieno" onClick={() => scarica(dopo.id)}><Ic n="scarica" />Scarica il capitolo {dopo.numero}</button>}{poi && <button className="b bordo" onClick={() => void apri(poi.id, 'inizio')}>Passa al capitolo {poi.numero}</button>}</div></>}</div>
    </main>
    {pref.luce < 100 && <div className="buio" style={{ opacity: 1 - pref.luce / 100 }} />}
    {pref.avanza !== 'nascosto' && <i className={`avanza ${pref.avanza === 'lato' ? 'fianco' : 'basso'}`} ref={barra} aria-hidden="true" />}
    {auto !== 'spento' && <BarraAuto va={auto === 'va'} passo={pref.passo} cambia={(x) => setAuto(x ? 'va' : 'fermo')} scegli={(v) => limita('passo', v)} chiudi={() => setAuto('spento')} />}
    {taglio ? <PannelloTaglio modo={modo} setModo={(m) => { setModo(m); try { localStorage.setItem('kh_ritaglio', m) } catch { /* vale fino alla chiusura */ } }} pagina={centro} attesa={lavora} vuota={!scelta.length} annulla={ritaglia} conferma={() => void confermaTaglio()} immagine={nascondiImmagine} /> : <footer className="giu"><div><button className="b solo" disabled={!prec?.copia} title={titoletto('Capitolo precedente', 'prec')} aria-label={prec ? `Capitolo precedente, ${prec.numero}` : 'Nessun capitolo precedente'} onClick={fai.prec}><Ic n="indietro" /></button><span className="sec perc" ref={perc}>0%</span><button className="b solo" disabled={!succ?.copia} title={titoletto('Capitolo successivo', 'succ')} aria-label={succ ? `Capitolo successivo, ${succ.numero}` : 'Nessun capitolo successivo'} onClick={fai.succ}><Ic n="avanti" /></button>
      <button className="b spinge" title={titoletto('Scorri da solo', 'auto')} aria-label="Scorri da solo" aria-pressed={auto === 'va'} onClick={fai.auto}><Ic n="scorri" /><span className="larga">Scorri da solo</span></button><button className="b" title={titoletto('Ritaglia', 'ritaglia')} aria-label="Ritaglia" onClick={ritaglia}><Ic n="forbici" /><span className="larga">Ritaglia</span></button>{document.fullscreenEnabled && <button className="b solo" title={titoletto('Schermo intero', 'intero')} aria-label="Schermo intero" aria-pressed={intero} onClick={schermoIntero}><Ic n="intero" /></button>}</div></footer>}
    {lato === 'capitoli' && <Lato key="c" titolo="Capitoli" chiudi={() => setLato(null)}><ElencoCapitoli capitoli={capitoli} qui={attuale} scarica={scarica} apri={(id) => { setLato(null); if (id !== attuale) void apri(id) }} /></Lato>}
    {lato === 'opzioni' && <Lato key="o" titolo="Lettore" chiudi={() => setLato(null)}><Opzioni tagli={voci} p={pref} cambia={cambia} schermo={schermo} tasti={tasti} cambiaTasti={(t) => { salvaTasti(localStorage, t); setTasti(t) }} /></Lato>}
  </div>
}

const indirizzoPagina = (id: number, impronta: string) => `/api/pagine/${id}/file?v=${impronta}`, pronte = new Set<string>()
function Foglio({ x, id, impronta }: { x: Riquadro; id: number; impronta: string }) {
  const [prova, setProva] = useState(0), [rotta, setRotta] = useState(false), alto = Math.floor(x.alto), altezza = Math.ceil(x.alto + x.altezza) - alto // bordi interi: nessuna riga fra una pagina e l'altra
  return <div className="foglio" style={{ top: alto, height: altezza }}>{rotta ? <div className="rotta"><p>La pagina {x.pagina + 1} non si apre.</p><button className="b bordo" onClick={(e) => { e.stopPropagation(); setRotta(false); setProva(prova + 1) }}><Ic n="riprova" />Riprova</button></div>
    : <img key={prova} src={indirizzoPagina(id, impronta)} alt={`Pagina ${x.pagina + 1}`} decoding={pronte.has(impronta) ? 'sync' : 'async'} draggable={false} onError={() => setRotta(true)} style={{ top: -x.da * x.scala, height: x.da === 0 && x.a === x.h ? '100%' : x.h * x.scala }} />}</div>
}
