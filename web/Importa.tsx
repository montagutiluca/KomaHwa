import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { EsitoImportazione, Lavoro, StatoImportazione, StatoRicerca, TrovateRiga } from '../motore/importa.ts'
import type { StatoLettura } from '../motore/libreria.ts'
import { CopertinaTrovata } from './Aggiungi.tsx'
import { chiama, testoErrore, useDati, type StatoFonti, type Trovata } from './api.ts'
import { A, Finestra, Ic, Ossa, SCARICA, useAvviso, useAzione } from './base.tsx'
import { perRicerca } from '../comune/numero.ts'
import { Avanzamento, cercabili, Segno } from './Avanzamento.tsx'
import { useRicerca } from './ricerca.ts'
import { attive, chiusura, controllare, incerti, indecise, occupati, pronte, scegliere, senzaFonte, type Riga } from './scelte.ts'
import { STATI, VOTI, votoScritto } from './filtri.ts'

type Vista = 'tutte' | 'pronte' | 'controllare' | 'scegliere' | 'importate'
type Cerca = Omit<StatoRicerca, 'trovate'>
const NUMERO = /^\d{1,6}([.,]\d{1,4})?$/
const serie = (n: number) => n === 1 ? '1 serie' : `${n.toLocaleString('it')} serie`
const cifra = (s: string | undefined) => Number((s ?? '').replace(',', '.'))

/** Quello che decide la persona: si manda al motore, che conserva l'elenco anche a pagina chiusa. */
type Dati = Pick<Riga, 'scelta' | 'aParte' | 'stato' | 'letto' | 'voto' | 'fonti'>
const datiDi = ({ scelta, aParte, stato, letto, voto, fonti }: Riga): Dati => ({ scelta, aParte, stato, letto: letto ?? '', voto, fonti })
const daLavoro = (l: Lavoro) => l.righe.map((x): Riga => { const d = l.scelte[x.riga] as Dati | undefined; return { ...x, scelta: x.titolo !== '', aParte: false, fonti: {}, candidate: [], piu: [], ...(d && { ...d, voto: d.voto }) } })
/** I nomi uguali si propongono già scelti; se in un sito sono più d'uno, decide la persona. Rileggere dall'inizio non cambia ciò che è già deciso. */
function applica(righe: Riga[], trovate: TrovateRiga[]): Riga[] {
  const per = Map.groupBy(trovate, (t) => t.riga)
  return righe.map((r) => {
    const nuove = per.get(r.riga); if (!nuove) return r
    const f = { ...r.fonti }; for (const t of nuove) if (t.esatte.length === 1 && !f[t.sito]) f[t.sito] = { t: t.esatte[0]!, si: !t.alternativo, dubbia: !!t.alternativo }
    return { ...r, piu: [...new Set([...r.piu, ...nuove.filter((t) => t.esatte.length > 1).map((t) => t.sito)])], fonti: f, candidate: [...new Map([...r.candidate, ...nuove.flatMap((t) => [...t.esatte, ...t.simili])].map((t) => [`${t.sito}/${t.ref}`, t])).values()] }
  })
}
const ZERO: EsitoImportazione = { nuove: 0, unite: 0, avanzate: 0, collegate: 0, senzaSorgente: 0 }
const VUOTO: ReadonlySet<number> = new Set()

/** Dal file di Kenmei alla libreria: si guarda, si corregge e si conferma, una serie alla volta o tutte insieme. */
export function Importa() {
  const [righe, setRighe] = useState<Riga[] | null>(null), [letto, setLetto] = useState(false), [altro, setAltro] = useState(false), [nome, setNome] = useState(''), [errore, setErrore] = useState(''), [legge, setLegge] = useState(false), [vista, setVista] = useState<Vista>('tutte'), [scarica, setScarica] = useState<'nuovi' | 'avvisa'>('nuovi'), [esito, setEsito] = useState<EsitoImportazione | null>(null), [cerca, setCerca] = useState<Cerca | null>(null), [aperta, setAperta] = useState<number | null>(null), [toccate, setToccate] = useState<ReadonlySet<number>>(VUOTO)
  const [finite, setFinite] = useState(VUOTO), [importate, setImportate] = useState(VUOTO), [somma, setSomma] = useState(ZERO), [conferma, setConferma] = useState(0)
  const file = useRef<HTMLInputElement>(null), titolo = useRef<HTMLHeadingElement>(null), giro = useRef(0), id = useRef(0), ultime = useRef(righe), sporche = useRef(new Set<number>()), attesaInvio = useRef(0), avviso = useAvviso(), { attesa, fai } = useAzione(), { dati: fonti } = useDati<StatoFonti>('/api/fonti', ['fonti']), nomeDi = (s: string) => fonti?.fonti.find((f) => f.id === s)?.nome ?? s
  useEffect(() => { titolo.current?.focus() }, [righe === null, altro, esito]) // cambia la schermata: chi usa la tastiera riparte dall'alto
  const inCorso = !!cerca?.inCorso; ultime.current = righe

  /** Le scelte partono poco dopo l'ultima modifica, e subito se si esce dalla pagina. */
  async function manda() {
    clearTimeout(attesaInvio.current); const n = sporche.current, l = ultime.current?.filter((r) => n.has(r.riga)); sporche.current = new Set(); if (!l?.length) return
    try { await chiama('PATCH', '/api/importa/lavoro', { scelte: l.map((r) => ({ riga: r.riga, dati: datiDi(r) })) }) } catch (e) { for (const r of l) sporche.current.add(r.riga); setErrore(`Le ultime scelte non sono salvate. ${testoErrore(e)}`) }
  }
  function modifica(n: number[], f: (r: Riga) => Riga) {
    const s = new Set(n); for (const x of s) sporche.current.add(x)
    setRighe((l) => l!.map((r) => s.has(r.riga) ? f(r) : r)); clearTimeout(attesaInvio.current); attesaInvio.current = window.setTimeout(() => void manda(), 500)
  }
  useEffect(() => {
    void carica()
    // Tornando sulla pagina si rilegge: nel frattempo la ricerca è andata avanti, o si è lavorato da un altro dispositivo.
    const vista = () => { if (document.hidden) void manda(); else void manda().then(() => { if (!sporche.current.size) void carica() }) }
    document.addEventListener('visibilitychange', vista); return () => { document.removeEventListener('visibilitychange', vista); void manda(); giro.current = 0 }
  }, [])

  const metti = (s: StatoRicerca) => { const { trovate: _, ...c } = s; setCerca(c); setFinite(new Set(s.finite)); setImportate(new Set(s.importate)); setSomma(s.somma) }
  function mostra(l: Lavoro, s: StatoRicerca) { id.current = l.id; setNome(l.nome); setScarica(l.scarica); setRighe(applica(daLavoro(l), s.trovate)); metti(s); setAltro(false); void segui(s.trovate.length, s.inCorso) }
  async function carica() {
    const n = giro.current = Date.now()
    try {
      const { lavoro: l } = await chiama<{ lavoro: Lavoro | null }>('GET', '/api/importa/lavoro'), s = l && await chiama<StatoRicerca>('GET', '/api/importa/cerca?da=0'); if (giro.current !== n) return
      if (sporche.current.size) return void segui(0, true)
      if (l && s) mostra(l, s); else { id.current = 0; setRighe(null) }
      setErrore('')
    } catch (e) { if (giro.current === n) setErrore(testoErrore(e)) } finally { setLetto(true) }
  }
  /** Se KomaHwa non risponde, per esempio perché si riavvia, si riprova da soli. */
  async function segui(da: number, corre: boolean) {
    const n = giro.current = Date.now() + Math.random(); let persa = false
    while (corre) {
      await new Promise((ok) => setTimeout(ok, persa ? 5000 : 1500)); if (giro.current !== n) return
      try {
        const s = await chiama<StatoRicerca>('GET', `/api/importa/cerca?da=${da}`); if (giro.current !== n) return
        if (persa || s.lavoro !== id.current) return void carica()
        da += s.trovate.length; metti(s); if (s.trovate.length) setRighe((x) => x && applica(x, s.trovate)); corre = s.inCorso
      } catch (e) { if (giro.current !== n) return; persa = true; setErrore(`${testoErrore(e)} Riprovo tra poco: la ricerca è al sicuro.`) }
    }
  }
  const comanda = (metodo: 'POST' | 'DELETE', url: string) => fai(async () => { await manda(); await chiama(metodo, url); await carica() })
  async function apri(f: File | undefined) {
    if (!f) return
    setLegge(true); setErrore('')
    try { giro.current = 0; sporche.current.clear(); const { lavoro: l } = await chiama<{ lavoro: Lavoro }>('POST', '/api/importa/lavoro', { nome: f.name, testo: await f.text() }); setVista('tutte'); setToccate(VUOTO); mostra(l, await chiama<StatoRicerca>('GET', '/api/importa/cerca?da=0')) } catch (e) { setErrore(testoErrore(e)) } finally { setLegge(false) }
  }
  const testa = (t: string) => <h1 ref={titolo} tabIndex={-1} style={{ outline: 0 }}>{t}</h1>
  const totali = useMemo(() => { const m = new Map<string, { n: number; si: number }>(); for (const r of righe ?? []) if (!importate.has(r.riga)) for (const [k, f] of Object.entries(r.fonti)) if (!f.dubbia) { const x = m.get(k) ?? { n: 0, si: 0 }; x.n++; if (f.si) x.si++; m.set(k, x) } return [...m].sort((a, b) => b[1].n - a[1].n) }, [righe, importate])

  if (esito) return <Fatto x={esito} testa={testa('Importazione completata')} />
  if (!letto) return <>{testa('Importa da Kenmei')}<Ossa /></>
  if (!righe || altro) return <>{testa('Importa da Kenmei')}
    {righe && <div className="nota" style={{ marginTop: 16, maxWidth: 720 }}><Ic n="attenzione" /><span>C’è già un elenco aperto, "{nome}", con {serie(righe.length - importate.size)} da confermare. Un file nuovo prende il suo posto e le scelte non confermate si perdono.</span></div>}
    <section className="pannello" style={{ marginTop: 16, maxWidth: 720 }}><p>Scegli il file .csv esportato da Kenmei. Vedrai l’elenco delle serie, KomaHwa le cercherà su tutte le fonti, anche con i loro altri nomi, e potrai confermarle man mano: finché non confermi una serie, la libreria non cambia.</p>
      {errore && <div className="nota err" role="alert" style={{ marginTop: 14 }}><Ic n="attenzione" /><span>{errore}</span></div>}
      <div className="fila" style={{ marginTop: 16 }}><input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { void apri(e.target.files?.[0]); e.target.value = '' }} /><button className="b pieno" disabled={legge} aria-busy={legge} onClick={() => file.current?.click()}><Ic n="cartella" />{legge ? 'Leggo il file…' : 'Scegli il file'}</button>
        {righe && <><button className="b bordo" onClick={() => { setErrore(''); setAltro(false) }}>Torna all’elenco</button><button className="b" disabled={attesa} onClick={() => { sporche.current.clear(); void comanda('DELETE', '/api/importa/lavoro').then(() => setAltro(false)) }}>Elimina l’elenco</button></>}</div></section></>

  // Una riga appena decisa resta in "Da scegliere" finché non si cambia elenco: si può ripensarci.
  const cambia = (n: number, x: Partial<Riga>) => { if (x.fonti) setToccate((s) => new Set(s).add(n)); modifica([n], (r) => ({ ...r, ...x })) }
  const corso = inCorso, daFare = righe.filter((r) => !importate.has(r.riga)), finita = (r: Riga) => !corso || !r.titolo || finite.has(r.riga)
  const ELENCHI: Record<Vista, Riga[]> = { tutte: daFare, pronte: pronte(daFare, finita), controllare: daFare.filter(controllare), scegliere: daFare.filter((r) => finita(r) && scegliere(r)), importate: righe.filter((r) => importate.has(r.riga)) }
  const viste = vista === 'scegliere' ? daFare.filter((r) => finita(r) && scegliere(r) || toccate.has(r.riga)) : ELENCHI[vista], sicure = ELENCHI.pronte, lasciate = daFare.filter((r) => r.titolo).length, sospese = vista === 'scegliere' || vista === 'controllare' ? indecise(daFare, finita, vista) : []
  if (vista === 'scegliere') viste.sort((a, b) => Number(senzaFonte(b)) - Number(senzaFonte(a))) // prima quelle che resterebbero senza sorgente
  const nuove = righe.filter((r) => !r.gia).length, proposte = ELENCHI.scegliere.reduce((n, r) => n + Object.values(r.fonti).filter((f) => f.dubbia).length, 0), daScegliere = ELENCHI.scegliere.length, tutteViste = viste.filter((r) => r.titolo).every((r) => r.scelta)
  const concludi = async (x: EsitoImportazione) => { giro.current = 0; await chiama('DELETE', '/api/importa/lavoro'); setEsito(x); scrollTo(0, 0) }
  const invia = (l: Riga[]) => fai(async () => {
    const sbagliate = l.filter((r) => r.letto && !NUMERO.test(r.letto))
    if (sbagliate.length) { if (!viste.includes(sbagliate[0]!)) setVista('tutte'); requestAnimationFrame(() => document.getElementById(`cap-${sbagliate[0]!.riga}`)?.focus()); throw new Error(sbagliate.length === 1 ? `Controlla il capitolo di "${sbagliate[0]!.titolo}": serve un numero.` : `${sbagliate.length} capitoli non sono numeri: correggili prima di importare.`) }
    const voci = l.map((r) => ({ titolo: r.titolo, stato: r.stato, voto: r.voto, letto: r.letto ? r.letto.replace(',', '.') : undefined, lettoIl: r.lettoIl, note: r.note, etichette: r.etichette, sito: r.sito, indirizzo: r.indirizzo, aParte: r.aParte, altre: attive(r).map((f) => f.t.indirizzo) }))
    await manda(); await chiama<EsitoImportazione>('POST', '/api/importa', { voci, scarica, righe: l.map((r) => r.riga) })
    const s = await chiama<StatoRicerca>('GET', '/api/importa/cerca?da=1000000'), fatte = new Set(s.importate); metti(s)
    if (!s.inCorso && chiusura(righe.filter((r) => !fatte.has(r.riga))) === 'da sola') await concludi(s.somma)
  })
  const insieme = (l: Riga[]) => { setConferma(-1); void invia(l).then((ok) => { setConferma(0); if (ok) avviso(l.length === 1 ? `"${l[0]!.titolo}" è nella tua libreria.` : `${serie(l.length)} sono nella tua libreria.`) }) }
  const inAttesa = new Set(cerca?.attive.map((a) => a.riga))
  const una = (r: Riga) => {
    const dopo = viste[viste.indexOf(r) + 1]?.riga; setConferma(r.riga)
    void invia([r]).then((ok) => { setConferma(0); if (!ok) return; avviso(`"${r.titolo}" è nella tua libreria.`); if (dopo) requestAnimationFrame(() => document.getElementById(`riga-${dopo}`)?.focus({ preventScroll: true })) }) // la riga sparisce: si riparte dalla prossima
  }
  const vaiA = (n: number) => { setVista(importate.has(n) ? 'importate' : 'tutte'); requestAnimationFrame(() => requestAnimationFrame(() => { const e = document.getElementById(`riga-${n}`); e?.scrollIntoView({ block: 'center' }); e?.focus({ preventScroll: true }) })) }
  const perRiga = new Map(righe.map((r) => [r.riga, r])), cercati = [...finite].reverse().flatMap((n) => perRiga.get(n) ?? []), conTitolo = righe.filter((r) => r.titolo).length
  const comeVa = (r: Riga) => importate.has(r.riga) ? 'importata' : scegliere(r) ? senzaFonte(r) && !r.candidate.length ? 'non trovata' : 'da scegliere' : controllare(r) ? 'da controllare' : `${(n => n === 1 ? '1 fonte' : `${n} fonti`)(new Set([...occupati(r), ...attive(r).map((f) => f.t.sito)]).size)}`
  const scegliRiga = righe.find((r) => r.riga === aperta)
  return <><div className="fila">{testa('Controlla prima di importare')}<button className="b spinge" disabled={attesa} onClick={() => { setErrore(''); setAltro(true) }}>Cambia file</button></div>
    <p className="sec" style={{ marginTop: 4, overflowWrap: 'anywhere' }}>{nome}: {serie(righe.length)}, {nuove} {nuove === 1 ? 'nuova' : 'nuove'} e {righe.length - nuove} già in libreria.{importate.size > 0 && ` Importate finora: ${importate.size}.`}</p>
    <p className="sec">Nelle serie già in libreria l’avanzamento può solo salire. Stato, voto e note che hai scritto in KomaHwa restano.</p>
    {errore && <div className="nota err" role="alert" style={{ marginTop: 14 }}><Ic n="attenzione" /><span>{errore}</span><button className="b bordo spinge" onClick={() => void manda().then(carica)}>Riprova</button></div>}
    {cerca && <section className="pannello" style={{ marginTop: 16 }} aria-label="Ricerca sulle fonti">
      {corso ? <><div className="fila"><p>Titoli cercati: <b>{finite.size} di {conTitolo}</b>{cerca.minuti ? <span className="sec">, ancora circa {cerca.minuti === 1 ? 'un minuto' : `${cerca.minuti} minuti`}</span> : ''}</p><button className="b spinge" disabled={attesa} onClick={() => void comanda('DELETE', '/api/importa/cerca')}>Ferma la ricerca</button></div><div className="barra" role="progressbar" aria-label="Titoli cercati" aria-valuemin={0} aria-valuemax={conTitolo} aria-valuenow={finite.size} style={{ marginTop: 8 }}><i style={{ width: `${conTitolo ? finite.size / conTitolo * 100 : 0}%` }} /></div><p className="sec" style={{ marginTop: 8 }}>Ogni titolo si cerca su tutte le fonti, poi con i suoi altri nomi. Conferma le serie man mano. Puoi chiudere questa pagina: la ricerca continua finché KomaHwa è acceso, e le tue scelte restano.{cerca.lenti.length > 0 && ` ${cerca.lenti.map(nomeDi).join(' e ')}: ${cerca.lenti.length === 1 ? 'risponde' : 'rispondono'} lentamente, i risultati si aggiungono dopo.`}</p>
        <div className="corso-i"><section><h3>In corso</h3><ul>{cerca.attive.map((a) => <li key={a.riga}><Segno s="cerco" /><span><b className="due">{perRiga.get(a.riga)?.titolo}</b><span className="sec">{a.altriNomi ? 'Altri nomi su ' : 'Aspetto '}{a.siti.length > 3 ? `${a.siti.length} fonti` : a.siti.map(nomeDi).join(', ') || 'l’esito'}</span></span></li>)}</ul></section>
          <section><h3>Già cercati</h3>{cercati.length ? <ul tabIndex={0} aria-label="Titoli già cercati">{cercati.map((r) => <li key={r.riga}><button type="button" onClick={() => vaiA(r.riga)}><Segno s={(scegliere(r) || controllare(r)) && !importate.has(r.riga) ? 'vuota' : 'trovata'} /><b className="due">{r.titolo}</b><span className="sec">{comeVa(r)}</span></button></li>)}</ul> : <p className="sec">I primi titoli arrivano tra poco.</p>}</section></div></>
        : daFare.some((r) => r.titolo && !finite.has(r.riga)) ? <div className="fila"><p role="status">Ricerca fermata: cercati {finite.size} titoli su {conTitolo}.</p><button className="b bordo spinge" disabled={attesa} onClick={() => void comanda('POST', '/api/importa/riprendi')}>Riprendi la ricerca</button></div>
        : <p role="status">Ricerca finita. {sicure.length > 0 && `${serie(sicure.length)} ${sicure.length === 1 ? 'è pronta' : 'sono pronte'}: puoi ${sicure.length === 1 ? 'importarla' : 'importarle insieme'} con il pulsante in basso. `}{daScegliere ? `Per ${serie(daScegliere)} serve una tua scelta: le trovi in "Da scegliere".` : !sicure.length && daFare.length ? '' : 'Ogni serie ha una corrispondenza.'}</p>}
      {totali.length > 0 && <fieldset className="fonti-i" style={{ marginTop: 12 }}><legend className="sec">Stesso nome trovato su</legend>{totali.map(([k, x]) => <label key={k} className="fonte-i"><input type="checkbox" checked={x.si === x.n} ref={(e) => { if (e) e.indeterminate = x.si > 0 && x.si < x.n }} onChange={(e) => { const si = e.target.checked; modifica(daFare.filter((r) => r.fonti[k] && !r.fonti[k].dubbia).map((r) => r.riga), (r) => ({ ...r, fonti: { ...r.fonti, [k]: { ...r.fonti[k]!, si } } })) }} />{nomeDi(k)} <span className="sec">{x.n}</span></label>)}</fieldset>}
      {cerca.errori.map((e) => <div className="nota" key={e.sito} style={{ marginTop: 10 }}><Ic n="attenzione" /><span>{nomeDi(e.sito)}: {e.messaggio}</span></div>)}</section>}
    <div className="elenco imp" style={{ marginTop: 16 }}>
      <div className="filtri-cap"><input type="checkbox" aria-label="Seleziona tutte le serie mostrate" disabled={vista === 'importate'} checked={viste.length > 0 && tutteViste} onChange={(e) => { const si = e.target.checked; modifica(viste.filter((r) => r.titolo).map((r) => r.riga), (r) => ({ ...r, scelta: si })) }} />
        <div className="segmenti" role="group" aria-label="Mostra">{([['tutte', 'Tutte'], ['pronte', 'Pronte'], ['scegliere', 'Da scegliere'], ['controllare', 'Da controllare'], ['importate', 'Importate']] as const).map(([k, t]) => <button key={k} className="b" aria-pressed={vista === k} onClick={() => { setVista(k); setToccate(VUOTO) }}>{t} <span className="sec">{ELENCHI[k].length}</span></button>)}</div></div>
      {vista === 'scegliere' && viste.length > 0 && <div className="aiuto-i"><p className="sec">{corso ? 'Qui arrivano man mano le serie che chiedono una tua scelta.' : 'Su queste serie il nome uguale manca, è solo un titolo alternativo oppure compare più volte sullo stesso sito. Controlla il titolo trovato e spunta le fonti giuste, oppure cerca con un altro nome.'}</p>
        {proposte > 0 && <button className="b bordo" onClick={() => { setToccate((x) => new Set([...x, ...viste.map((r) => r.riga)])); modifica(ELENCHI.scegliere.map((r) => r.riga), (r) => ({ ...r, fonti: Object.fromEntries(Object.entries(r.fonti).map(([k, f]) => [k, f.dubbia ? { ...f, si: true, dubbia: false } : f])) })) }}>{proposte === 1 ? 'Spunta la fonte proposta' : `Spunta le ${proposte} fonti proposte`}</button>}</div>}
      {viste.length === 0 ? <p className="sec" style={{ padding: 20 }}>{{ tutte: 'Tutte le serie sono in libreria.', pronte: corso ? 'Le serie pronte compaiono qui man mano.' : 'Nessuna serie pronta.', scegliere: 'Niente da scegliere.', controllare: 'Niente da controllare.', importate: 'Non hai ancora confermato nessuna serie.' }[vista]}</p>
        : <ul>{viste.map((r) => { const avanza = r.gia && cifra(r.letto) > cifra(r.gia.letto), male = !!r.letto && !NUMERO.test(r.letto), t = r.titolo || `Riga ${r.riga} del file`, ferme = occupati(r)
          if (importate.has(r.riga)) return <li key={r.riga} id={`riga-${r.riga}`} tabIndex={-1} className="fatta-i"><Segno s="trovata" /><b>{t}</b><span className="sec">{[...new Set([...ferme, ...attive(r).map((f) => f.t.sito)])].map(nomeDi).join(', ') || 'Senza sorgente'}</span></li>
          return <li key={r.riga} id={`riga-${r.riga}`} tabIndex={-1} className={`riga-i ${r.scelta ? '' : 'spenta'}`}>
          <input type="checkbox" id={`si-${r.riga}`} checked={r.scelta} disabled={!r.titolo} onChange={(e) => cambia(r.riga, { scelta: e.target.checked })} aria-label={`Importa ${t}`} />
          <div className="chi"><label htmlFor={`si-${r.riga}`}>{t}</label>
            {(r.gia?.certa || !r.fonte && r.sito) && <div className="sec">{!r.fonte && r.sito && `${r.sito}, non seguito da KomaHwa. `}{r.gia?.certa && `Già in libreria${avanza ? `, passa dal cap. ${r.gia.letto ?? 0} al ${r.letto}` : ', avanzamento invariato'}`}</div>}
            {r.problemi.length > 0 && <div className="problema"><Ic n="attenzione" />{r.problemi.join('. ')}{r.titolo ? '.' : ': non si può importare.'}</div>}
            {r.gia && !r.gia.certa && <select aria-label={`Cosa fare con ${t}`} value={r.aParte ? 'parte' : 'unisci'} onChange={(e) => cambia(r.riga, { aParte: e.target.value === 'parte' })}><option value="unisci">Unisci a "{r.gia.titolo}", già in libreria</option><option value="parte">Aggiungi come serie a parte</option></select>}
            {r.titolo && <div className="fonti-i" role="group" aria-label={`Fonti di ${t}`}>{ferme.map((k) => <span className="et" key={k}>{nomeDi(k)}</span>)}
              {Object.entries(r.fonti).map(([k, f]) => <label key={k} className="fonte-i" title={f.t.titolo}><input type="checkbox" checked={f.si} disabled={!r.scelta} onChange={(e) => cambia(r.riga, { fonti: { ...r.fonti, [k]: { ...f, si: e.target.checked, dubbia: false } } })} /><span>{nomeDi(k)}{perRicerca(f.t.titolo) !== perRicerca(r.titolo) && `: ${f.t.titolo}`}</span></label>)}
              <button className="b mite" disabled={!r.scelta} aria-label={`Cerca altre fonti per ${t}`} onClick={() => setAperta(r.riga)}><Ic n="cerca" />{incerti(r).length ? `Scegli su ${incerti(r).map(nomeDi).join(', ')}` : attive(r).length || ferme.length ? 'Altre fonti' : 'Scegli una fonte'}</button>
              {finita(r) ? <button className={`b si-i ${senzaFonte(r) ? 'bordo' : 'pieno'}`} disabled={!r.scelta || attesa} aria-busy={conferma === r.riga} aria-label={`Conferma ${t}`} onClick={() => una(r)}>{conferma === r.riga ? 'Importo…' : senzaFonte(r) ? 'Conferma senza fonte' : 'Conferma'}</button> : <span className="sec attesa-i">{inAttesa.has(r.riga) ? <><Segno s="cerco" />Cerco…</> : 'In attesa'}</span>}</div>}</div>
          <label className="v"><span>Stato</span><select value={r.stato} disabled={!r.scelta} onChange={(e) => cambia(r.riga, { stato: e.target.value as StatoLettura })}>{Object.entries(STATI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="v"><span>Letto fino al</span><input id={`cap-${r.riga}`} className="campo" inputMode="decimal" autoComplete="off" value={r.letto ?? ''} disabled={!r.scelta} aria-invalid={male || undefined} onChange={(e) => cambia(r.riga, { letto: e.target.value.trim() })} />{male && <em>Serve un numero</em>}</label>
          <label className="v"><span>Voto</span><select value={r.voto ?? ''} disabled={!r.scelta} onChange={(e) => cambia(r.riga, { voto: e.target.value ? +e.target.value : undefined })}><option value="">Non dato</option>{VOTI.map((v) => <option key={v} value={v}>{votoScritto(v)}</option>)}</select></label></li> })}</ul>}
      {!corso && sospese.length > 1 && <div className="aiuto-i"><p className="sec">Queste serie restano fuori dal pulsante in basso. Confermale una alla volta, oppure tutte insieme con le sole fonti già spuntate.</p><button className="b bordo" disabled={attesa} onClick={() => insieme(sospese)}>Importa {serie(sospese.length)} così come sono</button></div>}</div>
    <div className="piede-i"><label className="fila"><span>Capitoli nuovi</span><select value={scarica} onChange={(e) => { const x = e.target.value as 'nuovi' | 'avvisa'; setScarica(x); void fai(() => chiama('PATCH', '/api/importa/lavoro', { scarica: x })) }}><option value="nuovi">{SCARICA.nuovi}</option><option value="avvisa">{SCARICA.avvisa}</option></select></label>
      {!corso && chiusura(daFare) !== 'no' ? <button className="b pieno" disabled={attesa} onClick={() => void fai(() => concludi(somma))}>{lasciate ? `Concludi senza ${lasciate === 1 ? 'la serie rimasta' : `le ${lasciate} rimaste`}` : 'Concludi'}</button> : <button className="b pieno" disabled={attesa || !sicure.length} aria-busy={conferma === -1} onClick={() => insieme(sicure)}>{conferma === -1 ? 'Importo…' : !sicure.length ? 'Nessuna serie pronta' : sicure.length === 1 ? 'Importa la serie pronta' : `Importa le ${sicure.length} pronte`}</button>}</div>
    {scegliRiga && <ScegliFonti r={scegliRiga} fonti={fonti} nome={nomeDi} chiudi={() => setAperta(null)} cambia={(f) => cambia(scegliRiga.riga, { fonti: f })} />}</>
}

/** Nomi simili già trovati, oppure una ricerca con un altro titolo. Una voce per sito. */
function ScegliFonti({ r, fonti, nome, chiudi, cambia }: { r: Riga; fonti: StatoFonti | undefined; nome(s: string): string; chiudi(): void; cambia(f: Riga['fonti']): void }) {
  const [testo, setTesto] = useState(r.titolo), { r: esito, errore, cerca, invia: ricerca } = useRicerca(), ferme = occupati(r)
  async function invia(e: FormEvent) {
    e.preventDefault(); const q = testo.trim(); if (!q) return
    await ricerca(q, cercabili(fonti).map((f) => f.id))
  }
  const elenco = esito?.trovate ?? r.candidate
  return <Finestra titolo={`Fonti di "${r.titolo}"`} chiudi={chiudi}>
    <form onSubmit={invia} style={{ margin: '14px 0 6px' }}><label className="etichetta" htmlFor="titolo-fonte">Titolo o indirizzo della serie</label>
      <div className="fila" style={{ marginTop: 6, flexWrap: 'nowrap' }}><span className="campo" style={{ flex: 1, minWidth: 0 }}><Ic n="cerca" /><input id="titolo-fonte" data-fuoco value={testo} onChange={(e) => setTesto(e.target.value)} enterKeyHint="search" autoComplete="off" spellCheck={false} /></span><button className="b pieno" disabled={!testo.trim()} aria-busy={cerca}>Cerca</button></div></form>
    {esito && !Object.keys(esito.siti).length ? cerca && <p className="sec" style={{ padding: '10px 0' }}>Leggo l’indirizzo…</p> : <Avanzamento fonti={cercabili(fonti)} siti={esito?.siti} cerca={cerca} />}
    <div className="risultati" aria-live="polite" aria-busy={cerca}>
      {errore && <div className="nota err"><Ic n="attenzione" /><span>{errore}</span></div>}
      {elenco.length === 0 ? !cerca && <p style={{ padding: '16px 0' }}>{esito ? 'Nessuna serie con questo titolo. Prova il nome inglese o quello originale.' : 'Nessun nome simile trovato finora. Cerca con un altro titolo, per esempio quello originale.'}</p>
        : <p className="sec" style={{ padding: '10px 0 4px' }}>{esito ? 'Spunta la stessa serie su più fonti. Vale una voce per fonte.' : 'Già trovate con questo titolo. Vale una voce per fonte.'}</p>}
      {elenco.map((t) => { const f = r.fonti[t.sito], si = !!f?.si && f.t.ref === t.ref, ferma = ferme.includes(t.sito); return <div className={`trovata ${si ? 'si' : ''}`} key={`${t.sito}/${t.ref}`}>
        <label><input type="checkbox" checked={si} disabled={ferma || t.serie !== undefined} onChange={() => cambia({ ...r.fonti, [t.sito]: { t, si: !si } })} aria-label={`${t.titolo} da ${nome(t.sito)}`} /><CopertinaTrovata t={t} />
          <span className="testo"><b className="due">{t.titolo}</b><span className="sec due"><span className="et">{nome(t.sito)}</span>{t.titoliAlt[0] && ` anche ${t.titoliAlt[0]}`}</span></span></label>
        {ferma ? <span className="et">Fonte già scelta</span> : t.serie !== undefined ? <span className="et">Già in libreria</span> : <a className="b solo" href={t.indirizzo} target="_blank" rel="noreferrer noopener" aria-label={`Guarda ${t.titolo} su ${nome(t.sito)}`}><Ic n="esterno" /></a>}</div> })}</div>
    <div className="piede"><button className="b pieno" onClick={chiudi}>Fatto</button></div></Finestra>
}

function Fatto({ x, testa }: { x: EsitoImportazione; testa: React.ReactNode }) {
  const { dati: s } = useDati<StatoImportazione>('/api/importa', ['serie'], true), { dati: fonti } = useDati<StatoFonti>('/api/fonti', ['fonti']), nome = (k: string) => fonti?.fonti.find((f) => f.id === k)?.nome ?? k
  return <>{testa}<section className="pannello" style={{ marginTop: 16, maxWidth: 720 }}>
    <p>{x.nuove ? `${serie(x.nuove)} ${x.nuove === 1 ? 'aggiunta' : 'aggiunte'}.` : 'Nessuna serie nuova.'}{x.unite > 0 && ` ${x.unite} ${x.unite === 1 ? 'era' : 'erano'} già in libreria, ${x.avanzate ? `${x.avanzate} con l’avanzamento aggiornato` : 'con l’avanzamento invariato'}.`}{x.collegate > 0 && ` ${x.collegate} ${x.collegate === 1 ? 'fonte collegata' : 'fonti collegate'}.`}</p>
    {s?.inCorso ? <div style={{ marginTop: 16 }} role="status"><p style={{ marginBottom: 8 }}>Leggo copertine e capitoli dai siti: {s.fatte} di {s.totale}</p><div className="barra"><i style={{ width: `${s.totale ? s.fatte / s.totale * 100 : 0}%` }} /></div><p className="sec" style={{ marginTop: 8 }}>Una richiesta alla volta per sito, per non disturbarli. Puoi chiudere questa pagina.</p></div>
      : s && s.totale > 0 && <p style={{ marginTop: 10 }}>Copertine e capitoli letti dai siti.</p>}
    {s?.errori.map((e) => <div className="nota" key={e.sito} style={{ marginTop: 10 }}><Ic n="attenzione" /><span>{nome(e.sito)}: {e.messaggio}</span></div>)}
    {x.senzaSorgente > 0 && <p style={{ marginTop: 14 }}>{serie(x.senzaSorgente)} senza sorgente: apri ogni scheda per collegarne una.</p>}
    <div className="fila" style={{ marginTop: 18 }}><A className="b pieno" href="/?stato=tutte"><Ic n="libro" />Vai alla libreria</A>{x.senzaSorgente > 0 && <A className="b bordo" href="/?stato=tutte&sito=-">Mostra quelle senza sorgente</A>}</div></section></>
}

/** Nelle altre pagine: c'è un'importazione aperta, e a che punto è. */
export function ImportazioneAperta() {
  const { dati, rileggi } = useDati<StatoImportazione>('/api/importa', ['serie']), l = dati?.lavoro, corre = !!l?.inCorso
  useEffect(() => { if (!corre) return; const t = setInterval(() => void rileggi(), 15_000); return () => clearInterval(t) }, [corre, rileggi])
  if (!l) return null
  return <div className="nota aperta-i"><Segno s={corre ? 'cerco' : 'trovata'} /><span>Importazione da Kenmei: {corre ? `cercati ${l.fatte} titoli su ${l.totale}, ` : ''}{l.restano ? `${serie(l.restano)} da confermare.` : 'tutte le serie sono confermate.'}</span><A className="b bordo spinge" href="/importa">{l.restano ? 'Continua' : 'Concludi'}</A></div>
}
