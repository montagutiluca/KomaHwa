import { ErroreSorgente } from '../comune/errore.ts'
import { ammesso } from '../comune/indirizzo.ts'
import type { Sito } from '../comune/tipi.ts'

export { ErroreSorgente }

export type Limiti = { domini: string[]; massimo?: number; /** millisecondi dalla richiesta prima, se il sito vuole più calma: mai meno di `PAUSA` */ pausa?: number; /** fila a parte e più svelta: solo per le copertine degli elenchi */ miniatura?: boolean; /** passa davanti a chi aspetta sullo stesso sito: per le copertine, che la persona sta guardando */ prima?: boolean; /** `POST` senza corpo, per gli elenchi che lo richiedono */ metodo?: 'GET' | 'POST' }
export type Risposta = { corpo: Uint8Array; tipo: string; daCache: boolean }
export interface Rete {
  chiedi(sito: Sito, url: string, o: Limiti): Promise<Risposta>
  /** Resoconti di servizio (MangaDex@Home): POST senza pausa, la risposta non serve. */
  invia(url: string, json: unknown, domini: string[]): Promise<void>
}

const PAUSA = 1000, MASSIMO = 50 * 1024 * 1024, PAUSA_MINIATURE = 250, SCADENZA = 60_000, SALTI = 5

export function creaRete(o: { fetch: typeof fetch; attendi(ms: number): Promise<void>; ora(): number; versione: string }): Rete {
  const file = new Map<Sito, { prima: boolean; via(): Promise<void> }[]>(), ultima = new Map<Sito, number>()
  const agente = { 'user-agent': `KomaHwa/${o.versione}` }

  async function unaRichiesta(sito: string, url: URL, pausa: number, method: string): Promise<Response> {
    const manca = (ultima.get(sito) ?? -Infinity) + pausa - o.ora()
    if (manca > 0) await o.attendi(manca)
    try {
      return await o.fetch(url, { method, redirect: 'manual', headers: agente, signal: AbortSignal.timeout(SCADENZA) })
    } catch (e) {
      throw new ErroreSorgente('rete', `${url.hostname} non risponde: ${(e as Error).message}`)
    } finally { ultima.set(sito, o.ora()) }
  }

  async function esegui(sito: string, url: string, l: Limiti): Promise<Risposta> {
    let u = indirizzo(url)
    for (let salto = 0; salto <= SALTI; salto++) {
      if (!ammesso(u, l.domini)) throw new ErroreSorgente('formato', `Indirizzo non previsto: ${u.hostname || u.protocol}`)
      const r = await unaRichiesta(sito, u, l.miniatura ? PAUSA_MINIATURE : Math.max(PAUSA, l.pausa ?? 0), l.metodo ?? 'GET')
      try {
        const verso = r.headers.get('location')
        if (r.status >= 300 && r.status < 400 && verso) { u = indirizzo(verso, u); await r.body?.cancel(); continue }
        controlla(r, u, o.ora())
        return { corpo: await leggi(r, l.massimo ?? MASSIMO), tipo: r.headers.get('content-type') ?? '', daCache: /^HIT/i.test(r.headers.get('x-cache') ?? '') }
      } catch (e) {
        await r.body?.cancel().catch(() => {})
        throw e instanceof ErroreSorgente ? e : new ErroreSorgente('rete', `Risposta interrotta da ${u.hostname}`)
      } finally { ultima.set(sito, o.ora()) }
    }
    throw new ErroreSorgente('formato', 'Troppi reindirizzamenti')
  }

  /** Una richiesta alla volta per sito. La fila esiste solo finché c'è qualcosa da fare. */
  async function scorri(sito: string) {
    const fila = file.get(sito)!
    for (let x; (x = fila.shift());) await x.via()
    file.delete(sito)
  }

  return {
    chiedi(di, url, l) {
      const sito = l.miniatura ? di + '/miniature' : di
      return new Promise((ok, no) => {
        const x = { prima: !!l.prima, via: () => esegui(sito, url, l).then(ok, no) }, fila = file.get(sito)
        if (!fila) { file.set(sito, [x]); void scorri(sito); return }
        const posto = x.prima ? fila.findIndex((y) => !y.prima) : -1
        fila.splice(posto < 0 ? fila.length : posto, 0, x)
      })
    },
    async invia(url, json, domini) {
      const u = indirizzo(url)
      if (!ammesso(u, domini)) throw new ErroreSorgente('formato', `Indirizzo non previsto: ${u.hostname}`)
      const r = await o.fetch(u, { method: 'POST', redirect: 'error', headers: { ...agente, 'content-type': 'application/json' }, body: JSON.stringify(json), signal: AbortSignal.timeout(10_000) })
      await r.body?.cancel()
    },
  }
}

function indirizzo(u: string, base?: URL): URL {
  try { return new URL(u, base) } catch { throw new ErroreSorgente('formato', 'Indirizzo non valido') }
}

function controlla(r: Response, u: URL, ora: number) {
  if (r.ok) return
  if (r.status === 403 || r.status === 401 || r.headers.get('cf-mitigated') === 'challenge') throw new ErroreSorgente('bloccata', `${u.hostname} non accetta richieste (${r.status})`)
  const dopo = r.headers.get('retry-after')
  if (r.status === 429 || (r.status === 503 && dopo)) throw new ErroreSorgente('limite', `${u.hostname} chiede di aspettare`, attesa(dopo, ora))
  throw new ErroreSorgente(r.status >= 500 ? 'rete' : 'formato', `${u.hostname} ha risposto ${r.status}`)
}

function attesa(v: string | null, ora: number): number {
  const s = Number(v)
  if (v && Number.isFinite(s)) return Math.max(0, s * 1000)
  const d = v ? Date.parse(v) : NaN
  return Number.isNaN(d) ? 60_000 : Math.max(0, d - ora)
}

async function leggi(r: Response, massimo: number): Promise<Uint8Array> {
  const pezzi: Uint8Array[] = []
  let n = 0
  if (r.body) for await (const p of r.body) {
    n += p.length
    if (n > massimo) throw new ErroreSorgente('formato', 'Risposta troppo grande')
    pezzi.push(p)
  }
  return new Uint8Array(Buffer.concat(pezzi))
}
