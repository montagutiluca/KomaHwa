import { useEffect, useState } from 'react'
import { chiama, testoErrore } from './api.ts'
import { capitoli as conta, Finestra, Ic, useAvviso, useAzione } from './base.tsx'

type Conto = { tutti: number; daLeggere: number; serie: number }

/** Prima di mettere in coda i capitoli di molte serie si dice quanti sono. */
export function ScaricaMancanti({ serie, chiudi }: { serie: number[]; chiudi(fatto: boolean): void }) {
  const [c, setC] = useState<Conto | null>(null), [errore, setErrore] = useState(''), [quali, setQuali] = useState<'tutti' | 'daLeggere'>('tutti'), avviso = useAvviso(), { attesa, fai } = useAzione()
  useEffect(() => { chiama<Conto>('POST', '/api/serie/mancanti', { serie }).then(setC, (e) => setErrore(testoErrore(e))) }, [])
  const avvia = () => fai(async () => { const { aggiunti } = await chiama<{ aggiunti: number }>('POST', '/api/serie/scarica', { serie, quali }); avviso(aggiunti ? `${conta(aggiunti)} in coda.` : 'Nessun capitolo da scaricare.'); chiudi(true) })
  const niente = c?.tutti === 0
  return <Finestra className="conferma" titolo="Scaricare i capitoli mancanti?" chiudi={() => chiudi(false)}>
    {errore ? <p role="alert" className="nota err"><Ic n="attenzione" />{errore}</p> : !c ? <p role="status">Conto i capitoli…</p>
      : niente ? <p role="status">Non manca niente: i capitoli liberi di queste serie sono già nell’archivio o in coda.</p>
      : <><fieldset className="scelte"><legend>{c.serie === 1 ? 'In una serie' : `In ${c.serie} serie`}</legend>{([['tutti', 'Tutti i mancanti', c.tutti, 'Anche quelli che hai già letto'], ['daLeggere', 'Solo da leggere', c.daLeggere, 'Dal punto in cui sei arrivato in poi']] as const).map(([k, t, n, d]) => <label key={k}><input type="radio" name="quali" checked={quali === k} disabled={!n} onChange={() => setQuali(k)} /><span><b style={{ fontWeight: 600 }}>{t}: {conta(n)}</b><br /><span className="sec">{d}</span></span></label>)}</fieldset>
        <p className="sec">Vengono presi uno alla volta per sito, con una pausa tra le pagine. Con molti capitoli ci vogliono ore o giorni: puoi continuare a usare KomaHwa e fermare tutto da Download. Quelli da salvare a mano restano fuori.</p></>}
    <div className="piede"><button className="b" onClick={() => chiudi(false)}>{niente || errore ? 'Chiudi' : 'Annulla'}</button>{!niente && !errore && <button className="b pieno" disabled={!c || attesa} aria-busy={attesa} onClick={avvia}><Ic n="scarica" />{c ? `Scarica ${conta(c[quali])}` : 'Scarica'}</button>}</div></Finestra>
}
