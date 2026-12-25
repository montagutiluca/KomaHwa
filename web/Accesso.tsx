import { useEffect, useRef, useState, type FormEvent } from 'react'
import { chiama, testoErrore, useDati, type StatoAccesso } from './api.ts'
import { Finestra, Ic, Marchio, useAvviso, useAzione } from './base.tsx'

/** Solo sul NAS. La prima volta crea la password, con il codice scritto nel registro del contenitore. */
export function Accesso({ crea, dentro }: { crea: boolean; dentro(): void }) {
  const [errore, setErrore] = useState(''), [attesa, setAttesa] = useState(false), campo = useRef<HTMLInputElement>(null)
  useEffect(() => { document.title = 'Accedi · KomaHwa' }, [])
  async function entra(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget), password = String(f.get('password')); if (attesa) return
    if (crea && password !== f.get('ripeti')) { setErrore('Le due password sono diverse.'); return }
    setAttesa(true); setErrore('')
    try { await chiama('POST', '/api/accesso', { password, ...(crea && { codice: String(f.get('codice')) }) }); dentro() } catch (x) { setErrore(testoErrore(x)); setAttesa(false); campo.current?.focus(); campo.current?.select() }
  }
  const voce = (nome: string, testo: string, completa: string, p: object = {}) => <label>{testo}<span className="campo"><input name={nome} type="password" autoComplete={completa} required aria-describedby={errore ? 'errore-accesso' : undefined} {...p} /></span></label>
  return <main className="accesso"><form onSubmit={(e) => void entra(e)}>
    <Marchio className="g" /><h1>KomaHwa</h1>
    {crea && <><p className="sec">Primo accesso: crea la password. Il codice è nel registro del contenitore, in Container Station.</p>{voce('codice', 'Codice', 'off', { type: 'text', autoFocus: true, autoCapitalize: 'none', spellCheck: false, ref: campo })}</>}
    <input type="text" name="utente" autoComplete="username" value="KomaHwa" readOnly hidden />
    {crea ? <>{voce('password', 'Nuova password, almeno 10 caratteri', 'new-password', { minLength: 10 })}{voce('ripeti', 'Ripeti la password', 'new-password')}</> : voce('password', 'Password', 'current-password', { autoFocus: true, ref: campo })}
    {errore && <div className="nota err" role="alert" id="errore-accesso"><Ic n="attenzione" /><span>{errore}</span></div>}
    <button className="b pieno" disabled={attesa} aria-busy={attesa}>{attesa ? 'Un momento…' : crea ? 'Crea e entra' : 'Entra'}</button>
    {!crea && <p className="sec">Dopo 5 tentativi sbagliati l’accesso si blocca per 15 minuti.</p>}
  </form></main>
}

type Chiave = { id: number; nome: string; creataIl: number; usataIl: number | null }
const giorno = (n: number) => new Date(n).toLocaleDateString('it', { day: 'numeric', month: 'long', year: 'numeric' })

/** Password e chiavi dell'estensione, in Impostazioni. */
export function PannelloAccesso() {
  const { dati: s } = useDati<StatoAccesso>('/api/accesso', [])
  return s?.attivo ? <Pannello /> : null
}
function Pannello() {
  const { dati: chiavi, rileggi } = useDati<Chiave[]>('/api/accesso/chiavi', []), [cambia, setCambia] = useState(false), [nuova, setNuova] = useState(''), { attesa, fai } = useAzione(), avviso = useAvviso()
  const voce = (titolo: string, testo: string, tasti: React.ReactNode, k?: number) => <div className="opz" key={k}><div><b style={{ fontWeight: 600 }}>{titolo}</b><div className="sec">{testo}</div></div>{tasti}</div>
  const revoca = (c: Chiave) => void fai(async () => { await chiama('DELETE', `/api/accesso/chiavi/${c.id}`); await rileggi(); avviso('Chiave revocata. Quell’estensione non può più salvare capitoli.') })
  return <section className="pannello"><h2>Accesso</h2>
    {voce('Password', 'Cambiandola, gli altri dispositivi devono rientrare.', <span className="fila" style={{ justifyContent: 'flex-end' }}><button className="b bordo" onClick={() => setCambia(true)}>Cambia password</button><button className="b" disabled={attesa} onClick={() => void fai(async () => { await chiama('POST', '/api/accesso/esci'); location.href = '/' })}>Esci</button></span>)}
    {voce('Estensione del browser', 'Salva qui i capitoli dei siti a mano. Ogni browser usa una sua chiave.', <button className="b bordo" disabled={attesa} onClick={() => void fai(async () => { setNuova((await chiama<{ chiave: string }>('POST', '/api/accesso/chiavi', { nome: 'Estensione' })).chiave); await rileggi() })}><Ic n="piu" />Crea una chiave</button>)}
    {chiavi?.map((c) => voce(`Chiave del ${giorno(c.creataIl)}`, c.usataIl ? `Usata l’ultima volta il ${giorno(c.usataIl)}.` : 'Mai usata.', <button className="b rosso" disabled={attesa} aria-label={`Revoca la chiave del ${giorno(c.creataIl)}`} onClick={() => revoca(c)}>Revoca</button>, c.id))}
    {cambia && <Cambia chiudi={() => setCambia(false)} />}{nuova && <Nuova chiave={nuova} chiudi={() => setNuova('')} />}</section>
}
function Nuova({ chiave, chiudi }: { chiave: string; chiudi(): void }) {
  const campo = useRef<HTMLInputElement>(null), [copiata, setCopiata] = useState(false)
  // In casa la pagina è http, dove `navigator.clipboard` non esiste.
  const copia = () => { campo.current?.select(); setCopiata(document.execCommand('copy')) }
  return <Finestra titolo="Chiave per l’estensione" chiudi={chiudi}><p style={{ margin: '12px 0' }}>Copiala nelle opzioni dell’estensione. Per sicurezza non la rivedrai più: se la perdi, ne crei un’altra.</p>
    <div className="fila" style={{ flexWrap: 'nowrap' }}><span className="campo" style={{ flex: 1, minWidth: 0 }}><input ref={campo} data-fuoco readOnly value={chiave} aria-label="Chiave" onFocus={(e) => e.target.select()} /></span><button className="b pieno" onClick={copia}>{copiata ? 'Copiata' : 'Copia'}</button></div>
    <div className="piede"><button className="b" onClick={chiudi}>Fatto</button></div></Finestra>
}
function Cambia({ chiudi }: { chiudi(): void }) {
  const { attesa, fai } = useAzione(), avviso = useAvviso(), [errore, setErrore] = useState('')
  const invia = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = new FormData(e.currentTarget), nuova = String(f.get('nuova')); if (nuova !== f.get('ripeti')) { setErrore('Le due password nuove sono diverse.'); return }
    setErrore(''); void fai(async () => { try { await chiama('PUT', '/api/accesso/password', { attuale: String(f.get('attuale')), nuova }); avviso('Password cambiata. Gli altri dispositivi devono rientrare.'); chiudi() } catch (x) { setErrore(testoErrore(x)) } })
  }
  const voce = (nome: string, testo: string, completa: string, p: object = {}) => <label style={{ display: 'block', marginTop: 14 }}><span className="etichetta">{testo}</span><span className="campo" style={{ marginTop: 6 }}><input name={nome} type="password" autoComplete={completa} required {...p} /></span></label>
  return <Finestra titolo="Cambia password" chiudi={chiudi}><form onSubmit={invia}>
    {voce('attuale', 'Password attuale', 'current-password', { 'data-fuoco': true })}{voce('nuova', 'Nuova password, almeno 10 caratteri', 'new-password', { minLength: 10 })}{voce('ripeti', 'Ripeti la nuova password', 'new-password')}
    {errore && <div className="nota err" role="alert" style={{ marginTop: 14 }}><Ic n="attenzione" /><span>{errore}</span></div>}
    <div className="piede"><button type="button" className="b" onClick={chiudi} disabled={attesa}>Annulla</button><button className="b pieno" disabled={attesa} aria-busy={attesa}>Cambia password</button></div></form></Finestra>
}
