import { useMemo, useRef, useState } from 'react'
import type { ModoScarica, RigaLibreria, StatoLettura } from '../motore/libreria.ts'
import { Aggiungi } from './Aggiungi.tsx'
import { ImportazioneAperta } from './Importa.tsx'
import { chiama, useDati, type StatoFonti } from './api.ts'
import { ScaricaMancanti } from './ScaricaMancanti.tsx'
import { A, Copertina, Errore, Ic, Marchio, Ossa, quando, SCARICA, useAvviso, useAzione, vai } from './base.tsx'
import { Pin } from './Pin.tsx'
import { BottoneNomi, IconeFonti } from './Nomi.tsx'
import { filtra, inIndirizzo, ORDINI, SENZA_SORGENTE, STATI, votoScritto, VUOTO, type Filtro } from './filtri.ts'

const Koma = ({ s }: { s: RigaLibreria }) => s.daLeggere > 0 && <div className="koma" role="img" aria-label={`${s.daLeggere} da leggere, ${s.pronti} nell’archivio`}>{Array.from({ length: Math.min(s.daLeggere, 9) }, (_, i) => <i key={i} className={i < s.pronti ? 'p' : ''} />)}{s.daLeggere > 9 && <span>+{s.daLeggere - 9}</span>}</div>
const Avanzamento = ({ s }: { s: RigaLibreria }) => s.ultimo === undefined ? s.letto === undefined ? <span className="sec">Nessun capitolo</span> : <b>Cap. {s.letto}</b> : <><b>{s.letto === undefined ? 'Da iniziare' : `Cap. ${s.letto}`}</b> <span className="sec">{s.letto === undefined ? `${s.ultimo} usciti` : `di ${s.ultimo}`}</span></>
/** Le scelte sono sempre fra le serie mostrate: un filtro cambiato dopo non lascia scelto ciò che non si vede. */
const Tutte = ({ n, scelte, cambia }: { n: number; scelte: number; cambia(si: boolean): void }) => <label className="tutte"><input type="checkbox" checked={scelte === n} ref={(e) => { if (e) e.indeterminate = scelte > 0 && scelte < n }} onChange={() => cambia(scelte < n)} /><span><b>Seleziona tutte</b> <span className="sec">{n === 1 ? 'la serie mostrata' : `le ${n} serie mostrate`}</span></span></label>
const Azione = ({ s }: { s: RigaLibreria }) => {
  const c = s.aMeta || s.letto !== undefined ? 'Continua' : 'Leggi'
  return s.pronti > 0 || s.aMeta ? <A className="b mite" href={`/leggi/${s.id}`} aria-label={`${c}: ${s.titolo}`}><Ic n="leggi" /><span>{c}</span></A> : <A className="b bordo" href={`/serie/${s.id}`} aria-label={`Apri ${s.titolo}`}><Ic n="avanti" /><span>Apri</span></A>
}
/** Senza capitoli da leggere non c'è nulla da fissare; se è già fissata si può sempre togliere. */
const conPin = (s: RigaLibreria) => s.fissataIl !== undefined || (s.daLeggere > 0 && (s.stato === 'lettura' || s.stato === 'daLeggere'))

export function Libreria({ filtro }: { filtro: Filtro }) {
  const { dati, errore, rileggi } = useDati<RigaLibreria[]>('/api/serie', ['serie', 'coda']), { dati: fonti } = useDati<StatoFonti>('/api/fonti', ['fonti'])
  // Solo su 'serie': durante i download 'coda' arriva di continuo, e un capitolo che si scarica non mancava già più.
  const { dati: quanti, errore: erroreQuanti, rileggi: riconta } = useDati<Record<number, number>>(filtro.mancano ? '/api/serie/mancanti' : null, ['serie'])
  const [aggiungi, setAggiungi] = useState(false), [scegli, setScegli] = useState(false), [scelti, setScelti] = useState<Set<number>>(new Set()), ultimo = useRef<number | null>(null), [mancanti, setMancanti] = useState<number[] | null>(null)
  const avviso = useAvviso(), { attesa, fai } = useAzione(), chiave = JSON.stringify(filtro)
  const righe = useMemo(() => dati ? filtra(dati, filtro, quanti) : [], [dati, quanti, chiave]) // eslint: chiave riassume il filtro
  const nomi = new Map(fonti?.fonti.map((f) => [f.id, f.nome])), nome = (x: string) => nomi.get(x) ?? x
  const siti = [...new Set(dati?.flatMap((r) => r.siti))].sort((a, b) => nome(a).localeCompare(nome(b))), etichette = [...new Set(dati?.flatMap((r) => r.etichette))].sort((a, b) => a.localeCompare(b, 'it'))
  const con = (x: Partial<Filtro>) => vai('/' + inIndirizzo({ ...filtro, ...x }), true), visibili = righe.filter((r) => scelti.has(r.id)), esci = () => { setScelti(new Set()); setScegli(false) }

  function tocca(id: number, si: boolean, maiusc: boolean) {
    const i = righe.findIndex((r) => r.id === id), j = maiusc && ultimo.current !== null ? righe.findIndex((r) => r.id === ultimo.current) : i, s = new Set(scelti)
    for (const r of righe.slice(Math.min(i, j < 0 ? i : j), Math.max(i, j) + 1)) si ? s.add(r.id) : s.delete(r.id)
    ultimo.current = id; setScelti(s)
  }
  const tutte = (si: boolean) => { setScelti(new Set(si ? righe.map((r) => r.id) : [])); ultimo.current = null }
  const stato = (nuovo: StatoLettura) => fai(async () => {
    const prima = visibili.map((r) => [r.id, r.stato] as const); await Promise.all(prima.map(([id]) => chiama('PATCH', `/api/serie/${id}`, { stato: nuovo }))); esci()
    avviso(`${prima.length === 1 ? 'Una serie spostata' : `${prima.length} serie spostate`} in "${STATI[nuovo]}".`, { annulla: () => void fai(() => Promise.all(prima.map(([id, stato]) => chiama('PATCH', `/api/serie/${id}`, { stato })))) })
  })
  const modalita = (nuova: ModoScarica) => fai(async () => {
    const prima = visibili.filter((r) => r.scarica !== nuova).map((r) => [r.id, r.scarica] as const); await Promise.all(prima.map(([id]) => chiama('PATCH', `/api/serie/${id}`, { scarica: nuova }))); esci()
    avviso(prima.length ? `${prima.length === 1 ? 'Una serie' : `${prima.length} serie`}: ${SCARICA[nuova].toLowerCase()}.` : `Già così: ${SCARICA[nuova].toLowerCase()}.`, prima.length ? { annulla: () => void fai(() => Promise.all(prima.map(([id, scarica]) => chiama('PATCH', `/api/serie/${id}`, { scarica })))) } : {})
  })
  const aggiorna = () => fai(async () => {
    // Poche alla volta: con tutta la libreria scelta il resto dell'app deve poter continuare a chiedere.
    const e: { nuovi: number; errori: unknown[] }[] = [], fila = visibili.values(); await Promise.all([1, 2, 3].map(async () => { for (const r of fila) e.push(await chiama('POST', `/api/serie/${r.id}/aggiorna`)) })); esci()
    const n = e.reduce((a, x) => a + x.nuovi, 0), male = e.filter((x) => x.errori.length).length; avviso(`${n ? `${n} nuovi capitoli.` : 'Nessun nuovo capitolo.'}${male ? ` ${male} serie non aggiornate del tutto.` : ''}`)
  })

  if (dati?.length === 0) return <><ImportazioneAperta /><div className="vuoto"><Marchio className="g" /><h1>La tua libreria è vuota</h1><p>Cerca un titolo oppure incolla l’indirizzo di una serie.</p><div className="fila" style={{ justifyContent: 'center' }}><button className="b pieno" onClick={() => setAggiungi(true)}><Ic n="piu" />Aggiungi manga</button><A className="b bordo" href="/importa">Importa da Kenmei</A></div></div>{aggiungi && <Aggiungi chiudi={() => setAggiungi(false)} />}</>
  const casella = (s: RigaLibreria) => <input type="checkbox" aria-label={`Seleziona ${s.titolo}`} checked={scelti.has(s.id)} onChange={(e) => tocca(s.id, e.target.checked, (e.nativeEvent as MouseEvent).shiftKey)} />
  const fissate = righe.filter((r) => r.fissataIl !== undefined), altre = righe.filter((r) => r.fissataIl === undefined)
  const Mancano = ({ s }: { s: RigaLibreria }) => filtro.mancano && quanti?.[s.id] ? <div className="mancano">{quanti[s.id]} da scaricare</div> : null, scegliTutte = <Tutte n={righe.length} scelte={visibili.length} cambia={tutte} />
  const lista = (righe: RigaLibreria[], testa = false) => filtro.griglia ? <ul className="griglia">{righe.map((s) => <li key={s.id}><A href={`/serie/${s.id}`}><span className="cop"><Copertina s={s} /></span><span className="tit">{s.titolo}</span></A><div className="sec"><Avanzamento s={s} /><Mancano s={s} /></div><Koma s={s} />{conPin(s) && <Pin s={s} dopo={rileggi} />}</li>)}</ul>
    : <div className={`elenco ${scegli ? 'scegliendo' : ''}`}>{testa && scegliTutte}<ul>{righe.map((s) => <li key={s.id} className={`riga ${scelti.has(s.id) ? 'scelta' : ''}`}>{casella(s)}<A className="cop" href={`/serie/${s.id}`} tabIndex={-1} aria-hidden="true"><Copertina s={s} /></A>
        <div className="testi-r"><div className="tit-r"><A className="tit" href={`/serie/${s.id}`}>{s.titolo}</A><BottoneNomi s={s} /></div>{s.nomi.length > 0 && <p className="alt-r">{s.nomi.join(' · ')}</p>}<div className="fonti-q">{s.siti.length > 0 ? <IconeFonti siti={s.siti} fonti={fonti?.fonti ?? []} indirizzi={s.indirizzi} serie={s.titolo} /> : <span className="sec">Senza sorgente</span>}{s.uscitoIl !== undefined && <span className="sec">Uscito {quando(s.uscitoIl)}</span>}</div></div><div className="voto-c">{s.voto !== undefined && <span className="voto" role="img" aria-label={`Voto ${votoScritto(s.voto)}`}><Ic n="stella" />{votoScritto(s.voto)}</span>}</div>
        <div className="cap"><Avanzamento s={s} /><Mancano s={s} /><Koma s={s} /></div>{conPin(s) ? <Pin s={s} dopo={rileggi} /> : <span className="senza-pin" />}<Azione s={s} /></li>)}</ul></div>
  return <>
    <div className="fila"><h1>{filtro.stato === 'tutte' ? 'Tutte le serie' : STATI[filtro.stato]}</h1>{dati && <span className="et">{righe.length} serie</span>}<button className="b pieno spinge" onClick={() => setAggiungi(true)}><Ic n="piu" />Aggiungi manga</button></div>
    <ImportazioneAperta />
    <label className="campo cerca-lib"><Ic n="cerca" /><span className="sr">Cerca nella libreria</span><input data-cerca type="search" placeholder="Cerca nella libreria" value={filtro.testo} onChange={(e) => con({ testo: e.target.value })} /></label>
    <div className="filtri">
      <select aria-label="Stato" value={filtro.stato} onChange={(e) => con({ stato: e.target.value as Filtro['stato'] })}>{Object.entries(STATI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="tutte">Tutte</option></select>
      <select aria-label="Ordina" value={filtro.ordine} onChange={(e) => con({ ordine: e.target.value as Filtro['ordine'] })}>{Object.entries(ORDINI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select aria-label="Sorgente" value={filtro.sito} onChange={(e) => con({ sito: e.target.value })}><option value="">Tutte le sorgenti</option>{siti.map((s) => <option key={s} value={s}>{nome(s)}</option>)}{(dati?.some((r) => !r.siti.length) || filtro.sito === SENZA_SORGENTE) && <option value={SENZA_SORGENTE}>Senza sorgente</option>}</select>
      {etichette.length > 0 && <select aria-label="Etichetta" value={filtro.etichetta} onChange={(e) => con({ etichetta: e.target.value })}><option value="">Tutte le etichette</option>{etichette.map((s) => <option key={s}>{s}</option>)}</select>}
      <button className="b bordo" aria-pressed={filtro.pronte} onClick={() => con({ pronte: !filtro.pronte })}>Pronte da leggere</button>
      <button className="b bordo" aria-pressed={filtro.mancano} onClick={() => con({ mancano: !filtro.mancano })}>Da scaricare</button>
      {!filtro.griglia && <button className="b" aria-pressed={scegli} onClick={() => scegli ? esci() : setScegli(true)}>Seleziona</button>}
      <div className="gruppo spinge" role="group" aria-label="Vista"><button className="b solo" aria-label="Elenco" aria-pressed={!filtro.griglia} onClick={() => con({ griglia: false })}><Ic n="lista" /></button><button className="b solo" aria-label="Griglia" aria-pressed={filtro.griglia} onClick={() => { esci(); con({ griglia: true }) }}><Ic n="griglia" /></button></div>
    </div>
    {errore && <Errore testo={errore} rileggi={rileggi} />}
    {filtro.mancano && erroreQuanti && <Errore testo={erroreQuanti} rileggi={riconta} />}
    {!dati || (filtro.mancano && !quanti) ? !errore && !erroreQuanti && <Ossa /> : !righe.length ? <div className="vuoto">{filtro.mancano ? <><h2>Niente da scaricare</h2><p>Con questi filtri, i capitoli liberi che KomaHwa può prendere da sola sono già nell’archivio o in coda.</p></> : <><h2>Nessuna serie trovata</h2><p>Prova con un altro titolo, anche alternativo, o togli i filtri.</p></>}<button className="b bordo" onClick={() => vai('/' + inIndirizzo({ ...VUOTO, stato: 'tutte', griglia: filtro.griglia }), true)}>Mostra tutte le serie</button></div>
      : !fissate.length ? lista(altre, true) : <>{!filtro.griglia && <div className={`elenco sola ${scegli ? 'scegliendo' : ''}`}>{scegliTutte}</div>}<section aria-labelledby="fissate"><div className="sez"><Ic n="puntina" /><h2 id="fissate">Fissate</h2><span className="sec">{fissate.length}</span></div>{lista(fissate)}</section>
        {altre.length > 0 && <section aria-labelledby="altre"><div className="sez"><h2 id="altre">Le altre</h2><span className="sec">{altre.length}</span></div>{lista(altre)}</section>}</>}
    {visibili.length > 0 && <div className="barra-scelta serie-scelte" role="toolbar" aria-label="Azioni sulle serie scelte"><b>{visibili.length} {visibili.length === 1 ? 'scelta' : 'scelte'}</b>
      <button className="b" disabled={attesa} aria-label="Cerca nuovi capitoli" onClick={aggiorna}><Ic n="riprova" /><span>Cerca nuovi</span></button>
      <button className="b" disabled={attesa} aria-label="Scarica i capitoli mancanti" onClick={() => setMancanti(visibili.map((r) => r.id))}><Ic n="scarica" /><span>Scarica i mancanti</span></button>
      <select aria-label="Sposta in" value="" disabled={attesa} onChange={(e) => void stato(e.target.value as StatoLettura)}><option value="" disabled>Sposta in…</option>{Object.entries(STATI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select aria-label="Modalità di download" value="" disabled={attesa} onChange={(e) => void modalita(e.target.value as ModoScarica)}><option value="" disabled>Modalità…</option>{Object.entries(SCARICA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <button className="b solo" aria-label="Annulla la selezione" onClick={esci}><Ic n="chiudi" /></button></div>}
    {mancanti && <ScaricaMancanti serie={mancanti} chiudi={(fatto) => { setMancanti(null); if (fatto) esci() }} />}
    {aggiungi && <Aggiungi chiudi={() => setAggiungi(false)} />}
  </>
}
