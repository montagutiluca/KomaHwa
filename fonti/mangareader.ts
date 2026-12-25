import type { CapitoloTrovato } from '../comune/tipi.ts'
import type { Rete } from '../motore/rete.ts'
import { aPagamento, assoluto, attributo, cambiato, esige, informa, inTesto, jsonDa, leggiData, leggiNumero, lettore, primo, senzaMisura, testo } from './html.ts'
import type { Sorgente } from './tipi.ts'

const SLUG = /^[\w%-][\w%.-]*$/

/** Siti WordPress con il tema MangaReader (lettore `ts_reader`). */
export function creaMangaReader(rete: Rete, ora: () => number, { sito, base }: { sito: string; base: string }): Sorgente {
  const nome = new URL(base).hostname, domini = [nome, '*.' + nome], leggi = lettore(rete, sito, domini), radice = base + '/comics/'
  const slugDi = (u: string) => { const s = u.startsWith(radice) ? /^[^/?#]+/.exec(u.slice(radice.length))?.[0] : undefined; return s && SLUG.test(s) ? s : null }

  return {
    sito, domini,
    riconosci: (u) => slugDi(u.trim().replace(/^https:\/\/www\./, 'https://')),
    async cerca(t) {
      return (await leggi(`${base}/?s=${encodeURIComponent(t.trim())}`)).split('<div class="bsx">').slice(1).flatMap((x) => {
        if (x.includes('class="novelabel"')) return [] // romanzo in testo
        const a = /<a[^>]*href="([^"]+)"[^>]*>/.exec(x), ref = a && slugDi(a[1]!), titolo = a && (attributo(a[0], 'title') || testo(primo(x, /<div class="tt">(.*?)<\/div>/s) ?? '')), i = attributo(primo(x, /(<img[^>]*>)/) ?? '', 'src')
        return ref && titolo ? [{ sito, ref, titolo, titoliAlt: [], ...(i && { copertina: senzaMisura(assoluto(i, base)), miniatura: assoluto(i, base) }), indirizzo: `${radice}${ref}/` }] : []
      })
    },
    async serie(ref) {
      esige(nome, ref, SLUG)
      const h = await leggi(`${radice}${ref}/`), titolo = testo(primo(h, /<h1 class="entry-title"[^>]*>(.*?)<\/h1>/s) ?? ''), i = attributo(primo(h, /<div class="thumb"[^>]*>\s*(<img[^>]*>)/s) ?? '', 'src')
      if (!titolo) throw cambiato(nome)
      const voce = (n: string) => primo(h, new RegExp(`<h1>\\s*${n}\\s*</h1>\\s*<i>(.*?)</i>`, 's'))
      return { sito, ref, titolo, titoliAlt: [...new Set(testo(primo(h, /<div class="desktop-titles">(.*?)<\/div>/s) ?? '').split(/\s*\|\s*/).filter((x) => x && x !== titolo))], ...(i && { copertina: assoluto(i, base) }), indirizzo: `${radice}${ref}/`,
        ...informa({ stato: voce('Status'), sinossi: primo(h, /itemprop="description"[^>]*>(.*?)<\/div>/s), tag: [...(primo(h, /<span class="mgen">(.*?)<\/span>/s) ?? '').matchAll(/<a\b[^>]*>(.*?)<\/a>/gs)].map((m) => m[1]), tipo: voce('Type'), anno: voce('Released'), autori: [voce('Author'), voce('Artist')] }) }
    },
    async capitoli(ref) {
      esige(nome, ref, SLUG)
      const c = (await leggi(`${radice}${ref}/`)).split(/<li(?=[^>]*\sdata-num=)/).slice(1).flatMap((x): CapitoloTrovato[] => {
        const li = x.split('</li>')[0]!, a = /<a\s[^>]*>/.exec(li)?.[0]
        if (!a) return []
        const n = leggiNumero(primo(li, /<span class="chapternum">(.*?)<\/span>/s) || (attributo(li, 'data-num') ?? '')), il = leggiData(testo(primo(li, /<span class="chapterdate">(.*?)<\/span>/s) ?? ''), ora()), comune = { ...n, ...(il !== undefined && { uscitoIl: il }) }
        if (a.includes('lockedChapterModal') || attributo(a, 'data-coin')) return [{ ref: `bloccato:${attributo(a, 'data-id') ?? n.numero}`, ...comune, indirizzo: `${radice}${ref}/`, accesso: 'pagamento' }]
        const u = assoluto(attributo(a, 'href') ?? '', base), dove = u.startsWith(base + '/') ? u.slice(base.length + 1).replace(/\/$/, '') : ''
        return SLUG.test(dove) ? [{ ref: dove, ...comune, indirizzo: `${base}/${dove}/`, accesso: 'libero' }] : []
      })
      if (!c.length) throw cambiato(nome)
      return c
    },
    async pagine(ref) {
      if (ref.startsWith('bloccato:')) throw aPagamento()
      esige(nome, ref, SLUG)
      const h = await leggi(`${base}/${ref}/`), i = h.indexOf('ts_reader.run('), r = i < 0 ? undefined : jsonDa(h, i + 14) as { sources?: { images?: string[] }[] } | undefined, p = r?.sources?.find((x) => x.images?.length)?.images
      if (!p) throw h.includes('lockedChapterModal') ? aPagamento() : i < 0 && /id="readerarea"[^>]*>\s*(?:<p|<div)/.test(h) ? inTesto() : cambiato(nome)
      return p.map((u) => ({ url: assoluto(u, base) }))
    },
  }
}
