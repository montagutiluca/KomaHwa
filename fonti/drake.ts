import type { CapitoloTrovato, SerieTrovata } from '../comune/tipi.ts'
import { numeroPulito } from '../comune/numero.ts'
import type { Rete } from '../motore/rete.ts'
import { aPagamento, assoluto, cambiato, esige, informa, jsonDa, leggiNumero, lettore, protette } from './html.ts'
import type { Sorgente } from './tipi.ts'

const SITO = 'https://drakecomic.net', SLUG = /^[\w-]+$/, MEZZORA = 30 * 60_000
type Serie = { title: string; slug: string; urlSlug?: string; altTitle?: string | null; originalTitle?: string | null; aliases?: string[]; coverImage?: string | null; type?: string; chapterCount?: number; description?: string | null; status?: string; genres?: { name: string }[]; tags?: { name: string }[] }
type Capitolo = { number: number; title?: string | null; isLocked?: boolean; hasAccess?: boolean; publishedAt?: string }
type Pagina = { imageUrl?: string | null; width?: number; height?: number; isEncrypted?: boolean; isRedacted?: boolean; hasFragments?: boolean; hasStrips?: boolean; kind?: string }

// Il sito (Next.js) manda i dati in pezzi di testo dentro la pagina: si riuniscono e si leggono come JSON.
export function creaDrake(rete: Rete): Sorgente {
  const domini = ['drakecomic.net', 'drakecomic.org'], leggi = lettore(rete, 'drake', domini)
  const dati = async (percorso: string) => [...(await leggi(SITO + percorso)).matchAll(/self\.__next_f\.push\(\[1,("[^"\\]*(?:\\.[^"\\]*)*")\]\)/gs)].map((m) => { try { return JSON.parse(m[1]!) as string } catch { throw cambiato('Drake') } }).join('')
  /** Il primo valore con quel nome che sia della forma attesa. */
  function valore<T>(p: string, chiave: string, valido: (v: any) => boolean): T | undefined {
    for (const m of p.matchAll(new RegExp(`"${chiave}":(?=[\\[{])`, 'g'))) { const v = jsonDa(p, m.index + m[0].length); if (v !== undefined && valido(v)) return v as T }
    return undefined
  }
  const trovata = (s: Serie): SerieTrovata => {
    const ref = s.urlSlug || s.slug, alt = [s.altTitle, s.originalTitle, ...s.aliases ?? []].map((t) => t?.trim()).filter((t): t is string => !!t && t !== s.title.trim())
    return { sito: 'drake', ref, titolo: s.title.trim(), titoliAlt: [...new Set(alt)], ...(s.coverImage && { copertina: assoluto(s.coverImage, SITO) }), indirizzo: `${SITO}/series/comic/${ref}` }
  }
  const diSerie = (v: any) => typeof v?.title === 'string' && typeof v.slug === 'string', diCapitoli = (v: any) => Array.isArray(v) && v.length > 0 && v.every((c) => typeof c?.number === 'number')

  return {
    sito: 'drake', domini,
    riconosci: (u) => /^https:\/\/(?:www\.)?drakecomic\.(?:net|org)\/series\/comic\/([\w-]+)(?:[/?#]|$)/.exec(u.trim())?.[1] ?? null,
    async cerca(t) {
      const s = valore<Serie[]>(await dati(`/series?q=${encodeURIComponent(t.trim())}`), 'initialSeries', (v) => Array.isArray(v) && v.every(diSerie))
      if (!s) throw cambiato('Drake')
      return s.filter((x) => !/novel/i.test(x.type ?? '')).map(trovata)
    },
    async serie(ref) {
      esige('Drake', ref, SLUG)
      const s = valore<Serie>(await dati('/series/comic/' + ref), 'series', diSerie)
      if (!s) throw cambiato('Drake')
      return { ...trovata(s), ...informa({ stato: s.status, sinossi: s.description, tag: [...s.genres ?? [], ...s.tags ?? []].map((t) => t.name), tipo: s.type }) }
    },
    async capitoli(ref) {
      esige('Drake', ref, SLUG)
      const p = await dati('/series/comic/' + ref), primi = valore<Capitolo[]>(p, 'chapters', diCapitoli), s = valore<Serie>(p, 'series', diSerie)
      if (!primi || !s) throw cambiato('Drake')
      // La pagina della serie porta solo i primi 100; l'elenco completo sta in quella di un capitolo.
      const tutti = (s.chapterCount ?? 0) > primi.length ? valore<Capitolo[]>(await dati(`/series/comic/${ref}/chapter/${primi[0]!.number}`), 'allChapters', diCapitoli) : []
      if (!tutti) throw cambiato('Drake')
      const per = new Map<number, Capitolo>(); for (const c of [...primi, ...tutti]) per.set(c.number, { ...per.get(c.number), ...c })
      return [...per.values()].sort((a, b) => a.number - b.number).map((c): CapitoloTrovato => {
        const il = c.publishedAt ? Date.parse(c.publishedAt) : NaN, titolo = c.title && /[a-z]/i.test(c.title) ? leggiNumero(c.title).titolo : undefined
        return { ref: `${ref}/${c.number}`, numero: numeroPulito(c.number), ...(titolo && { titolo }), ...(!Number.isNaN(il) && { uscitoIl: il }), indirizzo: `${SITO}/series/comic/${ref}/chapter/${c.number}`, accesso: c.isLocked && !c.hasAccess ? 'pagamento' : 'libero' }
      })
    },
    async pagine(ref) {
      esige('Drake', ref, /^[\w-]+\/\d+(?:\.\d+)?$/)
      const p = await dati(`/series/comic/${ref.replace('/', '/chapter/')}`), c = valore<{ pages: Pagina[] }>(p, 'chapter', (v) => Array.isArray(v?.pages)), protezione = valore<{ isProtected?: boolean }>(p, 'protectionConfig', () => true)
      if (p.includes('"isUnlocked":false') || c?.pages.some((x) => x.isRedacted)) throw aPagamento()
      if (!c?.pages.length) throw cambiato('Drake')
      if (protezione?.isProtected || c.pages.some((x) => x.isEncrypted || x.hasFragments || x.hasStrips || !x.imageUrl)) throw protette('Drake')
      return c.pages.map((x) => ({ url: assoluto(x.imageUrl!, SITO), ...(x.width && x.height && { larghezza: x.width, altezza: x.height }) }))
    },
    async uscite() {
      const serie = new Map<string, number>(); let dal = Infinity
      for (const [, x] of (await leggi(SITO + '/feed.xml')).matchAll(/<item>(.*?)<\/item>/gs)) {
        const il = Date.parse(/<pubDate>(.*?)<\/pubDate>/.exec(x!)?.[1] ?? ''), slug = /<link>[^<]*\/series\/comic\/([\w-]+)\//.exec(x!)?.[1]
        if (Number.isNaN(il)) continue
        dal = Math.min(dal, il); if (slug) serie.set(slug, Math.max(serie.get(slug) ?? 0, il + MEZZORA)) // l'elenco può arrivare in ritardo
      }
      if (dal === Infinity) throw cambiato('Drake')
      return { dal, serie }
    },
  }
}
