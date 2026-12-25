import { useEffect, useState } from 'react'
import type { ComandoSito, StatoSito } from '../windows/ponte.ts'
import { app } from './app.ts'
import { capitoli, Ic, type Icona } from './base.tsx'

const fai = (c: ComandoSito) => () => app!.comandoSito(c)

/** In cima alla finestra di un sito: dice cosa c'è nella pagina e offre una sola azione. */
export function Barra() {
  const [s, setS] = useState<StatoSito | null>(null)
  useEffect(() => app?.statoSito(setS), [])
  useEffect(() => { if (s) document.title = s.nome }, [s?.nome])
  if (!s) return <div className="barra-sito" />
  const { pagina: p, lavoro: l, esito } = s, serie = p && p.tipo !== 'altro' ? p : null
  const tasto = (c: ComandoSito, n: Icona, t: string, spento = false) => <button className="b solo" aria-label={t} title={t} disabled={spento || !!l} onClick={fai(c)}><Ic n={n} /></button>
  const azione = (c: ComandoSito, n: Icona, t: string, pieno = false) => <button key={c} className={`b ${pieno ? 'pieno' : 'bordo'}`} onClick={fai(c)}><Ic n={n} />{t}</button>
  const riga = l ? l.scorre ? `Faccio comparire le pagine: ${l.fatte} di ${l.totale}` : `Pagina ${l.fatte} di ${l.totale}` : esito?.testo ?? (!p ? s.carica ? 'Apro la pagina…' : 'Leggo la pagina…'
    : p.tipo === 'altro' ? p.motivo ?? 'Apri una serie o un capitolo da salvare.'
    : p.tipo === 'capitolo' ? `Capitolo ${p.numero}, ${p.pagine} pagine${p.salvato !== undefined ? ', già nell’archivio' : ''}`
    : `${capitoli(p.capitoli)} in questa pagina${p.serie !== undefined ? p.nuovi ? `, ${p.nuovi} nuovi` : ', nella tua libreria' : p.simile ? `, sembra "${p.simile.titolo}" della tua libreria` : ''}`)
  return <header className="barra-sito">
    {tasto('indietro', 'indietro', 'Pagina precedente', !s.indietro)}{tasto('avanti', 'avanti', 'Pagina successiva', !s.avanti)}{tasto('ricarica', 'riprova', 'Ricarica')}
    <div className="testo"><b>{serie?.titolo ?? s.nome}</b><div className={`sec ${esito?.errore ? 'male' : ''}`} role={l ? undefined : esito?.errore ? 'alert' : 'status'} title={riga}>{riga}</div>
      {l && <div className="barra" role="progressbar" aria-label={l.scorre ? 'Caricamento delle pagine' : 'Salvataggio'} aria-valuemin={0} aria-valuemax={l.totale} aria-valuenow={l.fatte}><i style={{ width: `${l.fatte / l.totale * 100}%` }} /></div>}</div>
    {l ? azione('interrompi', 'chiudi', 'Interrompi')
      : serie?.tipo === 'capitolo' ? serie.salvato !== undefined ? azione('libreria', 'leggi', 'Leggi') : azione('salva', 'scarica', 'Salva capitolo', true)
      : serie ? serie.serie !== undefined ? azione('libreria', 'libro', 'Vedi in libreria') : serie.simile ? azione('serie', 'anelli', 'Collega', true) : azione('serie', 'piu', 'Aggiungi alla libreria', true)
      : p?.tipo === 'altro' && p.scorri ? azione('scorri', 'scarica', 'Scorri e salva', true) : null}
  </header>
}
