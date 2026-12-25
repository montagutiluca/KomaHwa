import { useEffect, useRef, useState } from 'react'
import { testoErrore } from './api.ts'
import { capitoli as conta, Finestra, Ic, useAvviso } from './base.tsx'
import { esporta, salva, type DaEsportare } from './esporta.ts'

export function Esporta({ serie, capitoli, saltati, chiudi }: { serie: string; capitoli: DaEsportare[]; /** scelti ma non nell'archivio */ saltati: number; chiudi(fatto: boolean): void }) {
  const [ritagliate, setRitagliate] = useState(true), [fatti, setFatti] = useState<number | null>(null), [errore, setErrore] = useState(''), ferma = useRef<AbortController | null>(null), avviso = useAvviso()
  useEffect(() => () => ferma.current?.abort(), [])
  const uno = capitoli.length === 1, inCorso = fatti !== null
  async function avvia() {
    const c = ferma.current = new AbortController(); setErrore(''); setFatti(0)
    try { const { nome, file } = await esporta(serie, capitoli, ritagliate, c.signal, setFatti); if (c.signal.aborted) return; salva(nome, file); avviso(`Pronto: ${nome}`); chiudi(true) }
    catch (e) { if (!c.signal.aborted) { setErrore(testoErrore(e)); setFatti(null) } }
  }
  return <Finestra className="conferma" titolo={uno ? `Esportare il capitolo ${capitoli[0]!.numero}?` : `Esportare ${conta(capitoli.length)}?`} chiudi={() => chiudi(false)}>
    <p style={{ marginBottom: 14 }}>{uno ? 'Ottieni un file CBZ, che si apre con quasi tutti i lettori di fumetti.' : 'Ottieni uno ZIP con un file CBZ per capitolo, da aprire con quasi tutti i lettori di fumetti.'} L’archivio non cambia.{saltati > 0 && ` ${saltati === 1 ? 'Un capitolo scelto non è' : `${saltati} capitoli scelti non sono`} nell’archivio e resta${saltati === 1 ? '' : 'no'} fuori.`}</p>
    <fieldset className="scelte" disabled={inCorso}><legend>Pagine</legend>{([[true, 'Come le leggi', 'Senza le parti ritagliate e le immagini nascoste'], [false, 'Intere', 'Con tutto quello che c’è nei file']] as const).map(([k, t, d]) => <label key={t}><input type="radio" name="pagine" checked={ritagliate === k} onChange={() => setRitagliate(k)} /><span><b style={{ fontWeight: 600 }}>{t}</b><br /><span className="sec">{d}</span></span></label>)}</fieldset>
    {inCorso && <div className="esporta-p"><progress aria-label="Esportazione" {...(uno ? {} : { value: fatti, max: capitoli.length })} /><p className="sec" role="status">{uno ? 'Preparo il file…' : `Capitolo ${Math.min(fatti + 1, capitoli.length)} di ${capitoli.length}. Tieni aperta questa pagina.`}</p></div>}
    {errore && <p className="nota err" role="alert"><Ic n="attenzione" />{errore}</p>}
    <div className="piede"><button className="b" onClick={() => chiudi(false)}>Annulla</button><button className="b pieno" disabled={inCorso} aria-busy={inCorso} onClick={() => void avvia()}><Ic n="esporta" />Esporta</button></div></Finestra>
}
