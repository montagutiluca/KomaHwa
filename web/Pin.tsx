import { chiama } from './api.ts'
import { Ic, useAvviso, useAzione } from './base.tsx'

/** Fissa la serie in cima alla libreria, o la toglie. `testo`: con la scritta, per la scheda. */
export function Pin({ s, testo, dopo }: { s: { id: number; titolo: string; fissataIl?: number | null }; testo?: boolean; dopo(): Promise<unknown> }) {
  const avviso = useAvviso(), { attesa, fai } = useAzione(), si = !!s.fissataIl
  const metti = (x: { fissata: boolean; dal?: number }) => fai(async () => {
    await chiama('PUT', `/api/serie/${s.id}/pin`, x); await dopo()
    // La serie cambia sezione e il pulsante si ricrea: la tastiera resta lì.
    setTimeout(() => { if (document.activeElement === document.body) document.getElementById(`pin-${s.id}`)?.focus({ preventScroll: true }) }, 50)
  })
  const tocca = async () => { if (await metti({ fissata: !si })) avviso(si ? 'Tolta dalla cima.' : 'Fissata in cima.', { annulla: () => void metti(si ? { fissata: true, dal: s.fissataIl! } : { fissata: false }) }) }
  return testo ? <button id={`pin-${s.id}`} className="b bordo pin-t" aria-pressed={si} disabled={attesa} onClick={tocca}><Ic n="puntina" />{si ? 'Fissata in cima' : 'Fissa in cima'}</button>
    : <button id={`pin-${s.id}`} className="b solo pin" aria-pressed={si} aria-label={`Fissa in cima: ${s.titolo}`} title={si ? 'Togli dalla cima' : 'Fissa in cima'} disabled={attesa} onClick={tocca}><Ic n="puntina" /></button>
}
