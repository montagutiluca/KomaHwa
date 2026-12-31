import type { CapitoloTrovato, PaginaRemota } from '../comune/tipi.ts'
import type { Rete } from '../motore/rete.ts'
import { assoluto, attributo, cambiato, esige, informa, leggiNumero, lettore, primo, testo } from './html.ts'
import type { Sorgente } from './tipi.ts'

const NOME = 'weebcentral.com', BASE = 'https://' + NOME, ID = /^[0-9A-HJKMNP-TV-Z]{26}$/
const voci = (h: string | undefined, tag: string) => [...(h ?? '').matchAll(new RegExp(`<${tag}\\b[^>]*>(.*?)</${tag}>`, 'gs'))].map((m) => testo(m[1]!)).filter(Boolean)

/** Weeb Central. Il robots.txt dei server delle immagini e delle copertine chiede dieci secondi fra una richiesta e l'altra. */
export function creaWeeb(rete: Rete): Sorgente {
  const domini = [NOME, 'temp.compsci88.com', '*.lastation.us', '*.lowee.us', '*.planeptune.us'], leggi = lettore(rete, 'weeb', domini)
  return {
    sito: 'weeb', domini, pausa: 10_000,
    riconosci: (u) => { const s = /^https:\/\/(?:www\.)?weebcentral\.com\/series\/(\w+)(?:[/?#]|$)/.exec(u.trim())?.[1]; return s && ID.test(s) ? s : null },
    async cerca(t) {
      const q = new URLSearchParams({ limit: '32', offset: '0', text: t.trim(), sort: 'Best Match', order: 'Descending', official: 'Any', anime: 'Any', adult: 'Any', display_mode: 'Full Display' })
      const visti = new Map<string, string>()
      for (const m of (await leggi(`${BASE}/search/data?${q}`)).matchAll(/<a\s[^>]*href="[^"]*\/series\/(\w+)[^"]*"[^>]*>(.*?)<\/a>/gs)) {
        const nome = testo(m[2]!.includes('<img') ? (attributo(primo(m[2]!, /(<img[^>]*>)/) ?? '', 'alt') ?? '').replace(/ cover$/, '') : m[2]!)
        if (ID.test(m[1]!) && nome && !visti.has(m[1]!)) visti.set(m[1]!, nome)
      }
      // Senza copertine: a dieci secondi l'una non arriverebbero in tempo.
      return [...visti].map(([ref, titolo]) => ({ sito: 'weeb', ref, titolo, titoliAlt: [], indirizzo: `${BASE}/series/${ref}` }))
    },
    async serie(ref) {
      esige(NOME, ref, ID)
      const h = await leggi(`${BASE}/series/${ref}`), titolo = testo(primo(h, /<h1[^>]*>(.*?)<\/h1>/s) ?? ''), riga = (n: string) => primo(h, new RegExp(`<strong>${n}[^<]*</strong>(.*?)</li>`, 's'))
      if (!titolo) throw cambiato(NOME)
      const copertina = primo(h, /<img[^>]*src="(https:\/\/temp\.compsci88\.com\/cover\/[^"]+)"/), nomi = primo(h, /<strong>Associated Name[^<]*<\/strong>\s*<ul[^>]*>(.*?)<\/ul>/s)
      return { sito: 'weeb', ref, titolo, titoliAlt: [...new Set(voci(nomi, 'li'))].filter((x) => x !== titolo), ...(copertina && { copertina }), indirizzo: `${BASE}/series/${ref}`, ...informa({ stato: riga('Status'), sinossi: primo(riga('Description') ?? '', /<p[^>]*>(.*?)<\/p>/s), tag: voci(riga('Tag'), 'a'), tipo: riga('Type'), anno: testo(riga('Released') ?? ''), autori: voci(riga('Author'), 'a') }) }
    },
    async capitoli(ref) {
      esige(NOME, ref, ID)
      const c = [...(await leggi(`${BASE}/series/${ref}/full-chapter-list`)).matchAll(/<a\s[^>]*href="[^"]*\/chapters\/(\w+)"[^>]*>(.*?)<\/a>/gs)].flatMap((m): CapitoloTrovato[] => {
        const nome = primo(m[2]!, /<span class="grow[^>]*>\s*<span[^>]*>(.*?)<\/span>/s), il = Date.parse(primo(m[2]!, /<time[^>]*datetime="([^"]+)"/) ?? '')
        return nome && ID.test(m[1]!) ? [{ ref: m[1]!, ...leggiNumero(nome), ...(il > 0 && { uscitoIl: il }), indirizzo: `${BASE}/chapters/${m[1]}`, accesso: 'libero' }] : []
      })
      if (!c.length) throw cambiato(NOME)
      return c
    },
    async pagine(ref): Promise<PaginaRemota[]> {
      esige(NOME, ref, ID)
      const h = primo(await leggi(`${BASE}/chapters/${ref}/images?is_prev=False&current_page=1&reading_style=long_strip`), /id="chapter-images"(.*)/s) ?? '', p = [...h.matchAll(/<img\b[^>]*>/g)].map((m) => attributo(m[0], 'src'))
      if (!p.length || p.some((x) => !x)) throw cambiato(NOME)
      return p.map((x) => ({ url: assoluto(x!, BASE) }))
    },
  }
}
