import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import type { Lingua, Sito } from '../comune/tipi.ts'
import type { Campioni, Immagine } from '../motore/campioni.ts'
import { chiama, testoErrore, type Scheda } from './api.ts'
import { Finestra, Ic, NOME_LINGUA, peso, useAvviso, useAzione } from './base.tsx'

/** Le stesse due scene da ogni sorgente, fianco a fianco. La proposta della stima è già scelta. */
export function ConfrontoVisivo({ s, rileggi, chiudi }: { s: Scheda; rileggi(): Promise<void>; chiudi(): void }) {
  const [lingua, setLingua] = useState<Lingua>(s.lingue[0] ?? 'en'), [d, setD] = useState<Campioni | null>(null), [errore, setErrore] = useState(''), [scelta, setScelta] = useState<Sito>(''), [vera, setVera] = useState(false), [giro, setGiro] = useState(0), avviso = useAvviso(), { attesa, fai } = useAzione()
  const nome = (x: Sito) => s.collegamenti.find((c) => c.sito === x)?.nome ?? x
  useEffect(() => {
    let vivo = true, id = ''; setD(null); setErrore('')
    chiama<Campioni>('POST', `/api/serie/${s.id}/campioni`, { lingua }).then((x) => { id = x.id; if (vivo) { setD(x); setScelta(x.proposta) } else void chiama('DELETE', `/api/campioni/${id}`).catch(() => {}) }, (e) => { if (vivo) setErrore(testoErrore(e)) })
    return () => { vivo = false; if (id) void chiama('DELETE', `/api/campioni/${id}`).catch(() => {}) }
  }, [s.id, lingua, giro])
  const usa = () => fai(async () => {
    const prima = s.fonte, metti = async (sito: Sito | null) => { const r = await chiama<{ spostati: number }>('PUT', `/api/serie/${s.id}/sorgente`, { sito }); await rileggi(); return r.spostati }, n = await metti(scelta)
    avviso(`Ora segui la serie da ${nome(scelta)}.${n ? ` ${n} capitoli in attesa passano a questa sorgente.` : ''}`, { annulla: () => void fai(() => metti(prima)) }); chiudi()
  })
  return <Finestra className="larga" titolo="Scegli la sorgente guardando le immagini" chiudi={chiudi}>
    <div className="fila" style={{ margin: '10px 0 14px' }}>{s.lingue.length > 1 && <select aria-label="Lingua" value={lingua} onChange={(e) => setLingua(e.target.value as Lingua)}>{s.lingue.map((l) => <option key={l} value={l}>{NOME_LINGUA[l]}</option>)}</select>}
      <p className="sec">{d ? `Capitolo ${d.capitolo}, due scene. Scorri dentro le immagini per guardare meglio.` : 'Stesso capitolo da ogni sorgente.'}</p>
      {d && <div className="segmenti spinge" role="group" aria-label="Ingrandimento"><button className="b" aria-pressed={!vera} onClick={() => setVera(false)}>Adatta</button><button className="b" aria-pressed={vera} onClick={() => setVera(true)}>Dimensione reale</button></div>}</div>
    {errore ? <div className="nota err" role="alert"><Ic n="attenzione" /><span>{errore}</span><button className="b spinge" onClick={() => setGiro(giro + 1)}><Ic n="riprova" />Riprova</button></div>
      : !d ? <div role="status" className="attesa-v"><div className="ossa" /><p>Scarico due immagini da ogni sorgente.</p><p className="sec">La prima volta misuro anche il capitolo intero: può volerci un minuto. Puoi chiudere, non si perde nulla.</p></div>
      : <><div className="fonti-v" role="radiogroup" aria-label="Sorgente">{d.fonti.map((f) => <label className="fonte-v" key={f.sito}><span className="fila"><input type="radio" name="fonte" checked={scelta === f.sito} onChange={() => setScelta(f.sito)} /><b>{nome(f.sito)}</b>{f.sito === d.proposta && <span className="et ok">Proposta dalla stima</span>}<span className="sec spinge">Qualità {f.punteggio}</span></span>
          {f.immagini.map((i, n) => <Vista key={n} i={i} src={`/api/campioni/${d.id}/${i.n}`} vera={vera} alt={`Scena ${n + 1} da ${nome(f.sito)}`} />)}
          <span className="sec">{f.immagini[0]!.larghezza} px di larghezza, {peso(f.immagini[0]!.byte)} la prima pagina{f.incompleta && '. Al capitolo mancano pagine'}</span></label>)}</div>
        {d.errori.map((e) => <div className="nota" key={e.sito} style={{ marginTop: 12 }}><Ic n="attenzione" /><span>{nome(e.sito)}: {e.messaggio}</span></div>)}</>}
    <div className="piede"><button className="b" onClick={chiudi}>Annulla</button><button className="b pieno" disabled={!d || attesa} aria-busy={attesa} onClick={usa}><Ic n="spunta" />{d ? `Usa ${nome(scelta)}` : 'Usa questa sorgente'}</button></div></Finestra>
}

function Vista({ i, src, vera, alt }: { i: Immagine; src: string; vera: boolean; alt: string }) {
  const r = useRef<HTMLSpanElement>(null)
  const centra = (e?: SyntheticEvent) => { const v = r.current, m = (e?.currentTarget ?? v?.firstElementChild) as HTMLImageElement | null; if (v && m) { v.scrollTop = i.frazione * m.clientHeight - v.clientHeight / 2; v.scrollLeft = (m.clientWidth - v.clientWidth) / 2 } }
  useEffect(() => centra(), [vera])
  return <span className="vista" ref={r}><img src={src} alt={alt} onLoad={centra} style={{ width: vera ? i.larghezza : '100%', aspectRatio: `${i.larghezza} / ${i.altezza}` }} /></span>
}
