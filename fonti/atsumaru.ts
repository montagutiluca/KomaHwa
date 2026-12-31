import type { SerieTrovata } from '../comune/tipi.ts'
import { ErroreSorgente } from '../comune/errore.ts'
import { numeroPulito } from '../comune/numero.ts'
import type { Rete } from '../motore/rete.ts'
import { assoluto, cambiato, esige, informa, lettore } from './html.ts'
import type { Sorgente } from './tipi.ts'

const SITO = 'https://atsu.moe', CDN = 'https://cdn.atsu.moe', ID = /^[\w-]+$/
// Con 317 elenchi in fila a uno al secondo Cloudflare blocca l'indirizzo (26 dicembre 2026).
const PAUSA_ELENCHI = 5000, PAUSA_PAGINE = 2000, RIPROVA_ORDINE = 3600_000
type Pagina = { id?: string; image: string; number: number; width?: number; height?: number }
/** Certe notti il sito manda le pagine mescolate (25 e 26 dicembre 2026). In un elenco sano numeri e codici crescono insieme; i codici possono partire da 0 o da 1. */
const codice = (x: Pagina) => Number(/-(\d+)$/.exec(x.id ?? '')?.[1] ?? NaN)
const inOrdine = (p: Pagina[]) => p.every((x, i) => Number.isInteger(x.number) && (!i || (x.number > p[i - 1]!.number && !(codice(x) <= codice(p[i - 1]!)))))
type Capitolo = { id: string; number: number; title?: string; scanId: string; pageCount?: number }
type Scheda = { id: string; title: string; englishTitle?: string | null; otherNames?: string[]; poster?: string | { image?: string } | null; posterSmall?: string; medium?: string; status?: string; synopsis?: string; type?: string; released?: number | null; genres?: { name: string }[]; tags?: { name: string; isSpoiler?: boolean }[]; authors?: { name: string }[] }

/** È un aggregatore: lo stesso capitolo può arrivare da più gruppi, e ogni gruppo è una copia distinta. */
export function creaAtsumaru(rete: Rete): Sorgente {
  const domini = ['atsu.moe', 'cdn.atsu.moe'], leggi = lettore(rete, 'atsumaru', domini)
  async function dati<T>(percorso: string, valido: (v: any) => boolean, pausa: number | undefined = PAUSA_ELENCHI): Promise<T> {
    let v: unknown
    const t = await leggi(SITO + percorso, { pausa }); try { v = JSON.parse(t) } catch { throw cambiato('Atsumaru') }
    if (!valido(v)) throw cambiato('Atsumaru')
    return v as T
  }
  const immagine = (p: string) => assoluto(p.startsWith('posters/') ? '/static/' + p : p, CDN)
  const trovata = (s: Scheda): SerieTrovata => {
    const c = typeof s.poster === 'string' ? s.poster : s.poster?.image, titolo = s.title.trim(), alt = [s.englishTitle, ...s.otherNames ?? []].map((t) => t?.trim()).filter((t): t is string => !!t && t !== titolo)
    return { sito: 'atsumaru', ref: s.id, titolo, titoliAlt: [...new Set(alt)], ...(c && { copertina: immagine(c) }), ...(s.posterSmall && { miniatura: immagine(s.posterSmall) }), indirizzo: `${SITO}/manga/${s.id}` }
  }
  const scheda = (ref: string) => dati<{ mangaPage: Scheda & { scanlators?: { id: string; name: string }[]; chapters?: { id: string; createdAt?: number }[] } }>('/api/manga/page?id=' + ref, (v) => typeof v?.mangaPage?.title === 'string').then((v) => v.mangaPage)

  return {
    sito: 'atsumaru', domini, pausa: PAUSA_PAGINE, aiuta: ['aqua'],
    riconosci: (u) => /^https:\/\/(?:www\.)?atsu\.moe\/(?:manga|read)\/([\w-]+)(?:[/?#]|$)/.exec(u.trim())?.[1] ?? null,
    async cerca(t) {
      const q = new URLSearchParams({ q: t.trim(), query_by: 'title,englishTitle,otherNames', per_page: '20', include_fields: 'id,title,englishTitle,otherNames,poster,posterSmall,medium', filter_by: 'hidden:!=true' })
      const r = await dati<{ hits: { document: Scheda }[] }>('/collections/manga/documents/search?' + q, (v) => Array.isArray(v?.hits) && v.hits.every((h: any) => ID.test(h?.document?.id) && typeof h.document.title === 'string'), 0)
      return r.hits.filter((h) => (h.document.medium ?? 'Comic') === 'Comic').map((h) => trovata(h.document))
    },
    async serie(ref) { esige('Atsumaru', ref, ID); const s = await scheda(ref); return { ...trovata(s), ...informa({ stato: s.status, sinossi: s.synopsis, tag: [...s.genres ?? [], ...(s.tags ?? []).filter((t) => !t.isSpoiler)].map((t) => t.name), tipo: s.type, anno: s.released ? new Date(s.released).getUTCFullYear() : null, autori: s.authors?.map((a) => a.name) ?? [] }) } },
    async capitoli(ref) {
      esige('Atsumaru', ref, ID)
      const s = await scheda(ref), { chapters: tutti } = await dati<{ chapters: Capitolo[] }>('/api/manga/info?mangaId=' + ref, (v) => Array.isArray(v?.chapters) && v.chapters.every((c: any) => ID.test(c?.id) && typeof c.number === 'number'))
      const chapters = tutti.filter((c) => c.pageCount !== 0) // svuotati dal gruppo, di solito vecchi avvisi: restano nell'elenco senza pagine
      const gruppi = new Map(s.scanlators?.map((x) => [x.id, x.name])), date = new Map(s.chapters?.map((x) => [x.id, x.createdAt])), interi = new Map<string, Set<number>>()
      for (const c of chapters) if (Number.isInteger(c.number)) interi.set(c.scanId, (interi.get(c.scanId) ?? new Set()).add(c.number))
      // Un gruppo che divide in 210.1, 210.2… un capitolo che altri danno intero farebbe comparire capitoli doppi.
      const doppio = (c: Capitolo) => { const n = Math.floor(c.number); return !Number.isInteger(c.number) && !interi.get(c.scanId)?.has(n) && [...interi.values()].some((g) => g.has(n)) }
      return chapters.filter((c) => !doppio(c)).map((c) => { const il = date.get(c.id); return { ref: `${ref}/${c.id}`, numero: numeroPulito(c.number), gruppo: gruppi.get(c.scanId) ?? '', ...(il && { uscitoIl: il }), indirizzo: `${SITO}/read/${ref}/${c.id}` } })
    },
    async pagine(ref) {
      esige('Atsumaru', ref, /^[\w-]+\/[\w-]+$/)
      const [serie, capitolo] = ref.split('/'), r = await dati<{ readChapter: { pages: Pagina[] } }>(`/api/read/chapter?mangaId=${serie}&chapterId=${capitolo}`, (v) => Array.isArray(v?.readChapter?.pages) && v.readChapter.pages.every((p: any) => typeof p?.image === 'string'))
      if (!r.readChapter.pages.length) throw new ErroreSorgente('formato', 'Su Atsumaru il capitolo non ha pagine: può essere un avviso tolto dal gruppo')
      if (!inOrdine(r.readChapter.pages)) throw Object.assign(new ErroreSorgente('limite', 'Atsumaru ha mandato le pagine in ordine sbagliato, nuova prova più tardi', RIPROVA_ORDINE), { rimanda: true })
      return r.readChapter.pages.map((p) => ({ url: immagine(p.image), ...(p.width && p.height && { larghezza: p.width, altezza: p.height }) }))
    },
  }
}
