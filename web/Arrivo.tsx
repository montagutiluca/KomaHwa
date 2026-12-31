import type { Arrivo as Dati, Prevista } from '../motore/statistiche.ts'
import { useDati } from './api.ts'
import { A, Copertina, Errore, Ossa } from './base.tsx'
import { quando } from './giorni.ts'

/** I prossimi capitoli, stimati dal ritmo delle ultime uscite. */
export function Arrivo() {
  const { dati: d, errore, rileggi } = useDati<Dati>('/api/arrivo', ['novita', 'serie'])
  if (!d) return <div style={{ marginTop: 16 }}>{errore ? <Errore testo={errore} rileggi={rileggi} /> : <Ossa n={4} />}</div>
  const oggi = new Date().toLocaleDateString('sv'), gruppi = new Map<string, Prevista[]>()
  for (const p of d.previste) { const k = p.il < oggi ? 'In ritardo' : quando(p.il); gruppi.set(k, [...gruppi.get(k) ?? [], p]) }
  return <>
    <p className="sec" style={{ marginTop: 12 }}>Giorni stimati dal ritmo delle ultime uscite: possono sbagliare. Solo serie in lettura.</p>
    {errore && <div style={{ marginTop: 14 }}><Errore testo={errore} rileggi={rileggi} /></div>}
    {gruppi.size === 0 && <div className="vuoto"><h2>Niente in arrivo</h2><p>Servono serie in lettura che escono ancora, con almeno cinque date di uscita regolari.</p><A className="b bordo" href="/">Vai alla libreria</A></div>}
    {[...gruppi].map(([g, l]) => <section key={g} aria-label={g}><h2 className="giorno">{g} <span className="sec">{l.length}</span></h2><div className="elenco"><ul>{l.map((p) => <li key={p.serie} className="riga nuova"><A className="cop" href={`/serie/${p.serie}`} tabIndex={-1} aria-hidden="true"><Copertina s={{ id: p.serie, titolo: p.titolo, copertina: p.copertina }} /></A>
      <div><A className="tit" href={`/serie/${p.serie}`}>{p.titolo}</A><div className="sec">Cap. {p.capitolo} · {p.il < oggi ? `previsto ${quando(p.il).toLowerCase()}` : p.ogni === 1 ? 'ogni giorno' : `ogni ${p.ogni} giorni`}</div></div><A className="b bordo testo" href={`/serie/${p.serie}`} aria-label={`Apri: ${p.titolo}`}>Apri</A></li>)}</ul></div></section>)}
    {d.senzaRitmo.length > 0 && <details className="pannello" style={{ marginTop: 24 }}><summary>Senza un ritmo chiaro <span className="sec">{d.senzaRitmo.length} serie</span></summary><p className="sec" style={{ margin: '8px 0' }}>Escono in giorni irregolari o hanno poche date: KomaHwa non prova a indovinare.</p><ul className="lista-link">{d.senzaRitmo.map((s) => <li key={s.serie}><A href={`/serie/${s.serie}`}>{s.titolo}</A></li>)}</ul></details>}
  </>
}
