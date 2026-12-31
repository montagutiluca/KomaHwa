import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './stile/colori.css'
import './stile/stile.css'
import { Accesso } from './Accesso.tsx'
import { chiama, useDati, type StatoAccesso, type StatoDownload } from './api.ts'
import { app } from './app.ts'
import { Barra } from './Barra.tsx'
import { A, ConAvvisi, Ic, Marchio, Riparo, ricordaLibreria, useIndirizzo, vai, type Icona } from './base.tsx'
import { Download } from './Download.tsx'
import { daIndirizzo, inIndirizzo } from './filtri.ts'
import { Importa } from './Importa.tsx'
import { Impostazioni } from './Impostazioni.tsx'
import { Lettore } from './Lettore.tsx'
import { Libreria } from './Libreria.tsx'
import { Novita } from './Novita.tsx'
import type { StatoUscite } from '../motore/uscite.ts'
import { Serie } from './Serie.tsx'
import { Lavoro, Spazio } from './Spazio.tsx'
import { Statistiche } from './Statistiche.tsx'
import { avviaCompressore } from './comprimi/compressore.ts'
import { applicaTema } from './tema.ts'

const VOCI: [string, Icona, string][] = [['/', 'libro', 'Libreria'], ['/novita', 'campana', 'Novità'], ['/download', 'scarica', 'Download'], ['/impostazioni', 'ruota', 'Impostazioni']]

function App() {
  const u = useIndirizzo(), qui = u.pathname, { dati: coda } = useDati<StatoDownload>('/api/coda', ['coda', 'fonti']), errori = coda?.righe.filter((r) => r.stato === 'errore').length ?? 0, attivi = coda?.righe.length ?? 0, { dati: uscite } = useDati<StatoUscite>('/api/novita/stato', ['novita', 'serie']), nuove = uscite?.daVedere ?? 0
  const [scuro, setScuro] = useState(document.documentElement.dataset.tema === 'scuro'), id = /^\/serie\/(\d+)$/.exec(qui)?.[1]
  useEffect(() => { const f = () => setScuro(document.documentElement.dataset.tema === 'scuro'); addEventListener('kh:tema', f); return () => removeEventListener('kh:tema', f) }, [])
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) { const c = [...document.querySelectorAll<HTMLInputElement>('[data-cerca]')].find((x) => x.checkVisibility()); if (c) { e.preventDefault(); c.focus(); c.select() } } }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  useEffect(avviaCompressore, [])
  useEffect(() => { if (qui === '/') ricordaLibreria(u.search) }, [qui, u.search])
  const l = /^\/leggi\/(\d+)(?:\/(\d+))?$/.exec(qui)
  if (l) return <Lettore key={l[1]} serie={+l[1]!} capitolo={l[2] ? +l[2] : undefined} />
  const filtro = daIndirizzo(qui === '/' ? u.search : '')
  const voci = (c: string) => VOCI.map(([r, i, t]) => <A key={r} className={c} href={r} aria-current={qui === r || (r === '/impostazioni' && qui === '/spazio') ? 'page' : undefined}><Ic n={i} /><span>{t}</span>{r === '/novita' && nuove > 0 && <span className="conta" aria-label={`${nuove} da vedere`}>{nuove > 99 ? '99+' : nuove}</span>}{r === '/download' && attivi > 0 && <span className="conta" aria-label={errori ? `${attivi} in elenco, ${errori} da sistemare` : `${attivi} in corso o in attesa`}>{attivi > 99 ? '99+' : attivi}</span>}</A>)
  return <>
    <a className="b bordo salta" href="#contenuto">Vai al contenuto</a>
    <header className="testata"><div><A className="marchio" href="/"><Marchio />KomaHwa</A><nav className="voci" aria-label="Sezioni">{voci('b')}</nav>
      <label className="campo"><Ic n="cerca" /><span className="sr">Cerca nella libreria</span><input data-cerca type="search" placeholder="Cerca" value={filtro.testo} onChange={(e) => vai('/' + inIndirizzo({ ...filtro, testo: e.target.value }), qui === '/')} /><kbd>Ctrl K</kbd></label>
      <div className="azioni"><A className="b solo" href="/statistiche" aria-label="Statistiche" title="Statistiche" aria-current={qui === '/statistiche' ? 'page' : undefined}><Ic n="grafico" /></A><button className="b solo" aria-label={scuro ? 'Passa al tema chiaro' : 'Passa al tema scuro'} onClick={() => applicaTema(scuro ? 'chiaro' : 'scuro')}><Ic n={scuro ? 'sole' : 'luna'} /></button></div></div></header>
    <main id="contenuto" tabIndex={-1} style={{ outline: 0 }}>
      {coda && !coda.archivio && <div className="nota err" role="alert" style={{ marginBottom: 16 }}><Ic n="attenzione" /><span><b>Cartella dell’archivio non raggiungibile.</b> Ricollega il disco o riavvia il NAS. I tuoi capitoli non sono stati toccati, i download riprendono da soli.</span></div>}
      {qui === '/' ? <Libreria filtro={filtro} /> : id ? <Serie key={id} id={+id} /> : qui === '/novita' ? <Novita arrivo={u.searchParams.get('vista') === 'arrivo'} /> : qui === '/download' ? <Download /> : qui === '/impostazioni' ? <Impostazioni /> : qui === '/importa' ? <Importa /> : qui === '/statistiche' ? <Statistiche /> : qui === '/spazio' ? <Spazio />
        : <div className="vuoto"><h1>Pagina non trovata</h1><p>L’indirizzo non corrisponde a nessuna schermata.</p><A className="b pieno" href="/">Vai alla libreria</A></div>}
    </main>
    <Lavoro />
    <nav className="sotto" aria-label="Sezioni">{voci('')}</nav>
  </>
}
/** Sul NAS, prima la password. Nell'app Windows si entra subito. */
function Porta() {
  const [s, setS] = useState<StatoAccesso | null>(app ? { attivo: false, impostata: false, dentro: true } : null), [errore, setErrore] = useState(false)
  const chiedi = () => { setErrore(false); void chiama<StatoAccesso>('GET', '/api/accesso').then(setS, () => setErrore(true)) }
  useEffect(() => { if (app) return; chiedi(); addEventListener('kh:fuori', chiedi); return () => removeEventListener('kh:fuori', chiedi) }, [])
  if (!s) return errore ? <main className="vuoto" style={{ paddingTop: '30dvh' }}><h1>KomaHwa non risponde</h1><p>Controlla che il NAS sia acceso e collegato alla rete.</p><button className="b pieno" onClick={chiedi}>Riprova</button></main> : null
  return s.dentro ? <App /> : <Accesso crea={!s.impostata} dentro={() => setS({ ...s, impostata: true, dentro: true })} />
}
createRoot(document.getElementById('app')!).render(<StrictMode><Riparo>{app && location.pathname.startsWith('/finestra/') ? <Barra /> : <ConAvvisi><Porta /></ConAvvisi>}</Riparo></StrictMode>)
