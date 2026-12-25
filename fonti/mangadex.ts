import { LINGUE, type CapitoloTrovato, type Lingua, type SerieTrovata } from '../comune/tipi.ts'
import { numeroPulito } from '../comune/numero.ts'
import { ErroreSorgente, erroreSorgente } from '../comune/errore.ts'
import type { Rete } from '../motore/rete.ts'
import { informa } from './html.ts'
import type { Sorgente } from './tipi.ts'

const API = 'https://api.mangadex.org', RESOCONTI = 'https://api.mangadex.network/report'
const MINUTO = 60_000, VALIDITA = 14 * MINUTO, MASSIMO_AL_MINUTO = 40, BLOCCO = 500, RESOCONTI_INSIEME = 5
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
type Testi = Record<string, string>
type Relazione = { type: string; attributes?: { name?: string; fileName?: string } }
type Manga = { id: string; attributes: { title: Testi; altTitles: Testi[]; description?: Testi; status?: string; year?: number | null; originalLanguage?: string; tags?: { attributes: { name: Testi } }[] }; relationships: Relazione[] }
type Capitolo = { id: string; attributes: { chapter: string | null; title: string | null; externalUrl: string | null; isUnavailable?: boolean; pages: number; translatedLanguage: string; readableAt: string }; relationships: Relazione[] }
type Nodo = { il: number; base: string; hash: string; file: string[] }

export function creaMangaDex(rete: Rete, o: { ora(): number; attendi(ms: number): Promise<void> }): Sorgente {
  const domini = ['api.mangadex.org', 'uploads.mangadex.org', '*.mangadex.network']
  const nodi = new Map<string, Nodo>(), chiamate: number[] = []
  let sospesi = 0

  async function api<T>(percorso: string, valido: (v: any) => boolean): Promise<T> {
    let v: unknown
    const { corpo } = await rete.chiedi('mangadex', API + percorso, { domini })
    try { v = JSON.parse(new TextDecoder().decode(corpo)) } catch { v = null }
    if (!v || !valido(v)) throw new ErroreSorgente('formato', 'La risposta di MangaDex non ha il formato previsto')
    return v as T
  }
  const controlla = (ref: string) => { if (!UUID.test(ref)) throw new ErroreSorgente('formato', 'Riferimento di MangaDex non valido') }

  function trovata(m: Manga): SerieTrovata {
    const alt = m.attributes.altTitles.flatMap((t) => Object.values(t)), primo = Object.values(m.attributes.title)[0]
    const titolo = m.attributes.title.en ?? m.attributes.altTitles.find((t) => t.en)?.en ?? primo ?? 'Senza titolo'
    const copertina = m.relationships.find((r) => r.type === 'cover_art')?.attributes?.fileName
    return {
      sito: 'mangadex', ref: m.id, titolo, titoliAlt: [...new Set([...Object.values(m.attributes.title), ...alt])].filter((t) => t !== titolo),
      ...(copertina && { copertina: `https://uploads.mangadex.org/covers/${m.id}/${copertina}.512.jpg`, miniatura: `https://uploads.mangadex.org/covers/${m.id}/${copertina}.256.jpg` }), indirizzo: `https://mangadex.org/title/${m.id}`,
    }
  }

  async function nodo(ref: string, nuovo = false): Promise<Nodo> {
    controlla(ref)
    const n = nodi.get(ref)
    if (n && !nuovo && o.ora() - n.il < VALIDITA) return n
    while (chiamate.length && o.ora() - chiamate[0]! >= MINUTO) chiamate.shift()
    if (chiamate.length >= MASSIMO_AL_MINUTO) { await o.attendi(chiamate[0]! + MINUTO - o.ora()); chiamate.shift() }
    chiamate.push(o.ora())
    const r = await api<{ baseUrl: string; chapter: { hash: string; data: string[] } }>('/at-home/server/' + ref, (v) => typeof v.baseUrl === 'string' && Array.isArray(v.chapter?.data))
    for (const [k, x] of nodi) if (o.ora() - x.il >= VALIDITA) nodi.delete(k)
    const x = { il: o.ora(), base: r.baseUrl, hash: r.chapter.hash, file: r.chapter.data }
    nodi.set(ref, x)
    return x
  }
  const url = (n: Nodo, i: number) => {
    if (n.file[i] === undefined) throw new ErroreSorgente('formato', `Manca la pagina ${i + 1}`)
    return `${n.base}/data/${n.hash}/${n.file[i]}`
  }

  async function immagine(u: string): Promise<Uint8Array> {
    const inizio = o.ora()
    // Non si aspetta: il servizio dei resoconti può non rispondere (successo il 24/12/2026).
    const resoconto = (success: boolean, bytes: number, cached: boolean) => {
      if (/(^|\.)mangadex\.org$/.test(new URL(u).hostname) || sospesi >= RESOCONTI_INSIEME) return
      sospesi++
      rete.invia(RESOCONTI, { url: u, success, bytes, duration: Math.round(o.ora() - inizio), cached }, ['api.mangadex.network']).catch(() => {}).finally(() => { sospesi-- })
    }
    try {
      const r = await rete.chiedi('mangadex', u, { domini })
      resoconto(true, r.corpo.length, r.daCache)
      return r.corpo
    } catch (e) { resoconto(false, 0, false); throw e }
  }

  return {
    sito: 'mangadex', domini,
    riconosci: (u) => { const id = /^https:\/\/(?:www\.)?mangadex\.org\/title\/([0-9a-f-]+)(?:[/?#]|$)/.exec(u.trim())?.[1]; return id && UUID.test(id) ? id : null },
    async cerca(testo) {
      const q = new URLSearchParams({ title: testo, limit: '10', 'includes[]': 'cover_art' })
      return (await api<{ data: Manga[] }>('/manga?' + q, (v) => Array.isArray(v.data))).data.map(trovata)
    },
    async serie(ref) {
      controlla(ref)
      const m = (await api<{ data: Manga }>(`/manga/${ref}?includes[]=cover_art&includes[]=author&includes[]=artist`, (v) => v.data?.attributes)).data, a = m.attributes
      return { ...trovata(m), ...informa({ stato: a.status, sinossi: a.description?.en ?? a.description?.it, tag: a.tags?.map((t) => t.attributes.name.en) ?? [], tipo: a.originalLanguage, anno: a.year, autori: m.relationships.filter((r) => r.type === 'author' || r.type === 'artist').map((r) => r.attributes?.name) }) }
    },
    async capitoli(ref) {
      controlla(ref)
      const tutti: CapitoloTrovato[] = []
      for (let offset = 0, totale = 1; offset < totale; offset += BLOCCO) {
        const q = new URLSearchParams({ 'includes[]': 'scanlation_group', 'order[chapter]': 'asc', limit: String(BLOCCO), offset: String(offset) })
        for (const l of ['en', 'it']) q.append('translatedLanguage[]', l)
        const r = await api<{ data: Capitolo[]; total: number }>(`/manga/${ref}/feed?${q}`, (v) => Array.isArray(v.data) && Number.isInteger(v.total))
        totale = r.total
        for (const { id, attributes: a, relationships } of r.data) {
          const lingua = a.translatedLanguage as Lingua
          if (a.externalUrl || a.isUnavailable || !a.pages || !LINGUE.includes(lingua)) continue
          const gruppo = relationships.filter((x) => x.type === 'scanlation_group').map((x) => x.attributes?.name).filter(Boolean).join(', ')
          tutti.push({ ref: id, lingua, numero: numeroPulito(a.chapter ?? '0'), ...(a.title && { titolo: a.title }), ...(gruppo && { gruppo }), uscitoIl: Date.parse(a.readableAt), indirizzo: `https://mangadex.org/chapter/${id}` })
        }
      }
      return tutti
    },
    async pagine(ref) { const n = await nodo(ref); return n.file.map((_, i) => ({ url: url(n, i) })) },
    // La documentazione chiede di domandare un altro nodo quando uno non risponde o l'indirizzo è scaduto (403).
    async scaricaPagina(ref, i) {
      const primo = url(await nodo(ref), i)
      try { return await immagine(primo) } catch (e) {
        const x = erroreSorgente(e)
        if (!x || x.motivo === 'limite') throw e
      }
      const n = await nodo(ref, true)
      try { return await immagine(url(n, i)) } catch (e) {
        const x = erroreSorgente(e)
        throw x?.motivo === 'bloccata' ? new ErroreSorgente('rete', x.message) : e
      }
    },
  }
}
