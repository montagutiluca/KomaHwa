import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { Automatica } from '../comune/scelta-fonte.ts'
import type { Lingua, Sito } from '../comune/tipi.ts'
import type { ModoScarica, StatoLettura } from '../motore/libreria.ts'
import { Aggiungi, dettaglio } from './Aggiungi.tsx'
import { chiama, useDati, type Capitolo, type Scheda } from './api.ts'
import { app } from './app.ts'
import { A, ApriSito, capitoli as conta, Errore, Finestra, Ic, indirizzoLibreria, NOME_LINGUA, Ossa, peso, quando, useAvviso, useAzione, vai } from './base.tsx'
import { CopertinaSerie } from './Copertine.tsx'
import { Pin } from './Pin.tsx'
import { Comprimi } from './Spazio.tsx'
import { BottoneNomi, IconeFonti, Informazioni, useFonti } from './Nomi.tsx'
import { gruppiPagine, quantiCapitoli, quantiDoppi } from './testi.ts'
import { ConfrontoVisivo } from './ConfrontoVisivo.tsx'
import { Esporta } from './Esporta.tsx'
import { Doppioni } from './Doppioni.tsx'
import { useScarta } from './Scarta.tsx'
import { capitoloVicino, cercaCapitolo, fontiInOrdine, STATI, statoCapitolo, VOTI, votoScritto, type TipoStato } from './filtri.ts'

const LINK = /^https:\/\//, PER_PAGINA = 10, SALTO = 5
/** Dentro "Archiviato": da dove viene il file e se è stato ritagliato. */
const Origine = ({ nome, logo, ritagliata }: { nome: string; logo?: string | undefined; ritagliata?: boolean | undefined }) => <>
  {ritagliata && <span className="origine forbice" title="Ritagliato con KomaHwa"><Ic n="forbici" /><span className="sr">Ritagliato con KomaHwa,</span></span>}
  <span className="origine" title={`Salvato da ${nome}`}>{logo ? <img src={logo} alt="" width={16} height={16} /> : <i aria-hidden="true">{nome.slice(0, 1)}</i>}<span className="sr">da {nome},</span></span></>
const ETICHETTA: Record<TipoStato, [string, string]> = { archiviata: ['Archiviato', 'ok'], 'in corso': ['In corso', ''], 'in coda': ['In coda', ''], errore: ['Da sistemare', 'errore'], disponibile: ['Non scaricato', ''], 'da salvare a mano': ['Da salvare a mano', 'avviso'], registrazione: ['Con registrazione', 'avviso'], pagamento: ['A pagamento', 'avviso'], assente: ['Non in questa lingua', ''] }

/** Per lingua: quanti capitoli esistono e come si leggono, contando una volta sola quelli presenti su più siti. */
function perLingua(c: Capitolo[]) {
  const r: Partial<Record<Lingua, { totale: number; liberi: number; aPagamento: number; registrazione: number }>> = {}
  for (const { copie } of c) for (const l of new Set(copie.map((k) => k.lingua))) {
    const x = r[l] ??= { totale: 0, liberi: 0, aPagamento: 0, registrazione: 0 }, a = copie.filter((k) => k.lingua === l).map((k) => k.accesso)
    x.totale++; x[a.includes('libero') ? 'liberi' : a.includes('registrazione') ? 'registrazione' : 'aPagamento']++
  }
  return r
}

export function Serie({ id }: { id: number }) {
  const { dati: s, errore, rileggi } = useDati<Scheda>(`/api/serie/${id}`, ['serie', 'coda', 'fonti']), fonti = useFonti(), avviso = useAvviso(), { attesa, fai } = useAzione()
  const [collega, setCollega] = useState(false), [elimina, setElimina] = useState(false), [occhio, setOcchio] = useState(false), [comprimi, setComprimi] = useState(false)
  useEffect(() => { if (!s) return; document.title = `${s.titolo} · KomaHwa`; return () => { document.title = 'KomaHwa' } }, [s?.titolo])
  const indietro = <A className="b" style={{ margin: '-8px 0 12px -14px' }} href={indirizzoLibreria()}><Ic n="indietro" />Libreria</A>
  if (!s) return <>{indietro}{errore ? <Errore testo={errore} rileggi={rileggi} /> : <Ossa />}</>

  const modifica = (x: Partial<Pick<Scheda, 'stato' | 'voto' | 'scarica' | 'etichette' | 'note'>>) => fai(async () => { await chiama('PATCH', `/api/serie/${id}`, x); await rileggi() })
  const veri = s.capitoli.filter((c) => !c.scartato), aperto = veri.find((c) => c.id === s.riprendi?.capitolo && c.lettoIl === null)
  const pronto = aperto ?? veri.findLast((c) => c.lettoIl === null && statoCapitolo(c.copie, s.lingue).tipo === 'archiviata')
  const letto = veri.find((c) => c.lettoIl !== null), presi = s.capitoli.filter((c) => c.copie.some((k) => k.stato === 'archiviata')).length
  const aggiorna = () => fai(async () => { const r = await chiama<{ nuovi: number; errori: { sito: Sito; messaggio: string }[] }>('POST', `/api/serie/${id}/aggiorna`); avviso(r.errori[0]?.messaggio ?? (r.nuovi ? `${conta(r.nuovi)} in più.` : 'Nessun nuovo capitolo.'), { errore: r.errori.length > 0 }) })
  return <>{indietro}
    {errore && <Errore testo={errore} rileggi={rileggi} />}
    <div className="serie"><CopertinaSerie s={s} /><div>
      <div><div className="tit-s"><h1>{s.titolo}</h1><BottoneNomi s={s} /></div>{s.nomi.length > 0 && <p className="alt-r">{s.nomi.join(' · ')}</p>}{s.collegamenti.length > 0 && <div className="fonti-q"><IconeFonti siti={s.collegamenti.map((c) => c.sito)} fonti={fonti} indirizzi={Object.fromEntries(s.collegamenti.map((c) => [c.sito, c.indirizzo]))} serie={s.titolo} /></div>}
        <div className="fila serie-azioni">{pronto && <A className="b pieno" href={`/leggi/${id}/${pronto.id}`}><Ic n="leggi" />{letto || (s.riprendi && (s.riprendi.pagina > 0 || s.riprendi.frazione > 0)) ? 'Continua dal' : 'Leggi il'} cap. {pronto.numero}</A>}
          <select aria-label="Stato" value={s.stato} onChange={(e) => void modifica({ stato: e.target.value as StatoLettura })}>{Object.entries(STATI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          {(s.fissabile || s.fissataIl !== null) && <Pin s={s} testo dopo={rileggi} />}
          <button className="b bordo" onClick={aggiorna} disabled={attesa} aria-busy={attesa}><Ic n="riprova" />Cerca nuovi capitoli</button></div></div>
      <div className="resto">
        <div className="campi"><Sorgente s={s} rileggi={rileggi} collega={() => setCollega(true)} guarda={() => setOcchio(true)} /><Lingue s={s} rileggi={rileggi} /></div>
        <dl className="dati"><div><dt>Letto fino al</dt><dd>{letto ? `Capitolo ${letto.numero}` : 'Da iniziare'}</dd></div><div><dt>Nell’archivio</dt><dd>{conta(presi)}{s.byte > 0 && <>, {peso(s.byte)}<button className="b bordo" style={{ display: 'flex', marginTop: 6 }} onClick={() => setComprimi(true)}><Ic n="comprimi" />Comprimi…</button></>}</dd></div>
          <div><dt id="d-voto">Voto</dt><dd><select aria-labelledby="d-voto" value={s.voto ?? ''} onChange={(e) => void modifica({ voto: e.target.value ? +e.target.value : null })}><option value="">Non dato</option>{VOTI.map((v) => <option key={v} value={v}>{votoScritto(v)}</option>)}</select></dd></div>
          <div><dt id="d-scarica">Scarica</dt><dd><select aria-labelledby="d-scarica" value={s.scarica} onChange={(e) => void modifica({ scarica: e.target.value as ModoScarica })}><option value="nuovi">Solo i nuovi</option><option value="tutto">Tutti</option><option value="avvisa">Nessuno, avvisa</option></select></dd></div></dl>
        {s.collegamenti.length === 0 && <div className="nota" style={{ marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}><Ic n="attenzione" /><span style={{ flex: '1 1 240px' }}>Questa serie non ha una sorgente: collegane una per vedere i capitoli. L’avanzamento resta.</span><button className="b bordo" onClick={() => setCollega(true)}>Cerca una sorgente</button></div>}
        {s.piattaforme.length > 0 && <Confronto s={s} rileggi={rileggi} guarda={() => setOcchio(true)} />}
        {s.info && <Informazioni info={s.info} />}
        <Capitoli s={s} rileggi={rileggi} />
        <section className="pannello" aria-label="Altro"><Etichette valori={s.etichette} cambia={(etichette) => void modifica({ etichette })} />
          <label className="etichetta" htmlFor="note" style={{ display: 'block', marginTop: 16 }}>Note</label><textarea id="note" key={s.note} defaultValue={s.note ?? ''} rows={3} maxLength={5000} onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== s.note) void modifica({ note: v }) }} />
          <button className="b rosso" style={{ marginTop: 14 }} onClick={() => setElimina(true)}><Ic n="cestino" />Togli dalla libreria</button></section>
      </div></div></div>
    {collega && <Aggiungi chiudi={() => setCollega(false)} collega={s} />}{occhio && <ConfrontoVisivo s={s} rileggi={rileggi} chiudi={() => setOcchio(false)} />}{comprimi && <Comprimi serie={[id]} chiudi={() => setComprimi(false)} />}{elimina && <Elimina s={s} presi={presi} chiudi={() => setElimina(false)} />}
  </>
}

const AUTOMATICA = {
  comoda: { nome: 'Migliore quality of life', spiega: 'Automatica e con più capitoli, poi la qualità' },
  qualita: { nome: 'Migliore qualità', spiega: 'Solo il punteggio più alto, anche se si salva a mano' },
} satisfies Record<Automatica, { nome: string; spiega: string }>

// ---- Menu delle sorgenti: la scelta è la preferita, le altre coprono i capitoli che le mancano.
function Sorgente({ s, rileggi, collega, guarda }: { s: Scheda; rileggi(): Promise<void>; collega(): void; guarda(): void }) {
  const [aperto, setAperto] = useState(false), [su, setSu] = useState(0), qui = useRef<HTMLDivElement>(null), lista = useRef<HTMLUListElement>(null), bottone = useRef<HTMLButtonElement>(null), avviso = useAvviso(), { attesa, fai } = useAzione()
  const voto = (sito: Sito) => s.qualita.filter((q) => q.sito === sito && s.lingue.includes(q.lingua)).toSorted((a, b) => b.punteggio - a.punteggio)[0]
  const voci = s.collegamenti.map((c) => {
    const p = s.piattaforme.filter((x) => x.sito === c.sito && s.lingue.includes(x.lingua)), migliore = p.toSorted((a, b) => Number(b.ultimo ?? 0) - Number(a.ultimo ?? 0))[0], vuota = !migliore?.ultimo
    const [punto, nota] = c.modo === 'tolta' ? ['vuota', 'Non più disponibile'] : vuota ? ['vuota', ''] : c.modo === 'mano' ? ['mano', 'Si salva a mano'] : c.pausa ? ['pausa', 'In pausa'] : ['ok', '']
    return { sito: c.sito as Sito | null, nome: c.nome, cap: quantiCapitoli(migliore), punto, nota, spenta: vuota || c.modo === 'tolta', voto: voto(c.sito) }
  })
  // Le due scelte automatiche ci sono anche con una sorgente sola: collegandone un'altra non c'è nulla da cambiare.
  const auto = (['comoda', 'qualita'] as const).map((a) => {
    const v = fontiInOrdine(s, a, null).map((x) => voci.find((y) => y.sito === x)!).find((y) => !y.spenta) ?? voci[0]
    return { sito: null as Sito | null, automatica: a, nome: AUTOMATICA[a].nome, spiega: AUTOMATICA[a].spiega, ora: v, cap: v ? `ora ${v.nome}` : '', punto: v?.punto ?? 'vuota', nota: '', spenta: false, voto: undefined }
  })
  const tutte: (typeof voci[number] & { automatica?: Automatica; spiega?: string; ora?: typeof voci[number] })[] = [...auto, ...voci]
  const scelta = Math.max(0, tutte.findIndex((v) => s.fonte === null ? v.automatica === s.automatica : v.sito === s.fonte)), x = tutte[scelta], mano = (x?.ora ?? x)?.punto === 'mano' ? (x!.ora ?? x)!.nome : null
  const apri = () => { setSu(scelta); setAperto(true) }, chiudi = (fuoco: boolean) => { setAperto(false); if (fuoco) bottone.current?.focus() }
  useEffect(() => { if (aperto) { lista.current?.focus({ preventScroll: true }); lista.current?.parentElement?.scrollIntoView({ block: 'nearest' }) } }, [aperto])
  const usa = async (sito: Sito | null, automatica?: Automatica) => { const r = await chiama<{ spostati: number }>('PUT', `/api/serie/${s.id}/sorgente`, { sito, ...(automatica && { automatica }) }); await rileggi(); return r.spostati ? ` ${r.spostati} capitoli in attesa passano alla nuova sorgente.` : '' }
  const scegli = (i: number) => { const v = tutte[i]!, prima = s.fonte, modo = s.automatica; if (v.spenta) return; chiudi(true); if (i === scelta) return; void fai(async () => { const n = await usa(v.sito, v.automatica); avviso((v.sito ? `Ora segui la serie da ${v.nome}. Capitoli letti e archivio non cambiano.` : `${v.nome}: ora seguo la serie da ${v.ora?.nome ?? 'nessuna sorgente'}.`) + n, { annulla: () => void fai(() => usa(prima, modo)) }) }) }
  const tasti = (e: KeyboardEvent) => { const n = tutte.length, f = ({ ArrowDown: () => setSu((su + 1) % n), ArrowUp: () => setSu((su + n - 1) % n), Home: () => setSu(0), End: () => setSu(n - 1), Enter: () => scegli(su), ' ': () => scegli(su) } as Record<string, () => void>)[e.key]; if (f) { e.preventDefault(); f() } }
  return <div className="sorg" ref={qui} onBlur={(e) => { if (aperto && !qui.current?.contains(e.relatedTarget)) setAperto(false) }} onKeyDown={(e) => { if (e.key === 'Escape' && aperto) { e.stopPropagation(); chiudi(true) } }}>
    <span className="sorg-e" id="sorg-e">Sorgente</span>
    <button className="campo" ref={bottone} aria-busy={attesa} aria-haspopup="listbox" aria-expanded={aperto} aria-labelledby="sorg-e sorg-v" onClick={() => aperto ? chiudi(true) : apri()} onKeyDown={(e) => { if (/^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); apri() } }}>
      <span id="sorg-v">{x ? <><i className={`punto ${x.punto}`} /><span className="nome-s"><b>{x.nome}</b><span className="sec">{x.cap}</span></span>{x.nota && <span className="et avviso">{x.nota}</span>}</> : 'Nessuna sorgente'}</span><Ic n="giu" /></button>
    {aperto && <div className="tendina"><ul role="listbox" tabIndex={-1} ref={lista} aria-labelledby="sorg-e" aria-activedescendant={`fo${su}`} onKeyDown={tasti}>{tutte.map((v, i) => <li key={v.sito ?? v.automatica} role="option" id={`fo${i}`} aria-selected={i === scelta} aria-disabled={v.spenta || undefined} className={`${i === su ? 'su-questa' : ''} ${i === auto.length ? 'separa' : ''}`} onClick={() => scegli(i)} onPointerMove={() => { if (su !== i) setSu(i) }}>
      <i className={`punto ${v.punto}`} /><span className="auto-v"><span className="nf">{v.nome}</span>{v.spiega && <span className="sec">{v.spiega}</span>}{v.cap && <span className="sec">{v.spiega ? v.cap.replace(/^o/, 'O') : v.cap}</span>}</span>{v.nota && <span className="et avviso">{v.nota}</span>}{v.voto && <span className="q">Qualità {Math.round(v.voto.punteggio)}</span>}{i === scelta && <Ic n="spunta" />}</li>)}</ul>
      {s.collegamenti.filter((c) => c.modo === 'auto').length > 1 && <button className="b" onClick={() => { chiudi(false); guarda() }}><Ic n="griglia" />Scegli guardando le immagini</button>}
      <button className="b" onClick={() => { chiudi(false); collega() }}><Ic n="piu" />Collega un’altra sorgente</button></div>}
    <p className="sec">{mano ? voci.length > 1 ? `${mano} si salva a mano: intanto scarico dalle altre.` : `${mano} si salva a mano, un capitolo alla volta.` : 'Se le manca un capitolo, KomaHwa lo cerca nelle altre.'}</p></div>
}

function Lingue({ s, rileggi }: { s: Scheda; rileggi(): Promise<void> }) {
  const per = useMemo(() => perLingua(s.capitoli.filter((c) => !c.scartato)), [s.capitoli]), ci = (['it', 'en'] as const).filter((l) => per[l] || s.lingue.includes(l)), avviso = useAvviso(), { attesa, fai } = useAzione()
  const testo = (l: Lingua) => `${NOME_LINGUA[l]}, ${conta(per[l]?.totale ?? 0)}`, valore = s.lingue.length > 1 ? 'it,en' : s.lingue[0]
  const cambia = (v: string) => { const prima = s.lingue, usa = async (lingue: Lingua[]) => { await chiama('PUT', `/api/serie/${s.id}/lingue`, { lingue }); await rileggi() }; void fai(async () => { await usa(v.split(',') as Lingua[]); avviso('Lingua cambiata. I capitoli già scaricati restano nell’archivio.', { annulla: () => void fai(() => usa(prima)) }) }) }
  return <div className="sorg lingua"><label className="sorg-e" htmlFor="lingua">Lingua</label>
    {ci.length < 2 ? <div className="fisso" id="lingua">{testo(ci[0] ?? 'en')}</div> : <select id="lingua" value={valore} onChange={(e) => cambia(e.target.value)}>{ci.map((l) => <option key={l} value={l}>{testo(l)}</option>)}<option value="it,en">Entrambe</option></select>}
    {s.lingue.map((l) => per[l] && <p className="sec" key={l}>{s.lingue.length > 1 && `${NOME_LINGUA[l]}: `}{dettaglio(per[l]!)}</p>)}</div>
}

function Confronto({ s, rileggi, guarda }: { s: Scheda; rileggi(): Promise<void>; guarda(): void }) {
  const { attesa, fai } = useAzione(), avviso = useAvviso(), nome = (x: Sito) => s.collegamenti.find((c) => c.sito === x)?.nome ?? x, piu = new Set(s.piattaforme.map((p) => p.sito)).size > 1
  const confronta = () => fai(async () => { for (const lingua of s.lingue) await chiama('POST', `/api/serie/${s.id}/qualita`, { lingua }); await rileggi(); avviso('Confronto della qualità aggiornato.') })
  const stacca = (sito: Sito) => void fai(async () => { const { ref } = await chiama<{ ref: string }>('DELETE', `/api/serie/${s.id}/collegamenti/${sito}`); await rileggi(); avviso(`${nome(sito)} non è più fra le sorgenti di questa serie.`, { annulla: () => void fai(async () => { await chiama('POST', `/api/serie/${s.id}/collegamenti`, { sito, ref }); await rileggi() }) }) })
  return <details className="confronto"><summary>{piu ? 'Confronta le sorgenti' : 'Capitoli usciti e accesso'}<Ic n="giu" /></summary><div>
    <table><thead><tr><th scope="col">Sorgente</th><th scope="col" className="n">Usciti</th><th scope="col" className="n">Gratuiti</th><th scope="col" className="n">A pagamento</th><th scope="col" className="n">Registrazione</th><th scope="col">Ultimo gratuito</th><th scope="col">Qualità</th></tr></thead>
      <tbody>{s.piattaforme.map((p) => { const q = s.qualita.find((x) => x.sito === p.sito && x.lingua === p.lingua); return <tr key={p.sito + p.lingua}><td><b>{nome(p.sito)}</b><div className="sec">{NOME_LINGUA[p.lingua]}</div></td><td className="n" data-t="Usciti">{p.totale}</td><td className="n" data-t="Gratuiti">{p.liberi}</td><td className="n" data-t="A pagamento">{p.aPagamento}</td><td className="n" data-t="Registrazione">{p.registrazione}</td><td data-t="Ultimo gratuito">{p.ultimoLibero ? `Cap.\u00a0${p.ultimoLibero}` : 'Nessuno'}</td>
        <td data-t="Qualità">{q ? <><b>{Math.round(q.punteggio)}</b><div className="sec">{q.larghezza} px di larghezza{q.incompleta && ', pagine mancanti'}</div><div className="sec">{q.daArchivio ? `Dal cap.\u00a0${q.capitolo} salvato` : `Sul cap.\u00a0${q.capitolo}`}{q.approssimata ? ', confronto indicativo' : s.qualita.filter((y) => y.lingua === q.lingua).length < 2 && ', unica misurata'}</div></> : <span className="sec">Non misurata</span>}</td></tr> })}</tbody></table>
    {piu && <div className="fila" style={{ marginTop: 14 }}><button className="b bordo" onClick={confronta} disabled={attesa} aria-busy={attesa}><Ic n="riprova" />{attesa ? 'Confronto in corso…' : 'Misura la qualità'}</button><button className="b bordo" onClick={guarda} disabled={attesa}><Ic n="griglia" />Guarda le immagini</button><span className="sec">Il punteggio è una stima: per conferma guarda le immagini.</span></div>}
    {s.collegamenti.length > 1 && <div className="fila" style={{ marginTop: 14 }}><span className="sec">Un sito ha chiuso o non ti serve più? I capitoli già nell’archivio restano.</span>{s.collegamenti.map((c) => <button key={c.sito} className="b" disabled={attesa} onClick={() => stacca(c.sito)}><Ic n="chiudi" />Togli {c.nome}</button>)}</div>}</div></details>
}

type Vista = 'tutti' | 'liberi' | 'chiusi' | 'scartati'
function Capitoli({ s, rileggi }: { s: Scheda; rileggi(): Promise<void> }) {
  const [voluta, setVista] = useState<Vista>('tutti'), [scelti, setScelti] = useState<Set<number>>(new Set()), [pagina, setPagina] = useState(0), [crescente, setCrescente] = useState(false), [cerca, setCerca] = useState(''), [chiedi, setChiedi] = useState<number[] | null>(null), [vediDoppi, setVediDoppi] = useState(false), [esporta, setEsporta] = useState(false), ultimo = useRef<number | null>(null), avviso = useAvviso(), { attesa, fai } = useAzione()
  const fontiNote = useFonti()
  const nome = (x: Sito) => s.collegamenti.find((c) => c.sito === x)?.nome ?? x
  const fonti = fontiInOrdine(s), ogni = useMemo(() => s.capitoli.map((c) => ({ c, x: statoCapitolo(c.copie, s.lingue, fonti), libero: c.copie.some((k) => s.lingue.includes(k.lingua) && k.accesso === 'libero') })).filter((r) => r.x.tipo !== 'assente'), [s.capitoli, s.lingue.join(), fonti.join()]), righe = ogni.filter((r) => !r.c.scartato), fuori = ogni.filter((r) => r.c.scartato), vista = voluta === 'scartati' && !fuori.length ? 'tutti' : voluta
  const cima = useRef<HTMLDivElement>(null), scelte = vista === 'scartati' ? fuori : righe.filter((r) => vista === 'tutti' || r.libero === (vista === 'liberi')), viste = cercaCapitolo(crescente ? scelte.toReversed() : scelte, cerca, (r) => r.c.numero), pagine = Math.max(1, Math.ceil(viste.length / PER_PAGINA)), qui = Math.min(pagina, pagine - 1), inPagina = viste.slice(qui * PER_PAGINA, (qui + 1) * PER_PAGINA), mancanti = righe.filter((r) => r.x.mancano.length).map((r) => r.c.id), leggere = righe.filter((r) => r.c.lettoIl === null).length, altri = s.capitoli.filter((c) => !c.scartato && c.copie.length > 0).length - righe.length, mano = s.piattaforme.length ? undefined : s.collegamenti.find((c) => c.modo === 'mano' && LINK.test(c.indirizzo ?? ''))
  const vicino = viste.length || !cerca.trim() ? undefined : capitoloVicino(scelte.map((r) => r.c.numero), cerca)
  const doppi = quantiDoppi(s.capitoli.filter((c) => !c.scartato)), scarti = useScarta(async () => { setScelti(new Set()); await rileggi() }), salvato = (c: Capitolo) => c.copie.some((k) => k.stato === 'archiviata')
  const presi = scelte.filter((r) => scelti.has(r.c.id)).map((r) => r.c.id)
  const daEsportare = righe.filter((r) => scelti.has(r.c.id) && r.x.tipo === 'archiviata').toReversed()
  function tocca(id: number, si: boolean, maiusc: boolean) {
    const i = viste.findIndex((r) => r.c.id === id), v = maiusc && ultimo.current !== null ? viste.findIndex((r) => r.c.id === ultimo.current) : i, j = v < 0 ? i : v, n = new Set(scelti)
    for (const r of viste.slice(Math.min(i, j), Math.max(i, j) + 1)) si ? n.add(r.c.id) : n.delete(r.c.id)
    ultimo.current = id; setScelti(n)
  }
  const segna = (capitoli: number[], letto: boolean) => fai(async () => {
    const { cambiati } = await chiama<{ cambiati: number[] }>('POST', '/api/capitoli/letti', { capitoli, letto }); setScelti(new Set()); await rileggi()
    avviso(cambiati.length ? `${conta(cambiati.length)} ${letto ? 'segnati come letti' : 'da leggere'}.` : 'Nulla da cambiare.', cambiati.length ? { annulla: () => void fai(async () => { await chiama('POST', '/api/capitoli/letti', { capitoli: cambiati, letto: !letto }); await rileggi() }) } : {})
  })
  const scarica = (capitoli: number[]) => fai(async () => { const r = await chiama<{ aggiunti: number; saltati: number }>('POST', '/api/capitoli/scarica', { capitoli }); setScelti(new Set()); await rileggi(); avviso(`${r.aggiunti ? `${conta(r.aggiunti)} in coda.` : 'Nessun capitolo da scaricare.'}${r.saltati ? ` ${r.saltati} saltati: già presi, a pagamento o da salvare a mano.` : ''}`) })
  const gruppi = gruppiPagine(viste.map((r) => r.c.numero), PER_PAGINA, SALTO)
  const Pagine = ({ sotto }: { sotto?: boolean }) => {
    if (pagine < 2) return null
    const vaiA = (n: number) => { setPagina(Math.max(0, Math.min(pagine - 1, n))); if (sotto) cima.current?.scrollIntoView({ block: 'start' }) }, salti = pagine > SALTO
    const passo = (n: number, icona: 'indietro' | 'avanti', nome: string) => <button className={`b solo ${Math.abs(n) > 1 ? 'salto' : ''}`} aria-label={nome} title={nome} disabled={n < 0 ? qui === 0 : qui === pagine - 1} onClick={() => vaiA(qui + n)}><Ic n={icona} />{Math.abs(n) > 1 && <Ic n={icona} />}</button>
    return <nav className="pagine" aria-label={sotto ? 'Pagine dei capitoli, in fondo' : 'Pagine dei capitoli'}>{salti && passo(-SALTO, 'indietro', `Indietro di ${SALTO} pagine`)}{passo(-1, 'indietro', 'Pagina precedente')}
      <span className="dove">{salti && <select aria-label={`Capitoli, a gruppi di ${SALTO} pagine`} value={Math.floor(qui / SALTO) * SALTO} onChange={(e) => vaiA(+e.target.value)}>{gruppi.map((g) => <option key={g.pagina} value={g.pagina}>{g.nome}</option>)}</select>}<span className="sec">Pagina {qui + 1} di {pagine}</span></span>
      {passo(1, 'avanti', 'Pagina successiva')}{salti && passo(SALTO, 'avanti', `Avanti di ${SALTO} pagine`)}</nav>
  }
  const conCautela = (l: number[]) => l.length > 20 ? setChiedi(l) : void scarica(l)
  const azione = ({ c, x }: typeof righe[number]) => {
    const u = x.copia?.indirizzo, n = `il capitolo ${c.numero}`
    if (c.scartato) return <button className="b corto" disabled={scarti.attesa} onClick={() => void scarti.ripristina([c.id])} aria-label={`Ripristina ${n}`}><Ic n="riprova" /><span>Ripristina</span></button>
    if (x.tipo === 'archiviata') return <A className="b solo" href={`/leggi/${s.id}/${c.id}`} aria-label={`Leggi ${n}`}><Ic n="leggi" /></A>
    if (x.tipo === 'disponibile') return <button className="b solo" disabled={attesa} onClick={() => void scarica([c.id])} aria-label={`Scarica ${n}`}><Ic n="scarica" /></button>
    if (x.tipo === 'errore') return <button className="b solo" disabled={attesa} onClick={() => void scarica([c.id])} aria-label={`Riprova ${n}`}><Ic n="riprova" /></button>
    if (x.tipo === 'in coda' || x.tipo === 'in corso') return <button className="b solo" disabled={attesa} onClick={() => void fai(async () => { await chiama('DELETE', `/api/coda/${x.copia!.id}`); await rileggi() })} aria-label={`Togli dai download ${n}`}><Ic n="chiudi" /></button>
    return x.tipo === 'da salvare a mano' && u && LINK.test(u) ? <ApriSito sito={x.copia!.sito} className="b solo" href={u} aria-label={`Apri ${n} su ${nome(x.copia!.sito)}, in un’altra ${app ? 'finestra' : 'scheda'}`}><Ic n="esterno" /></ApriSito> : <span />
  }
  return <><div className="elenco" ref={cima} style={{ scrollMarginTop: 76 }}><div className="testa-elenco"><h2>Capitoli</h2><span className="sec">{leggere} da leggere</span>{mancanti.length > 0 && <button className="b spinge" disabled={attesa} onClick={() => conCautela(mancanti)}><Ic n="scarica" />{mancanti.length === 1 ? 'Scarica il mancante' : `Scarica i ${mancanti.length} mancanti`}</button>}</div>
    {doppi > 0 && <div className="doppi"><p><Ic n="attenzione" />{doppi === 1 ? 'Un capitolo è salvato' : `${conta(doppi)} sono salvati`} più di una volta.</p><button className="b bordo" onClick={() => setVediDoppi(true)}>Togli i doppioni</button></div>}
    {ogni.length > 0 && <div className="filtri-cap"><div className="segmenti" role="group" aria-label="Mostra">{([['tutti', 'Tutti'], ['liberi', 'Gratuiti'], ['chiusi', 'Non gratuiti'], ...(fuori.length ? [['scartati', 'Scartati']] as const : [])] as const).map(([k, t]) => <button key={k} className="b" aria-pressed={vista === k} onClick={() => { setVista(k); setPagina(0) }}>{t}</button>)}</div><button className="b bordo" onClick={() => { setCrescente(!crescente); setPagina(0) }}><Ic n="ordina" />{crescente ? 'Dal primo' : 'Dall’ultimo'}<span className="sr">, cambia ordine</span></button>
      {righe.length > PER_PAGINA && <label className="campo cerca-cap"><Ic n="cerca" /><span className="sr">Cerca un capitolo per numero</span><input type="search" inputMode="decimal" enterKeyHint="search" autoComplete="off" placeholder="Capitolo" value={cerca} onChange={(e) => { setCerca(e.target.value); setPagina(0) }} /></label>}{Pagine({})}<span className="sr" role="status">{cerca.trim() && viste.length > 0 && `${conta(viste.length)} per ${cerca.trim()}`}</span></div>}
    {viste.length === 0 && cerca.trim() ? <div style={{ padding: 20 }}><p role="status">Nessun capitolo "{cerca.trim()}"{vista !== 'tutti' && ` tra quelli ${{ liberi: 'gratuiti', chiusi: 'non gratuiti', scartati: 'scartati' }[vista]}`}.{vicino && ` Il più vicino è il ${vicino}.`}</p><div className="fila" style={{ marginTop: 12 }}>{vicino && <button className="b bordo" onClick={() => setCerca(vicino)}>Mostra il {vicino}</button>}<button className="b" onClick={() => { setCerca(''); setVista('tutti'); setPagina(0) }}>Mostra tutti</button></div></div>
      : viste.length === 0 ? <div style={{ padding: 20 }}><p className="sec">{righe.length ? vista === 'chiusi' ? 'Tutti i capitoli sono gratuiti.' : 'Nessun capitolo gratuito.' : !s.piattaforme.length ? mano ? 'Apri la serie sul suo sito e salvala: qui compariranno i capitoli.' : 'Nessun capitolo ancora.' : 'Nessun capitolo in questa lingua. Cambia lingua o collega un’altra sorgente.'}</p>{mano && <ApriSito sito={mano.sito} className="b bordo" style={{ marginTop: 12 }} href={mano.indirizzo!}><Ic n="esterno" />Apri su {mano.nome}</ApriSito>}</div>
      : <ul>{inPagina.map((r) => { const { c, x } = r, [t, k] = ETICHETTA[x.tipo]; return <li key={c.id} className={`cella ${c.lettoIl !== null ? 'letta' : ''}`}><input type="checkbox" aria-label={`Seleziona il capitolo ${c.numero}`} checked={scelti.has(c.id)} onChange={(e) => tocca(c.id, e.target.checked, (e.nativeEvent as MouseEvent).shiftKey)} />
        <div><div className="nome">Capitolo {c.numero}{c.titolo && `: ${c.titolo}`}{x.copia?.indirizzo && LINK.test(x.copia.indirizzo) && <a className="anelli" href={x.copia.indirizzo} target="_blank" rel="noreferrer noopener" title={`Apri su ${nome(x.copia.sito)}`} aria-label={`Apri il capitolo ${c.numero} su ${nome(x.copia.sito)}, in un’altra scheda`}><Ic n="anelli" /></a>}</div><div className="sec">{x.copia && nome(x.copia.sito)}{x.copia?.gruppo && `, ${x.copia.gruppo}`}{x.copia && s.lingue.length > 1 && `, ${NOME_LINGUA[x.copia.lingua].toLowerCase()}`}{c.uscitoIl !== null && ` · ${quando(c.uscitoIl)}`}{c.lettoIl !== null && ' · letto'}{x.tipo === 'errore' && x.copia?.errore && ` · ${x.copia.errore}`}</div></div>
        <span className={`et ${c.scartato && !salvato(c) ? '' : k}`}>{x.tipo === 'archiviata' && x.copia && <Origine nome={nome(x.copia.sito)} logo={fontiNote.find((f) => f.id === x.copia!.sito)?.logo} ritagliata={x.copia.ritagliata} />}{c.scartato && !salvato(c) ? 'Scartato' : t}</span>{azione(r)}</li> })}</ul>}
    {pagine > 1 && <div className="filtri-cap" style={{ borderBottom: 0, borderTop: '1px solid var(--bordo)' }}>{Pagine({ sotto: true })}</div>}
    {altri > 0 && <p className="sec" style={{ padding: '12px 16px', borderTop: '1px solid var(--bordo)' }}>{altri === 1 ? 'Un altro capitolo esiste' : `Altri ${altri} capitoli esistono`} solo nella lingua che non segui.</p>}</div>
    {presi.length > 0 && <div className="barra-scelta" role="toolbar" aria-label="Azioni sui capitoli scelti"><b>{presi.length} {presi.length === 1 ? 'scelto' : 'scelti'}</b>{vista === 'scartati' ? <button className="b" disabled={scarti.attesa} aria-label="Ripristina" onClick={() => void scarti.ripristina(presi)}><Ic n="riprova" /><span>Ripristina</span></button> : <><button className="b" disabled={attesa} aria-label="Segna come letti" onClick={() => void segna(presi, true)}><Ic n="spunta" /><span>Letti</span></button><button className="b" disabled={attesa} aria-label="Segna da leggere" onClick={() => void segna(presi, false)}><Ic n="libro" /><span>Da leggere</span></button><button className="b" disabled={attesa} aria-label="Scarica" onClick={() => conCautela(presi)}><Ic n="scarica" /><span>Scarica</span></button>{daEsportare.length > 0 && <button className="b" aria-label="Esporta in CBZ" title="Esporta in CBZ" onClick={() => setEsporta(true)}><Ic n="esporta" /><span>Esporta</span></button>}<button className="b" disabled={scarti.attesa} aria-label="Scarta" onClick={() => scarti.scarta(scelte.filter((r) => scelti.has(r.c.id)).map(({ c }) => ({ id: c.id, numero: c.numero, salvato: salvato(c) })))}><Ic n="scarta" /><span>Scarta</span></button></>}<button className="b solo" aria-label="Annulla la selezione" onClick={() => setScelti(new Set())}><Ic n="chiudi" /></button></div>}
    {esporta && <Esporta serie={s.titolo} saltati={presi.length - daEsportare.length} capitoli={daEsportare.map(({ c, x }) => ({ copia: x.copia!.id, numero: c.numero, titolo: c.titolo, uscitoIl: c.uscitoIl, lingua: x.copia!.lingua, indirizzo: x.copia!.indirizzo ?? null, gruppo: x.copia!.gruppo }))} chiudi={(fatto) => { setEsporta(false); if (fatto) setScelti(new Set()) }} />}
    {scarti.finestra}{vediDoppi && <Doppioni s={s} rileggi={rileggi} chiudi={() => setVediDoppi(false)} />}
    {chiedi && <Finestra className="conferma" titolo={`Scaricare ${conta(chiedi.length)}?`} chiudi={() => setChiedi(null)}><p>Vengono presi uno alla volta, con una pausa tra le pagine per non disturbare il sito. Può volerci qualche ora e puoi continuare a usare KomaHwa.</p><div className="piede"><button className="b" onClick={() => setChiedi(null)}>Annulla</button><button className="b pieno" onClick={() => { const l = chiedi; setChiedi(null); void scarica(l) }}><Ic n="scarica" />Scarica</button></div></Finestra>}</>
}

function Etichette({ valori, cambia }: { valori: string[]; cambia(v: string[]): void }) {
  const [t, setT] = useState('')
  return <><label className="etichetta" htmlFor="etichetta-nuova" style={{ display: 'block' }}>Etichette</label><form className="etichette" onSubmit={(e) => { e.preventDefault(); const v = t.trim(); if (v && !valori.includes(v)) cambia([...valori, v]); setT('') }}>{valori.map((v) => <span className="et" key={v}>{v}<button type="button" aria-label={`Togli l’etichetta ${v}`} onClick={() => cambia(valori.filter((x) => x !== v))}><Ic n="chiudi" /></button></span>)}
    <input id="etichetta-nuova" value={t} maxLength={40} onChange={(e) => setT(e.target.value)} autoComplete="off" /><button className="b" disabled={!t.trim()}>Aggiungi</button></form></>
}

function Elimina({ s, presi, chiudi }: { s: Scheda; presi: number; chiudi(): void }) {
  const [file, setFile] = useState<'tieni' | 'cestina'>('tieni'), avviso = useAvviso(), { attesa, fai } = useAzione()
  const togli = () => fai(async () => { await chiama('DELETE', `/api/serie/${s.id}?file=${file}`); avviso(`"${s.titolo}" non è più nella libreria.`); chiudi(); vai(indirizzoLibreria(), true) })
  return <Finestra className="conferma" titolo="Togliere la serie dalla libreria?" chiudi={chiudi}><p style={{ marginBottom: 14 }}>Si perdono capitoli letti, voto, note ed etichette di "{s.titolo}".</p>
    {presi > 0 && <fieldset className="scelte"><legend>{conta(presi)} nell’archivio</legend>{([['tieni', 'Conserva i file', 'Restano nella cartella dell’archivio'], ['cestina', 'Sposta i file nel Cestino', 'Li puoi recuperare da lì']] as const).map(([k, t, d]) => <label key={k}><input type="radio" name="file" checked={file === k} onChange={() => setFile(k)} /><span><b style={{ fontWeight: 600 }}>{t}</b><br /><span className="sec">{d}</span></span></label>)}</fieldset>}
    <div className="piede"><button className="b" data-fuoco onClick={chiudi}>Annulla</button><button className="b rosso" disabled={attesa} aria-busy={attesa} onClick={togli}>Togli dalla libreria</button></div></Finestra>
}
