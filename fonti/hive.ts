import type { CapitoloTrovato, PaginaRemota, SerieTrovata } from '../comune/tipi.ts'
import { attributo, leggiNumero, primo, testo } from './html.ts'
import type { Cattura } from './tipi.ts'

const SITO = 'https://hivetoons.org', IMMAGINI = 'https://storage.hivetoon.com/'
const data = (s: string | undefined) => { const n = Date.parse(s ?? ''); return n > 0 ? { uscitoIl: n } : {} }

/** Hive Toons si legge solo nella finestra aperta dalla persona. L'elenco mostra pochi capitoli e cresce scorrendo. */
export const creaHive = (): Cattura => ({
  inizio: SITO + '/series/', domini: ['hivetoons.org', '*.hivetoons.org', 'storage.hivetoon.com'],
  riconosci: (u) => /^https:\/\/(?:www\.)?hivetoons\.org\/series\/([\w-]+)(?:[/?#]|$)/.exec(u.trim())?.[1] ?? null,
  leggi(html, indirizzo) {
    const m = /^https:\/\/(?:www\.)?hivetoons\.org\/series\/([\w-]+)(?:\/(chapter-[\w.-]+))?\/?(?:[?#]|$)/.exec(indirizzo)
    if (!m) return { tipo: 'altro' }
    const ref = m[1]!, casa = `${SITO}/series/${ref}`
    const serie = (titolo: string, copertina?: string, titoliAlt: string[] = []): SerieTrovata => ({ sito: 'hive', ref, titolo, titoliAlt, ...(copertina?.startsWith('https://') && { copertina }), indirizzo: casa })
    const capitolo = (nome: string) => ({ ref: `${ref}/${nome}`, indirizzo: `${casa}/${nome}` })

    if (m[2]) {
      const immagini = html.match(/<img\s[^>]*\bdata-reader-page-image\b[^>]*>/g) ?? []
      if (!immagini.length) return /Cost to Unlock/i.test(html) ? { tipo: 'altro', motivo: 'Questo capitolo è a pagamento: KomaHwa salva solo quelli gratuiti.' } : { tipo: 'altro' }
      // Passando da un capitolo all'altro l'indirizzo cambia prima delle immagini.
      const n = leggiNumero(m[2].replace(/(\d)-(\d)/, '$1.$2')).numero, nome = /^(.+?) Chapter (\S+)/.exec(attributo(immagini[0]!, 'alt') ?? '')
      if (!nome || leggiNumero(nome[2]!).numero !== n) return { tipo: 'altro' }
      const pagine = immagini.map((t): PaginaRemota => ({ url: attributo(t, 'src') ?? '', larghezza: Number(attributo(t, 'width')), altezza: Number(attributo(t, 'height')) })).map(({ url, larghezza, altezza }) => ({ url, ...(larghezza && { larghezza }), ...(altezza && { altezza }) }))
      if (!immagini.every((t, i) => Number(attributo(t, 'data-reader-index')) === i) || !pagine.every((p) => p.url.startsWith(IMMAGINI))) return { tipo: 'altro', motivo: 'Non riconosco le immagini di questo capitolo.' }
      let scheda: any = {}
      for (const [, t] of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)) try { const j = JSON.parse(t!); if (j?.url === capitolo(m[2]).indirizzo) scheda = j } catch { /* non è quella */ }
      return { tipo: 'capitolo', serie: serie(nome[1]!, typeof scheda.image === 'string' ? scheda.image : undefined), capitolo: { ...capitolo(m[2]), numero: n, ...data(scheda.datePublished) }, pagine }
    }
    const titolo = testo(primo(html, /<h1[^>]*itemprop="name"[^>]*>(.*?)<\/h1>/s) ?? ''), copertina = primo(html, /(<img[^>]*\salt="Cover of [^>]*>)/)
    const alt = [...html.matchAll(/<div[^>]*role="button"[^>]*>([^<]*)<\/div>/g)].map((x) => testo(x[1]!)).find((t) => t.includes(' / ')) ?? ''
    // Ogni riga ha la data; dopo il collegamento, e prima della riga seguente, c'è l'eventuale lucchetto.
    const capitoli = html.split(/(?=<a\s[^>]*href="\/series\/[\w-]+\/chapter-)/).slice(1).flatMap((x): CapitoloTrovato[] => {
      const a = /^<a\s[^>]*href="\/series\/([\w-]+)\/(chapter-[\w.-]+)"[^>]*>(.*?)<\/a>/s.exec(x), quando = a && primo(a[3]!, /<time[^>]*datetime="([^"]+)"/)
      if (!a || !quando || a[1] !== ref) return []
      const t = attributo(primo(a[3]!, /(<div[^>]*\stitle="[^"]*"[^>]*>)/) ?? '', 'title')
      return [{ ...capitolo(a[2]!), numero: leggiNumero(primo(a[3]!, /<span[^>]*>(Chapter.*?)<\/span>/s) ?? a[2]!).numero, ...(t && { titolo: t }), ...data(quando), accesso: /\stitle="Locked Chapter"/.test(x) ? 'pagamento' : 'libero' }]
    })
    return titolo && capitoli.length ? { tipo: 'serie', serie: serie(titolo, copertina && attributo(copertina, 'src'), [...new Set(alt.split(' / ').map((t) => t.trim()).filter((t) => t && t !== titolo))]), capitoli } : { tipo: 'altro' }
  },
})
