import { useState, type ReactNode } from 'react'
import { chiama, useDati, type StatoDownload, type StatoFonti } from './api.ts'
import { A, capitoli, Errore, Ic, NOME_LINGUA, Ossa, peso, useAzione } from './base.tsx'
import { raggruppa, tratto, type Gruppo, type RigaDownload } from './gruppi.ts'
import { useScarta } from './Scarta.tsx'

const SEZIONI = { 0: ['Nuovi', 'Serie in lettura'], 1: ['Da leggere', 'Serie in lettura'], 2: ['Altre serie', 'Da leggere, non in lettura'], 3: ['Già letti', 'Per ultimi'] } as const, PASSO = 100

export function Download() {
  const { dati: d, errore, rileggi } = useDati<StatoDownload>('/api/coda', ['coda', 'fonti', 'serie']), { dati: f } = useDati<StatoFonti>('/api/fonti', ['fonti']), { attesa, fai } = useAzione(), scarti = useScarta(rileggi)
  const nome = (s: string) => f?.fonti.find((x) => x.id === s)?.nome ?? s, fa = (m: 'POST' | 'PUT' | 'DELETE', u: string, c?: object) => () => void fai(async () => { await chiama(m, u, c); await rileggi() })
  if (!d) return <><h1 style={{ marginBottom: 16 }}>Download</h1>{errore ? <Errore testo={errore} rileggi={rileggi} /> : <Ossa n={3} />}</>
  const male = d.righe.filter((r) => r.stato === 'errore'), corso = d.righe.filter((r) => r.stato === 'in corso'), attende = d.righe.filter((r) => r.stato === 'in coda'), pause = new Set(d.pause.map((p) => p.sito))
  const azioni = (r: RigaDownload, prima?: ReactNode) => <span className="fila azioni-d">{prima}<button className="b corto" disabled={attesa || scarti.attesa} title="Non scaricarlo mai" aria-label={`Scarta ${r.titolo}, capitolo ${r.numero}`} onClick={() => scarti.scarta([{ id: r.capitolo, numero: r.numero, salvato: r.salvato }])}><Ic n="scarta" /><span>Scarta</span></button><button className="b solo" disabled={attesa} aria-label={`Togli dai download ${r.titolo}, capitolo ${r.numero}`} onClick={fa('DELETE', `/api/coda/${r.copia}`)}><Ic n="chiudi" /></button></span>
  const riga = (r: RigaDownload, sotto: ReactNode, fine: ReactNode) => <li className="cella" key={r.copia} style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}><div><A className="nome" href={`/serie/${r.serie}`}>{r.titolo}, capitolo {r.numero}</A>{sotto}</div>{fine}</li>
  const come = (r: RigaDownload) => pause.has(r.sito) ? 'aspetta la sorgente' : r.errore ? `riprova da solo: ${r.errore}` : ''
  return <><div className="fila"><h1>Download</h1><button className="b bordo spinge" disabled={attesa} onClick={fa('PUT', '/api/coda', { sospesa: !d.sospesa })}><Ic n={d.sospesa ? 'leggi' : 'pausa'} />{d.sospesa ? 'Riprendi' : 'Metti in pausa'}</button></div>
    <div style={{ display: 'grid', gap: 10, margin: '16px 0' }}>
      {errore && <Errore testo={errore} rileggi={rileggi} />}
      {d.sospesa && <div className="nota"><Ic n="pausa" /><span>Download in pausa. Il capitolo in corso finisce, gli altri aspettano che tu riprenda.</span></div>}
      {d.ferma === 'spazio' && <div className="nota err"><Ic n="attenzione" /><span><b>Spazio quasi finito.</b> Servono almeno 5 GB liberi. Libera spazio e i download riprendono da soli.</span></div>}
      {d.pause.map((p) => <div className="nota" key={p.sito} style={{ alignItems: 'center' }}><Ic n="attenzione" /><span><b>{nome(p.sito)} è in pausa.</b> {p.motivo}. Le altre sorgenti continuano.</span><button className="b spinge" disabled={attesa} onClick={fa('POST', `/api/fonti/${p.sito}/riprendi`)}>Riprova ora</button></div>)}
    </div>
    {d.righe.length === 0 && <div className="vuoto"><h2>Nessun download</h2><p>I capitoli che scarichi compaiono qui finché non sono nell’archivio.</p><A className="b bordo" href="/">Vai alla libreria</A></div>}
    {corso.length > 0 && <section className="elenco"><div className="testa-elenco"><h2>Adesso</h2></div><ul>{corso.map((r) => { const a = r.avanzamento, p = a ? Math.round(a.fatte / a.totale * 100) : 0; return riga(r, <>{a && <div className="barra" role="progressbar" aria-valuenow={p} aria-label={`Avanzamento del capitolo ${r.numero}`} style={{ margin: '6px 0 2px' }}><i style={{ width: `${p}%` }} /></div>}
      <div className="sec">{nome(r.sito)}, {NOME_LINGUA[r.lingua].toLowerCase()} · {a ? `pagina ${a.fatte} di ${a.totale}` : 'sta iniziando'}</div></>, azioni(r)) })}</ul></section>}
    {male.length > 0 && <section className="elenco"><div className="testa-elenco"><h2>Da sistemare</h2><span className="sec spinge">{capitoli(male.length)}</span></div><ul>{male.map((r) => riga(r, <div className="sec">{nome(r.sito)} · {r.errore}. Nulla è stato archiviato.</div>, azioni(r, <button className="b corto" disabled={attesa} title="Riprova" aria-label={`Riprova ${r.titolo}, capitolo ${r.numero}`} onClick={fa('POST', `/api/coda/${r.copia}/riprova`)}><Ic n="riprova" /><span>Riprova</span></button>)))}</ul></section>}
    {raggruppa(attende).map((s) => <section className="elenco" key={s.precedenza}><div className="testa-elenco"><h2>{SEZIONI[s.precedenza][0]}</h2><span className="sec">{SEZIONI[s.precedenza][1]}</span><span className="sec spinge">{capitoli(s.capitoli)}</span></div>
      {s.gruppi.map((g) => <InAttesa key={g.chiave} g={g} sotto={[...new Set(g.righe.map((r) => nome(r.sito)))].join(', ')} avviso={[...new Set(g.righe.map((r) => pause.has(r.sito) ? 'aspetta la sorgente' : r.errore ? 'qualcuno riprova più tardi' : ''))].filter(Boolean).join(', ')}
        riga={(r) => <li key={r.copia}><span className="nome">Capitolo {r.numero}</span><span className="sec">{[`${nome(r.sito)}, ${NOME_LINGUA[r.lingua].toLowerCase()}`, come(r)].filter(Boolean).join(' · ')}</span>{azioni(r)}</li>} />)}</section>)}
    <section className="pannello" style={{ marginTop: 16 }}><div className="fila"><h2>Spazio</h2><span className="sec spinge">{peso(d.usato)} usati dall’archivio{d.libero !== null && `, ${peso(d.libero)} liberi`}</span></div></section>{scarti.finestra}</>
}

/** Una serie in attesa. I capitoli si disegnano solo da aperta: la coda può averne migliaia. */
function InAttesa({ g, sotto, avviso, riga }: { g: Gruppo; sotto: string; avviso: string; riga(r: RigaDownload): ReactNode }) {
  const [aperta, setAperta] = useState(false), [quanti, setQuanti] = useState(PASSO), altri = g.righe.length - quanti
  return <details className="gruppo-d" open={aperta} onToggle={(e) => setAperta(e.currentTarget.open)}><summary><Ic n="giu" /><span><b>{g.titolo}</b><span className="sec">{[tratto(g.righe), sotto, avviso].filter(Boolean).join(' · ')}</span></span><span className="sec quanti" aria-label={capitoli(g.righe.length)}>{g.righe.length.toLocaleString('it')}</span></summary>
    {aperta && <ul>{g.righe.slice(0, quanti).map(riga)}<li className="fondo-d"><A className="b" href={`/serie/${g.serie}`}>Apri la serie</A>{altri > 0 && <button className="b" onClick={() => setQuanti(quanti + PASSO)}>Mostra altri {Math.min(altri, PASSO)}</button>}</li></ul>}</details>
}
