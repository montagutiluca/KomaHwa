import type { CapitoloTrovato, SerieTrovata } from '../comune/tipi.ts'
import type { Rete } from '../motore/rete.ts'
import { creaMappa, numeraEpisodi, soloAMano } from './episodi.ts'
import { attributo, cambiato, esige, informa, lettore, primo } from './html.ts'
import type { Cattura, Sorgente } from './tipi.ts'

// La pagina porta i propri dati, ma solo per i primi capitoli; le immagini compaiono solo nella pagina aperta.
const SITO = 'https://www.tappytoon.com', SLUG = /^[\w-]+$/
type Capitolo = { id: number; comicId: number; order: number; title: string; isPublished: boolean; isAccessible: boolean; isFree: boolean; willAccessibleAt?: string }
const riconosci = (u: string) => /^https:\/\/(?:www\.)?tappytoon\.com\/en\/book\/([\w-]+)(?:[/?#]|$)/.exec(u.trim())?.[1] ?? null
function dati(h: string): { id: number; serie: SerieTrovata; capitoli: CapitoloTrovato[] }[] {
  try {
    const { comics, chapters = {} } = JSON.parse(primo(h, /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s) ?? '').props.initialState.entities as { comics: Record<string, any>; chapters?: Record<string, Capitolo> }
    return Object.values(comics).filter((c) => c.category === 'comic' && c.locale === 'en' && SLUG.test(c.slug) && c.title).map((c) => {
      const mie = Object.values(chapters).filter((x) => x.comicId === c.id && x.isPublished && x.isAccessible).sort((a, b) => a.order - b.order), n = numeraEpisodi(mie.map((x) => x.title), mie.map((x) => x.order + 1))
      return { id: c.id, serie: { sito: 'tappytoon', ref: c.slug, titolo: c.title.trim(), titoliAlt: [], ...(c.coverImageUrl && { copertina: c.coverImageUrl }), indirizzo: `${SITO}/en/book/${c.slug}`,
        ...informa({ stato: c.isCompleted === true ? 'completed' : c.isHiatus === true ? 'hiatus' : c.isCompleted === false ? 'ongoing' : '', sinossi: c.longDescription || c.synopsis || c.description, tag: c.genres?.map((g: { name: string }) => g.name), autori: c.authors?.map((a: { name: string }) => a.name) }) },
        capitoli: mie.map((x, i) => { const il = Date.parse(x.willAccessibleAt ?? ''); return { ref: String(x.id), numero: n[i]!, titolo: x.title, ...(il > 0 && { uscitoIl: il }), indirizzo: `${SITO}/en/chapters/${x.id}`, accesso: x.isFree ? 'libero' : 'pagamento' } }) }
    })
  } catch { return [] }
}
export function creaTappytoon(rete: Rete, ora: () => number): Sorgente {
  const domini = ['www.tappytoon.com', '*.tappytoon.com'], leggi = lettore(rete, 'tappytoon', domini)
  async function pagina(ref: string) { esige('Tappytoon', ref, SLUG); const d = dati(await leggi(`${SITO}/en/book/${ref}`)).find((x) => x.serie.ref === ref); if (!d) throw cambiato('Tappytoon'); return d }
  const serie = async (ref: string) => (await pagina(ref)).serie
  return {
    sito: 'tappytoon', domini, riconosci, serie, capitoli: async (ref) => (await pagina(ref)).capitoli,
    cerca: creaMappa({ leggi: () => leggi(SITO + '/sitemap-series.xml'), slug: /<loc>https:\/\/www\.tappytoon\.com\/en\/book\/([\w-]+)<\/loc>/g, serie, ora }),
    async pagine() { throw soloAMano('Tappytoon') },
  }
}
export function catturaTappytoon(): Cattura {
  return {
    inizio: SITO + '/en', domini: ['www.tappytoon.com', '*.tappytoon.com'], riconosci,
    leggi(h, indirizzo) {
      const ref = riconosci(indirizzo), id = /^https:\/\/(?:www\.)?tappytoon\.com\/en\/chapters\/(\d+)(?:[/?#]|$)/.exec(indirizzo)?.[1], tutte = ref || id ? dati(h) : []
      if (ref) { const s = tutte.find((x) => x.serie.ref === ref); return s ? { tipo: 'serie', serie: s.serie, capitoli: [] } : { tipo: 'altro', motivo: 'Ricarica la pagina e riprova.' } }
      if (!id) return { tipo: 'altro' }
      // Passando da un capitolo all'altro senza ricaricare, i dati restano quelli della prima pagina.
      const s = tutte.find((x) => x.capitoli.some((c) => c.ref === id)), capitolo = s?.capitoli.find((c) => c.ref === id)
      if (!s || !capitolo) return { tipo: 'altro', motivo: 'Ricarica la pagina del capitolo e riprova.' }
      if (capitolo.accesso !== 'libero') return { tipo: 'altro', motivo: 'Questo capitolo è a pagamento: KomaHwa salva solo quelli gratuiti.' }
      const u = new Set([...h.matchAll(/<img[^>]*>/g)].flatMap((m) => { const x = attributo(m[0], 'src'); return x?.startsWith(`https://content-repository-cdn.tappytoon.com/${s.id}/${id}/`) ? [x] : [] }))
      return u.size ? { tipo: 'capitolo', serie: s.serie, capitolo, pagine: [...u].map((url) => ({ url })) } : { tipo: 'altro', motivo: 'Le immagini del capitolo non ci sono ancora. Aspetta che compaiano e riprova.' }
    },
  }
}
