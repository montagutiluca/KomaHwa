import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { EsitoImportazione, RigaAnteprima, StatoImportazione, StatoRicerca } from '../motore/importa.ts'
import type { StatoLettura } from '../motore/libreria.ts'
import { CopertinaTrovata } from './Aggiungi.tsx'
import { chiama, testoErrore, useDati, type StatoFonti, type Trovata } from './api.ts'
import { A, Finestra, Ic, SCARICA, useAzione } from './base.tsx'
import { perRicerca } from '../comune/numero.ts'
import { STATI, VOTI, votoScritto } from './filtri.ts'

/** Una voce proposta o scelta su un sito. Chi la toglie la vede ancora, spenta. `dubbia`: è uguale solo un titolo alternativo e nessuno ha ancora deciso. */
type Scelta = { t: Trovata; si: boolean; dubbia?: boolean }
type Riga = RigaAnteprima & { scelta: boolean; aParte: boolean; fonti: Record<string, Scelta>; candidate: Trovata[]; /** siti con più voci dello stesso nome */ piu: string[] }
type Vista = 'tutte' | 'controllare' | 'scegliere'
type Cerca = Omit<StatoRicerca, 'trovate'>
const NUMERO = /^\d{1,6}([.,]\d{1,4})?$/
const controllare = (r: Riga) => r.problemi.length > 0 || !!r.gia && !r.gia.certa
const attive = (r: Riga) => Object.values(r.fonti).filter((f) => f.si), occupati = (r: Riga) => [...new Set([...(r.fonte ? [r.fonte.sito] : []), ...(r.gia?.siti ?? [])])]
const incerti = (r: Riga) => r.piu.filter((k) => !r.fonti[k])
const scegliere = (r: Riga) => r.titolo !== '' && (incerti(r).length > 0 || Object.values(r.fonti).some((f) => f.dubbia) || !attive(r).length && occupati(r).length < 2), senzaFonte = (r: Riga) => !attive(r).length && !occupati(r).length
const serie = (n: number) => n === 1 ? '1 serie' : `${n.toLocaleString('it')} serie`
const cifra = (s: string | undefined) => Number((s ?? '').replace(',', '.'))

/** Dal file di Kenmei alla libreria: si guarda, si corregge, poi si salva. */
export function Importa() {
  const [righe, setRighe] = useState<Riga[] | null>(null), [nome, setNome] = useState(''), [errore, setErrore] = useState(''), [legge, setLegge] = useState(false), [vista, setVista] = useState<Vista>('tutte'), [scarica, setScarica] = useState<'nuovi' | 'avvisa'>('nuovi'), [esito, setEsito] = useState<EsitoImportazione | null>(null), [cerca, setCerca] = useState<Cerca | null>(null), [aperta, setAperta] = useState<number | null>(null), [toccate, setToccate] = useState<ReadonlySet<number>>(new Set())
  const file = useRef<HTMLInputElement>(null), titolo = useRef<HTMLHeadingElement>(null), giro = useRef(0), { attesa, fai } = useAzione(), { dati: fonti } = useDati<StatoFonti>('/api/fonti', ['fonti']), nomeDi = (s: string) => fonti?.fonti.find((f) => f.id === s)?.nome ?? s
  useEffect(() => { titolo.current?.focus() }, [righe === null, esito]) // cambia la schermata: chi usa la tastiera riparte dall'alto
  const smetti = () => { if (giro.current) void chiama('DELETE', '/api/importa/cerca').catch(() => {}); giro.current = 0 }
  useEffect(() => smetti, [])

  /** I nomi uguali si propongono già scelti; se in un sito sono più d'uno, decide la persona. */
  async function cercaTutte(l: Riga[]) {
    smetti(); const n = giro.current = Date.now(); let da = 0
    try {
      await chiama('POST', '/api/importa/cerca', { righe: l.filter((r) => r.titolo).map((r) => ({ riga: r.riga, titolo: r.titolo, salta: occupati(r) })) })
      for (;;) {
        const { trovate, ...s } = await chiama<StatoRicerca>('GET', `/api/importa/cerca?da=${da}`); if (giro.current !== n) return
        da += trovate.length; setCerca(s)
        if (trovate.length) { const per = Map.groupBy(trovate, (t) => t.riga); setRighe((x) => x?.map((r) => { const nuove = per.get(r.riga); if (!nuove) return r; const f = { ...r.fonti }; for (const t of nuove) if (t.esatte.length === 1 && !f[t.sito]) f[t.sito] = { t: t.esatte[0]!, si: !t.alternativo, dubbia: !!t.alternativo }; return { ...r, piu: [...r.piu, ...nuove.filter((t) => t.esatte.length > 1).map((t) => t.sito)], fonti: f, candidate: [...r.candidate, ...nuove.flatMap((t) => [...t.esatte, ...t.simili])] } }) ?? x) }
        if (!s.inCorso) return
        await new Promise((ok) => setTimeout(ok, 1500)); if (giro.current !== n) return
      }
    } catch (e) { if (giro.current === n) { setCerca(null); setErrore(`La ricerca si è fermata. ${testoErrore(e)}`) } }
  }
  async function apri(f: File | undefined) {
    if (!f) return
    setLegge(true); setErrore('')
    try { const r = await chiama<{ righe: RigaAnteprima[] }>('POST', '/api/importa/anteprima', { testo: await f.text() }), l = r.righe.map((x): Riga => ({ ...x, scelta: x.titolo !== '', aParte: false, fonti: {}, candidate: [], piu: [] })); setRighe(l); setNome(f.name); setVista('tutte'); setCerca(null); void cercaTutte(l) } catch (e) { setErrore(testoErrore(e)) } finally { setLegge(false) }
  }
  const testa = (t: string) => <h1 ref={titolo} tabIndex={-1} style={{ outline: 0 }}>{t}</h1>
  const totali = useMemo(() => { const m = new Map<string, { n: number; si: number }>(); for (const r of righe ?? []) for (const [k, f] of Object.entries(r.fonti)) if (!f.dubbia) { const x = m.get(k) ?? { n: 0, si: 0 }; x.n++; if (f.si) x.si++; m.set(k, x) } return [...m].sort((a, b) => b[1].n - a[1].n) }, [righe])

  if (esito) return <Fatto x={esito} testa={testa('Importazione completata')} />
  if (!righe) return <>{testa('Importa da Kenmei')}
    <section className="pannello" style={{ marginTop: 16, maxWidth: 720 }}><p>Scegli il file .csv esportato da Kenmei. Vedrai l’elenco delle serie, KomaHwa le cercherà su tutte le fonti e potrai correggere tutto: finché non confermi, la libreria non cambia.</p>
      {errore && <div className="nota err" role="alert" style={{ marginTop: 14 }}><Ic n="attenzione" /><span>{errore}</span></div>}
      <div className="fila" style={{ marginTop: 16 }}><input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { void apri(e.target.files?.[0]); e.target.value = '' }} /><button className="b pieno" disabled={legge} aria-busy={legge} onClick={() => file.current?.click()}><Ic n="cartella" />{legge ? 'Leggo il file…' : 'Scegli il file'}</button></div></section></>

  // Una riga appena decisa resta in "Da scegliere" finché non si cambia elenco: si può ripensarci.
  const cambia = (n: number, x: Partial<Riga>) => { if (x.fonti) setToccate((s) => new Set(s).add(n)); setRighe((l) => l!.map((r) => r.riga === n ? { ...r, ...x } : r)) }
  const viste = righe.filter((r) => vista === 'tutte' || (vista === 'scegliere' ? scegliere(r) || toccate.has(r.riga) : controllare(r))), scelte = righe.filter((r) => r.scelta), sbagliate = scelte.filter((r) => r.letto && !NUMERO.test(r.letto))
  if (vista === 'scegliere') viste.sort((a, b) => Number(senzaFonte(b)) - Number(senzaFonte(a))) // prima quelle che resterebbero senza sorgente
  const nuove = righe.filter((r) => !r.gia).length, proposte = righe.reduce((n, r) => n + Object.values(r.fonti).filter((f) => f.dubbia).length, 0), dubbie = righe.filter(controllare).length, daScegliere = righe.filter(scegliere).length, tutteViste = viste.filter((r) => r.titolo).every((r) => r.scelta), corso = !!cerca?.inCorso
  const invia = () => fai(async () => {
    if (sbagliate.length) { setVista('tutte'); requestAnimationFrame(() => document.getElementById(`cap-${sbagliate[0]!.riga}`)?.focus()); throw new Error(sbagliate.length === 1 ? `Controlla il capitolo di "${sbagliate[0]!.titolo}": serve un numero.` : `${sbagliate.length} capitoli non sono numeri: correggili prima di importare.`) }
    const voci = scelte.map((r) => ({ titolo: r.titolo, stato: r.stato, voto: r.voto, letto: r.letto ? r.letto.replace(',', '.') : undefined, lettoIl: r.lettoIl, note: r.note, etichette: r.etichette, sito: r.sito, indirizzo: r.indirizzo, aParte: r.aParte, altre: attive(r).map((f) => f.t.indirizzo) }))
    const x = await chiama<EsitoImportazione>('POST', '/api/importa', { voci, scarica }); smetti(); setEsito(x); scrollTo(0, 0)
  })
  const scegliRiga = righe.find((r) => r.riga === aperta)
  return <><div className="fila">{testa('Controlla prima di importare')}<button className="b spinge" disabled={attesa} onClick={() => { smetti(); setRighe(null); setErrore(''); setCerca(null) }}>Cambia file</button></div>
    <p className="sec" style={{ marginTop: 4, overflowWrap: 'anywhere' }}>{nome}: {serie(righe.length)}, {nuove} {nuove === 1 ? 'nuova' : 'nuove'} e {righe.length - nuove} già in libreria.</p>
    <p className="sec">Nelle serie già in libreria l’avanzamento può solo salire. Stato, voto e note che hai scritto in KomaHwa restano.</p>
    {errore && <div className="nota err" role="alert" style={{ marginTop: 14 }}><Ic n="attenzione" /><span>{errore}</span><button className="b bordo spinge" onClick={() => { setErrore(''); void cercaTutte(righe) }}>Riprova</button></div>}
    {cerca && <section className="pannello" style={{ marginTop: 16 }} aria-label="Ricerca sulle fonti">
      {corso ? <><p role="status">Cerco ogni serie su tutte le fonti: {cerca.totale ? Math.floor(cerca.fatte / cerca.totale * 100) : 0}%</p><div className="barra" style={{ marginTop: 8 }}><i style={{ width: `${cerca.totale ? cerca.fatte / cerca.totale * 100 : 0}%` }} /></div><p className="sec" style={{ marginTop: 8 }}>Una richiesta alla volta per sito: può volerci qualche minuto. Intanto puoi correggere l’elenco.</p></>
        : <p role="status">Ricerca finita. {daScegliere ? `Per ${serie(daScegliere)} serve una tua scelta: le trovi in "Da scegliere".` : 'Ogni serie ha una corrispondenza.'}</p>}
      {totali.length > 0 && <fieldset className="fonti-i" style={{ marginTop: 12 }}><legend className="sec">Stesso nome trovato su</legend>{totali.map(([k, x]) => <label key={k} className="fonte-i"><input type="checkbox" checked={x.si === x.n} ref={(e) => { if (e) e.indeterminate = x.si > 0 && x.si < x.n }} onChange={(e) => { const si = e.target.checked; setRighe(righe.map((r) => r.fonti[k] && !r.fonti[k].dubbia ? { ...r, fonti: { ...r.fonti, [k]: { ...r.fonti[k], si } } } : r)) }} />{nomeDi(k)} <span className="sec">{x.n}</span></label>)}</fieldset>}
      {cerca.errori.map((e) => <div className="nota" key={e.sito} style={{ marginTop: 10 }}><Ic n="attenzione" /><span>{nomeDi(e.sito)}: {e.messaggio}</span></div>)}</section>}
    <div className="elenco imp" style={{ marginTop: 16 }}>
      <div className="filtri-cap"><input type="checkbox" aria-label="Seleziona tutte le serie mostrate" checked={viste.length > 0 && tutteViste} onChange={(e) => { const si = e.target.checked, n = new Set(viste.map((r) => r.riga)); setRighe(righe.map((r) => n.has(r.riga) && r.titolo ? { ...r, scelta: si } : r)) }} />
        <div className="segmenti" role="group" aria-label="Mostra">{([['tutte', 'Tutte', righe.length], ['controllare', 'Da controllare', dubbie], ['scegliere', 'Da scegliere', daScegliere]] as const).map(([k, t, n]) => <button key={k} className="b" aria-pressed={vista === k} onClick={() => { setVista(k); setToccate(new Set()) }}>{t} <span className="sec">{n}</span></button>)}</div></div>
      {vista === 'scegliere' && viste.length > 0 && <div className="aiuto-i"><p className="sec">{corso ? 'La ricerca è in corso: questo elenco si accorcia man mano.' : 'Su queste serie il nome uguale manca, è solo un titolo alternativo oppure compare più volte sullo stesso sito. Controlla il titolo trovato e spunta le fonti giuste, oppure cerca con un altro nome.'}</p>
        {proposte > 0 && <button className="b bordo" onClick={() => { setToccate((x) => new Set([...x, ...viste.map((r) => r.riga)])); setRighe(righe.map((r) => ({ ...r, fonti: Object.fromEntries(Object.entries(r.fonti).map(([k, f]) => [k, f.dubbia ? { ...f, si: true, dubbia: false } : f])) }))) }}>{proposte === 1 ? 'Spunta la fonte proposta' : `Spunta le ${proposte} fonti proposte`}</button>}</div>}
      {viste.length === 0 ? <p className="sec" style={{ padding: 20 }}>{vista === 'scegliere' ? 'Niente da scegliere.' : 'Niente da controllare.'}</p>
        : <ul>{viste.map((r) => { const avanza = r.gia && cifra(r.letto) > cifra(r.gia.letto), male = !!r.letto && !NUMERO.test(r.letto), t = r.titolo || `Riga ${r.riga} del file`, ferme = occupati(r); return <li key={r.riga} className={`riga-i ${r.scelta ? '' : 'spenta'}`}>
          <input type="checkbox" id={`si-${r.riga}`} checked={r.scelta} disabled={!r.titolo} onChange={(e) => cambia(r.riga, { scelta: e.target.checked })} aria-label={`Importa ${t}`} />
          <div className="chi"><label htmlFor={`si-${r.riga}`}>{t}</label>
            {(r.gia?.certa || !r.fonte && r.sito) && <div className="sec">{!r.fonte && r.sito && `${r.sito}, non seguito da KomaHwa. `}{r.gia?.certa && `Già in libreria${avanza ? `, passa dal cap. ${r.gia.letto ?? 0} al ${r.letto}` : ', avanzamento invariato'}`}</div>}
            {r.problemi.length > 0 && <div className="problema"><Ic n="attenzione" />{r.problemi.join('. ')}{r.titolo ? '.' : ': non si può importare.'}</div>}
            {r.gia && !r.gia.certa && <select aria-label={`Cosa fare con ${t}`} value={r.aParte ? 'parte' : 'unisci'} onChange={(e) => cambia(r.riga, { aParte: e.target.value === 'parte' })}><option value="unisci">Unisci a "{r.gia.titolo}", già in libreria</option><option value="parte">Aggiungi come serie a parte</option></select>}
            {r.titolo && <div className="fonti-i" role="group" aria-label={`Fonti di ${t}`}>{ferme.map((k) => <span className="et" key={k}>{nomeDi(k)}</span>)}
              {Object.entries(r.fonti).map(([k, f]) => <label key={k} className="fonte-i" title={f.t.titolo}><input type="checkbox" checked={f.si} disabled={!r.scelta} onChange={(e) => cambia(r.riga, { fonti: { ...r.fonti, [k]: { ...f, si: e.target.checked, dubbia: false } } })} /><span>{nomeDi(k)}{perRicerca(f.t.titolo) !== perRicerca(r.titolo) && `: ${f.t.titolo}`}</span></label>)}
              <button className="b mite" disabled={!r.scelta} aria-label={`Cerca altre fonti per ${t}`} onClick={() => setAperta(r.riga)}><Ic n="cerca" />{incerti(r).length ? `Scegli su ${incerti(r).map(nomeDi).join(', ')}` : attive(r).length || ferme.length ? 'Altre fonti' : 'Scegli una fonte'}</button></div>}</div>
          <label className="v"><span>Stato</span><select value={r.stato} disabled={!r.scelta} onChange={(e) => cambia(r.riga, { stato: e.target.value as StatoLettura })}>{Object.entries(STATI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="v"><span>Letto fino al</span><input id={`cap-${r.riga}`} className="campo" inputMode="decimal" autoComplete="off" value={r.letto ?? ''} disabled={!r.scelta} aria-invalid={male || undefined} onChange={(e) => cambia(r.riga, { letto: e.target.value.trim() })} />{male && <em>Serve un numero</em>}</label>
          <label className="v"><span>Voto</span><select value={r.voto ?? ''} disabled={!r.scelta} onChange={(e) => cambia(r.riga, { voto: e.target.value ? +e.target.value : undefined })}><option value="">Non dato</option>{VOTI.map((v) => <option key={v} value={v}>{votoScritto(v)}</option>)}</select></label></li> })}</ul>}</div>
    <div className="piede-i">{corso && <span className="sec">Se importi adesso valgono solo le fonti già trovate.</span>}<label className="fila"><span>Capitoli nuovi</span><select value={scarica} onChange={(e) => setScarica(e.target.value as 'nuovi' | 'avvisa')}><option value="nuovi">{SCARICA.nuovi}</option><option value="avvisa">{SCARICA.avvisa}</option></select></label>
      <button className="b pieno" disabled={attesa || !scelte.length} aria-busy={attesa} onClick={() => void invia()}>{attesa ? 'Importo…' : `Importa ${serie(scelte.length)}`}</button></div>
    {scegliRiga && <ScegliFonti r={scegliRiga} nome={nomeDi} chiudi={() => setAperta(null)} cambia={(f) => cambia(scegliRiga.riga, { fonti: f })} />}</>
}

/** Nomi simili già trovati, oppure una ricerca con un altro titolo. Una voce per sito. */
function ScegliFonti({ r, nome, chiudi, cambia }: { r: Riga; nome(s: string): string; chiudi(): void; cambia(f: Riga['fonti']): void }) {
  const [testo, setTesto] = useState(r.titolo), [esito, setEsito] = useState<{ trovate: Trovata[]; errori: { sito: string; messaggio: string }[] } | null>(null), [attesa, setAttesa] = useState(false), [errore, setErrore] = useState(''), ferme = occupati(r)
  async function invia(e: FormEvent) {
    e.preventDefault(); const q = testo.trim(); if (!q || attesa) return
    setAttesa(true); setErrore(''); setEsito(null)
    try { setEsito(/^https?:\/\//i.test(q) ? { trovate: [await chiama<Trovata>('POST', '/api/riconosci', { indirizzo: q })], errori: [] } : await chiama('GET', '/api/cerca?q=' + encodeURIComponent(q))) } catch (x) { setErrore(testoErrore(x)) } finally { setAttesa(false) }
  }
  const elenco = esito?.trovate ?? r.candidate
  return <Finestra titolo={`Fonti di "${r.titolo}"`} chiudi={chiudi}>
    <form onSubmit={invia} style={{ margin: '14px 0 6px' }}><label className="etichetta" htmlFor="titolo-fonte">Titolo o indirizzo della serie</label>
      <div className="fila" style={{ marginTop: 6, flexWrap: 'nowrap' }}><span className="campo" style={{ flex: 1, minWidth: 0 }}><Ic n="cerca" /><input id="titolo-fonte" data-fuoco value={testo} onChange={(e) => setTesto(e.target.value)} enterKeyHint="search" autoComplete="off" spellCheck={false} /></span><button className="b pieno" disabled={attesa || !testo.trim()} aria-busy={attesa}>{attesa ? 'Cerco…' : 'Cerca'}</button></div></form>
    <div className="risultati" aria-live="polite" aria-busy={attesa}>
      {errore && <div className="nota err"><Ic n="attenzione" /><span>{errore}</span></div>}
      {attesa ? <p className="sec" style={{ padding: '16px 0' }}>Chiedo a tutte le fonti, può volerci qualche secondo.</p>
        : elenco.length === 0 ? <p style={{ padding: '16px 0' }}>{esito ? 'Nessuna serie con questo titolo. Prova il nome inglese o quello originale.' : 'Nessun nome simile trovato finora. Cerca con un altro titolo, per esempio quello originale.'}</p>
        : <p className="sec" style={{ padding: '10px 0 4px' }}>{esito ? 'Spunta la stessa serie su più fonti. Vale una voce per fonte.' : 'Già trovate con questo titolo. Vale una voce per fonte.'}</p>}
      {esito?.errori.map((e) => <div className="nota" key={e.sito} style={{ marginTop: 10 }}><Ic n="attenzione" /><span>{nome(e.sito)}: {e.messaggio}</span></div>)}
      {!attesa && elenco.map((t) => { const f = r.fonti[t.sito], si = !!f?.si && f.t.ref === t.ref, ferma = ferme.includes(t.sito); return <div className={`trovata ${si ? 'si' : ''}`} key={`${t.sito}/${t.ref}`}>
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
