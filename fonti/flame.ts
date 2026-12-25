import type { SerieTrovata } from '../comune/tipi.ts'
import { numeroPulito, perRicerca } from '../comune/numero.ts'
import { ErroreSorgente } from '../comune/errore.ts'
import type { Rete } from '../motore/rete.ts'
import { informa } from './html.ts'
import type { Sorgente } from './tipi.ts'

const SITO = 'https://flamecomics.xyz', CDN = 'https://cdn.flamecomics.xyz/uploads/images/series', ORA = 3600_000
type Serie = { series_id: number; title: string; altTitles?: string[]; cover?: string; description?: string; type?: string; tags?: string[]; author?: string[]; artist?: string[]; year?: number; status?: string }
type Capitolo = { chapter: string; title?: string; token: string; release_date: number; notice?: number; draft?: number }
type Immagine = { name: string; width: number; height: number }

// Nello stesso elenco ci sono i romanzi in testo, che hanno `novel_id` al posto di `series_id`.
const aFumetti = (s: Serie) => Number.isInteger(s?.series_id)
const cambiato = () => new ErroreSorgente('formato', 'La pagina di Flame non ha il formato previsto')

// Le pagine del sito portano i propri dati in un blocco JSON (Next.js).
export function creaFlame(rete: Rete, ora: () => number): Sorgente {
  const domini = ['flamecomics.xyz', 'cdn.flamecomics.xyz']
  let elenco: { il: number; serie: Serie[] } | undefined

  async function dati<T>(percorso: string, chiave: string, valido: (v: any) => boolean): Promise<T> {
    const html = new TextDecoder().decode((await rete.chiedi('flame', SITO + percorso, { domini })).corpo)
    let v: unknown
    try { v = JSON.parse(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html)?.[1] ?? '').props.pageProps[chiave] } catch { throw cambiato() }
    if (!valido(v)) throw cambiato()
    return v as T
  }
  const trovata = (s: Serie): SerieTrovata => ({
    sito: 'flame', ref: String(s.series_id), titolo: s.title.trim(), titoliAlt: (s.altTitles ?? []).map((t) => t.trim()).filter(Boolean),
    ...(s.cover && { copertina: `${CDN}/${s.series_id}/${encodeURIComponent(s.cover)}` }), indirizzo: `${SITO}/series/${s.series_id}`,
  })
  const controlla = (ref: string, forma: RegExp) => { if (!forma.test(ref)) throw new ErroreSorgente('formato', 'Riferimento di Flame non valido') }

  return {
    sito: 'flame', domini,
    riconosci: (u) => /^https:\/\/(?:www\.)?flamecomics\.xyz\/series\/(\d+)(?:[/?#]|$)/.exec(u.trim())?.[1] ?? null,
    async cerca(testo) {
      if (!elenco || ora() - elenco.il > ORA) {
        const tutte = await dati<Serie[]>('/browse', 'series', (v) => Array.isArray(v) && v.some(aFumetti))
        elenco = { il: ora(), serie: tutte.filter(aFumetti) }
      }
      const q = perRicerca(testo)
      return elenco.serie.filter((s) => perRicerca(s.title).includes(q)).map(trovata)
    },
    async serie(ref) {
      controlla(ref, /^\d+$/)
      const s = await dati<Serie>('/series/' + ref, 'series', (v) => typeof v?.title === 'string'), elenco = (v: unknown) => Array.isArray(v) ? v as string[] : []
      return { ...trovata(s), ...informa({ stato: s.status, sinossi: s.description, tag: elenco(s.tags), tipo: s.type, anno: s.year, autori: [...elenco(s.author), ...elenco(s.artist)] }) }
    },
    async capitoli(ref) {
      controlla(ref, /^\d+$/)
      const c = await dati<Capitolo[]>('/series/' + ref, 'chapters', (v) => Array.isArray(v) && v.every((x) => /^[\w-]+$/.test(x?.token)))
      return c.filter((x) => !x.notice && !x.draft).map((x) => ({ ref: `${ref}/${x.token}`, numero: numeroPulito(x.chapter), ...(x.title?.trim() && { titolo: x.title.trim() }), uscitoIl: x.release_date * 1000, indirizzo: `${SITO}/series/${ref}/${x.token}` }))
    },
    async pagine(ref) {
      controlla(ref, /^\d+\/[\w-]+$/)
      const c = await dati<{ images: Record<string, Immagine> }>('/series/' + ref, 'chapter', (v) => v?.images && Object.values<any>(v.images).every((x) => typeof x?.name === 'string'))
      return Object.entries(c.images).sort(([a], [b]) => Number(a) - Number(b)).map(([, x]) => ({ url: `${CDN}/${ref}/${encodeURIComponent(x.name)}`, larghezza: x.width, altezza: x.height }))
    },
  }
}
