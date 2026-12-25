import type { ReactNode } from 'react'
import { chiama, useDati, type StatoDownload, type StatoFonti } from './api.ts'
import { A, capitoli, Errore, Ic, NOME_LINGUA, Ossa, peso, useAzione } from './base.tsx'
import { useScarta } from './Scarta.tsx'

export function Download() {
  const { dati: d, errore, rileggi } = useDati<StatoDownload>('/api/coda', ['coda', 'fonti']), { dati: f } = useDati<StatoFonti>('/api/fonti', ['fonti']), { attesa, fai } = useAzione(), scarti = useScarta(rileggi)
  const nome = (s: string) => f?.fonti.find((x) => x.id === s)?.nome ?? s, fa = (m: 'POST' | 'PUT' | 'DELETE', u: string, c?: object) => () => void fai(async () => { await chiama(m, u, c); await rileggi() })
  if (!d) return <><h1 style={{ marginBottom: 16 }}>Download</h1>{errore ? <Errore testo={errore} rileggi={rileggi} /> : <Ossa n={3} />}</>
  const male = d.righe.filter((r) => r.stato === 'errore'), avanti = d.righe.filter((r) => r.stato !== 'errore'), pause = new Set(d.pause.map((p) => p.sito))
  const riga = (r: StatoDownload['righe'][number], sotto: ReactNode, fine: ReactNode) => <li className="cella" key={r.copia} style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}><div><A className="nome" href={`/serie/${r.serie}`}>{r.titolo}, capitolo {r.numero}</A>{sotto}</div>{fine}</li>
  const scarta = (r: StatoDownload['righe'][number]) => <button className="b corto" disabled={attesa || scarti.attesa} title="Non scaricarlo mai" aria-label={`Scarta ${r.titolo}, capitolo ${r.numero}`} onClick={() => scarti.scarta([{ id: r.capitolo, numero: r.numero, salvato: r.salvato }])}><Ic n="scarta" /><span>Scarta</span></button>
  return <><div className="fila"><h1>Download</h1><button className="b bordo spinge" disabled={attesa} onClick={fa('PUT', '/api/coda', { sospesa: !d.sospesa })}><Ic n={d.sospesa ? 'leggi' : 'pausa'} />{d.sospesa ? 'Riprendi' : 'Metti in pausa'}</button></div>
    <div style={{ display: 'grid', gap: 10, margin: '16px 0' }}>
      {errore && <Errore testo={errore} rileggi={rileggi} />}
      {d.sospesa && <div className="nota"><Ic n="pausa" /><span>Download in pausa. Il capitolo in corso finisce, gli altri aspettano che tu riprenda.</span></div>}
      {d.ferma === 'spazio' && <div className="nota err"><Ic n="attenzione" /><span><b>Spazio quasi finito.</b> Servono almeno 5 GB liberi. Libera spazio e i download riprendono da soli.</span></div>}
      {d.pause.map((p) => <div className="nota" key={p.sito} style={{ alignItems: 'center' }}><Ic n="attenzione" /><span><b>{nome(p.sito)} è in pausa.</b> {p.motivo}. Le altre sorgenti continuano.</span><button className="b spinge" disabled={attesa} onClick={fa('POST', `/api/fonti/${p.sito}/riprendi`)}>Riprova ora</button></div>)}
    </div>
    {d.righe.length === 0 && <div className="vuoto"><h2>Nessun download</h2><p>I capitoli che scarichi compaiono qui finché non sono nell’archivio.</p><A className="b bordo" href="/">Vai alla libreria</A></div>}
    {avanti.length > 0 && <div className="elenco"><div className="testa-elenco"><h2>In corso</h2><span className="sec">{capitoli(avanti.length)}</span></div><ul>{avanti.map((r) => { const a = r.avanzamento, p = a ? Math.round(a.fatte / a.totale * 100) : 0; return riga(r, <>{a && <div className="barra" role="progressbar" aria-valuenow={p} aria-label={`Avanzamento del capitolo ${r.numero}`} style={{ margin: '6px 0 2px' }}><i style={{ width: `${p}%` }} /></div>}
      <div className="sec">{nome(r.sito)}, {NOME_LINGUA[r.lingua].toLowerCase()} · {a ? `pagina ${a.fatte} di ${a.totale}` : r.stato === 'in corso' ? 'sta iniziando' : pause.has(r.sito) ? 'aspetta la sorgente' : r.errore ? `riprova da solo: ${r.errore}` : 'in coda'}</div></>, <span className="fila" style={{ flexWrap: 'nowrap', gap: 4 }}>{scarta(r)}<button className="b solo" disabled={attesa} aria-label={`Togli dai download ${r.titolo}, capitolo ${r.numero}`} onClick={fa('DELETE', `/api/coda/${r.copia}`)}><Ic n="chiudi" /></button></span>) })}</ul></div>}
    {male.length > 0 && <div className="elenco" style={{ marginTop: 16 }}><div className="testa-elenco"><h2>Da sistemare</h2><span className="sec">{capitoli(male.length)}</span></div><ul>{male.map((r) => riga(r, <div className="sec">{nome(r.sito)} · {r.errore}. Nulla è stato archiviato.</div>, <span className="fila" style={{ flexWrap: 'nowrap' }}><button className="b" disabled={attesa} onClick={fa('POST', `/api/coda/${r.copia}/riprova`)}><Ic n="riprova" />Riprova</button>{scarta(r)}<button className="b solo" disabled={attesa} aria-label={`Togli dai download ${r.titolo}, capitolo ${r.numero}`} onClick={fa('DELETE', `/api/coda/${r.copia}`)}><Ic n="chiudi" /></button></span>))}</ul></div>}
    <section className="pannello" style={{ marginTop: 16 }}><div className="fila"><h2>Spazio</h2><span className="sec spinge">{peso(d.usato)} usati dall’archivio{d.libero !== null && `, ${peso(d.libero)} liberi`}</span></div></section>{scarti.finestra}</>
}
