import { useState, type FormEvent } from 'react'
import { LINGUE, type Lingua } from '../comune/tipi.ts'
import type { ModoScarica } from '../motore/libreria.ts'
import { chiama, testoErrore, useDati, type Conteggi, type Impostazioni, type StatoAccesso, type StatoFonti, type Trovata } from './api.ts'
import { app } from './app.ts'
import { A, capitoli, Finestra, Ic, NOME_LINGUA, SCARICA, Segnaposto, useAvviso, useAzione, vai } from './base.tsx'

type Conti = Partial<Record<Lingua, Conteggi>>
type Anteprima = { sorgenti: { serie: Trovata; lingue: Conti }[]; lingue: Conti }
type Ricerca = { trovate: Trovata[]; errori: { sito: string; messaggio: string }[] }
export const dettaglio = (c: Conteggi) => c.aPagamento + c.registrazione === 0 ? 'tutti gratuiti' : [`${c.liberi} gratuiti`, c.aPagamento && `${c.aPagamento} a pagamento`, c.registrazione && `${c.registrazione} con registrazione`].filter(Boolean).join(', ')
const rif = (t: Trovata) => ({ sito: t.sito, ref: t.ref }), chiave = (t: Trovata) => `${t.sito}/${t.ref}`

export function CopertinaTrovata({ t }: { t: Trovata }) {
  const [rotta, setRotta] = useState(false)
  return <span className="cop">{(t.miniatura ?? t.copertina) && !rotta ? <img src={`/api/copertina?sito=${encodeURIComponent(t.sito)}&ref=${encodeURIComponent(t.ref)}`} alt="" loading="lazy" decoding="async" onError={() => setRotta(true)} /> : <Segnaposto />}</span>
}

const Logo = ({ f }: { f: { nome: string; logo?: string } }) => f.logo ? <img src={f.logo} alt="" width={32} height={32} /> : <span className="lettera" aria-hidden="true">{f.nome[0]}</span>

/** Senza `collega` aggiunge una serie nuova; con `collega` cerca altre sorgenti per quella serie. */
export function Aggiungi({ chiudi, collega }: { chiudi(): void; collega?: { id: number; titolo: string; collegamenti: { sito: string; nome: string }[] } }) {
  const [testo, setTesto] = useState(collega?.titolo ?? ''), [r, setR] = useState<Ricerca | null>(null), [errore, setErrore] = useState(''), [cerca, setCerca] = useState(false), [scelta, setScelta] = useState<Anteprima | null>(null), [apre, setApre] = useState('')
  const [scelte, setScelte] = useState<Trovata[]>([]) // restano anche cambiando ricerca: la stessa serie può avere titoli diversi
  const { dati: fonti } = useDati<StatoFonti>('/api/fonti', ['fonti']), { dati: imp } = useDati<Impostazioni>('/api/impostazioni', []), avviso = useAvviso(), { attesa, fai } = useAzione()
  const { dati: nas } = useDati<StatoAccesso>('/api/accesso', []), mano = fonti?.fonti.filter((f) => f.inizio && !f.segue) ?? []
  const nome = (s: string) => fonti?.fonti.find((f) => f.id === s)?.nome ?? s

  async function invia(e: FormEvent) {
    e.preventDefault(); const q = testo.trim(); if (!q || cerca) return
    const host = URL.canParse(q) ? new URL(q).hostname : '', mano = host && app ? fonti?.fonti.find((f) => !f.segue && f.domini?.some((d) => d === host || d.startsWith('*.') && host.endsWith(d.slice(1)))) : undefined
    if (mano) { if (await fai(() => app!.apriSito(mano.id, q))) chiudi(); return }
    setCerca(true); setErrore(''); setR(null)
    try { setR(/^https?:\/\//i.test(q) ? { trovate: [await chiama<Trovata>('POST', '/api/riconosci', { indirizzo: q })], errori: [] } : await chiama<Ricerca>('GET', '/api/cerca?q=' + encodeURIComponent(q))) } catch (x) { setErrore(testoErrore(x)) } finally { setCerca(false) }
  }
  const spunta = (t: Trovata) => setScelte((l) => l.some((x) => chiave(x) === chiave(t)) ? l.filter((x) => chiave(x) !== chiave(t)) : [...l.filter((x) => x.sito !== t.sito), t]) // una voce per sito: scegliendone un'altra, sostituisce la prima
  const apri = (l: Trovata[]) => { setApre(l.length > 1 ? 'tutte' : chiave(l[0]!)); void fai(async () => setScelta(await chiama<Anteprima>('POST', '/api/anteprima', { sorgenti: l.map(rif) }))).then(() => setApre('')) }
  const unisci = (l: Trovata[], a: { id: number; titolo: string }) => { setApre(l.length > 1 ? 'tutte' : chiave(l[0]!)); void fai(async () => { for (const t of l) { await chiama('POST', `/api/serie/${a.id}/collegamenti`, rif(t)); setScelte((x) => x.filter((y) => chiave(y) !== chiave(t))) } avviso(`${l.map((t) => nome(t.sito)).join(' e ')} ${l.length > 1 ? 'collegate' : 'collegata'} a "${a.titolo}". Confronto la qualità in sottofondo.`); chiudi(); vai(`/serie/${a.id}`) }).then(() => setApre('')) }

  if (scelta) return <Dettagli x={scelta} nome={nome} predefinito={imp?.scarica ?? 'nuovi'} indietro={() => setScelta(null)} chiudi={chiudi} />
  return <Finestra titolo={collega ? 'Collega altre sorgenti' : 'Aggiungi un manga'} chiudi={chiudi}>
    <form onSubmit={invia} style={{ margin: '14px 0 6px' }}><label className="etichetta" htmlFor="titolo-serie">Titolo o indirizzo della serie</label>
      <div className="fila" style={{ marginTop: 6, flexWrap: 'nowrap' }}><span className="campo" style={{ flex: 1, minWidth: 0 }}><Ic n="cerca" /><input id="titolo-serie" data-fuoco value={testo} onChange={(e) => setTesto(e.target.value)} enterKeyHint="search" autoComplete="off" spellCheck={false} /></span><button className="b pieno" disabled={cerca || !testo.trim()} aria-busy={cerca}>{cerca ? 'Cerco…' : 'Cerca'}</button></div></form>
    <div className="risultati" aria-live="polite" aria-busy={cerca}>
      {errore && <div className="nota err"><Ic n="attenzione" /><span>{errore}</span></div>}
      {cerca && <p className="sec" style={{ padding: '16px 0' }}>Chiedo a tutte le sorgenti, può volerci qualche secondo.</p>}
      {!r && !cerca && !errore && <p className="sec" style={{ padding: '16px 0' }}>Cerco in {fonti?.fonti.filter((f) => (f.modo === 'auto' || f.segue) && !f.pausa).map((f) => f.nome).join(', ') || 'tutte le sorgenti'}.</p>}
      {r?.errori.map((e) => <div className="nota" key={e.sito} style={{ marginTop: 10 }}><Ic n="attenzione" /><span>{nome(e.sito)}: {e.messaggio}</span></div>)}
      {r && !r.trovate.length && <p style={{ padding: '16px 0' }}>Nessuna serie con questo titolo. Prova il nome inglese o quello originale.</p>}
      {r && r.trovate.length > 1 && <p className="sec" style={{ padding: '10px 0 4px' }}>Spunta la stessa serie su più sorgenti per aggiungerla una volta sola. Vale una voce per sorgente.</p>}
      {r?.trovate.map((t) => { const mia = collega && t.serie === collega.id, occupata = t.serie === undefined && !!collega?.collegamenti.some((c) => c.sito === t.sito), qui = apre === chiave(t), si = scelte.some((x) => chiave(x) === chiave(t)); return <div className={`trovata ${si ? 'si' : ''}`} key={chiave(t)}>
        <label><input type="checkbox" checked={si} disabled={t.serie !== undefined || occupata || attesa} onChange={() => spunta(t)} aria-label={`Scegli insieme ad altre: ${t.titolo} da ${nome(t.sito)}`} /><CopertinaTrovata t={t} />
          <span className="testo"><b className="due">{t.titolo}</b><span className="sec due"><span className="et">{nome(t.sito)}</span>{t.titoliAlt[0] && ` anche ${t.titoliAlt[0]}`}</span>{!collega && !t.serie && t.simile && <span className="sec">Sembra la stessa serie di "{t.simile.titolo}", che segui già.</span>}</span></label>
        {t.serie ? mia ? <span className="et">Già collegata</span> : <A className="b" href={`/serie/${t.serie}`} onClick={chiudi}>Già in libreria</A>
          : occupata ? <span className="et">{nome(t.sito)} già collegata</span>
          : scelte.length > 0 ? <span />
          : collega ? <button className="b mite" disabled={attesa} aria-busy={qui} onClick={() => unisci([t], collega)} aria-label={`Collega ${t.titolo} da ${nome(t.sito)}`}>{qui ? 'Collego…' : 'Collega'}</button>
          : <span className="azioni-t">{t.simile && <button className="b mite" disabled={attesa} aria-busy={qui} onClick={() => unisci([t], t.simile!)}>Collega</button>}<button className={`b ${t.simile ? '' : 'mite'}`} disabled={attesa} aria-busy={qui} onClick={() => apri([t])} aria-label={`Scegli ${t.titolo} da ${nome(t.sito)}`}>{qui ? 'Leggo…' : t.simile ? 'Aggiungi a parte' : 'Scegli'}</button></span>}
      </div> })}
      {(app || nas?.attivo) && !cerca && mano.length > 0 && <section className="siti-mano"><h3>Siti da aprire</h3><p className="sec">Qui non si possono cercare: apri il sito, trova la serie e {app ? 'aggiungila dalla sua finestra' : 'premi l’estensione di KomaHwa'}.</p>
        <div>{mano.map((f) => !app ? <a className="b bordo" key={f.id} href={f.inizio} target="_blank" rel="noreferrer" aria-label={`Apri ${f.nome} in un’altra scheda`}><Logo f={f} /><span>{f.nome}</span><Ic n="esterno" /></a> : <button type="button" className="b bordo" key={f.id} disabled={attesa} aria-label={`Apri ${f.nome}`} onClick={() => void fai(() => app!.apriSito(f.id)).then((ok) => { if (ok) chiudi() })}><Logo f={f} /><span>{f.nome}</span><Ic n="esterno" /></button>)}</div></section>}
    </div>
    {scelte.length > 0 && <div className="scelta-piu"><ul aria-label="Sorgenti scelte">{scelte.map((t) => <li className="et" key={chiave(t)}><span>{nome(t.sito)}: {t.titolo}</span><button type="button" disabled={attesa} aria-label={`Togli ${t.titolo} da ${nome(t.sito)}`} onClick={() => spunta(t)}><Ic n="chiudi" /></button></li>)}</ul>
      <button className="b pieno" disabled={attesa} aria-busy={attesa} onClick={() => collega ? unisci(scelte, collega) : apri(scelte)}>{attesa ? 'Leggo i capitoli…' : collega ? scelte.length > 1 ? `Collega ${scelte.length} sorgenti` : 'Collega' : scelte.length > 1 ? `Continua con ${scelte.length} sorgenti` : 'Continua'}</button></div>}</Finestra>
}

function Dettagli({ x, nome, predefinito, indietro, chiudi }: { x: Anteprima; nome(s: string): string; predefinito: ModoScarica; indietro(): void; chiudi(): void }) {
  const ci = LINGUE.filter((l) => x.lingue[l]?.totale), meglio = ci.toSorted((a, b) => x.lingue[b]!.liberi - x.lingue[a]!.liberi)[0] ?? 'en', piu = x.sorgenti.length > 1
  const [lingue, setLingue] = useState<Lingua[]>([meglio]), [scarica, setScarica] = useState<ModoScarica>(predefinito), [prima, setPrima] = useState(0), avviso = useAvviso(), { attesa, fai } = useAzione(), s = x.sorgenti[prima]!.serie
  const opzioni: [Lingua[], string][] = [...ci.map((l): [Lingua[], string] => [[l], NOME_LINGUA[l]]), ...(ci.length > 1 ? [[[...ci], 'Entrambe'] as [Lingua[], string]] : [])]
  const conti = (l: Conti) => LINGUE.flatMap((k) => l[k] ? `${NOME_LINGUA[k].toLowerCase()} ${l[k].totale}, ${dettaglio(l[k])}` : []).join(' · ') || 'nessun capitolo in italiano o inglese'
  const aggiungi = () => fai(async () => { const { id } = await chiama<{ id: number }>('POST', '/api/serie', { sorgenti: [s, ...x.sorgenti.filter((_, i) => i !== prima).map((y) => y.serie)].map(rif), scarica, lingue }); avviso(`"${s.titolo}" è nella tua libreria.${piu ? ' Confronto la qualità in sottofondo.' : ''}`); chiudi(); vai(`/serie/${id}`) })
  return <Finestra titolo={s.titolo} chiudi={chiudi}>
    {piu ? <fieldset className="scelte" style={{ marginTop: 14 }}><legend>Titolo e copertina da</legend>{x.sorgenti.map((y, i) => <label key={chiave(y.serie)}><input type="radio" name="prima" checked={prima === i} onChange={() => setPrima(i)} /><CopertinaTrovata t={y.serie} /><span><b style={{ fontWeight: 600 }}>{y.serie.titolo}</b><br /><span className="sec">{nome(y.serie.sito)}: {conti(y.lingue)}</span></span></label>)}</fieldset>
      : <div className="fila" style={{ margin: '12px 0 16px', flexWrap: 'nowrap', gap: 14 }}><span style={{ width: 64, flex: 'none' }}><CopertinaTrovata t={s} /></span><p className="sec">{nome(s.sito)}{s.titoliAlt.length > 0 && ` · anche ${s.titoliAlt.slice(0, 2).join(', ')}`}</p></div>}
    {ci.length === 0 ? <div className="nota"><Ic n="attenzione" /><span>Non ci sono capitoli in italiano o in inglese. Puoi aggiungere la serie lo stesso e collegare altre sorgenti.</span></div>
      : <fieldset className="scelte"><legend>Lingua</legend>{opzioni.map(([l, t]) => <label key={l.join()}><input type="radio" name="lingua" checked={lingue.join() === l.join()} onChange={() => setLingue(l)} /><span><b style={{ fontWeight: 600 }}>{t}</b><br /><span className="sec">{l.length > 1 ? 'Due copie per ogni capitolo tradotto in entrambe' : `${capitoli(x.lingue[l[0]!]!.totale)}, ${dettaglio(x.lingue[l[0]!]!)}`}</span></span></label>)}</fieldset>}
    <fieldset className="scelte"><legend>Dopo l’aggiunta</legend>{([['nuovi', 'Solo i capitoli che escono da adesso'], ['tutto', 'Anche tutti i capitoli gratuiti già usciti'], ['avvisa', 'Niente download, scegli tu cosa salvare']] as const).map(([k, d]) => <label key={k}><input type="radio" name="scarica" checked={scarica === k} onChange={() => setScarica(k)} /><span><b style={{ fontWeight: 600 }}>{SCARICA[k]}</b><br /><span className="sec">{d}</span></span></label>)}</fieldset>
    <div className="piede"><button className="b" onClick={indietro} disabled={attesa}>Indietro</button><button className="b pieno" onClick={aggiungi} disabled={attesa} aria-busy={attesa}><Ic n="piu" />{attesa ? 'Aggiungo…' : 'Aggiungi alla libreria'}</button></div></Finestra>
}
