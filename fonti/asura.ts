import type { CapitoloTrovato, SerieTrovata } from '../comune/tipi.ts'
import { numeroPulito } from '../comune/numero.ts'
import { decodifica, informa } from './html.ts'
import type { Cattura } from './tipi.ts'

const SITO = 'https://asurascans.com'
/** `chapters/` oppure, per i capitoli vecchi, `chapters-merged/`. Le copertine stanno in `covers/`. */
const IMMAGINI = /^https:\/\/cdn\.asurascans\.com\/asura-images\/chapters(?:-[a-z]+)?\/(?!\.\.)/
type Voce = { number: number; is_premium?: boolean; early_access_until?: string; published_at?: string }
type Pagina = { url: string; width?: number; height?: number }

/** I componenti Astro portano i propri dati nell'attributo `props`: [0, valore] oppure [1, [elenco]]. */
function dati(html: string, componente: string): Record<string, any> | null {
  const p = new RegExp(`<astro-island\\s[^>]*component-url="/_astro/${componente}\\.[^"]*"[^>]*?\\sprops="([^"]*)"`).exec(html)?.[1]
  const apri = (v: any): any => v[0] === 1 ? v[1].map(apri) : v[1] && typeof v[1] === 'object' && !Array.isArray(v[1]) ? oggetto(v[1]) : v[1], oggetto = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, apri(v)]))
  try { return p ? oggetto(JSON.parse(decodifica(p))) : null } catch { return null }
}
const data = (s?: string) => { const n = Date.parse(s ?? ''); return n > 0 ? { uscitoIl: n } : {} }

/** Asura si legge solo nella finestra aperta dalla persona: nessuna richiesta parte da qui. */
export const creaAsura = (ora: () => number): Cattura => ({
  inizio: SITO + '/comics', domini: ['asurascans.com', '*.asurascans.com'],
  riconosci: (u) => /^https:\/\/(?:www\.)?asurascans\.com\/comics\/([\w-]+)(?:[/?#]|$)/.exec(u.trim())?.[1]?.replace(/-[\da-f]{8}$/, '') ?? null,
  leggi(html, indirizzo) {
    const m = /^https:\/\/(?:www\.)?asurascans\.com\/comics\/([\w-]+)(?:\/chapter\/([\w.-]+))?\/?(?:[?#]|$)/.exec(indirizzo)
    if (!m) return { tipo: 'altro' }
    // In fondo al nome c'è un codice uguale per tutto il sito, che può cambiare.
    const ref = m[1]!.replace(/-[\da-f]{8}$/, ''), casa = `${SITO}/comics/${m[1]}`
    const serie = (titolo: string, copertina: unknown, alt: unknown): SerieTrovata => ({
      sito: 'asura', ref, titolo: titolo.trim(), titoliAlt: typeof alt === 'string' ? [...new Set(alt.split('•').map((t) => t.trim()).filter((t) => t && t !== titolo.trim()))] : [],
      ...(typeof copertina === 'string' && copertina.startsWith('https://') && { copertina }), indirizzo: casa,
    })
    const capitolo = (numero: string): CapitoloTrovato => ({ ref: `${ref}/${numero}`, numero, indirizzo: `${casa}/chapter/${numero}` })

    if (m[2]) {
      const c = dati(html, 'ChapterReader'), pagine: Pagina[] = Array.isArray(c?.pages) ? c.pages : []
      if (typeof c?.seriesName !== 'string') return { tipo: 'altro' }
      if (c.isLocked) return { tipo: 'altro', motivo: 'Questo capitolo è a pagamento: KomaHwa salva solo quelli gratuiti.' }
      if (!pagine.length || !pagine.every((p) => typeof p?.url === 'string' && IMMAGINI.test(p.url))) return { tipo: 'altro', motivo: 'Non riconosco le immagini di questo capitolo.' }
      return {
        tipo: 'capitolo', serie: serie(c.seriesName, c.seriesCover, null), capitolo: { ...capitolo(numeroPulito(c.chapterNumber ?? m[2])), ...data(c.chapterPublishedAt) },
        pagine: pagine.map((p) => ({ url: p.url, ...(p.width && { larghezza: p.width }), ...(p.height && { altezza: p.height }) })),
      }
    }
    const s = dati(html, 'DescriptionModal'), l = dati(html, 'ChapterListReact')
    if (typeof s?.title !== 'string' || !Array.isArray(l?.chapters)) return { tipo: 'altro' }
    return {
      tipo: 'serie', serie: { ...serie(s.title, s.coverUrl, s.alternativeTitles), ...informa({ stato: s.status, sinossi: s.description, tag: Array.isArray(s.genres) ? s.genres.map((g: { name?: string }) => g?.name) : [], tipo: s.type, autori: [s.author, s.artist] }) },
      capitoli: (l.chapters as Voce[]).filter((c) => typeof c?.number === 'number').map((c) => ({ ...capitolo(numeroPulito(c.number)), ...data(c.published_at), accesso: c.is_premium || Date.parse(c.early_access_until ?? '') > ora() ? 'pagamento' : 'libero' })),
    }
  },
})
