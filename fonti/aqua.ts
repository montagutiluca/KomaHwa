import type { CapitoloTrovato } from '../comune/tipi.ts'
import type { Rete } from '../motore/rete.ts'
import { assoluto, attributo, cambiato, esige, informa, leggiData, leggiNumero, lettore, primo, testo } from './html.ts'
import { creaMadara } from './madara.ts'
import type { Sorgente } from './tipi.ts'

const NOME = 'aquamanga.io', BASE = 'https://' + NOME, RADICE = BASE + '/manga/', SLUG = /^[\w%-][\w%.-]*$/
const voci = (h: string | undefined, tag: string) => [...(h ?? '').matchAll(new RegExp(`<${tag}\\b[^>]*>(.*?)</${tag}>`, 'gs'))].map((m) => testo(m[1]!)).filter(Boolean)

/** Aqua Manga: ricerca e pagine sono quelle del tema Madara, la scheda della serie è sua. */
export function creaAqua(rete: Rete, ora: () => number): Sorgente {
  const m = creaMadara(rete, ora, { sito: 'aqua', base: BASE, percorso: 'manga', ajax: false }), leggi = lettore(rete, 'aqua', m.domini)
  return {
    ...m, pausa: 2000, aiuta: ['atsumaru'], // scarica a lungo: più calma del minimo
    async serie(ref) {
      esige(NOME, ref, SLUG)
      const h = await leggi(`${RADICE}${ref}/`), titolo = testo(primo(h, /<h1[^>]*aqua-sp-title[^>]*>(.*?)<\/h1>/s) ?? ''), dato = (n: string) => primo(h, new RegExp(`<dt>\\s*${n}\\s*</dt>\\s*<dd>(.*?)</dd>`, 's'))
      if (!titolo) throw cambiato(NOME)
      const copertina = attributo(primo(h, /(<meta property="og:image"[^>]*>)/) ?? '', 'content'), sinossi = primo(h, /id="aqua-synopsis"[^>]*>(.*?)<\/div>/s)?.replace(/<h2.*?<\/h2>/gs, '')
      return { sito: 'aqua', ref, titolo, titoliAlt: [...new Set(voci(primo(h, /<ul class="aqua-sp-aka__list">(.*?)<\/ul>/s), 'li'))].filter((x) => x !== titolo), ...(copertina && { copertina: assoluto(copertina, BASE) }), indirizzo: `${RADICE}${ref}/`, ...informa({ stato: dato('Status'), sinossi, tag: voci(primo(h, /<div class="aqua-series-genres">(.*?)<\/div>/s), 'a'), tipo: dato('Type'), anno: testo(dato('Released') ?? ''), autori: [...voci(dato('Author'), 'a'), ...voci(dato('Artist'), 'a')] }) }
    },
    async capitoli(ref) {
      esige(NOME, ref, SLUG)
      const c = [...(await leggi(`${RADICE}${ref}/`)).matchAll(/<a\s[^>]*href="([^"]+)"[^>]*class="aqua-ch-item"[^>]*>(.*?)<\/a>/gs)].flatMap((x): CapitoloTrovato[] => {
        const dove = x[1]!.startsWith(`${RADICE}${ref}/`) ? x[1]!.slice(RADICE.length).replace(/\/$/, '') : '', nome = primo(x[2]!, /aqua-ch-item__name[^>]*>(.*?)<\/span>/s), il = leggiData(testo(primo(x[2]!, /aqua-ch-item__time[^>]*>(.*?)<\/span>/s) ?? ''), ora())
        return nome && dove.split('/').length === 2 ? [{ ref: dove, ...leggiNumero(nome), ...(il !== undefined && { uscitoIl: il }), indirizzo: `${RADICE}${dove}/`, accesso: 'libero' }] : []
      })
      if (!c.length) throw cambiato(NOME)
      return c
    },
  }
}
