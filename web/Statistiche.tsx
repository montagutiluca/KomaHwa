import { useEffect, useState } from 'react'
import type { Conto, Statistiche as Dati } from '../motore/statistiche.ts'
import { useDati } from './api.ts'
import { A, capitoli, Errore, Ossa, peso } from './base.tsx'
import { tacche } from './grafico.ts'

const n = (x: number) => x.toLocaleString('it'), PRIME = 5
const nome = (il: string, breve: boolean) => il.length === 7 ? new Date(il + '-01T12:00:00').toLocaleDateString('it', breve ? { month: 'short' } : { month: 'long', year: 'numeric' }) : new Date(il + 'T12:00:00').toLocaleDateString('it', { day: 'numeric', month: breve ? 'short' : 'long' })

function Grafico({ conti }: { conti: Conto[] }) {
  const [su, setSu] = useState<number | null>(null), righe = tacche(Math.max(...conti.map((c) => c.letti))), cima = righe.at(-1)!, mesi = conti[0]!.il.length === 7, scelto = su === null ? undefined : conti[su]
  return <div className="grafico" role="img" aria-label={`Capitoli letti per ${mesi ? 'mese' : 'giorno'}: ${n(conti.reduce((s, c) => s + c.letti, 0))} in tutto. I numeri sono nella tabella sotto.`}>
    <div className="scala">{righe.map((r) => <span key={r} style={{ bottom: `${r / cima * 100}%` }}>{n(r)}</span>)}</div>
    <div className="barre" onPointerLeave={() => setSu(null)}>{righe.map((r) => <hr key={r} style={{ bottom: `${r / cima * 100}%` }} />)}
      {conti.map((c, i) => <div key={c.il} className="col" data-su={su === i || undefined} onPointerEnter={() => setSu(i)} onPointerDown={() => setSu(i)}><i style={{ height: `${c.letti / cima * 100}%` }} />{(mesi || i % 7 === 1) && <span>{nome(c.il, true)}</span>}</div>)}
      {scelto && <div className="nuvola" style={{ left: `clamp(70px, ${(su! + .5) / conti.length * 100}%, calc(100% - 70px))`, bottom: `${scelto.letti / cima * 100}%` }}>{nome(scelto.il, false)}: <b>{n(scelto.letti)}</b></div>}</div>
  </div>
}
const Barre = ({ righe, valore }: { righe: { serie: number; titolo: string; peso: number }[]; valore(x: number): string }) => <ul className="classifica">{righe.map((r) => <li key={r.serie}><A href={`/serie/${r.serie}`}>{r.titolo}</A><b>{valore(r.peso)}</b><i style={{ width: `${r.peso / righe[0]!.peso * 100}%` }} /></li>)}</ul>

export function Statistiche() {
  const { dati: d, errore, rileggi } = useDati<Dati>('/api/statistiche', ['serie']), [mesi, setMesi] = useState(false), [tutte, setTutte] = useState(false)
  useEffect(() => { document.title = 'Statistiche · KomaHwa'; return () => { document.title = 'KomaHwa' } }, [])
  if (!d) return <><h1>Statistiche</h1><div style={{ marginTop: 16 }}>{errore ? <Errore testo={errore} rileggi={rileggi} /> : <Ossa n={4} />}</div></>
  const conti = mesi ? d.mesi : d.giorni, vuoto = conti.every((c) => c.letti === 0), voci: [string, string, string][] = [
    ['Letti negli ultimi 7 giorni', n(d.settimana), `${(d.settimana / 7).toLocaleString('it', { maximumFractionDigits: 1 })} al giorno`],
    ['Letti con KomaHwa', n(d.letti), d.dal === null ? 'ancora nessuno' : `dal ${new Date(d.dal).toLocaleDateString('it', { day: 'numeric', month: 'long', year: 'numeric' })}`],
    ['Serie in pari', `${n(d.inPari)} di ${n(d.inLettura)}`, 'fra quelle in lettura'], ['Archivio', peso(d.byte), capitoli(d.archiviati)]]
  return <><h1>Statistiche</h1>{errore && <div style={{ marginTop: 14 }}><Errore testo={errore} rileggi={rileggi} /></div>}
    <dl className="tessere">{voci.map(([a, b, c]) => <div key={a}><dt>{a}</dt><dd><b>{b}</b><span className="sec">{c}</span></dd></div>)}</dl>
    <section className="pannello" aria-labelledby="st-letti"><div className="fila"><h2 id="st-letti">Capitoli letti</h2><div className="gruppo spinge" role="group" aria-label="Periodo"><button className="b" aria-pressed={!mesi} onClick={() => setMesi(false)}>30 giorni</button><button className="b" aria-pressed={mesi} onClick={() => setMesi(true)}>12 mesi</button></div></div>
      {vuoto ? <p className="sec" style={{ marginTop: 14 }}>Nessun capitolo letto in questo periodo.</p> : <Grafico key={String(mesi)} conti={conti} />}
      {d.esclusi > 0 && <p className="sec" style={{ marginTop: 12 }}>Contano i capitoli letti qui. Quelli importati o segnati in blocco ({n(d.esclusi)}) non hanno una data vera e restano fuori.</p>}
      {!vuoto && <details className="tabella"><summary>Vedi come tabella</summary><table><thead><tr><th scope="col">{mesi ? 'Mese' : 'Giorno'}</th><th scope="col">Capitoli letti</th></tr></thead><tbody>{conti.filter((c) => c.letti > 0).reverse().map((c) => <tr key={c.il}><th scope="row">{nome(c.il, false)}</th><td>{n(c.letti)}</td></tr>)}</tbody></table></details>}</section>
    <div className="affianco">
      <section className="pannello" aria-labelledby="st-piu"><h2 id="st-piu">Più letti, ultimi 30 giorni</h2>{d.piuLetti.length ? <Barre righe={d.piuLetti.map((s) => ({ ...s, peso: s.letti }))} valore={(x) => `${n(x)} cap.`} /> : <p className="sec" style={{ marginTop: 14 }}>Le serie che leggi compaiono qui.</p>}</section>
      <section className="pannello" aria-labelledby="st-spazio"><h2 id="st-spazio">Spazio per serie</h2>{d.spazio.length ? <Barre righe={(tutte ? d.spazio : d.spazio.slice(0, PRIME)).map((s) => ({ ...s, peso: s.byte }))} valore={peso} /> : <p className="sec" style={{ marginTop: 14 }}>L’archivio è vuoto.</p>}
        {d.spazio.length > PRIME && <button className="b bordo" style={{ marginTop: 14 }} aria-expanded={tutte} onClick={() => setTutte(!tutte)}>{tutte ? 'Mostra solo le prime' : `Vedi tutte (${n(d.spazio.length)})`}</button>}</section></div>
  </>
}
