import type { CapitoloTrovato } from '../comune/tipi.ts'
import type { Rete } from '../motore/rete.ts'
import { creaMappa, numeraEpisodi } from './episodi.ts'
import { aPagamento, assoluto, attributo, cambiato, decodifica, esige, informa, lettore, primo, testo } from './html.ts'
import type { Sorgente } from './tipi.ts'

const SITO = 'https://tapas.io', SLUG = /^[\w-]+$/, GIORNO = 86_400_000
export function creaTapas(rete: Rete, ora: () => number): Sorgente {
  const domini = ['tapas.io', '*.tapas.io'], leggi = lettore(rete, 'tapas', domini), elenchi = new Map<string, { il: number; quanti: string; capitoli: CapitoloTrovato[] }>()
  async function pagina(ref: string) {
    esige('Tapas', ref, SLUG)
    const indirizzo = `${SITO}/series/${ref}/info`, h = await leggi(indirizzo), titolo = testo(primo(h, /<a class="title"[^>]*>(.*?)<\/a>/s) ?? ''), id = primo(h, /tapastic:\/\/series\/(\d+)/)
    if (!titolo || !id) throw cambiato('Tapas')
    return { h, id, titolo, indirizzo }
  }
  const serie: Sorgente['serie'] = async (ref) => {
    const { h, titolo, indirizzo } = await pagina(ref), copertina = primo(h, /<meta property="og:image" content="([^"]+)"/)
    return { sito: 'tapas', ref, titolo, titoliAlt: [], ...(copertina && { copertina: assoluto(decodifica(copertina), SITO) }), indirizzo,
      ...informa({ sinossi: primo(h, /class="description__body"[^>]*>(.*?)<\/(?:span|div|p)>/s), tag: [...(primo(h, /class="info-detail__row">(.*?)<\/div>/s) ?? '').matchAll(/<a class="genre-btn[^>]*>(.*?)<\/a>/gs)].map((m) => m[1]), autori: [...(primo(h, /<div class="creator">(.*?)<\/div>/s) ?? '').matchAll(/<a class="creator__item[^>]*>(.*?)<\/a>/gs)].map((m) => m[1]) }) }
  }
  return {
    sito: 'tapas', domini, serie,
    riconosci: (u) => /^https:\/\/(?:www\.|m\.)?tapas\.io\/series\/([\w-]+)(?:[/?#]|$)/.exec(u.trim())?.[1] ?? null,
    cerca: creaMappa({ leggi: () => leggi(SITO + '/sitemap-comic.xml'), slug: /<loc>https:\/\/tapas\.io\/series\/([\w-]+)<\/loc>/g, serie, ora }),
    async capitoli(ref) {
      const { h, id } = await pagina(ref), quanti = primo(h, /class="episode-cnt">\s*([\d,]+)/) ?? '', prima = elenchi.get(ref)
      // L'elenco arriva venti alla volta: si rilegge se il totale cambia, e una volta al giorno per vedere cosa è diventato gratuito.
      if (prima && quanti && prima.quanti === quanti && ora() - prima.il < GIORNO) return prima.capitoli
      const voci: { id: string; titolo: string; accesso: 'libero' | 'registrazione' | 'pagamento' }[] = []
      for (let n = 1, altre = true; altre; n++) {
        let d: { pagination: { has_next: boolean }; body: string }
        try { d = JSON.parse(await leggi(`${SITO}/series/${id}/episodes?page=${n}&sort=OLDEST&max_limit=20`)).data } catch (e) { if (e instanceof SyntaxError) throw cambiato('Tapas'); throw e }
        if (typeof d?.body !== 'string' || typeof d.pagination?.has_next !== 'boolean') throw cambiato('Tapas')
        for (const li of d.body.split(/(?=<li\s)/).filter((x) => x.startsWith('<li'))) {
          const k = attributo(li.slice(0, li.indexOf('>')), 'data-id'); if (!k || !/^\d+$/.test(k)) throw cambiato('Tapas')
          voci.push({ id: k, titolo: testo(primo(li, /class="info__title"[^>]*>(.*?)<\/a>/s) ?? ''), accesso: !li.includes('overlay--locked') ? 'libero' : li.includes('ico-clock') ? 'registrazione' : 'pagamento' })
        }
        altre = d.pagination.has_next && n < 200
      }
      const numeri = numeraEpisodi(voci.map((v) => v.titolo)), capitoli = voci.map((v, i) => ({ ref: v.id, numero: numeri[i]!, ...(v.titolo && { titolo: v.titolo }), indirizzo: `${SITO}/episode/${v.id}`, accesso: v.accesso }))
      elenchi.set(ref, { il: ora(), quanti, capitoli }); return capitoli
    },
    async pagine(ref) {
      esige('Tapas', ref, /^\d+$/)
      const h = await leggi(`${SITO}/episode/${ref}`), u = [...h.matchAll(/<img[^>]*class="content__img[^>]*>/g)].map((m) => attributo(m[0], 'data-src') ?? attributo(m[0], 'src'))
      if (!u.length && h.includes('js-episode-viewer')) throw aPagamento()
      if (!u.length || !u.every((x) => x)) throw cambiato('Tapas')
      return u.map((x) => ({ url: assoluto(x!, SITO) }))
    },
  }
}
