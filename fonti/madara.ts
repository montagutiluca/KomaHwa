import type { CapitoloTrovato, PaginaRemota, SerieTrovata } from '../comune/tipi.ts'
import type { Rete } from '../motore/rete.ts'
import { assoluto, attributo, cambiato, esige, informa, inTesto, leggiData, leggiNumero, lettore, primo, protette, senzaMisura, testo } from './html.ts'
import type { Cattura, Sorgente } from './tipi.ts'

const SLUG = /^[\w%-][\w%.-]*$/, CAPITOLO = /^[\w%-][\w%.-]*(?:\/[\w%-][\w%.-]*)+$/
const alternativi = (h: string) => { const t = testo(primo(h, /Alternative\s*<\/h5>\s*<\/div>\s*<div class="summary-content">(.*?)<\/div>/s) ?? ''); return [...new Set(t.split(/\s+[;|/]\s+|\s*[;|]\s*|,\s+/).map((x) => x.trim()).filter(Boolean))] }
const collegamenti = (h: string | undefined) => [...(h ?? '').matchAll(/<a\b[^>]*>(.*?)<\/a>/gs)].map((m) => m[1])
/** Le righe "nome, valore" della scheda. */
const riga = (h: string, nome: string) => testo(primo(h, new RegExp(`<h5>\\s*${nome}\\s*</h5>\\s*</div>\\s*<div class="summary-content">(.*?)</div>`, 's')) ?? '')
const informazioni = (h: string) => { const di = (c: string) => collegamenti(primo(h, new RegExp(`<div class="${c}-content">(.*?)</div>`, 's'))); return informa({ stato: riga(h, 'Status'), sinossi: primo(h, /<div class="(?:description-summary|summary__content)[^"]*">(.*?)<\/div>/s), tag: di('genres'), tipo: riga(h, 'Type'), anno: riga(h, 'Release'), autori: [...di('author'), ...di('artist')] }) }
const immagine = (tag: string | undefined) => tag && (attributo(tag, 'data-src') || attributo(tag, 'src'))

type Dove = { sito: string; base: string; percorso: string }

/** Come si leggono le pagine del tema Madara, da qualunque parte arrivino. */
function lettura({ sito, base, percorso }: Dove, ora: () => number) {
  const nome = new URL(base).hostname, radice = `${base}/${percorso}/`
  const dopo = (u: string) => u.startsWith(radice) ? u.slice(radice.length).split(/[?#]/)[0]!.replace(/\/$/, '') : null
  return {
    nome, radice, domini: [nome, '*.' + nome], dopo,
    serie(h: string, ref: string): SerieTrovata | null {
      const titolo = testo(primo(h, /<div class="post-title">.*?<h1[^>]*>(.*?)<\/h1>/s) ?? ''), i = immagine(primo(h, /<div class="summary_image">.*?(<img[^>]*>)/s))
      return titolo ? { sito, ref, titolo, titoliAlt: alternativi(h).filter((x) => x !== titolo), ...(i && { copertina: senzaMisura(assoluto(i, base)) }), indirizzo: `${radice}${ref}/`, ...informazioni(h) } : null
    },
    capitoli: (h: string) => h.split(/<li class="wp-manga-chapter/).slice(1).flatMap((x): CapitoloTrovato[] => {
      const li = x.split('</li>')[0]!, a = [...li.matchAll(/<a\s[^>]*?href="([^"]+)"[^>]*>(.*?)<\/a>/gs)].find((m) => m[1]!.startsWith(radice) && testo(m[2]!)), dove = a && dopo(a[1]!)
      if (!a || !dove || !CAPITOLO.test(dove)) return []
      const il = leggiData(testo(primo(li, /class="chapter-release-date">(.*?)<\/span>/s) ?? '') || (attributo(primo(li, /class="chapter-release-date">\s*(<a[^>]*>)/s) ?? '', 'title') ?? ''), ora())
      return [{ ref: dove, ...leggiNumero(a[2]!), ...(il !== undefined && { uscitoIl: il }), indirizzo: `${radice}${dove}/`, accesso: li.includes('required-login') ? 'registrazione' : /^[^>]*\b(?:premium|coin)/.test(li) ? 'pagamento' : 'libero' }]
    }),
    pagine(h: string): PaginaRemota[] {
      const pronte = primo(h, /chapter_preloaded_images\s*=\s*(\[.*?\])/s)
      let p: string[] = []
      if (pronte) try { p = JSON.parse(pronte) as string[] } catch { throw cambiato(nome) }
      else p = [...h.matchAll(/<img[^>]*\bwp-manga-chapter-img\b[^>]*>/g)].map((m) => immagine(m[0]) ?? '')
      // Qualche sito mette le immagini nel riquadro dei video. Si prende tutto fino alla barra in fondo: meglio un errore che un capitolo incompleto.
      if (!p.length) p = [...(primo(h, /id="chapter-video-frame"[^>]*>(.*?)id="manga-reading-nav-foot"/s) ?? '').matchAll(/<img\b[^>]*>/g)].map((m) => immagine(m[0]) ?? '')
      if (!p.length) throw /chapter-protector|chapter_data\s*=/.test(h) ? protette(nome) : /reading-content.*?class="text-(?:left|right|center)/s.test(h) ? inTesto() : cambiato(nome)
      if (!p.every((x) => typeof x === 'string' && x)) throw cambiato(nome)
      return p.map((x) => ({ url: assoluto(x, base) }))
    },
  }
}

/** Siti WordPress con il tema Madara. `ajax`: l'elenco dei capitoli non è nella pagina della serie. */
export function creaMadara(rete: Rete, ora: () => number, { ajax, ...d }: Dove & { ajax: boolean }): Sorgente {
  const { sito, base } = d, { nome, radice, domini, dopo, ...l } = lettura(d, ora), leggi = lettore(rete, sito, domini)
  const slugDi = (u: string) => dopo(u)?.split('/')[0] || null

  return {
    sito, domini,
    riconosci: (u) => { const s = slugDi(u.trim().replace(/^https:\/\/www\./, 'https://')); return s && SLUG.test(s) ? s : null },
    async cerca(t) {
      const h = await leggi(`${base}/?s=${encodeURIComponent(t.trim())}&post_type=wp-manga`)
      return h.split('<div class="row c-tabs-item__content').slice(1).flatMap((x) => {
        const a = /<h3[^>]*>\s*(?:<span.*?<\/span>\s*)*<a href="([^"]+)"[^>]*>(.*?)<\/a>/s.exec(x), ref = a && slugDi(a[1]!), i = immagine(primo(x, /(<img[^>]*>)/))
        return ref && SLUG.test(ref) ? [{ sito, ref, titolo: testo(a[2]!), titoliAlt: alternativi(x), ...(i && { copertina: senzaMisura(assoluto(i, base)), miniatura: assoluto(i, base) }), indirizzo: `${radice}${ref}/` }] : []
      })
    },
    async serie(ref) { esige(nome, ref, SLUG); const s = l.serie(await leggi(`${radice}${ref}/`), ref); if (!s) throw cambiato(nome); return s },
    async capitoli(ref) {
      esige(nome, ref, SLUG)
      const c = l.capitoli(await leggi(`${radice}${ref}/${ajax ? 'ajax/chapters/' : ''}`, ajax ? { metodo: 'POST' } : {}))
      if (!c.length) throw cambiato(nome)
      return c
    },
    async pagine(ref) { esige(nome, ref, CAPITOLO); return l.pagine(await leggi(`${radice}${ref}/`)) },
  }
}

/** Lo stesso tema, letto solo nella finestra aperta dalla persona. */
export function catturaMadara(ora: () => number, d: Dove): Cattura {
  const { radice, domini, dopo, ...l } = lettura(d, ora)
  return {
    inizio: radice, domini,
    riconosci: (u) => { const s = dopo(u.trim().replace(/^https:\/\/www\./, 'https://'))?.split('/')[0]; return s && SLUG.test(s) ? s : null },
    leggi(h, indirizzo) {
      const dove = dopo(indirizzo.replace(/^https:\/\/www\./, 'https://')), ref = dove?.split('/')[0]
      if (!dove || !ref || !SLUG.test(ref)) return { tipo: 'altro' }
      if (dove === ref) { const serie = l.serie(h, ref), capitoli = l.capitoli(h); return serie && capitoli.length ? { tipo: 'serie', serie, capitoli } : { tipo: 'altro' } }
      if (!CAPITOLO.test(dove) || !h.includes('reading-content')) return { tipo: 'altro' }
      try {
        const pagine = l.pagine(h), voci = [...(primo(h, /<ol class="breadcrumb">(.*?)<\/ol>/s) ?? '').matchAll(/<a href="([^"]+)"[^>]*>(.*?)<\/a>/gs)], titolo = testo(voci.find((v) => dopo(v[1]!) === ref)?.[2] ?? '')
        if (!titolo) return { tipo: 'altro' }
        const ultima = primo(h, /<li class="active">(.*?)<\/li>/s) ?? dove.slice(ref.length + 1)
        return { tipo: 'capitolo', serie: { sito: d.sito, ref, titolo, titoliAlt: [], indirizzo: `${radice}${ref}/` }, capitolo: { ref: dove, ...leggiNumero(ultima), indirizzo: `${radice}${dove}/` }, pagine }
      } catch (e) { return { tipo: 'altro', motivo: e instanceof Error ? e.message : String(e) } }
    },
  }
}
