import { useEffect, useState } from 'react'
import type { Automatica, Originali, SerieSpazio, StatoCompressione } from '../motore/comprimi.ts'
import { chiama, useDati } from './api.ts'
import { app } from './app.ts'
import { A, capitoli, Copertina, Errore, Finestra, Ic, Ossa, peso, useAzione, useAvviso } from './base.tsx'
import { COMPUTER, INSIEME, useGuasto } from './comprimi/compressore.ts'
import { durata } from './testi.ts'

type Dati = { usato: number; capitoli: number; libera: number; serie: SerieSpazio[] }
const n = (x: number) => x.toLocaleString('it'), quante = (x: number, una: string, tante: string) => `${n(x)} ${x === 1 ? una : tante}`
/** Secondi di lavoro per una pagina, misurati su pagine vere. */
const A_PAGINA = 4, GIORNI_CESTINO = 30, giorno = (t: number) => new Date(t).toLocaleDateString('it', { day: 'numeric', month: 'long' })
const useSpazio = () => useDati<Dati>('/api/compressione/spazio', ['serie'])
const useStato = () => useDati<StatoCompressione>('/api/compressione', ['compressione'])

/** Prima di comprimere: quanto si libera, dove finiscono gli originali, quanto ci vuole. */
export function Comprimi({ serie, chiudi }: { serie: number[]; chiudi(fatto: boolean): void }) {
  const { dati, errore, rileggi } = useSpazio(), [originali, setOriginali] = useState<Originali>('cestino'), { attesa, fai } = useAzione(), avviso = useAvviso()
  if (!COMPUTER) return <Finestra className="conferma" titolo="Si comprime dal computer" chiudi={() => chiudi(false)}><p>Convertire le pagine è pesante: lo fa il processore del PC, non il telefono né il NAS.</p><p>Apri KomaHwa sul PC, scegli le serie e premi Comprimi. Dal telefono puoi seguire a che punto è.</p><div className="piede"><button className="b pieno" onClick={() => chiudi(false)}>Ho capito</button></div></Finestra>
  const s = dati?.serie.filter((x) => serie.includes(x.id)) ?? [], somma = (k: 'byte' | 'libera' | 'pagine') => s.reduce((t, x) => t + x[k], 0), pagine = somma('pagine')
  const avvia = () => fai(async () => { const r = await chiama<{ pagine: number }>('POST', '/api/compressione', { serie, originali }); if (!r.pagine) avviso('Queste serie sono già in lavorazione.'); chiudi(true) })
  return <Finestra className="conferma" titolo={`Comprimere ${serie.length === 1 ? 'la serie' : `${n(serie.length)} serie`}?`} chiudi={() => chiudi(false)}>
    {!dati ? errore ? <Errore testo={errore} rileggi={rileggi} /> : <p role="status">Guardo le pagine…</p>
      : !pagine ? <p role="status">Non c’è niente da comprimere: le pagine sono già leggere.</p>
      : <><div className="prima"><div><span className="sec">Oggi</span><strong>{peso(somma('byte'))}</strong></div><Ic n="avanti" /><div><span>Dopo, circa</span><strong>{peso(somma('byte') - somma('libera'))}</strong></div></div>
        <p>Le pagine JPEG e PNG diventano AVIF: a occhio non si vede differenza. Quelle già leggere restano come sono, quelle altissime si dividono in più pagine.</p>
        <fieldset className="scelte" style={{ marginTop: 16 }}><legend>Pagine originali</legend>{([app ? ['cestino', 'Nel Cestino di Windows', 'Puoi tornare indietro. Lo spazio si libera quando svuoti il Cestino'] : ['cestino', `Nel Cestino per ${GIORNI_CESTINO} giorni`, 'Puoi tornare indietro. Lo spazio si libera quando il Cestino si svuota'], ['elimina', 'Eliminale subito', 'Lo spazio si libera adesso, ma non si torna indietro']] as [Originali, string, string][]).map(([k, t, d]) => <label key={k}><input type="radio" name="originali" checked={originali === k} onChange={() => setOriginali(k)} /><span><b style={{ fontWeight: 600 }}>{t}</b><br /><span className="sec">{d}</span></span></label>)}</fieldset>
        <p className="sec">Su questo PC {durata(pagine * A_PAGINA / INSIEME)}. {app ? 'Puoi leggere intanto. Se esci da KomaHwa, riprende da dov’era.' : 'Puoi leggere intanto, ma tieni aperta una scheda di KomaHwa: se la chiudi, riprende da dov’era.'} La serie che stai leggendo aspetta che tu smetta.</p></>}
    <div className="piede"><button className="b" onClick={() => chiudi(false)}>{pagine || !dati ? 'Annulla' : 'Chiudi'}</button>{pagine > 0 && <button className="b pieno" disabled={attesa} aria-busy={attesa} onClick={avvia}><Ic n="comprimi" />Comprimi</button>}</div></Finestra>
}

export function Spazio() {
  const { dati: d, errore, rileggi } = useSpazio(), { dati: st, rileggi: rileggiStato } = useStato(), [scelte, setScelte] = useState<Set<number>>(new Set()), [finestra, setFinestra] = useState(false), { attesa, fai } = useAzione(), guasto = useGuasto(), fatte = (st?.giro?.fatte ?? 0) + (st?.giro?.lasciate ?? 0), finito = st?.giro?.finito
  useEffect(() => { document.title = 'Spazio · KomaHwa'; return () => { document.title = 'KomaHwa' } }, [])
  // I conti passano tutto l'archivio: si rifanno ogni cento pagine e alla fine, non a ogni pagina.
  useEffect(() => { if (st) void rileggi() }, [Math.floor(fatte / 100), finito, Math.ceil((st?.altre ?? 0) / 100)])
  const testa = <><div className="fila"><A className="b" href="/impostazioni"><Ic n="indietro" />Impostazioni</A></div><h1 style={{ margin: '8px 0 14px' }}>Spazio</h1></>
  if (!d) return <>{testa}{errore ? <Errore testo={errore} rileggi={rileggi} /> : <Ossa n={4} />}</>
  const resta = d.usato - d.libera, libere = scelte.size ? d.serie.filter((s) => scelte.has(s.id)) : []
  const segna = (id: number) => setScelte((x) => { const y = new Set(x); if (!y.delete(id)) y.add(id); return y })
  return <>{testa}{errore && <Errore testo={errore} rileggi={rileggi} />}
    <section className="pannello"><div className="fila"><h2>{peso(d.usato)} nell’archivio</h2><span className="sec spinge">{capitoli(d.capitoli)}</span></div>
      {d.usato > 0 && <><div className="quota" aria-hidden="true"><i style={{ width: `${resta / d.usato * 100}%` }} /><i style={{ width: `${d.libera / d.usato * 100}%` }} /></div><p className="leg sec"><span><i />{peso(resta)} che restano</span>{d.libera > 0 && <span><i />circa {peso(d.libera)} che si possono liberare</span>}</p></>}</section>
    <section className="pannello"><h2>Man mano</h2><div className="opz"><div><b style={{ fontWeight: 600 }}>Capitoli nuovi e ritagliati</b><div className="sec">Diventano più leggeri da soli, solo se conviene, quando KomaHwa è aperto{!app && ' su un computer in casa'}.</div></div>
      <select aria-label="Capitoli nuovi e ritagliati" value={st?.auto ?? 'cestino'} disabled={!st || attesa} onChange={(e) => void fai(async () => { await chiama('PATCH', '/api/compressione', { auto: e.target.value as Automatica }); await rileggiStato() })}><option value="cestino">Comprimi, originali nel Cestino</option><option value="elimina">Comprimi ed elimina gli originali</option><option value="no">Non comprimere</option></select></div>
      {st && st.altre > 0 && <p className="sec" style={{ marginTop: 12 }} role="status">{quante(st.altre, 'pagina in attesa', 'pagine in attesa')}{st.attesa === 'lettura' ? ': aspettano che tu finisca di leggere.' : st.attesa === 'computer' ? COMPUTER ? '.' : ': apri KomaHwa sul PC.' : ', le sto convertendo.'}</p>}
      {guasto && <p className="nota err" role="alert" style={{ marginTop: 12 }}><Ic n="attenzione" /><span>Questo browser non riesce a convertire le pagine ({guasto}). Aggiornalo o apri KomaHwa con Chrome o Edge.</span></p>}</section>
    {d.serie.length > 0 && <div className="elenco" style={{ marginTop: 16 }}>{d.serie.map((s) => <label className="sp" key={s.id}><input type="checkbox" checked={scelte.has(s.id)} disabled={!s.libera} onChange={() => segna(s.id)} aria-label={`Seleziona ${s.titolo}`} /><span className="cop"><Copertina s={s} /></span>
      <span style={{ minWidth: 0 }}><b>{s.titolo}</b><span className="sec">{peso(s.byte)}<span className="largo"> in {capitoli(s.capitoli)}</span></span></span><span className="sec n largo">{s.inCoda ? 'in lavorazione' : s.libera ? quante(s.pagine, 'pagina da convertire', 'pagine da convertire') : 'già leggera'}</span><span className="n">{s.libera > 0 && <b><span className="largo">circa </span>−{peso(s.libera)}</b>}</span></label>)}</div>}
    {libere.length > 0 && <div className="barra-scelta spazio-scelte"><b>{libere.length === 1 ? '1 scelta' : `${n(libere.length)} scelte`}</b><button className="b pieno" onClick={() => setFinestra(true)}><Ic n="comprimi" />Comprimi…</button><button className="b solo" aria-label="Togli la selezione" onClick={() => setScelte(new Set())}><Ic n="chiudi" /></button></div>}
    {finestra && <Comprimi serie={[...scelte]} chiudi={(fatto) => { setFinestra(false); if (fatto) { setScelte(new Set()); void rileggi(); void rileggiStato() } }} />}</>
}

/** Il lavoro in corso, in ogni pagina: si segue anche dal telefono. */
export function Lavoro() {
  const { dati: s, rileggi } = useStato(), { attesa, fai } = useAzione(), g = s?.giro
  if (!s || !g) return null
  const azione = (f: () => Promise<unknown>) => void fai(async () => { await f(); await rileggi() }), liberati = g.da - g.a, viste = g.fatte + g.lasciate
  if (g.finito) return <div className="lavora" role="status"><p><b><Ic n="spunta" /> {g.fatte ? `Fatto: da ${peso(g.da)} a ${peso(g.a)}` : 'Fatto: le pagine erano già leggere'}</b><span className="sec lungo">{quante(g.fatte, 'pagina convertita', 'pagine convertite')}, {n(g.lasciate)} {g.lasciate === 1 ? 'lasciata com’era' : 'lasciate com’erano'}.{g.fatte > 0 && (g.originali === 'cestino' ? app ? ' Gli originali sono nel Cestino di Windows: svuotalo per liberare lo spazio.' : ` Gli originali restano nel Cestino fino al ${giorno(g.finito + GIORNI_CESTINO * 86_400_000)}.` : ' Gli originali sono stati eliminati.')}</span></p>
    <button className="b" disabled={attesa} aria-label="Chiudi" onClick={() => azione(() => chiama('DELETE', '/api/compressione'))}><Ic n="chiudi" /><span>Chiudi</span></button></div>
  const titolo = s.pausa ? 'Compressione in pausa' : s.attesa === 'lettura' ? 'Aspetto che tu finisca di leggere' : s.attesa === 'computer' ? COMPUTER ? 'Riparto fra poco' : 'Apri KomaHwa sul PC per continuare' : s.ora ? `Comprimo «${s.ora.titolo}», capitolo ${s.ora.numero}` : 'Comprimo'
  return <div className="lavora"><p><b>{titolo}</b><span className="sec">{n(viste)} pagine di {n(g.pagine)}{liberati > 0 && ` · liberati ${peso(liberati)}`}{s.mancano !== null && !s.pausa && ` · ${durata(s.mancano, true)}`}</span></p>
    <span className="fila"><button className="b" disabled={attesa} aria-label={s.pausa ? 'Riprendi' : 'Pausa'} onClick={() => azione(() => chiama('PATCH', '/api/compressione', { pausa: !s.pausa }))}><Ic n={s.pausa ? 'leggi' : 'pausa'} /><span>{s.pausa ? 'Riprendi' : 'Pausa'}</span></button>
      <button className="b" disabled={attesa} aria-label="Ferma" title="Le pagine già convertite restano" onClick={() => azione(() => chiama('DELETE', '/api/compressione'))}><Ic n="chiudi" /><span>Ferma</span></button></span>
    <progress value={viste} max={g.pagine} aria-label="Pagine compresse" /></div>
}
