import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Sito } from '../comune/tipi.ts'
import { chiama, type Scheda } from './api.ts'
import { Copertina, Finestra, Ic, Segnaposto, useAvviso, useAzione } from './base.tsx'
import { useFonti } from './Nomi.tsx'
import { piuDefinita } from './testi.ts'

type Misure = { larghezza: number; altezza: number }
type Fonte = { sito: Sito; inUso: boolean; automatica: boolean; misure: Misure | null }
/** `v` cambia a ogni lettura, così il browser non mostra l'immagine vecchia. */
type Voce = Fonte & { v: number; attesa: boolean; errore?: string }

/** La copertina della scheda, con la lente che la apre in grande. */
export function CopertinaSerie({ s }: { s: Scheda }) {
  const [aperta, setAperta] = useState(false)
  return <div className="cop"><Copertina key={s.copertina} s={s} />
    <button className="lente" aria-haspopup="dialog" aria-label={`Vedi in grande la copertina di ${s.titolo}`} title="Vedi in grande" onClick={() => setAperta(true)}><span><Ic n="zoom" /></span></button>
    {aperta && createPortal(<Scelta s={s} chiudi={() => setAperta(false)} />, document.body)}</div>
}

function Scelta({ s, chiudi }: { s: Scheda; chiudi(): void }) {
  const [voci, setVoci] = useState<Voce[] | null>(null), [attuale, setAttuale] = useState<Misure | null>(null), [scelta, setScelta] = useState<Sito | null>(null), [guasto, setGuasto] = useState(''), viva = useRef(true), fonti = useFonti(), avviso = useAvviso(), { attesa, fai } = useAzione()
  const base = `/api/serie/${s.id}/copertin`, nome = (x: Sito) => fonti.find((f) => f.id === x)?.nome ?? s.collegamenti.find((c) => c.sito === x)?.nome ?? x, inUso = voci?.find((x) => x.inUso)?.sito ?? null
  const cambia = (k: Sito, x: Partial<Voce>) => { if (viva.current) setVoci((v) => v && v.map((y) => y.sito === k ? { ...y, ...x } : y)) }
  async function prendi(k: Sito, ricarica: boolean) {
    cambia(k, { attesa: true, errore: '' })
    try { const misure = await chiama<Misure>('POST', `${base}e/leggi`, { sito: k, ricarica }); cambia(k, { misure, v: Date.now(), attesa: false }) } catch (e) { cambia(k, { attesa: false, errore: (e as Error).message }) }
  }
  async function apri() {
    try {
      setGuasto(''); const d = await chiama<{ attuale: Misure | null; fonti: Fonte[] }>('GET', `${base}e`); if (!viva.current) return
      setAttuale(d.attuale); setVoci(d.fonti.map((f) => ({ ...f, v: 0, attesa: f.automatica && !f.misure }))); setScelta(d.fonti.find((f) => f.inUso)?.sito ?? null)
      for (const f of d.fonti) if (f.automatica && !f.misure) void prendi(f.sito, false)
    } catch (e) { if (viva.current) setGuasto((e as Error).message) }
  }
  useEffect(() => { viva.current = true; void apri(); return () => { viva.current = false } }, [])
  // Chi torna dalla pagina di un sito a mano trova la copertina appena mandata dall'estensione.
  useEffect(() => {
    const torna = () => { if (document.visibilityState === 'visible') chiama<{ fonti: Fonte[] }>('GET', `${base}e`).then((d) => { for (const f of d.fonti) if (!f.automatica && f.misure) cambia(f.sito, { misure: f.misure }) }, () => {}) }
    document.addEventListener('visibilitychange', torna); return () => document.removeEventListener('visibilitychange', torna)
  }, [])

  const usa = (sito: Sito | null) => chiama('PUT', `${base}a`, { sito })
  const salva = () => void fai(async () => { const k = scelta!; await usa(k); chiudi(); avviso(`Copertina di ${nome(k)} in uso.`, { annulla: () => void fai(() => usa(null)) }) })
  const immagine = (x: Voce) => <img src={`${base}e/${x.sito}?v=${x.v}`} alt={`Copertina di ${nome(x.sito)}`} decoding="async" />, grande = voci?.find((x) => x.sito === scelta && x.misure)
  const migliore = piuDefinita((voci ?? []).flatMap((x) => x.misure ? [{ sito: x.sito, ...x.misure }] : [])), misure = (m: Misure) => `${m.larghezza} × ${m.altezza}`, occupate = voci?.some((x) => x.attesa) ?? true
  return <Finestra titolo="Copertina" chiudi={chiudi} className="copertine">
    <div className="copertine-t"><p className="sec">Una per ogni fonte della serie. Scegline una e confermala.</p><button className="b" disabled={occupate || !voci?.some((x) => x.automatica)} aria-busy={occupate} onClick={() => { for (const x of voci ?? []) if (x.automatica) void prendi(x.sito, true) }}><Ic n="riprova" />Ricarica dalle fonti</button></div>
    {guasto && <div className="nota err" role="alert"><Ic n="attenzione" /><span>{guasto}</span><button className="b spinge" onClick={() => void apri()}><Ic n="riprova" />Riprova</button></div>}
    <div className="copertine-g"><div className="intera">{grande ? immagine(grande) : <Copertina s={s} />}</div>
      <div className="copertine-l" role="radiogroup" aria-label="Copertine">
        {voci && inUso === null && s.copertina && <label className="carta-c"><span className="cop"><Copertina s={s} /></span><span className="sotto-c"><input type="radio" name="copertina" checked={scelta === null} onChange={() => setScelta(null)} /><span className="nome-c"><b>Attuale</b><span className="et">In uso</span>{attuale && <span className="sec">{misure(attuale)}</span>}</span></span></label>}
        {voci?.map((x) => { const f = fonti.find((y) => y.id === x.sito); return <label className="carta-c" key={x.sito} aria-busy={x.attesa}>
          <span className={`cop ${x.attesa && !x.misure ? 'osso-c' : ''}`}>{x.misure ? immagine(x) : !x.attesa && <Segnaposto />}</span>
          <span className="sotto-c"><input type="radio" name="copertina" checked={scelta === x.sito} disabled={!x.misure} onChange={() => setScelta(x.sito)} />
            <span className="nome-c">{f?.logo && <img src={f.logo} alt="" width={22} height={22} />}<b>{nome(x.sito)}</b>{x.inUso && <span className="et">In uso</span>}{migliore === x.sito && <span className="et ok">Più definita</span>}
              <span className="sec">{x.attesa ? 'Caricamento…' : x.misure ? misure(x.misure) : x.automatica ? '' : 'Apri la serie sul sito e premi l’estensione'}</span>{x.errore && <span className="sec errore-c" role="alert">{x.errore}</span>}</span></span></label> })}
        {!voci && !guasto && [0, 1].map((i) => <span className="carta-c" key={i} aria-hidden="true"><span className="cop osso-c" /></span>)}
      </div></div>
    <div className="piede"><button className="b" onClick={chiudi}>Annulla</button><button className="b pieno" disabled={attesa || scelta === null || scelta === inUso || !grande} aria-busy={attesa} onClick={salva}>Usa questa copertina</button></div></Finestra>
}
