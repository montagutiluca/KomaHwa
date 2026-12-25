import type { Rete } from '../motore/rete.ts'
import { aPagamento, assoluto, attributo, cambiato, esige, informa, leggiNumero, lettore, primo, testo } from './html.ts'
import type { Sorgente } from './tipi.ts'

const SITO = 'https://genztoons.net', SLUG = /^[\w-]+$/, ALTRE = /^(?:recently-updated|leaderboard|assets|components|bookmarks|profile|library)$/

export function creaGenz(rete: Rete): Sorgente {
  const domini = ['genztoons.net', 'cdn.meowing.org', 'wsrv.nl'], leggi = lettore(rete, 'genz', domini)
  return {
    sito: 'genz', domini,
    riconosci: (u) => { const s = /^https:\/\/(?:www\.)?genztoons\.net\/([\w-]+)\/?(?:[?#]|$)/.exec(u.trim())?.[1]?.replace(/-chapter-[\d-]+$/, ''); return s && !ALTRE.test(s) ? s : null },
    async cerca(t) {
      return (await leggi(`${SITO}/?browse&q=${encodeURIComponent(t.trim())}`)).split(/(?=<a href="\/[\w-]+"\s+data-type=)/).filter((x) => x.startsWith('<a ')).flatMap((x) => {
        const a = /^<a[^>]*>/.exec(x)![0], ref = attributo(a, 'href')!.slice(1), i = primo(x, /(<img[^>]*>)/) ?? '', titolo = attributo(i, 'alt'), c = attributo(i, 'data-src')
        return titolo && !/novel/i.test(attributo(a, 'data-type') ?? '') ? [{ sito: 'genz', ref, titolo, titoliAlt: [], ...(c && { copertina: assoluto(c, SITO) }), indirizzo: `${SITO}/${ref}` }] : []
      })
    },
    async serie(ref) {
      esige('GenzToons', ref, SLUG)
      const h = await leggi(`${SITO}/${ref}`), titolo = testo(primo(h, /<h1[^>]*>(.*?)<\/h1>/s) ?? ''), c = attributo(primo(h, /(<meta property="og:image"[^>]*>)/) ?? '', 'content')
      if (!titolo || !h.includes('id="chapters-list"')) throw cambiato('GenzToons')
      const casella = (n: string) => primo(h, new RegExp(`>${n}</div>\\s*<div[^>]*>\\s*<span[^>]*></span>\\s*<span[^>]*>(.*?)</span>`, 's')), chi = (n: string) => primo(h, new RegExp(`>${n}</span>\\s*</div>\\s*<span[^>]*>(.*?)</span>`, 's'))
      return { sito: 'genz', ref, titolo, titoliAlt: [], ...(c && { copertina: assoluto(c, SITO) }), indirizzo: `${SITO}/${ref}`, ...informa({ stato: casella('Status'), sinossi: primo(h, /<p id="series-desc"[^>]*>(.*?)<\/p>/s), tipo: casella('Type'), autori: [chi('Author'), chi('Artist')] }) }
    },
    async capitoli(ref) {
      esige('GenzToons', ref, SLUG)
      const uid = attributo(primo(await leggi(`${SITO}/${ref}`), /(<div id="chapters-list"[^>]*>)/) ?? '', 'data-series-uid')
      if (!uid || !SLUG.test(uid)) throw cambiato('GenzToons')
      let righe: string | undefined, quanti: number | undefined
      try { ({ rows_html: righe, chapter_count: quanti } = JSON.parse(await leggi(`${SITO}/?_chapters_html=1&series_uid=${uid}&series_slug=${ref}`)) as { rows_html?: string; chapter_count?: number }) } catch (e) { throw e instanceof SyntaxError ? cambiato('GenzToons') : e }
      const c = [...(righe ?? '').matchAll(/<a\s[^>]*\sdata-ch-uid=[^>]*>/g)].flatMap(([a]) => {
        const dove = attributo(a, 'data-ch-url')?.slice(1), il = Number(attributo(a, 'data-ch-date')) * 1000
        return dove && SLUG.test(dove) ? [{ ref: dove, ...leggiNumero(attributo(a, 'data-ch-label') ?? dove), ...(il > 0 && { uscitoIl: il }), indirizzo: `${SITO}/${dove}`, accesso: attributo(a, 'data-ch-locked') === '1' ? 'pagamento' as const : 'libero' as const }] : []
      })
      if (!c.length && quanti !== 0) throw cambiato('GenzToons')
      return c
    },
    async pagine(ref) {
      esige('GenzToons', ref, SLUG)
      const h = await leggi(`${SITO}/${ref}`)
      if (/__READER_LOCKED__\s*=\s*true/.test(h)) throw aPagamento()
      const p = [...h.matchAll(/<img[^>]*class="reader-page\b[^>]*>/g)].map(([x]) => attributo(x, 'data-src') || attributo(x, 'src'))
      if (!p.length || p.some((x) => !x || x.startsWith('data:'))) throw cambiato('GenzToons')
      return p.map((x) => ({ url: assoluto(x!, SITO) }))
    },
  }
}
