import { ErroreSorgente } from '../comune/errore.ts'
import { numeroPulito } from '../comune/numero.ts'
import type { InfoSerie } from '../comune/tipi.ts'
import type { Limiti, Rete } from '../motore/rete.ts'

// Attrezzi comuni alle fonti che leggono pagine HTML.
const NOMI: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' }
export const decodifica = (s: string) => s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (t, h, d, n) => { const c = h ? Number.parseInt(h, 16) : d ? Number(d) : -1; return c >= 0 ? c <= 0x10ffff ? String.fromCodePoint(c) : t : NOMI[n as string] ?? t })
/** Testo leggibile di un pezzo di HTML. */
export const testo = (html: string) => decodifica(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
export const attributo = (tag: string, nome: string): string | undefined => { const v = new RegExp(`\\s${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag); return v ? decodifica(v[1] ?? v[2] ?? '').trim() : undefined }
export const primo = (html: string, re: RegExp) => re.exec(html)?.[1]
/** Indirizzo completo, sempre https e con gli spazi codificati. */
export function assoluto(u: string, base: string): string { try { const x = new URL(u.trim(), base); if (x.protocol === 'http:') x.protocol = 'https:'; return x.href } catch { throw cambiato(new URL(base).hostname) } }
/** I siti WordPress mettono la misura nel nome dell'immagine ridotta: senza, è l'originale. */
export const senzaMisura = (u: string) => u.replace(/-\d+x\d+(?=\.\w+$)/, '')

const MS: Record<string, number> = { min: 60_000, hour: 3600_000, day: 86_400_000, week: 7 * 86_400_000, month: 30 * 86_400_000, year: 365 * 86_400_000 }
/** "December 6, 2026", "2026.12.04" oppure "3 hours ago". */
export function leggiData(t: string, ora: number): number | undefined {
  const fa = /(\d+)\s*(min|hour|day|week|month|year)\w*\s+ago/i.exec(t)
  if (fa) return ora - Number(fa[1]) * MS[fa[2]!.toLowerCase()]!
  const g = /(\d{4})[.\/-](\d{1,2})[.\/-](\d{1,2})/.exec(t), d = g ? Date.UTC(+g[1]!, +g[2]! - 1, +g[3]!) : /\d{4}/.test(t) ? Date.parse(t.trim() + ' UTC') : NaN
  return Number.isNaN(d) ? undefined : d
}
/** Dal nome mostrato dal sito al numero del capitolo; ciò che segue è il titolo. */
export function leggiNumero(t: string): { numero: string; titolo?: string } {
  const s = testo(t), m = /(?:chapter|chap|ch|episode|ep)s?[\s.:#-]*(\d+(?:\.\d+)?)/i.exec(s) ?? /.*?(\d+(?:\.\d+)?)(?!.*\d)/.exec(s)
  if (!m) return { numero: s }
  const dopo = s.slice(m.index + m[0].length).replace(/^[\s:–—-]+/, '').trim()
  return { numero: numeroPulito(m[1]!), ...(dopo && { titolo: dopo }) }
}

/** Il valore JSON che comincia in `da`, anche se dopo c'è altro. */
export function jsonDa(s: string, da: number): unknown {
  let livello = 0, dentro = false
  for (let i = da; i < s.length; i++) {
    const c = s[i]
    if (dentro) { if (c === '\\') i++; else if (c === '"') dentro = false; continue }
    if (c === '"') dentro = true
    else if (c === '{' || c === '[') livello++
    else if ((c === '}' || c === ']') && --livello === 0) { try { return JSON.parse(s.slice(da, i + 1)) } catch { return undefined } }
  }
  return undefined
}

const STATI: [RegExp, NonNullable<InfoSerie['pubblicazione']>][] = [[/hiatus|hold|pause/i, 'pausa'], [/cancel|drop|discontinu|abandon/i, 'interrotta'], [/complet|finish|ended/i, 'completa'], [/ongoing|releasing|publishing|^every|^up/i, 'corso']]
const TIPI: Record<string, string> = { manga: 'Manga', manhwa: 'Manhwa', manwha: 'Manhwa', manhua: 'Manhua', webtoon: 'Webtoon', ko: 'Manhwa', ja: 'Manga', zh: 'Manhua', 'zh-hk': 'Manhua' }
/** Testo su più righe, senza HTML né segni di formattazione. */
function disteso(h: string): string {
  const t = decodifica(h.replace(/\s*<br\s*\/?>\s*/gi, '\n').replace(/<\/(?:p|div|li)>\s*/gi, '\n\n').replace(/<[^>]*>/g, '')), corpo = t.split(/^\s*(?:-{3,}|_{3,}|\*{3,})\s*$/m) // sotto la riga MangaDex mette i collegamenti
  return (corpo.find((x) => x.trim()) ?? '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(\*{1,3}|_{2,3})(?=\S)(.+?)\1/g, '$2').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 5000)
}
/** Le informazioni come le scrive un sito, ripulite. Vuoto se non dice nulla. */
export function informa(x: { stato?: string | null | undefined; sinossi?: string | null | undefined; tag?: (string | null | undefined)[]; tipo?: string | null | undefined; anno?: number | string | null | undefined; autori?: (string | null | undefined)[] }): { info?: InfoSerie } {
  const elenco = (v: (string | null | undefined)[] = [], buono: (s: string) => boolean) => v.map((s) => testo(s ?? '')).filter((s) => /\p{L}/u.test(s) && s.length <= 80 && buono(s)).filter((s, i, t) => t.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === i).slice(0, 60)
  const pubblicazione = STATI.find(([re]) => re.test(testo(x.stato ?? '')))?.[1], sinossi = disteso(x.sinossi ?? ''), tag = elenco(x.tag, (s) => !(s.toLowerCase() in TIPI)), autori = elenco(x.autori, (s) => !/^(?:updating|unknown|n\/?a|none)$/i.test(s)), tipo = TIPI[testo(x.tipo ?? '').toLowerCase()], anno = Number(x.anno)
  const info: InfoSerie = { ...(pubblicazione && { pubblicazione }), ...(sinossi && { sinossi }), ...(tag.length && { tag }), ...(tipo && { tipo }), ...(anno >= 1900 && anno <= 2100 && { anno }), ...(autori.length && { autori }) }
  return Object.keys(info).length ? { info } : {}
}

export const cambiato = (nome: string) => new ErroreSorgente('formato', `La pagina di ${nome} non ha il formato previsto`)
export const aPagamento = () => new ErroreSorgente('formato', 'Questo capitolo è a pagamento: KomaHwa scarica solo quelli gratuiti')
/** Il sito nasconde o cifra le immagini: non si aggira. */
export const protette = (nome: string) => new ErroreSorgente('formato', `${nome} pubblica questo capitolo con immagini protette: KomaHwa non può scaricarlo`)
export const inTesto = () => new ErroreSorgente('formato', 'È un romanzo in testo: KomaHwa archivia solo capitoli a immagini')
export const esige = (nome: string, ref: string, forma: RegExp) => { if (!forma.test(ref)) throw new ErroreSorgente('formato', `Riferimento di ${nome} non valido`) }
/** Legge una pagina come testo. */
export const lettore = (rete: Rete, sito: string, domini: string[]) => async (url: string, o: Partial<Limiti> = {}) => new TextDecoder().decode((await rete.chiedi(sito, url, { domini, ...o })).corpo)
