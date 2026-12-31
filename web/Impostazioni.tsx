import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ModoScarica } from '../motore/libreria.ts'
import type { Ponte, Preferenze } from '../windows/ponte.ts'
import { PannelloAccesso } from './Accesso.tsx'
import { app } from './app.ts'
import { chiama, useDati, type Impostazioni as Dati, type StatoFonti } from './api.ts'
import { A, Errore, Ic, Ossa, SCARICA, useAvviso, useAzione } from './base.tsx'
import { CopieLibreria } from './Copie.tsx'
import { applicaTema, temaScelto, type Tema } from './tema.ts'

const Opz = ({ titolo, testo, children }: { titolo: string; testo: ReactNode; children?: ReactNode }) => <div className="opz"><div><b style={{ fontWeight: 600 }}>{titolo}</b><div className="sec" style={{ overflowWrap: 'anywhere' }}>{testo}</div></div>{children ?? <span />}</div>

/** Solo nell'app Windows. */
function App({ app }: { app: Ponte }) {
  const [p, setP] = useState<Preferenze | null>(null), { attesa, fai } = useAzione()
  useEffect(() => { void app.preferenze().then(setP) }, [app])
  const voce = (k: keyof Preferenze, titolo: string, testo: string) => <label className="opz"><div><b style={{ fontWeight: 600 }}>{titolo}</b><div className="sec">{testo}</div></div><input type="checkbox" checked={p?.[k] ?? false} disabled={!p || attesa} onChange={(e) => { const v = e.target.checked; void fai(async () => setP(await app.cambia({ [k]: v }))) }} /></label>
  return <section className="pannello"><h2>App</h2>{voce('notifiche', 'Notifiche di Windows', 'Una sola per controllo, quando escono capitoli nuovi.')}{voce('avvio', 'Avvia con Windows', 'Parte nascosta vicino all’orologio e controlla le uscite da sola.')}</section>
}

export function Impostazioni() {
  const { dati: d, errore, rileggi } = useDati<Dati>('/api/impostazioni', []), { dati: f, rileggi: rileggiFonti } = useDati<StatoFonti>('/api/fonti', ['fonti', 'coda']), [tema, setTema] = useState<Tema>(temaScelto), file = useRef<HTMLInputElement>(null), avviso = useAvviso(), { attesa, fai } = useAzione()
  const installa = (x: File | undefined) => x && void fai(async () => {
    const r = await chiama<{ versione: string; aggiunte: string[]; tolte: string[] }>('POST', '/api/fonti', x); await rileggiFonti()
    avviso([`Fonti aggiornate alla versione ${r.versione}.`, r.aggiunte.length && `Aggiunte: ${r.aggiunte.join(', ')}.`, r.tolte.length && `Tolte: ${r.tolte.join(', ')}.`].filter(Boolean).join(' '))
  })
  if (!d) return <><h1 style={{ marginBottom: 16 }}>Impostazioni</h1>{errore ? <Errore testo={errore} rileggi={rileggi} /> : <Ossa n={3} />}</>
  return <><h1 style={{ marginBottom: 16 }}>Impostazioni</h1>
    <section className="pannello"><h2>Archivio</h2><Opz titolo="Cartella" testo={d.archivio}>{app && <span className="fila" style={{ justifyContent: 'flex-end' }}><button className="b bordo" disabled={attesa} onClick={() => void fai(() => app!.apriCartella())}><Ic n="cartella" />Apri</button><button className="b" disabled={attesa} onClick={() => void fai(async () => { const no = await app!.cambiaCartella(); if (no) throw new Error(no) })}>Cambia</button></span>}</Opz>
      <Opz titolo="Nuove serie" testo="Cosa proporre quando ne aggiungi una."><select aria-label="Nuove serie" value={d.scarica} onChange={(e) => void fai(async () => { await chiama('PATCH', '/api/impostazioni', { scarica: e.target.value as ModoScarica }); await rileggi() })}>{Object.entries(SCARICA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Opz>
      <Opz titolo="Spazio" testo="Quanto occupa ogni serie e come alleggerire le pagine."><span className="fila" style={{ justifyContent: 'flex-end' }}><A className="b bordo" href="/spazio"><Ic n="comprimi" />Apri</A></span></Opz>
      <Opz titolo="Importa da Kenmei" testo="Serie, avanzamento e voti dal file .csv esportato da Kenmei."><span className="fila" style={{ justifyContent: 'flex-end' }}><A className="b bordo" href="/importa">Importa</A></span></Opz>
      <CopieLibreria avvio={d.avvio} /></section>
    <section className="pannello"><h2>Aspetto</h2><Opz titolo="Tema" testo="Il lettore resta sempre scuro."><select aria-label="Tema" value={tema} onChange={(e) => { const t = e.target.value as Tema; setTema(t); applicaTema(t) }}><option value="sistema">Come il sistema</option><option value="chiaro">Chiaro</option><option value="scuro">Scuro</option></select></Opz></section>
    {app ? <App app={app} /> : <PannelloAccesso />}
    {f && <section className="pannello"><h2>Fonti</h2>
      <Opz titolo={`Versione ${f.versione}`} testo={f.origine === 'app' ? 'Quella inclusa nell’app. Un file di aggiornamento cambia le fonti senza reinstallare KomaHwa.' : 'Installata da un file di aggiornamento.'}>
        <span className="fila" style={{ justifyContent: 'flex-end' }}><input ref={file} type="file" accept=".khfonti" hidden onChange={(e) => { installa(e.target.files?.[0]); e.target.value = '' }} /><button className="b bordo" disabled={attesa} aria-busy={attesa} onClick={() => file.current?.click()}><Ic n="cartella" />Installa un aggiornamento</button>
          {f.precedente && <button className="b" disabled={attesa} onClick={() => void fai(async () => { const r = await chiama<StatoFonti>('POST', '/api/fonti/precedente'); await rileggiFonti(); avviso(`Fonti riportate alla versione ${r.versione}.`) })}>Torna alla {f.precedente}</button>}</span></Opz>
      {f.fonti.map((x) => <Opz key={x.id} titolo={x.nome} testo={x.pausa ?? (x.segue ? 'Ricerca e nuovi capitoli automatici. I capitoli si salvano a mano, uno alla volta.' : x.modo === 'mano' ? 'I capitoli si salvano a mano, uno alla volta.' : 'Ricerca, controllo e download automatici.')}>{x.pausa ? <button className="b bordo" disabled={attesa} onClick={() => void fai(async () => { await chiama('POST', `/api/fonti/${x.id}/riprendi`); await rileggiFonti() })}><Ic n="riprova" />Riprova ora</button> : app && x.inizio ? <button className="b bordo" disabled={attesa} onClick={() => void fai(() => app!.apriSito(x.id))}><Ic n="esterno" />Apri {x.nome}</button> : <span className="et" style={{ width: 'auto' }}>{x.modo === 'mano' ? 'A mano' : 'Automatica'}</span>}</Opz>)}</section>}
    <p className="sec" style={{ marginTop: 16 }}>KomaHwa {d.versione}</p></>
}
