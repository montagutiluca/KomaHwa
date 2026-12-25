import type { SerieTrovata } from '../comune/tipi.ts'
import { numeroPulito, perRicerca } from '../comune/numero.ts'
import type { Rete } from '../motore/rete.ts'
import { assoluto, attributo, cambiato, esige, leggiData, leggiNumero, lettore, primo, testo } from './html.ts'
import type { Sorgente } from './tipi.ts'

const SITO = 'https://reader.deathtollscans.net', SEI_ORE = 6 * 3600_000, MASSIMO = 20
type Pagina = { url?: string; hidden?: string; width?: string; height?: string }

/** Lettore FoOlSlide. La ricerca usa l'elenco delle serie, letto una volta ogni sei ore. */
export function creaDeathToll(rete: Rete, ora: () => number): Sorgente {
  const domini = ['reader.deathtollscans.net'], leggi = lettore(rete, 'deathtoll', domini)
  let elenco: { il: number; serie: Promise<SerieTrovata[]> } | undefined
  async function tutte() {
    const serie = new Map<string, SerieTrovata>()
    for (let n = 1, ultima = 1; n <= Math.min(ultima, MASSIMO); n++) {
      const h = await leggi(`${SITO}/directory/${n > 1 ? n + '/' : ''}`); ultima = Math.max(ultima, ...[...h.matchAll(/\/directory\/(\d+)\//g)].map((m) => Number(m[1])))
      for (const x of h.split('<div class="group">').slice(1)) {
        const a = /<div class="title"><a href="[^"]*\/series\/(\w+)\/"[^>]*>(.*?)<\/a>/s.exec(x), i = attributo(primo(x, /(<img[^>]*>)/) ?? '', 'src')
        if (a) serie.set(a[1]!, { sito: 'deathtoll', ref: a[1]!, titolo: testo(a[2]!), titoliAlt: [], ...(i && { copertina: assoluto(i, SITO) }), indirizzo: `${SITO}/series/${a[1]}/` })
      }
    }
    if (!serie.size) throw cambiato('Death Toll')
    return [...serie.values()]
  }
  return {
    sito: 'deathtoll', domini,
    riconosci: (u) => /^https:\/\/reader\.deathtollscans\.net\/(?:series|read)\/(\w+)(?:[/?#]|$)/.exec(u.trim())?.[1] ?? null,
    async cerca(t) {
      if (!elenco || ora() - elenco.il > SEI_ORE) { const e = elenco = { il: ora(), serie: tutte() }; e.serie.catch(() => { if (elenco === e) elenco = undefined }) }
      const q = perRicerca(t); return (await elenco.serie).filter((s) => perRicerca(s.titolo).includes(q))
    },
    async serie(ref) {
      esige('Death Toll', ref, /^\w+$/)
      const h = await leggi(`${SITO}/series/${ref}/`), titolo = testo(primo(h, /<h1 class="title">(.*?)<\/h1>/s) ?? ''), i = attributo(primo(h, /<div class="thumbnail">\s*(<img[^>]*>)/s) ?? '', 'src')
      if (!titolo) throw cambiato('Death Toll')
      return { sito: 'deathtoll', ref, titolo, titoliAlt: [], ...(i && { copertina: assoluto(i, SITO) }), indirizzo: `${SITO}/series/${ref}/` }
    },
    async capitoli(ref) {
      esige('Death Toll', ref, /^\w+$/)
      const c = [...(await leggi(`${SITO}/series/${ref}/`)).matchAll(/<div class="title">\s*<a href="[^"]*\/read\/(\w+)\/en\/(\d+)\/(\d+)(?:\/(\d+))?\/"[^>]*>(.*?)<\/a><\/div>\s*<div class="meta_r">(.*?)<\/div>/gs)].filter((m) => m[1] === ref).map((m) => {
        const dove = [ref, 'en', m[2], m[3], ...(m[4] ? [m[4]] : [])].join('/'), nome = leggiNumero(m[5]!), titolo = /^chapter/i.test(testo(m[5]!)) ? nome.titolo : testo(m[5]!), il = leggiData(m[6]!, ora())
        return { ref: dove, numero: numeroPulito(m[4] ? `${m[3]}.${m[4]}` : m[3]!), ...(titolo && { titolo }), ...(il !== undefined && { uscitoIl: il }), indirizzo: `${SITO}/read/${dove}/`, accesso: 'libero' as const }
      })
      if (!c.length) throw cambiato('Death Toll')
      return c
    },
    async pagine(ref) {
      esige('Death Toll', ref, /^\w+\/en\/\d+\/\d+(?:\/\d+)?$/)
      let p: Pagina[]
      try { p = JSON.parse(primo(await leggi(`${SITO}/read/${ref}/`), /var pages\s*=\s*(\[.*?\]);/s) ?? '') as Pagina[] } catch (e) { throw e instanceof SyntaxError ? cambiato('Death Toll') : e }
      p = p.filter((x) => x.hidden !== '1')
      if (!p.length || p.some((x) => !x.url)) throw cambiato('Death Toll')
      return p.map((x) => ({ url: assoluto(x.url!, SITO), ...(Number(x.width) > 0 && Number(x.height) > 0 && { larghezza: Number(x.width), altezza: Number(x.height) }) }))
    },
  }
}
