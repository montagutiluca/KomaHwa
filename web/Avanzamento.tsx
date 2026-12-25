import { useState } from 'react'
import type { StatoFonti } from './api.ts'
import type { StatoSito } from './ricerca.ts'

type Fonte = StatoFonti['fonti'][number]
export const cercabili = (f: StatoFonti | undefined) => f?.fonti.filter((x) => x.modo === 'auto' || x.segue) ?? []
const DICE = { cerco: 'sto cercando', trovata: 'ha trovato qualcosa', vuota: 'nessun risultato', errore: 'non risponde' }
export const Segno = ({ s }: { s: StatoSito['stato'] }) => <svg className={`segno s-${s}`} viewBox="0 0 20 20" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {s === 'cerco' ? <><circle cx="10" cy="10" r="7" /><path d="M10 3a7 7 0 0 1 7 7" /></> : s === 'trovata' ? <><circle cx="10" cy="10" r="9" /><path d="m6 10.4 2.7 2.6L14 7.4" /></> : s === 'vuota' ? <circle cx="10" cy="10" r="7" /> : <path d="m5 5 10 10M15 5 5 15" />}</svg>

/** I loghi dei siti con l'esito di ognuno. Toccandone uno, la riga sopra dice nome ed esito. */
export function Avanzamento({ fonti, siti, cerca }: { fonti: Fonte[]; siti?: Record<string, StatoSito>; cerca: boolean }) {
  const [scelto, setScelto] = useState(''), stati = fonti.flatMap((f) => siti?.[f.id] ?? []), finiti = stati.filter((s) => s.stato !== 'cerco').length, buoni = stati.filter((s) => s.stato === 'trovata').length
  const dice = (f: Fonte) => { const s = siti?.[f.id]; return s ? `${f.nome}: ${s.messaggio ?? DICE[s.stato]}` : f.pausa ? `${f.nome}: ${f.pausa}` : f.nome }, mostra = fonti.find((f) => f.id === scelto)
  if (!fonti.length) return null
  return <div className="avanzamento"><p className="sec"><span>{mostra ? dice(mostra) : cerca ? `Cerco, ${finiti} siti su ${fonti.length}` : stati.length ? 'Ricerca finita' : `Cerco in ${fonti.length} siti`}</span>{buoni > 0 && <span>{buoni === 1 ? 'Un sito ha risultati' : `${buoni} siti hanno risultati`}</span>}</p>
    <div>{fonti.map((f) => { const s = siti?.[f.id]; return <button type="button" key={f.id} title={dice(f)} aria-label={dice(f)} aria-pressed={scelto === f.id} onClick={() => setScelto(scelto === f.id ? '' : f.id)}>
      <span className={s?.stato === 'cerco' ? 'attende' : ''}>{f.logo ? <img src={f.logo} alt="" width={28} height={28} /> : <i>{f.nome.split(' ').map((x) => x[0]).join('').slice(0, 2)}</i>}{s && <Segno s={s.stato} />}</span></button> })}</div></div>
}
