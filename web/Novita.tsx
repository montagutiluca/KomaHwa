import { useEffect } from 'react'
import type { Novita as Uscita, StatoUscite } from '../motore/uscite.ts'
import { Arrivo } from './Arrivo.tsx'
import { chiama, useDati, type StatoFonti } from './api.ts'
import { A, ApriSito, Copertina, Errore, Ic, Ossa, useAvviso, useAzione } from './base.tsx'
import { elencoNumeri, perGiorno, type RigaNovita } from './giorni.ts'

const ora = (t: number) => new Date(t).toLocaleTimeString('it', { hour: 'numeric', minute: '2-digit' })
const quandoControllo = (t: number) => { const g = new Date(t), d = new Date(); return `${g.toDateString() === d.toDateString() ? '' : `${g.toLocaleDateString('it', { day: 'numeric', month: 'long' })} `}alle ${ora(t)}` }

export function Novita({ arrivo }: { arrivo: boolean }) {
  const { dati: d, errore, rileggi } = useDati<StatoUscite & { righe: Uscita[] }>('/api/novita', ['novita', 'serie', 'coda']), { dati: f } = useDati<StatoFonti>('/api/fonti', ['fonti']), { attesa, fai } = useAzione(), avviso = useAvviso()
  const nome = (s: string) => f?.fonti.find((x) => x.id === s)?.nome ?? s, daVedere = d?.daVedere ?? 0
  useEffect(() => { if (daVedere) void chiama('POST', '/api/novita/viste').catch(() => {}) }, [daVedere])
  const controlla = () => void fai(async () => { await chiama('POST', '/api/novita/controlla'); await rileggi() })
  const scarica = (r: RigaNovita) => void fai(async () => { await chiama('POST', '/api/capitoli/scarica', { capitoli: r.capitoli.filter((c) => c.stato === 'disponibile').map((c) => c.capitolo) }); avviso('Aggiunto ai download.'); await rileggi() })
  const azione = (r: RigaNovita) => {
    const c = r.capitoli, pronto = c.find((x) => x.stato === 'archiviata' && !x.letto) ?? c.findLast((x) => x.stato === 'archiviata'), a = (s: string) => `${s}: ${r.titolo}`, mano = c.find((x) => x.stato === 'da salvare a mano')
    if (pronto) return <A className="b mite" href={`/leggi/${r.serie}/${pronto.capitolo}`} aria-label={a('Leggi')}><Ic n="leggi" /><span>Leggi</span></A>
    if (c.some((x) => x.stato === 'in coda' || x.stato === 'in corso' || x.stato === 'errore')) return <A className="b bordo" href="/download" aria-label={a('Vedi il download')}><Ic n="scarica" /><span>Download</span></A>
    if (mano?.indirizzo) return <ApriSito sito={mano.sito} className="b bordo" href={mano.indirizzo} aria-label={a(`Apri ${nome(mano.sito)}`)}><Ic n="esterno" /><span>Apri</span></ApriSito>
    return <button className="b bordo" disabled={attesa} aria-label={a('Scarica')} onClick={() => scarica(r)}><Ic n="scarica" /><span>Scarica</span></button>
  }
  const stato = (r: RigaNovita) => { const n = (s: string[]) => r.capitoli.filter((c) => s.includes(c.stato)).length, t = r.capitoli.length; return r.capitoli.every((c) => c.letto) ? 'già letto' : n(['errore']) ? 'download da sistemare' : n(['in coda', 'in corso']) ? 'in download' : n(['archiviata']) === t ? 'pronto da leggere' : n(['archiviata']) ? `${n(['archiviata'])} pronti su ${t}` : n(['da salvare a mano']) ? 'da salvare a mano' : 'non scaricato' }
  const testa = <><div className="fila"><h1>Novità</h1><button className="b bordo spinge" disabled={attesa || d?.inCorso} onClick={controlla}><Ic n="riprova" />Controlla ora</button></div><nav className="schede" aria-label="Novità"><A href="/novita" sostituisci aria-current={arrivo ? undefined : 'page'}>Uscite</A><A href="/novita?vista=arrivo" sostituisci aria-current={arrivo ? 'page' : undefined}>In arrivo</A></nav></>
  if (arrivo) return <>{testa}<Arrivo /></>
  if (!d) return <>{testa}<div style={{ marginTop: 16 }}>{errore ? <Errore testo={errore} rileggi={rileggi} /> : <Ossa n={4} />}</div></>
  const giorni = perGiorno(d.righe)
  return <>{testa}
    <p className="sec" role="status" style={{ marginTop: 12 }}>{d.inCorso ? `Controllo in corso${d.totale ? `: ${d.fatte} serie di ${d.totale}` : ''}.` : <>{d.ultimo === null ? 'Nessun controllo finora.' : `Ultimo controllo ${quandoControllo(d.ultimo)}.`} Il prossimo è alle {ora(d.prossimo)}. Le serie da leggere, in pausa o ferme da tre settimane si guardano una volta al giorno.</>}</p>
    <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>{errore && <Errore testo={errore} rileggi={rileggi} />}
      {!d.inCorso && d.errori.map((e) => <div className="nota" key={e.sito}><Ic n="attenzione" /><span><b>{nome(e.sito)} non è stata controllata del tutto.</b> {e.messaggio}.</span></div>)}</div>
    {giorni.length === 0 && <div className="vuoto"><h2>Ancora nessuna novità</h2><p>Quando esce un capitolo delle serie che segui lo trovi qui. KomaHwa controlla da solo ogni tre ore, finché è aperto.</p><A className="b bordo" href="/">Vai alla libreria</A></div>}
    {giorni.map((g) => <section key={g.giorno} aria-label={g.giorno}><h2 style={{ margin: '24px 0 10px' }}>{g.giorno}</h2><div className="elenco"><ul>{g.righe.map((r) => <li key={r.serie} className="riga nuova"><A className="cop" href={`/serie/${r.serie}`} tabIndex={-1} aria-hidden="true"><Copertina s={{ id: r.serie, titolo: r.titolo, copertina: r.copertina }} /></A>
      <div><A className="tit" href={`/serie/${r.serie}`}>{r.titolo}</A><div className="sec">{elencoNumeri(r.capitoli.map((c) => c.numero))} · {[...new Set(r.capitoli.map((c) => nome(c.sito)))].join(', ')} · alle {ora(r.trovatoIl)} · {stato(r)}</div></div>{azione(r)}</li>)}</ul></div></section>)}
  </>
}
