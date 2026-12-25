import type { CapitoloTrovato, PaginaRemota, SerieTrovata } from '../comune/tipi.ts'
import { assoluto, attributo, leggiData, leggiNumero, primo, testo } from './html.ts'
import type { Cattura } from './tipi.ts'

/** Nella pagina ci sono più titoli, anche quello del sito: vale quello che corrisponde all'indirizzo. */
function titoloDi(html: string, ref: string): string {
  const uguale = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, '') === ref.replace(/[^a-z0-9]/g, ''), titoli = [...html.matchAll(/<h1[^>]*>(.*?)<\/h1>/gs)].map((m) => testo(m[1]!))
  return titoli.find(uguale) ?? titoli.find((t) => t && !/^stone\s*scape$/i.test(t)) ?? ''
}
const SITO = 'https://stonescape.xyz', IMMAGINI = SITO + '/pub/public-content/'

/** StoneScape si legge solo nella finestra aperta dalla persona. Immagini ed elenco compaiono scorrendo. */
export const creaStoneScape = (ora: () => number): Cattura => ({
  inizio: SITO + '/browse', domini: ['stonescape.xyz', '*.stonescape.xyz'],
  riconosci: (u) => /^https:\/\/(?:www\.)?stonescape\.xyz\/series\/([\w-]+)(?:[/?#]|$)/.exec(u.trim())?.[1] ?? null,
  leggi(html, indirizzo) {
    const m = /^https:\/\/(?:www\.)?stonescape\.xyz\/series\/([\w-]+)(?:\/(ch-[\w.-]+))?\/?(?:[?#]|$)/.exec(indirizzo)
    if (!m) return { tipo: 'altro' }
    const ref = m[1]!, casa = `${SITO}/series/${ref}`, serie = (titolo: string, copertina?: string): SerieTrovata => ({ sito: 'stonescape', ref, titolo, titoliAlt: [], ...(copertina && { copertina: assoluto(copertina, SITO) }), indirizzo: casa })
    const capitolo = (nome: string, t: string): CapitoloTrovato => ({ ref: `${ref}/${nome}`, numero: leggiNumero(t).numero, indirizzo: `${casa}/${nome}` })

    if (m[2]) {
      const testa = primo(html, /<header[^>]*s-reader__header[^>]*>(.*?)<\/header>/s) ?? '', titolo = testo(primo(testa, /s-navbar-title-text[^>]*>(.*?)<\/span>/s) ?? ''), c = capitolo(m[2], primo(testa, /s-select-value[^>]*>(.*?)<\/span>/s) ?? '')
      // Passando da un capitolo all'altro l'indirizzo cambia prima del contenuto.
      if (!titolo || !testa.includes(`href="/series/${ref}"`) || c.numero !== leggiNumero(m[2].replace(/(\d)-(\d)/, '$1.$2')).numero) return { tipo: 'altro' }
      // Un riquadro per pagina c'è da subito; l'immagine arriva quando ci si avvicina.
      const riquadri = html.split(/(?=<div[^>]*\sdata-page-number=")/).slice(1), immagini = riquadri.map((r) => primo(r, /(<img[^>]*\bs-page-image__surface\b[^>]*>)/)).filter((t) => t && attributo(t, 'src')) as string[]
      if (!riquadri.length) return { tipo: 'altro' }
      if (immagini.length < riquadri.length) return { tipo: 'altro', motivo: `Scorri il capitolo fino in fondo per caricare tutte le pagine: ${immagini.length} su ${riquadri.length}.`, scorri: '[data-page-number]' }
      const pagine = immagini.map((t): PaginaRemota => { const l = Number(attributo(t, 'width')), a = Number(attributo(t, 'height')); return { url: assoluto(attributo(t, 'src')!, SITO), ...(l && { larghezza: l }), ...(a && { altezza: a }) } })
      if (!riquadri.every((r, i) => Number(attributo(r, 'data-page-number')) === i + 1) || !pagine.every((p) => p.url.startsWith(IMMAGINI))) return { tipo: 'altro', motivo: 'Non riconosco le immagini di questo capitolo.' }
      return { tipo: 'capitolo', serie: serie(titolo), capitolo: c, pagine }
    }
    const titolo = titoloDi(html, ref)
    const capitoli = [...html.matchAll(/<a\s[^>]*href="\/series\/([\w-]+)\/(ch-[\w.-]+)"[^>]*\bs-chapter-item\b[^>]*>(.*?)<\/a>/gs)].filter((a) => a[1] === ref).map((a): CapitoloTrovato => {
      const il = leggiData(testo(a[3]!), ora())
      return { ...capitolo(a[2]!, primo(a[3]!, /s-chapter-title[^>]*>(.*?)<\/p>/s) ?? a[2]!), ...(il !== undefined && { uscitoIl: il }), accesso: 'libero' }
    })
    return titolo && capitoli.length ? { tipo: 'serie', serie: serie(titolo, primo(html, /<img[^>]*\ssrc="(\/pub\/covers\/[^"]+)"/)), capitoli } : { tipo: 'altro' }
  },
})
