import { useEffect, useState } from 'react'
import type { Sito } from '../comune/tipi.ts'
import type { Doppione } from '../motore/copie-doppie.ts'
import { chiama, testoErrore, type Scheda } from './api.ts'
import { Errore, Finestra, Ic, NOME_LINGUA, peso, useAvviso, useAzione } from './base.tsx'

/** Quale copia tenere di ogni capitolo salvato più volte. La migliore è già scelta; "Tutte" lascia com'è. */
export function Doppioni({ s, rileggi, chiudi }: { s: Scheda; rileggi(): Promise<void>; chiudi(): void }) {
  const [d, setD] = useState<Doppione[] | null>(null), [errore, setErrore] = useState(''), [scelte, setScelte] = useState<Record<string, number>>({}), avviso = useAvviso(), { attesa, fai } = useAzione()
  const nome = (x: Sito) => s.collegamenti.find((c) => c.sito === x)?.nome ?? x, k = (g: Doppione) => `${g.capitolo}-${g.lingua}`, tenuta = (g: Doppione) => scelte[k(g)] ?? g.migliore
  const leggi = () => { setErrore(''); chiama<Doppione[]>('GET', `/api/serie/${s.id}/doppie`).then(setD, (e) => setErrore(testoErrore(e))) }
  useEffect(leggi, [s.id])
  const via = (d ?? []).filter((g) => tenuta(g) !== 0).flatMap((g) => g.copie.filter((c) => c.id !== tenuta(g))), quante = via.length, tagli = via.filter((c) => c.tagli > 0).length
  const togli = () => fai(async () => {
    const r = await chiama<{ tolte: number; byte: number; errori: string[] }>('POST', `/api/serie/${s.id}/doppie`, { tieni: d!.map(tenuta).filter((x) => x !== 0) }); await rileggi()
    avviso([r.tolte && `${r.tolte === 1 ? 'Una copia spostata' : `${r.tolte} copie spostate`} nel Cestino, ${peso(r.byte)}.`, r.errori[0]].filter(Boolean).join(' ') || 'Nessuna copia da togliere.', { errore: r.errori.length > 0 }); chiudi()
  })
  return <Finestra titolo="Togli i doppioni" chiudi={chiudi}>
    {errore ? <Errore testo={errore} rileggi={leggi} /> : !d ? <p className="sec" role="status">Confronto le copie…</p> : <>
      <p style={{ margin: '4px 0 18px' }}>{d.length ? 'Scegli quale copia tenere. Le altre vanno nel Cestino e il punto a cui sei arrivato non cambia.' : 'Non ci sono più doppioni.'}</p>
      {d.map((g) => <fieldset className="scelte" key={k(g)}><legend>Capitolo {g.numero}{s.lingue.length > 1 && `, ${NOME_LINGUA[g.lingua].toLowerCase()}`}</legend>
        {g.copie.map((c) => <label key={c.id}><input type="radio" name={k(g)} checked={tenuta(g) === c.id} onChange={() => setScelte({ ...scelte, [k(g)]: c.id })} />
          <span><b style={{ fontWeight: 600 }}>{nome(c.sito)}{c.gruppo && `, ${c.gruppo}`}</b><br /><span className="sec">{c.incompleta ? 'Sembra incompleta' : `Qualità ${c.punteggio}`} · {c.larghezza} px · {c.pagine === 1 ? '1 pagina' : `${c.pagine} pagine`} · {peso(c.byte)}{c.tagli > 0 && ` · ${c.tagli === 1 ? '1 ritaglio tuo' : `${c.tagli} ritagli tuoi`}`}</span></span>
          {c.id === g.migliore && <span className="et ok spinge">Migliore</span>}</label>)}
        <label><input type="radio" name={k(g)} checked={tenuta(g) === 0} onChange={() => setScelte({ ...scelte, [k(g)]: 0 })} /><span>Tieni tutte</span></label></fieldset>)}
      {tagli > 0 && <div className="nota"><Ic n="attenzione" /><span>{tagli === 1 ? 'Una copia da togliere ha' : `${tagli} copie da togliere hanno`} ritagli fatti da te: non passano alla copia che resta.</span></div>}</>}
    <div className="piede"><button className="b" onClick={chiudi}>Annulla</button><button className="b rosso" disabled={attesa || !quante} aria-busy={attesa} onClick={togli}><Ic n="cestino" />{quante > 1 ? `Togli ${quante} copie` : 'Togli una copia'}</button></div></Finestra>
}
