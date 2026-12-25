import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { EsitoImportazione, RigaAnteprima, StatoImportazione, StatoRicerca } from '../motore/importa.ts'
import type { StatoLettura } from '../motore/libreria.ts'
import { CopertinaTrovata } from './Aggiungi.tsx'
import { chiama, testoErrore, useDati, type StatoFonti, type Trovata } from './api.ts'
import { A, Finestra, Ic, SCARICA, useAvviso, useAzione } from './base.tsx'
import { perRicerca } from '../comune/numero.ts'
import { Avanzamento, cercabili, Segno } from './Avanzamento.tsx'
import { useRicerca } from './ricerca.ts'
import { STATI, VOTI, votoScritto } from './filtri.ts'

/** Una voce proposta o scelta su un sito. Chi la toglie la vede ancora, spenta. `dubbia`: è uguale solo un titolo alternativo e nessuno ha ancora deciso. */
type Scelta = { t: Trovata; si: boolean; dubbia?: boolean }
type Riga = RigaAnteprima & { scelta: boolean; aParte: boolean; fonti: Record<string, Scelta>; candidate: Trovata[]; /** siti con più voci dello stesso nome */ piu: string[] }
type Vista = 'tutte' | 'pronte' | 'controllare' | 'scegliere' | 'importate'
type Cerca = Omit<StatoRicerca, 'trovate'>
const NUMERO = /^\d{1,6}([.,]\d{1,4})?$/
const controllare = (r: Riga) => r.problemi.length > 0 || !!r.gia && !r.gia.certa
const attive = (r: Riga) => Object.values(r.fonti).filter((f) => f.si), occupati = (r: Riga) => [...new Set([...(r.fonte ? [r.fonte.sito] : []), ...(r.gia?.siti ?? [])])]
const incerti = (r: Riga) => r.piu.filter((k) => !r.fonti[k])
const scegliere = (r: Riga) => r.titolo !== '' && (incerti(r).length > 0 || Object.values(r.fonti).some((f) => f.dubbia) || !attive(r).length && occupati(r).length < 2), senzaFonte = (r: Riga) => !attive(r).length && !occupati(r).length
const serie = (n: number) => n === 1 ? '1 serie' : `${n.toLocaleString('it')} serie`
const cifra = (s: string | undefined) => Number((s ?? '').replace(',', '.'))

/** La ricerca dura: cambiando pagina non si perde né l'elenco né il lavoro fatto. */
type Lavoro = { righe: Riga[]; nome: string; finite: ReadonlySet<number>; importate: ReadonlySet<number>; somma: EsitoImportazione; giro: number; cerca: Cerca | null; scarica: 'nuovi' | 'avvisa' }
let lavoro: Lavoro | null = null
const ZERO: EsitoImportazione = { nuove: 0, unite: 0, avanzate: 0, collegate: 0, senzaSorgente: 0 }
const VUOTO: ReadonlySet<number> = new Set()

/** Dal file di Kenmei alla libreria: si guarda, si corregge e si conferma, una serie alla volta o tutte insieme. */
export function Importa() {
  const [righe, setRighe] = useState<Riga[] | null>(lavoro?.righe ?? null), [nome, setNome] = useState(lavoro?.nome ?? ''), [errore, setErrore] = useState(''), [legge, setLegge] = useState(false), [vista, setVista] = useState<Vista>('tutte'), [scarica, setScarica] = useState<'nuovi' | 'avvisa'>(lavoro?.scarica ?? 'nuovi'), [esito, setEsito] = useState<EsitoImportazione | null>(null), [cerca, setCerca] = useState<Cerca | null>(lavoro?.cerca ?? null), [aperta, setAperta] = useState<number | null>(null), [toccate, setToccate] = useState<ReadonlySet<number>>(VUOTO)
  const [finite, setFinite] = useState(lavoro?.finite ?? VUOTO), [importate, setImportate] = useState(lavoro?.importate ?? VUOTO), [somma, setSomma] = useState(lavoro?.somma ?? ZERO), [conferma, setConferma] = useState(0)
  const file = useRef<HTMLInputElement>(null), titolo = useRef<HTMLHeadingElement>(null), giro = useRef(0), motore = useRef(lavoro?.giro ?? 0), avviso = useAvviso(), { attesa, fai } = useAzione(), { dati: fonti } = useDati<StatoFonti>('/api/fonti', ['fonti']), nomeDi = (s: string) => fonti?.fonti.find((f) => f.id === s)?.nome ?? s
  useEffect(() => { titolo.current?.focus() }, [righe === null, esito]) // cambia la schermata: chi usa la tastiera riparte dall'alto
  const smetti = () => { if (motore.current) void chiama('DELETE', '/api/importa/cerca').catch(() => {}); giro.current = motore.current = 0 }
  useEffect(() => { if (lavoro?.cerca?.inCorso) void segui(lavoro.giro); return () => { giro.current = 0 } }, [])
  useEffect(() => { lavoro = righe && !esito ? { righe, nome, finite, importate, somma, giro: motore.current, cerca, scarica } : null }, [righe, nome, finite, importate, somma, cerca, scarica, esito])
  const inCorso = !!cerca?.inCorso
  useEffect(() => { if (!inCorso) return; const f = (e: Event) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f) }, [inCorso]) // ricaricando si perderebbe l'elenco

  async function cercaTutte(l: Riga[]) {
    smetti(); const n = giro.current = Date.now()
    try { const g = await chiama<{ giro: number }>('POST', '/api/importa/cerca', { righe: l.filter((r) => r.titolo).map((r) => ({ riga: r.riga, titolo: r.titolo, salta: occupati(r) })) }); if (giro.current !== n) return; motore.current = g.giro; await segui(g.giro) }
    catch (e) { if (giro.current === n) { setCerca(null); setErrore(`La ricerca si è fermata. ${testoErrore(e)}`) } }
  }
  /** I nomi uguali si propongono già scelti; se in un sito sono più d'uno, decide la persona. Rileggere dall'inizio non cambia ciò che è già deciso. */
  async function segui(g: number) {
    const n = giro.current = Date.now(); let da = 0
    try {
      for (;;) {
        const { trovate, ...s } = await chiama<StatoRicerca>('GET', `/api/importa/cerca?da=${da}`); if (giro.current !== n) return
        if (s.giro !== g) throw new Error('Ne è partita un’altra, oppure KomaHwa è stato riavviato.')
        da += trovate.length; setCerca(s); setFinite((x) => s.finite.every((y) => x.has(y)) ? x : new Set([...x, ...s.finite]))
        if (trovate.length) { const per = Map.groupBy(trovate, (t) => t.riga); setRighe((x) => x?.map((r) => { const nuove = per.get(r.riga); if (!nuove) return r; const f = { ...r.fonti }; for (const t of nuove) if (t.esatte.length === 1 && !f[t.sito]) f[t.sito] = { t: t.esatte[0]!, si: !t.alternativo, dubbia: !!t.alternativo }; return { ...r, piu: [...new Set([...r.piu, ...nuove.filter((t) => t.esatte.length > 1).map((t) => t.sito)])], fonti: f, candidate: [...new Map([...r.candidate, ...nuove.flatMap((t) => [...t.esatte, ...t.simili])].map((t) => [`${t.sito}/${t.ref}`, t])).values()] } }) ?? x) }
        if (!s.inCorso) return
        await new Promise((ok) => setTimeout(ok, 1500)); if (giro.current !== n) return
      }
    } catch (e) { if (giro.current === n) { motore.current = 0; setCerca(null); setErrore(`La ricerca si è fermata. ${testoErrore(e)}`) } }
  }
  async function apri(f: File | undefined) {
    if (!f) return
    setLegge(true); setErrore('')
    try { const r = await chiama<{ righe: RigaAnteprima[] }>('POST', '/api/importa/anteprima', { testo: await f.text() }), l = r.righe.map((x): Riga => ({ ...x, scelta: x.titolo !== '', aParte: false, fonti: {}, candidate: [], piu: [] })); setRighe(l); setNome(f.name); setVista('tutte'); setCerca(null); setFinite(VUOTO); setImportate(VUOTO); setSomma(ZERO); void cercaTutte(l) } catch (e) { setErrore(testoErrore(e)) } finally { setLegge(false) }
  }
  const testa = (t: string) => <h1 ref={titolo} tabIndex={-1} style={{ outline: 0 }}>{t}</h1>
  const totali = useMemo(() => { const m = new Map<string, { n: number; si: number }>(); for (const r of righe ?? []) if (!importate.has(r.riga)) for (const [k, f] of Object.entries(r.fonti)) if (!f.dubbia) { const x = m.get(k) ?? { n: 0, si: 0 }; x.n++; if (f.si) x.si++; m.set(k, x) } return [...m].sort((a, b) => b[1].n - a[1].n) }, [righe, importate])

  if (esito) return <Fatto x={esito} testa={testa('Importazione completata')} />
  if (!righe) return <>{testa('Importa da Kenmei')}
    <section className="pannello" style={{ marginTop: 16, maxWidth: 720 }}><p>Scegli il file .csv esportato da Kenmei. Vedrai l’elenco delle serie, KomaHwa le cercherà su tutte le fonti, anche con i loro altri nomi, e potrai confermarle man mano: finché non confermi una serie, la libreria non cambia.</p>
      {errore && <div className="nota err" role="alert" style={{ marginTop: 14 }}><Ic n="attenzione" /><span>{errore}</span></div>}
      <div className="fila" style={{ marginTop: 16 }}><input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { void apri(e.target.files?.[0]); e.target.value = '' }} /><button className="b pieno" disabled={legge} aria-busy={legge} onClick={() => file.current?.click()}><Ic n="cartella" />{legge ? 'Leggo il file…' : 'Scegli il file'}</button></div></section></>

  // Una riga appena decisa resta in "Da scegliere" finché non si cambia elenco: si può ripensarci.
  const cambia = (n: number, x: Partial<Riga>) => { if (x.fonti) setToccate((s) => new Set(s).add(n)); setRighe((l) => l!.map((r) => r.riga === n ? { ...r, ...x } : r)) }
  const corso = inCorso, daFare = righe.filter((r) => !importate.has(r.riga)), finita = (r: Riga) => !corso || !r.titolo || finite.has(r.riga), pronta = (r: Riga) => r.scelta && !!r.titolo && finita(r) && !scegliere(r) && !controllare(r) && !senzaFonte(r)
  const ELENCHI: Record<Vista, Riga[]> = { tutte: daFare, pronte: daFare.filter(pronta), controllare: daFare.filter(controllare), scegliere: daFare.filter((r) => finita(r) && scegliere(r)), importate: righe.filter((r) => importate.has(r.riga)) }
  const viste = vista === 'scegliere' ? daFare.filter((r) => finita(r) && scegliere(r) || toccate.has(r.riga)) : ELENCHI[vista], scelte = corso ? ELENCHI.pronte : daFare.filter((r) => r.scelta)
  if (vista === 'scegliere') viste.sort((a, b) => Number(senzaFonte(b)) - Number(senzaFonte(a))) // prima quelle che resterebbero senza sorgente
  const nuove = righe.filter((r) => !r.gia).length, proposte = ELENCHI.scegliere.reduce((n, r) => n + Object.values(r.fonti).filter((f) => f.dubbia).length, 0), daScegliere = ELENCHI.scegliere.length, tutteViste = viste.filter((r) => r.titolo).every((r) => r.scelta)
  const invia = (l: Riga[]) => fai(async () => {
    const sbagliate = l.filter((r) => r.letto && !NUMERO.test(r.letto))
    if (sbagliate.length) { if (!viste.includes(sbagliate[0]!)) setVista('tutte'); requestAnimationFrame(() => document.getElementById(`cap-${sbagliate[0]!.riga}`)?.focus()); throw new Error(sbagliate.length === 1 ? `Controlla il capitolo di "${sbagliate[0]!.titolo}": serve un numero.` : `${sbagliate.length} capitoli non sono numeri: correggili prima di importare.`) }
    const voci = l.map((r) => ({ titolo: r.titolo, stato: r.stato, voto: r.voto, letto: r.letto ? r.letto.replace(',', '.') : undefined, lettoIl: r.lettoIl, note: r.note, etichette: r.etichette, sito: r.sito, indirizzo: r.indirizzo, aParte: r.aParte, altre: attive(r).map((f) => f.t.indirizzo) }))
    const x = await chiama<EsitoImportazione>('POST', '/api/importa', { voci, scarica }), tot = Object.fromEntries(Object.entries(x).map(([k, n]) => [k, n + somma[k as keyof EsitoImportazione]])) as EsitoImportazione, fatte = new Set([...importate, ...l.map((r) => r.riga)])
    setSomma(tot); setImportate(fatte)
    if (!corso && !righe.some((r) => r.scelta && !fatte.has(r.riga))) { smetti(); setEsito(tot); scrollTo(0, 0) }
  })
  const inAttesa = new Set(cerca?.attive.map((a) => a.riga))
  const una = (r: Riga) => {
    const dopo = viste[viste.indexOf(r) + 1]?.riga; setConferma(r.riga)
    void invia([r]).then((ok) => { setConferma(0); if (!ok) return; avviso(`"${r.titolo}" è nella tua libreria.`); if (dopo) requestAnimationFrame(() => document.getElementById(`riga-${dopo}`)?.focus({ preventScroll: true })) }) // la riga sparisce: si riparte dalla prossima
  }
  const vaiA = (n: number) => { setVista(importate.has(n) ? 'importate' : 'tutte'); requestAnimationFrame(() => requestAnimationFrame(() => { const e = document.getElementById(`riga-${n}`); e?.scrollIntoView({ block: 'center' }); e?.focus({ preventScroll: true }) })) }
  const perRiga = new Map(righe.map((r) => [r.riga, r])), cercati = [...finite].reverse().flatMap((n) => perRiga.get(n) ?? []), conTitolo = righe.filter((r) => r.titolo).length
  const comeVa = (r: Riga) => importate.has(r.riga) ? 'importata' : scegliere(r) ? senzaFonte(r) && !r.candidate.length ? 'non trovata' : 'da scegliere' : controllare(r) ? 'da controllare' : `${(n => n === 1 ? '1 fonte' : `${n} fonti`)(new Set([...occupati(r), ...attive(r).map((f) => f.t.sito)]).size)}`
  const scegliRiga = righe.find((r) => r.riga === aperta)
  return <><div className="fila">{testa('Controlla prima di importare')}<button className="b spinge" disabled={attesa} onClick={() => { smetti(); setRighe(null); setErrore(''); setCerca(null); setFinite(VUOTO); setImportate(VUOTO) }}>Cambia file</button></div>
    <p className="sec" style={{ marginTop: 4, overflowWrap: 'anywhere' }}>{nome}: {serie(righe.length)}, {nuove} {nuove === 1 ? 'nuova' : 'nuove'} e {righe.length - nuove} già in libreria.{importate.size > 0 && ` Importate finora: ${importate.size}.`}</p>
    <p className="sec">Nelle serie già in libreria l’avanzamento può solo salire. Stato, voto e note che hai scritto in KomaHwa restano.</p>
    {errore && <div className="nota err" role="alert" style={{ marginTop: 14 }}><Ic n="attenzione" /><span>{errore}</span><button className="b bordo spinge" onClick={() => { setErrore(''); void cercaTutte(daFare.filter((r) => !finite.has(r.riga))) }}>Riprova la ricerca</button></div>}
    {cerca && <section className="pannello" style={{ marginTop: 16 }} aria-label="Ricerca sulle fonti">
      {corso ? <><div className="fila"><p>Titoli cercati: <b>{finite.size} di {conTitolo}</b>{cerca.minuti ? <span className="sec">, ancora circa {cerca.minuti === 1 ? 'un minuto' : `${cerca.minuti} minuti`}</span> : ''}</p><button className="b spinge" onClick={() => { smetti(); setCerca((c) => c && { ...c, inCorso: false, attive: [] }) }}>Ferma la ricerca</button></div><div className="barra" role="progressbar" aria-label="Titoli cercati" aria-valuemin={0} aria-valuemax={conTitolo} aria-valuenow={finite.size} style={{ marginTop: 8 }}><i style={{ width: `${conTitolo ? finite.size / conTitolo * 100 : 0}%` }} /></div><p className="sec" style={{ marginTop: 8 }}>Ogni titolo si cerca su tutte le fonti, poi con i suoi altri nomi. Conferma le serie man mano: puoi anche cambiare pagina, la ricerca continua.{cerca.lenti.length > 0 && ` ${cerca.lenti.map(nomeDi).join(' e ')}: ${cerca.lenti.length === 1 ? 'risponde' : 'rispondono'} lentamente, i risultati si aggiungono dopo.`}</p>
        <div className="corso-i"><section><h3>In corso</h3><ul>{cerca.attive.map((a) => <li key={a.riga}><Segno s="cerco" /><span><b className="due">{perRiga.get(a.riga)?.titolo}</b><span className="sec">{a.altriNomi ? 'Altri nomi su ' : 'Aspetto '}{a.siti.length > 3 ? `${a.siti.length} fonti` : a.siti.map(nomeDi).join(', ') || 'l’esito'}</span></span></li>)}</ul></section>
          <section><h3>Già cercati</h3>{cercati.length ? <ul tabIndex={0} aria-label="Titoli già cercati">{cercati.map((r) => <li key={r.riga}><button type="button" onClick={() => vaiA(r.riga)}><Segno s={(scegliere(r) || controllare(r)) && !importate.has(r.riga) ? 'vuota' : 'trovata'} /><b className="due">{r.titolo}</b><span className="sec">{comeVa(r)}</span></button></li>)}</ul> : <p className="sec">I primi titoli arrivano tra poco.</p>}</section></div></>
        : daFare.some((r) => r.titolo && !finite.has(r.riga)) ? <div className="fila"><p role="status">Ricerca fermata: cercati {finite.size} titoli su {conTitolo}.</p><button className="b bordo spinge" onClick={() => void cercaTutte(daFare.filter((r) => !finite.has(r.riga)))}>Riprendi la ricerca</button></div>
        : <p role="status">Ricerca finita. {daScegliere ? `Per ${serie(daScegliere)} serve una tua scelta: le trovi in "Da scegliere".` : 'Ogni serie ha una corrispondenza.'}</p>}
      {totali.length > 0 && <fieldset className="fonti-i" style={{ marginTop: 12 }}><legend className="sec">Stesso nome trovato su</legend>{totali.map(([k, x]) => <label key={k} className="fonte-i"><input type="checkbox" checked={x.si === x.n} ref={(e) => { if (e) e.indeterminate = x.si > 0 && x.si < x.n }} onChange={(e) => { const si = e.target.checked; setRighe(righe.map((r) => r.fonti[k] && !r.fonti[k].dubbia && !importate.has(r.riga) ? { ...r, fonti: { ...r.fonti, [k]: { ...r.fonti[k], si } } } : r)) }} />{nomeDi(k)} <span className="sec">{x.n}</span></label>)}</fieldset>}
      {cerca.errori.map((e) => <div className="nota" key={e.sito} style={{ marginTop: 10 }}><Ic n="attenzione" /><span>{nomeDi(e.sito)}: {e.messaggio}</span></div>)}</section>}
    <div className="elenco imp" style={{ marginTop: 16 }}>
      <div className="filtri-cap"><input type="checkbox" aria-label="Seleziona tutte le serie mostrate" disabled={vista === 'importate'} checked={viste.length > 0 && tutteViste} onChange={(e) => { const si = e.target.checked, n = new Set(viste.map((r) => r.riga)); setRighe(righe.map((r) => n.has(r.riga) && r.titolo ? { ...r, scelta: si } : r)) }} />
        <div className="segmenti" role="group" aria-label="Mostra">{([['tutte', 'Tutte'], ['pronte', 'Pronte'], ['scegliere', 'Da scegliere'], ['controllare', 'Da controllare'], ['importate', 'Importate']] as const).map(([k, t]) => <button key={k} className="b" aria-pressed={vista === k} onClick={() => { setVista(k); setToccate(VUOTO) }}>{t} <span className="sec">{ELENCHI[k].length}</span></button>)}</div></div>
      {vista === 'scegliere' && viste.length > 0 && <div className="aiuto-i"><p className="sec">{corso ? 'Qui arrivano man mano le serie che chiedono una tua scelta.' : 'Su queste serie il nome uguale manca, è solo un titolo alternativo oppure compare più volte sullo stesso sito. Controlla il titolo trovato e spunta le fonti giuste, oppure cerca con un altro nome.'}</p>
        {proposte > 0 && <button className="b bordo" onClick={() => { setToccate((x) => new Set([...x, ...viste.map((r) => r.riga)])); { const n = new Set(ELENCHI.scegliere.map((r) => r.riga)); setRighe(righe.map((r) => n.has(r.riga) ? { ...r, fonti: Object.fromEntries(Object.entries(r.fonti).map(([k, f]) => [k, f.dubbia ? { ...f, si: true, dubbia: false } : f])) } : r)) } }}>{proposte === 1 ? 'Spunta la fonte proposta' : `Spunta le ${proposte} fonti proposte`}</button>}</div>}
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
          <label className="v"><span>Voto</span><select value={r.voto ?? ''} disabled={!r.scelta} onChange={(e) => cambia(r.riga, { voto: e.target.value ? +e.target.value : undefined })}><option value="">Non dato</option>{VOTI.map((v) => <option key={v} value={v}>{votoScritto(v)}</option>)}</select></label></li> })}</ul>}</div>
    <div className="piede-i"><label className="fila"><span>Capitoli nuovi</span><select value={scarica} onChange={(e) => setScarica(e.target.value as 'nuovi' | 'avvisa')}><option value="nuovi">{SCARICA.nuovi}</option><option value="avvisa">{SCARICA.avvisa}</option></select></label>
      <button className="b pieno" disabled={attesa || !scelte.length} aria-busy={attesa} onClick={() => void invia(scelte)}>{attesa && !conferma ? 'Importo…' : corso ? scelte.length === 1 ? 'Importa la serie pronta' : `Importa le ${scelte.length} pronte` : `Importa ${serie(scelte.length)}`}</button></div>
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
