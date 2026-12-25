import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Sito } from '../comune/tipi.ts'
import { chiama, useDati, type Scheda, type StatoFonti } from './api.ts'
import { app } from './app.ts'
import { ApriSito, Errore, Finestra, Ic, useAvviso, useAzione } from './base.tsx'
import { nomeTag } from './testi.ts'

type Fonti = StatoFonti['fonti']
export const useFonti = (): Fonti => useDati<StatoFonti>('/api/fonti', ['fonti']).dati?.fonti ?? []

/** Le icone delle fonti; chi non ne ha una mostra le iniziali. Con gli indirizzi, ognuna apre la serie sul suo sito. */
export const IconeFonti = ({ siti, fonti, indirizzi, serie }: { siti: Sito[]; fonti: Fonti; indirizzi?: Record<Sito, string | null>; /** il titolo, per chi ascolta la pagina */ serie?: string }) => <ul className={`fonti-r ${indirizzi ? 'apre' : ''}`} aria-label="Fonti">{siti.map((x) => {
  const f = fonti.find((y) => y.id === x), nome = f?.nome ?? x, u = indirizzi?.[x], porta = u?.startsWith('https://') ? u : undefined
  const icona = f?.logo ? <img src={f.logo} alt={porta ? '' : nome} width={20} height={20} /> : <><i aria-hidden="true">{nome.split(' ').map((p) => p[0]).join('').slice(0, 2)}</i>{!porta && <span className="sr">{nome}</span>}</>, p = { href: porta, title: `Apri su ${nome}`, 'aria-label': `Apri ${serie ?? 'la serie'} su ${nome}, in un’altra ${app && f?.modo === 'mano' ? 'finestra' : 'scheda'}` }
  return <li key={x} title={porta ? undefined : nome}>{!porta ? icona : f?.modo === 'mano' ? <ApriSito sito={x} {...p} href={porta}>{icona}</ApriSito> : <a target="_blank" rel="noreferrer noopener" {...p}>{icona}</a>}</li>
})}</ul>

/** La "i" accanto al titolo: apre l'elenco dei nomi. */
export function BottoneNomi({ s }: { s: { id: number; titolo: string; titoliAlt: string[] } }) {
  const [aperto, setAperto] = useState(false)
  return s.titoliAlt.length === 0 ? null : <><button className="info-n" aria-haspopup="dialog" aria-label={`Tutti i nomi di ${s.titolo}`} title="Tutti i nomi" onClick={() => setAperto(true)}><Ic n="info" /></button>{aperto && createPortal(<Nomi s={s} chiudi={() => setAperto(false)} />, document.body)}</>
}

function Nomi({ s, chiudi }: { s: { id: number; titolo: string }; chiudi(): void }) {
  const { dati, errore, rileggi } = useDati<{ nome: string; siti: Sito[] }[]>(`/api/serie/${s.id}/nomi`, ['serie']), fonti = useFonti(), [scelto, setScelto] = useState(s.titolo), avviso = useAvviso(), { attesa, fai } = useAzione(), voci = useRef<HTMLDivElement>(null), pronti = !!dati
  useEffect(() => { voci.current?.querySelector<HTMLElement>('input:checked')?.focus({ preventScroll: true }) }, [pronti])
  const usa = (titolo: string) => chiama('PUT', `/api/serie/${s.id}/titolo`, { titolo })
  const salva = () => void fai(async () => { const prima = s.titolo; await usa(scelto); chiudi(); avviso(`Ora si chiama "${scelto}".`, { annulla: () => void fai(() => usa(prima)) }) })
  const gruppo = (titolo: string, voci: { nome: string; siti: Sito[] }[]) => voci.length > 0 && <fieldset className="scelte nomi"><legend>{titolo}</legend>{voci.map((v) => <label key={v.nome}><input type="radio" name="nome" checked={v.nome === scelto} onChange={() => setScelto(v.nome)} /><span className="voce-n"><b>{v.nome}</b>{v.siti.length > 0 && <IconeFonti siti={v.siti} fonti={fonti} />}</span></label>)}</fieldset>
  return <Finestra titolo="Nomi della serie" chiudi={chiudi}><p className="grande">{scelto}</p><p className="sec">Scegli il titolo da mostrare in KomaHwa. Gli altri restano validi per la ricerca e la cartella dell’archivio non cambia nome.</p>
    {errore && <Errore testo={errore} rileggi={rileggi} />}
    <div ref={voci} aria-busy={!dati}>{gruppo('Usati dalle tue fonti', dati?.filter((v) => v.siti.length > 0) ?? [])}{gruppo('Altri nomi', dati?.filter((v) => !v.siti.length) ?? [])}</div>
    <div className="piede"><button className="b" onClick={chiudi}>Annulla</button><button className="b pieno" disabled={attesa || scelto === s.titolo} aria-busy={attesa} onClick={salva}>Usa questo titolo</button></div></Finestra>
}

const PUBBLICAZIONE = { corso: ['In corso', ''], completa: ['Completa', ''], pausa: ['In pausa', 'pausa'], interrotta: ['Interrotta', 'vuota'] } as const, PRIMI = 8, LUNGA = 220
export function Informazioni({ info }: { info: NonNullable<Scheda['info']> }) {
  const [tutta, setTutta] = useState(false), [tutti, setTutti] = useState(false), tag = info.tag ?? [], p = info.pubblicazione && PUBBLICAZIONE[info.pubblicazione], lunga = (info.sinossi?.length ?? 0) > LUNGA
  const tipo = info.tipo ? info.anno ? `${info.tipo}, dal ${info.anno}` : info.tipo : info.anno ? `Dal ${info.anno}` : ''
  return <section className="pannello info-s" aria-label="Informazioni">
    {(p || tipo || info.autori) && <dl className="fatti">{p && <div><dt>Pubblicazione</dt><dd><i className={`punto ${p[1]}`} />{p[0]}</dd></div>}{tipo && <div><dt>{info.tipo ? 'Tipo' : 'Uscita'}</dt><dd>{tipo}</dd></div>}{info.autori && <div><dt>{info.autori.length > 1 ? 'Autori' : 'Autore'}</dt><dd>{info.autori.slice(0, 4).join(', ')}</dd></div>}</dl>}
    {info.sinossi && <><h3>Sinossi</h3><p id="sinossi" className={`sin ${lunga && !tutta ? 'corta' : ''}`}>{info.sinossi}</p>{lunga && <button className="b leg" aria-expanded={tutta} aria-controls="sinossi" onClick={() => setTutta(!tutta)}>{tutta ? 'Mostra meno' : 'Leggi tutto'}</button>}</>}
    {tag.length > 0 && <><h3>Tag</h3><ul className="tag-s">{(tutti || tag.length <= PRIMI + 1 ? tag : tag.slice(0, PRIMI)).map((t) => <li className="et" key={t}>{nomeTag(t)}</li>)}{tag.length > PRIMI + 1 && <li><button className="b leg" aria-expanded={tutti} onClick={() => setTutti(!tutti)}>{tutti ? 'Mostra meno' : `Altri ${tag.length - PRIMI}`}</button></li>}</ul></>}
    <p className="sec" style={{ marginTop: 12 }}>Da {info.da.join(', ')}</p></section>
}
