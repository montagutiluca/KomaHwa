import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { CopiaLibreria } from '../motore/copie.ts'
import { chiama, useDati, type Impostazioni } from './api.ts'
import { Finestra, Ic, peso, useAzione } from './base.tsx'

const DATA = new Intl.DateTimeFormat('it', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), PERCHE = { giorno: 'Copia del giorno', ripristino: 'Fatta prima di un ripristino', importazione: 'Fatta prima di un’importazione' }
const ATTESA = 10 * 60_000
const maiuscola = (s: string) => s[0]!.toUpperCase() + s.slice(1)

/** Aspetta che il motore sia ripartito, poi ricarica tutto. */
async function riparti(prima: number) {
  for (const fine = Date.now() + ATTESA; Date.now() < fine;) {
    await new Promise((r) => setTimeout(r, 1000))
    const x = await chiama<Impostazioni>('GET', '/api/impostazioni').catch(() => null)
    if (x && x.avvio !== prima) { location.replace('/'); return }
  }
  throw new Error('KomaHwa non è ancora ripartito. Riavvialo: la copia scelta verrà ripristinata.')
}

export function CopieLibreria({ avvio }: { avvio: number }) {
  const { dati: c } = useDati<CopiaLibreria[]>('/api/copie-libreria', []), [aperta, setAperta] = useState(false), ultima = c?.[0]
  return <div className="opz"><div><b style={{ fontWeight: 600 }}>Copie della libreria</b><div className="sec">Una al giorno, le ultime 14: serie, capitoli letti, voti e note, senza le immagini. {ultima ? `Ultima: ${DATA.format(ultima.quando)}.` : c && 'La prima arriva entro un’ora, se c’è almeno una serie.'}</div></div>
    <span className="fila" style={{ justifyContent: 'flex-end' }}><button className="b bordo" disabled={!ultima} onClick={() => setAperta(true)}><Ic n="riprova" />Ripristina</button></span>{aperta && createPortal(<Ripristina copie={c!} avvio={avvio} chiudi={() => setAperta(false)} />, document.body)}</div>
}

function Ripristina({ copie, avvio, chiudi }: { copie: CopiaLibreria[]; avvio: number; chiudi(): void }) {
  const [nome, setNome] = useState(copie[0]!.nome), [parte, setParte] = useState(false), { fai } = useAzione()
  const esegui = async () => { setParte(true); if (!await fai(async () => { await chiama('POST', '/api/copie-libreria/ripristina', { nome }); await riparti(avvio) })) setParte(false) }
  return <Finestra className="conferma" titolo="Ripristinare una copia?" chiudi={() => { if (!parte) chiudi() }}>
    <p style={{ marginBottom: 14 }}>La libreria torna com’era in quel momento: quello che hai letto, aggiunto o cambiato dopo si perde. Prima salvo com’è adesso, così puoi tornare indietro. I file dei capitoli non si toccano.</p>
    <fieldset className="scelte copie-l" disabled={parte}><legend>Copie disponibili</legend>{copie.map((k) => <label key={k.nome}><input type="radio" name="copia" checked={nome === k.nome} onChange={() => setNome(k.nome)} /><span><b style={{ fontWeight: 600 }}>{maiuscola(DATA.format(k.quando))}</b><br /><span className="sec">{PERCHE[k.tipo]}, {peso(k.byte)}</span></span></label>)}</fieldset>
    {parte && <p className="nota" role="status"><Ic n="riprova" />Ripristino in corso. KomaHwa riparte e la pagina si ricarica da sola: con molti capitoli può volerci qualche minuto.</p>}
    <div className="piede"><button className="b" data-fuoco disabled={parte} onClick={chiudi}>Annulla</button><button className="b rosso" disabled={parte} aria-busy={parte} onClick={() => void esegui()}>Ripristina</button></div></Finestra>
}
