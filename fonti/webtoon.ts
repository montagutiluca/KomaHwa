import type { SerieTrovata } from '../comune/tipi.ts'
import { perRicerca } from '../comune/numero.ts'
import type { Rete } from '../motore/rete.ts'
import { numeraEpisodi, soloAMano } from './episodi.ts'
import { attributo, cambiato, decodifica, esige, informa, lettore, primo, testo } from './html.ts'
import type { Cattura, Sorgente } from './tipi.ts'

// Il server delle immagini risponde solo alla pagina del sito: elenchi e uscite si seguono da qui, i capitoli si salvano a mano.
const SITO = 'https://www.webtoons.com', MOBILE = 'https://m.webtoons.com', GIORNO = 86_400_000, GIORNI = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'complete']
const NUMERO = /^\d+$/, riconosci = (u: string) => /^https:\/\/(?:www|m)\.webtoons\.com\/en\/(?!canvas\/|challenge\/)[\w-]+\/[^/?#]+\/(?:list|[^/?#]+\/viewer)\?(?:[^#]*&)?title_no=(\d+)(?:[&#]|$)/.exec(u.trim())?.[1] ?? null
function serieDa(h: string, ref: string): SerieTrovata | undefined {
  const meta = (p: string) => { const v = primo(h, new RegExp(`<meta property="og:${p}" content="([^"]*)"`)); return v && decodifica(v).trim() }, titolo = meta('title'), indirizzo = decodifica(primo(h, /<link rel="canonical" href="([^"]+)"/) ?? ''), copertina = meta('image')
  return titolo && riconosci(indirizzo) === ref ? { sito: 'webtoon', ref, titolo, titoliAlt: [], ...(copertina && { copertina }), indirizzo, ...informa({ stato: primo(h, /<p class="day_info">(?:\s*<span[^>]*>.*?<\/span>)?(.*?)<\/p>/s), sinossi: primo(h, /<p class="summary">(.*?)<\/p>/s), tag: [primo(h, /<h2 class="genre[^"]*">(.*?)<\/h2>/s)], autori: (primo(h, /<div class="author_area">(.*?)(?:<button|<\/div>)/s) ?? '').split(/\s*[,/]\s*/) }) } : undefined
}
export function creaWebtoon(rete: Rete, ora: () => number): Sorgente {
  const domini = ['www.webtoons.com', 'm.webtoons.com', '*.pstatic.net'], leggi = lettore(rete, 'webtoon', domini)
  let elenco: { il: number; serie: SerieTrovata[] } | undefined
  return {
    sito: 'webtoon', domini, riconosci,
    async cerca(q) {
      if (!elenco || ora() - elenco.il > GIORNO) {
        const per = new Map<string, SerieTrovata>()
        for (const g of GIORNI) for (const m of (await leggi(`${SITO}/en/originals/${g}`)).matchAll(/<a href="([^"]+)"\s+class="link _originals_title_a"[^>]*>(.*?)<\/a>/gs)) {
          const indirizzo = decodifica(m[1]!), ref = riconosci(indirizzo), titolo = testo(primo(m[2]!, /class="title"[^>]*>(.*?)<\/strong>/s) ?? '')
          if (ref && titolo) per.set(ref, { sito: 'webtoon', ref, titolo, titoliAlt: [], indirizzo })
        }
        if (!per.size) throw cambiato('Webtoon')
        elenco = { il: ora(), serie: [...per.values()] }
      }
      const t = perRicerca(q); return t ? elenco.serie.filter((s) => perRicerca(s.titolo).includes(t)) : []
    },
    async serie(ref) { esige('Webtoon', ref, NUMERO); const s = serieDa(await leggi(`${SITO}/episodeList?titleNo=${ref}`), ref); if (!s) throw cambiato('Webtoon'); return s },
    async capitoli(ref) {
      esige('Webtoon', ref, NUMERO)
      let e: { episodeNo: number; episodeTitle: string; viewerLink: string; exposureDateMillis: number }[]
      try { e = JSON.parse(await leggi(`${MOBILE}/api/v1/webtoon/${ref}/episodes?pageSize=99999`)).result.episodeList } catch (x) { if (x instanceof SyntaxError || x instanceof TypeError) throw cambiato('Webtoon'); throw x }
      if (!Array.isArray(e) || !e.every((x) => Number.isInteger(x?.episodeNo) && typeof x.episodeTitle === 'string' && String(x.viewerLink).startsWith('/en/'))) throw cambiato('Webtoon')
      const titoli = e.map((x) => decodifica(x.episodeTitle)), n = numeraEpisodi(titoli, e.map((x) => x.episodeNo))
      return e.map((x, i) => ({ ref: `${ref}/${x.episodeNo}`, numero: n[i]!, titolo: titoli[i]!, uscitoIl: x.exposureDateMillis, indirizzo: SITO + x.viewerLink }))
    },
    async pagine() { throw soloAMano('Webtoon') },
  }
}
export function catturaWebtoon(): Cattura {
  return {
    inizio: SITO + '/en/', domini: ['www.webtoons.com', '*.pstatic.net'], nellaPagina: true, riconosci,
    leggi(h, indirizzo) {
      const ref = riconosci(indirizzo), n = /[?&]episode_no=(\d+)/.exec(indirizzo)?.[1]
      if (!ref) return { tipo: 'altro' }
      if (!n || !/\/viewer\?/.test(indirizzo)) { const serie = serieDa(h, ref); return serie ? { tipo: 'serie', serie, capitoli: [] } : { tipo: 'altro' } }
      const a = primo(h, /(<a\s[^>]*class="subj"[^>]*>)/), lista = a && attributo(a, 'href'), nome = a && attributo(a, 'title'), titolo = testo(primo(h, /<h1 class="subj_episode"[^>]*>(.*?)<\/h1>/s) ?? '')
      const u = [...h.matchAll(/<img[^>]*class="_images"[^>]*>/g)].map((m) => attributo(m[0], 'data-url'))
      if (!nome || !lista || riconosci(lista) !== ref || !u.length || !u.every((x) => x)) return { tipo: 'altro', motivo: 'Le immagini del capitolo non ci sono ancora. Ricarica la pagina e riprova.' }
      return { tipo: 'capitolo', serie: { sito: 'webtoon', ref, titolo: nome, titoliAlt: [], indirizzo: lista }, capitolo: { ref: `${ref}/${n}`, numero: numeraEpisodi([titolo], [Number(n)])[0]!, ...(titolo && { titolo }), indirizzo }, pagine: u.map((x) => ({ url: x!.replace(/\?type=\w+$/, '') })) } // senza `type` è l'originale
    },
  }
}
