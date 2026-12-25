import { useEffect, useRef, useState } from 'react'
import type { EsitoImportazione, RigaAnteprima, StatoImportazione } from '../motore/importa.ts'
import type { StatoLettura } from '../motore/libreria.ts'
import { chiama, testoErrore, useDati, type StatoFonti } from './api.ts'
import { A, Ic, SCARICA, useAzione } from './base.tsx'
import { STATI, VOTI, votoScritto } from './filtri.ts'

type Riga = RigaAnteprima & { scelta: boolean; aParte: boolean }
type Vista = 'tutte' | 'controllare' | 'senza'
const NUMERO = /^\d{1,6}([.,]\d{1,4})?$/
const controllare = (r: Riga) => r.problemi.length > 0 || !!r.gia && !r.gia.certa
const serie = (n: number) => n === 1 ? '1 serie' : `${n.toLocaleString('it')} serie`
const cifra = (s: string | undefined) => Number((s ?? '').replace(',', '.'))

/** Dal file di Kenmei alla libreria: si guarda, si corregge, poi si salva. */
export function Importa() {
  const [righe, setRighe] = useState<Riga[] | null>(null), [nome, setNome] = useState(''), [errore, setErrore] = useState(''), [legge, setLegge] = useState(false), [vista, setVista] = useState<Vista>('tutte'), [scarica, setScarica] = useState<'nuovi' | 'avvisa'>('nuovi'), [esito, setEsito] = useState<EsitoImportazione | null>(null)
  const file = useRef<HTMLInputElement>(null), titolo = useRef<HTMLHeadingElement>(null), { attesa, fai } = useAzione()
  useEffect(() => { titolo.current?.focus() }, [righe === null, esito]) // cambia la schermata: chi usa la tastiera riparte dall'alto

  async function apri(f: File | undefined) {
    if (!f) return
    setLegge(true); setErrore('')
    try { const r = await chiama<{ righe: RigaAnteprima[] }>('POST', '/api/importa/anteprima', { testo: await f.text() }); setRighe(r.righe.map((x) => ({ ...x, scelta: x.titolo !== '', aParte: false }))); setNome(f.name); setVista('tutte') } catch (e) { setErrore(testoErrore(e)) } finally { setLegge(false) }
  }
  const scegli = <><input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { void apri(e.target.files?.[0]); e.target.value = '' }} /></>
  const testa = (t: string) => <h1 ref={titolo} tabIndex={-1} style={{ outline: 0 }}>{t}</h1>

  if (esito) return <Fatto x={esito} testa={testa('Importazione completata')} />
  if (!righe) return <>{testa('Importa da Kenmei')}
    <section className="pannello" style={{ marginTop: 16, maxWidth: 720 }}><p>Scegli il file .csv esportato da Kenmei. Vedrai l’elenco delle serie e potrai correggerlo: finché non confermi, la libreria non cambia.</p>
      {errore && <div className="nota err" role="alert" style={{ marginTop: 14 }}><Ic n="attenzione" /><span>{errore}</span></div>}
      <div className="fila" style={{ marginTop: 16 }}>{scegli}<button className="b pieno" disabled={legge} aria-busy={legge} onClick={() => file.current?.click()}><Ic n="cartella" />{legge ? 'Leggo il file…' : 'Scegli il file'}</button></div></section></>

  const cambia = (n: number, x: Partial<Riga>) => setRighe((l) => l!.map((r) => r.riga === n ? { ...r, ...x } : r))
  const viste = righe.filter((r) => vista === 'tutte' || (vista === 'senza' ? !r.fonte : controllare(r))), scelte = righe.filter((r) => r.scelta), sbagliate = scelte.filter((r) => r.letto && !NUMERO.test(r.letto))
  const nuove = righe.filter((r) => !r.gia).length, senza = righe.filter((r) => !r.fonte).length, dubbie = righe.filter(controllare).length, tutteViste = viste.filter((r) => r.titolo).every((r) => r.scelta)
  const invia = () => fai(async () => {
    if (sbagliate.length) { setVista('tutte'); requestAnimationFrame(() => document.getElementById(`cap-${sbagliate[0]!.riga}`)?.focus()); throw new Error(sbagliate.length === 1 ? `Controlla il capitolo di "${sbagliate[0]!.titolo}": serve un numero.` : `${sbagliate.length} capitoli non sono numeri: correggili prima di importare.`) }
    const voci = scelte.map((r) => ({ titolo: r.titolo, stato: r.stato, voto: r.voto, letto: r.letto ? r.letto.replace(',', '.') : undefined, lettoIl: r.lettoIl, note: r.note, etichette: r.etichette, sito: r.sito, indirizzo: r.indirizzo, aParte: r.aParte }))
    setEsito(await chiama<EsitoImportazione>('POST', '/api/importa', { voci, scarica })); scrollTo(0, 0)
  })
  return <><div className="fila">{testa('Controlla prima di importare')}<button className="b spinge" disabled={attesa} onClick={() => { setRighe(null); setErrore('') }}>Cambia file</button></div>
    <p className="sec" style={{ marginTop: 4, overflowWrap: 'anywhere' }}>{nome}: {serie(righe.length)}, {nuove} {nuove === 1 ? 'nuova' : 'nuove'} e {righe.length - nuove} già in libreria.</p>
    <p className="sec">Nelle serie già in libreria l’avanzamento può solo salire. Stato, voto e note che hai scritto in KomaHwa restano.</p>
    <div className="elenco imp" style={{ marginTop: 16 }}>
      <div className="filtri-cap"><input type="checkbox" aria-label="Seleziona tutte le serie mostrate" checked={viste.length > 0 && tutteViste} onChange={(e) => { const si = e.target.checked, n = new Set(viste.map((r) => r.riga)); setRighe(righe.map((r) => n.has(r.riga) && r.titolo ? { ...r, scelta: si } : r)) }} />
        <div className="segmenti" role="group" aria-label="Mostra">{([['tutte', 'Tutte', righe.length], ['controllare', 'Da controllare', dubbie], ['senza', 'Senza sorgente', senza]] as const).map(([k, t, n]) => <button key={k} className="b" aria-pressed={vista === k} onClick={() => setVista(k)}>{t} <span className="sec">{n}</span></button>)}</div></div>
      {vista === 'senza' && senza > 0 && <p className="sec" style={{ padding: '10px 16px', borderBottom: '1px solid var(--bordo)' }}>KomaHwa non segue questi siti. Le serie entrano con il loro avanzamento, e dopo potrai collegarle a un’altra sorgente.</p>}
      {viste.length === 0 ? <p className="sec" style={{ padding: 20 }}>{vista === 'senza' ? 'Tutte le serie hanno una sorgente.' : 'Niente da controllare.'}</p>
        : <ul>{viste.map((r) => { const avanza = r.gia && cifra(r.letto) > cifra(r.gia.letto), male = !!r.letto && !NUMERO.test(r.letto), t = r.titolo || `Riga ${r.riga} del file`; return <li key={r.riga} className={`riga-i ${r.scelta ? '' : 'spenta'}`}>
          <input type="checkbox" id={`si-${r.riga}`} checked={r.scelta} disabled={!r.titolo} onChange={(e) => cambia(r.riga, { scelta: e.target.checked })} aria-label={`Importa ${t}`} />
          <div className="chi"><label htmlFor={`si-${r.riga}`}>{t}</label>
            <div className="sec">{r.fonte ? `${r.fonte.nome}${r.fonte.modo === 'mano' ? ', si salva a mano' : ''}` : r.sito ? `${r.sito}, non seguito da KomaHwa` : 'Nessun sito indicato'}{r.gia?.certa && ` · Già in libreria${avanza ? `, passa dal cap. ${r.gia.letto ?? 0} al ${r.letto}` : ', avanzamento invariato'}`}</div>
            {r.problemi.length > 0 && <div className="problema"><Ic n="attenzione" />{r.problemi.join('. ')}{r.titolo ? '.' : ': non si può importare.'}</div>}
            {r.gia && !r.gia.certa && <select aria-label={`Cosa fare con ${t}`} value={r.aParte ? 'parte' : 'unisci'} onChange={(e) => cambia(r.riga, { aParte: e.target.value === 'parte' })}><option value="unisci">Unisci a "{r.gia.titolo}", già in libreria</option><option value="parte">Aggiungi come serie a parte</option></select>}</div>
          <label className="v"><span>Stato</span><select value={r.stato} disabled={!r.scelta} onChange={(e) => cambia(r.riga, { stato: e.target.value as StatoLettura })}>{Object.entries(STATI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="v"><span>Letto fino al</span><input id={`cap-${r.riga}`} className="campo" inputMode="decimal" autoComplete="off" value={r.letto ?? ''} disabled={!r.scelta} aria-invalid={male || undefined} onChange={(e) => cambia(r.riga, { letto: e.target.value.trim() })} />{male && <em>Serve un numero</em>}</label>
          <label className="v"><span>Voto</span><select value={r.voto ?? ''} disabled={!r.scelta} onChange={(e) => cambia(r.riga, { voto: e.target.value ? +e.target.value : undefined })}><option value="">Non dato</option>{VOTI.map((v) => <option key={v} value={v}>{votoScritto(v)}</option>)}</select></label></li> })}</ul>}</div>
    <div className="piede-i"><label className="fila"><span>Capitoli nuovi</span><select value={scarica} onChange={(e) => setScarica(e.target.value as 'nuovi' | 'avvisa')}><option value="nuovi">{SCARICA.nuovi}</option><option value="avvisa">{SCARICA.avvisa}</option></select></label>
      <button className="b pieno" disabled={attesa || !scelte.length} aria-busy={attesa} onClick={() => void invia()}>{attesa ? 'Importo…' : `Importa ${serie(scelte.length)}`}</button></div></>
}

function Fatto({ x, testa }: { x: EsitoImportazione; testa: React.ReactNode }) {
  const { dati: s } = useDati<StatoImportazione>('/api/importa', ['serie'], true), { dati: fonti } = useDati<StatoFonti>('/api/fonti', ['fonti']), nome = (k: string) => fonti?.fonti.find((f) => f.id === k)?.nome ?? k
  return <>{testa}<section className="pannello" style={{ marginTop: 16, maxWidth: 720 }}>
    <p>{x.nuove ? `${serie(x.nuove)} ${x.nuove === 1 ? 'aggiunta' : 'aggiunte'}.` : 'Nessuna serie nuova.'}{x.unite > 0 && ` ${x.unite} ${x.unite === 1 ? 'era' : 'erano'} già in libreria, ${x.avanzate ? `${x.avanzate} con l’avanzamento aggiornato` : 'con l’avanzamento invariato'}.`}</p>
    {s?.inCorso ? <div style={{ marginTop: 16 }} role="status"><p style={{ marginBottom: 8 }}>Leggo copertine e capitoli dai siti: {s.fatte} di {s.totale}</p><div className="barra"><i style={{ width: `${s.totale ? s.fatte / s.totale * 100 : 0}%` }} /></div><p className="sec" style={{ marginTop: 8 }}>Una richiesta alla volta per sito, per non disturbarli. Puoi chiudere questa pagina.</p></div>
      : s && s.totale > 0 && <p style={{ marginTop: 10 }}>Copertine e capitoli letti dai siti.</p>}
    {s?.errori.map((e) => <div className="nota" key={e.sito} style={{ marginTop: 10 }}><Ic n="attenzione" /><span>{nome(e.sito)}: {e.messaggio}</span></div>)}
    {x.senzaSorgente > 0 && <p style={{ marginTop: 14 }}>{serie(x.senzaSorgente)} senza sorgente: apri ogni scheda per collegarne una.</p>}
    <div className="fila" style={{ marginTop: 18 }}><A className="b pieno" href="/?stato=tutte"><Ic n="libro" />Vai alla libreria</A>{x.senzaSorgente > 0 && <A className="b bordo" href="/?stato=tutte&sito=-">Mostra quelle senza sorgente</A>}</div></section></>
}
