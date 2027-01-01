import { PassThrough } from 'node:stream'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ServerResponse } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import statici from '@fastify/static'
import fastify, { type FastifyInstance } from 'fastify'
import { erroreSorgente, ErroreUtente } from '../comune/errore.ts'
import { unisciInfo } from '../comune/info.ts'
import { numeroPulito } from '../comune/numero.ts'
import { LINGUE, type CapitoloTrovato, type InfoSerie, type Lingua, type Posizione, type Punto, type SerieTrovata, type Sito } from '../comune/tipi.ts'
import { ErroreAccesso, TESTATA, type Accesso } from './accesso.ts'
import { conPausa, fallito, type ErroreSito } from './aggiornamento.ts'
import { transazione } from './db.ts'
import { ErroreArchivio, type Archivio } from './archivio.ts'
import type { ProveVisive } from './campioni.ts'
import { LETTI, PRECEDENZA, type Coda } from './coda.ts'
import type { Copie } from './copie.ts'
import type { Consegna, Vista } from './consegna.ts'
import type { Automatica as AutoCompressione, Compressione, Originali } from './comprimi.ts'
import type { Copertine } from './copertine.ts'
import type { Fonti } from './fonti.ts'
import type { Doppie } from './copie-doppie.ts'
import type { Scarti } from './scarti.ts'
import { AUTOMATICHE, type Automatica } from '../comune/scelta-fonte.ts'
import type { Importazione, Voce } from './importa.ts'
import { misura } from './immagini.ts'
import type { Lettura } from './lettura.ts'
import { cercaPassi, type Passo } from './ricerca.ts'
import { chiaveTitolo, nomiDiversi, titoliDi, type Libreria, type ModoScarica, type StatoLettura } from './libreria.ts'
import type { Qualita } from './qualita.ts'
import type { Tagli } from './tagli.ts'
import { arrivo, statistiche } from './statistiche.ts'
import type { Uscite } from './uscite.ts'

export type Parti = {
  db: DatabaseSync; archivio: Archivio; coda: Coda; libreria: Libreria; fonti: Fonti; qualita: Qualita; campioni: ProveVisive; tagli: Tagli; compressione: Compressione; lettura: Lettura; doppie: Doppie; scarti: Scarti; copertine: Copertine; consegna: Consegna; importazione: Importazione
  aggiorna(serie: number): Promise<{ nuovi: number[]; errori: ErroreSito[] }>; /** nome, sinossi e tag dalle sorgenti, se mancano o sono vecchi */ informazioni(serie: number): Promise<boolean>; uscite: Uscite
  ora(): number; versione: string; cartellaArchivio: string
  /** Nomi con cui l'app può essere aperta, oltre a questo computer. */
  nomi: string[]
  copie: Copie
  riavvia?: () => void
  /** quando è partito il motore: chi aspetta un riavvio lo vede cambiare */
  avvio: number
  /** Se c'è, ogni richiesta deve portarlo in `x-komahwa-gettone`: altri programmi del PC restano fuori. */
  gettone?: string
  /** Password e chiavi; senza, si entra liberamente da questo computer. */
  accesso?: Accesso
  proxy?: string
  /** accettato solo in https attraverso `proxy` */
  nomeHttps?: string
  /** Interfaccia già costruita; se manca si servono solo le API. */
  web?: string
}
export type Evento = 'coda' | 'serie' | 'fonti' | 'novita' | 'compressione'
export type Api = { app: FastifyInstance; avvisa(e: Evento): void }

const LOCALI = ['localhost', '127.0.0.1', '[::1]'], MINUTO = 60_000
const TIPI: [string, (b: Buffer) => boolean][] = [
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8], ['image/png', (b) => b.toString('latin1', 1, 4) === 'PNG'], ['image/gif', (b) => b.toString('latin1', 0, 3) === 'GIF'],
  ['image/webp', (b) => b.toString('latin1', 8, 12) === 'WEBP'], ['image/avif', (b) => b.toString('latin1', 4, 8) === 'ftyp'],
]
const tipoDi = (b: Buffer) => TIPI.find(([, f]) => f(b))?.[0] ?? null

// Schemi: ciò che non è previsto viene rifiutato, non ignorato.
const id = { type: 'integer', minimum: 1 }, testo = { type: 'string', minLength: 1, maxLength: 500 }, sito = { type: 'string', pattern: '^[a-z][a-z0-9]{1,19}$' }
const lingue = { type: 'array', items: { enum: LINGUE }, minItems: 1, maxItems: 2, uniqueItems: true }, ids = { type: 'array', items: id, minItems: 1, maxItems: 20_000 }, scarica = { enum: ['tutto', 'nuovi', 'avvisa'] }
const stato = { enum: ['lettura', 'daLeggere', 'pausa', 'completata', 'abbandonata'] }, voto = { type: 'number', minimum: 1, maximum: 10, multipleOf: 0.5 }, etichette = { type: 'array', items: { type: 'string', minLength: 1, maxLength: 40 }, maxItems: 30, uniqueItems: true }
const oggetto = (properties: object, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required })
const conId = { params: oggetto({ id }) }, punto = { pagina: { type: 'integer', minimum: 0 }, frazione: { type: 'number', minimum: 0, maximum: 1 } }
const PREDEFINITE = { scarica: 'nuovi' as ModoScarica }

export function creaApp(p: Parti): Api {
  const { db, archivio, coda, libreria, fonti, qualita, campioni, lettura } = p
  const app = fastify({ ...(p.proxy && { trustProxy: p.proxy }), bodyLimit: 2 * 1024 ** 2, ajv: { customOptions: { removeAdditional: false, coerceTypes: true, allErrors: false } } })
  const ammessi = new Set([...LOCALI, ...p.nomi.map((n) => n.toLowerCase())]), nome = (h: string) => h.toLowerCase().replace(/:\d+$/, '')

  const impronta256 = (s: string) => createHash('sha256').update(s).digest(), gettone = p.gettone ? impronta256(p.gettone) : null

  // ---- Protezioni: contro DNS rebinding e richieste partite da altri siti
  app.addHook('onRequest', async (r, a) => {
    const host = r.headers.host ?? '', da = r.headers.origin
    a.header('x-robots-tag', 'noindex, nofollow')
    // Il nome pubblico senza https vorrebbe dire password in chiaro su internet: per esempio con la porta sbagliata aperta sul router.
    if (!ammessi.has(nome(host)) && !(p.nomeHttps && nome(host) === p.nomeHttps && r.protocol === 'https')) return a.code(403).send({ errore: 'Indirizzo non ammesso' })
    if (gettone && !timingSafeEqual(gettone, impronta256(String(r.headers['x-komahwa-gettone'] ?? '')))) return a.code(401).send({ errore: 'Accesso riservato all’app KomaHwa' })
    // L'estensione arriva da un'origine sua. Un sito qualunque non può mandare questa testata senza permesso.
    if (p.accesso && r.headers[TESTATA] !== undefined) return p.accesso.conChiave(r) ? undefined : a.code(401).send({ errore: 'La chiave non è valida o è stata revocata' })
    if (r.headers['sec-fetch-site'] === 'cross-site' && r.url.startsWith('/api/')) return a.code(403).send({ errore: 'Richiesta da un altro sito' })
    if (da !== undefined && (!URL.canParse(da) || new URL(da).host !== host.toLowerCase())) return a.code(403).send({ errore: 'Richiesta da un altro sito' })
    a.header('x-content-type-options', 'nosniff').header('referrer-policy', 'no-referrer')
      .header('content-security-policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
  })
  if (p.accesso) p.accesso.proteggi(app); else app.get('/api/accesso', async () => ({ attivo: false, impostata: false, dentro: true }))
  app.setErrorHandler((e: Error & { statusCode?: number; validation?: unknown }, _, a) => {
    const s = erroreSorgente(e)
    if (e instanceof ErroreUtente) return a.code(400).send({ errore: e.message })
    if (e instanceof ErroreAccesso) return a.code(e.statusCode).send({ errore: e.message })
    if (e instanceof ErroreArchivio) return a.code(503).send({ errore: e.message })
    if (s) return a.code(502).send({ errore: s.message })
    if (e.statusCode === 409) return a.code(409).send({ errore: e.message })
    if (e.statusCode === 404) return a.code(404).send({ errore: 'Non è più nella libreria' })
    if (e.validation || (e.statusCode && e.statusCode < 500)) return a.code(e.statusCode ?? 400).send({ errore: 'Richiesta non valida' })
    console.error(e); return a.code(500).send({ errore: 'Errore interno. I dettagli sono nel registro dell’app.' })
  })
  const manca = (cosa: string) => Object.assign(new Error(cosa), { statusCode: 404 })
  const serieO404 = (n: number) => { const s = db.prepare('SELECT * FROM serie WHERE id = ?').get(n); if (!s) throw manca('serie'); return s }

  // ---- Eventi: dicono solo cosa è cambiato, l'interfaccia rilegge
  const ascolto = new Set<ServerResponse>(), attesi = new Set<Evento>()
  let invio: NodeJS.Timeout | undefined
  const avvisa = (e: Evento) => {
    attesi.add(e)
    invio ??= setTimeout(() => { invio = undefined; for (const r of ascolto) for (const x of attesi) r.write(`data: ${x}\n\n`); attesi.clear() }, 300)
  }
  app.get('/api/eventi', (r, a) => {
    a.hijack()
    a.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); a.raw.write(': pronto\n\n')
    ascolto.add(a.raw); r.raw.on('close', () => ascolto.delete(a.raw))
  })
  const battito = setInterval(() => { for (const r of ascolto) r.write(': \n\n') }, 25_000)
  app.addHook('preClose', async () => { clearInterval(battito); clearTimeout(invio); for (const r of ascolto) r.end() })

  // ---- Aggiunta
  const lette = new Map<string, { il: number; serie: SerieTrovata; capitoli: CapitoloTrovato[] }>()
  async function leggi(x: { sito: Sito; ref: string }) {
    const k = `${x.sito}/${x.ref}`, v = lette.get(k), s = fonti.sorgenti.get(x.sito)
    if (!s) throw new ErroreUtente('Questa sorgente non è disponibile in automatico')
    for (const [a, b] of lette) if (p.ora() - b.il > 10 * MINUTO) lette.delete(a)
    if (v && lette.has(k)) return v
    const r = await conPausa(coda, x.sito, async () => ({ il: p.ora(), serie: await s.serie(x.ref), capitoli: await s.capitoli(x.ref) }))
    if (fallito(r)) throw new ErroreUtente(r.messaggio)
    lette.set(k, r); return r
  }
  const copertine = new Map<string, string>() // solo indirizzi arrivati dalle fonti, mai dal browser
  function conPresenza(trovate: SerieTrovata[]) {
    for (const t of trovate) { const u = t.miniatura ?? t.copertina; if (u) { copertine.delete(`${t.sito}/${t.ref}`); copertine.set(`${t.sito}/${t.ref}`, u) } }
    while (copertine.size > 1000) copertine.delete(copertine.keys().next().value!)
    const titoli = titoliDi(db)
    return trovate.map((t) => {
      const mia = db.prepare('SELECT serie FROM collegamento WHERE sito = ? AND ref = ?').get(t.sito, t.ref)?.serie as number | undefined
      const simile = libreria.simile(t, titoli)
      return { ...t, ...(mia !== undefined ? { serie: mia } : simile && { simile }) }
    })
  }
  // Una riga per ogni novità: chi cerca vede i risultati di un sito appena risponde.
  app.get<{ Querystring: { q: string } }>('/api/cerca', { schema: { querystring: oggetto({ q: testo }) } }, async (r, a) => {
    const fuori = new PassThrough(), pause = coda.stato().pause.filter((x) => fonti.sorgenti.has(x.sito)), scrivi = (p: Passo) => { if (!fuori.destroyed) fuori.write(JSON.stringify(p.trovate ? { ...p, trovate: conPresenza(p.trovate) } : p) + '\n') }
    for (const x of pause) scrivi({ sito: x.sito, stato: 'errore', messaggio: x.motivo })
    void cercaPassi(r.query.q, [...fonti.sorgenti.keys()].filter((k) => !pause.some((x) => x.sito === k)), (k, n) => conPausa(coda, k, () => fonti.sorgenti.get(k)!.cerca(n)), scrivi, { fermo: () => fuori.destroyed }).then(() => fuori.end(), (e) => fuori.destroy(e))
    return a.type('application/x-ndjson').header('cache-control', 'no-store').header('x-accel-buffering', 'no').send(fuori)
  })
  app.get<{ Querystring: { sito: Sito; ref: string } }>('/api/copertina', { schema: { querystring: oggetto({ sito, ref: testo }) } }, async (r, a) => {
    const u = copertine.get(`${r.query.sito}/${r.query.ref}`), b = u ? await p.copertine.miniatura(u) : null, tipo = b && tipoDi(Buffer.from(b))
    if (!tipo) throw manca('copertina')
    return a.type(tipo).header('cache-control', 'private, max-age=86400').send(Buffer.from(b))
  })
  app.post<{ Body: { indirizzo: string } }>('/api/riconosci', { schema: { body: oggetto({ indirizzo: { ...testo, maxLength: 2000 } }) } }, async (r) => {
    for (const [k, s] of fonti.sorgenti) { const ref = s.riconosci(r.body.indirizzo); if (ref !== null) return conPresenza([(await leggi({ sito: k, ref })).serie])[0] }
    throw new ErroreUtente('Questo indirizzo non appartiene a nessuna sorgente automatica. Incolla quello della pagina della serie.')
  })
  const corpoSerie = { sito, ref: testo }, sorgenti = { type: 'array', items: oggetto(corpoSerie), minItems: 1, maxItems: 10 }
  type Conta = Partial<Record<Lingua, { totale: number; liberi: number; aPagamento: number; registrazione: number }>>
  /** Più gruppi o più siti, un capitolo solo: vale il più accessibile. */
  function conta(capitoli: CapitoloTrovato[]): Conta {
    const per: Conta = {}, migliori = new Map<string, CapitoloTrovato>(), peso = (c: CapitoloTrovato) => ['libero', 'registrazione', 'pagamento'].indexOf(c.accesso ?? 'libero')
    for (const c of capitoli) { const k = `${c.lingua ?? 'en'}/${numeroPulito(c.numero)}`, m = migliori.get(k); if (!m || peso(c) < peso(m)) migliori.set(k, c) }
    for (const c of migliori.values()) { const l = per[c.lingua ?? 'en'] ??= { totale: 0, liberi: 0, aPagamento: 0, registrazione: 0 }; l.totale++; l[({ libero: 'liberi', pagamento: 'aPagamento', registrazione: 'registrazione' } as const)[c.accesso ?? 'libero']]++ }
    return per
  }
  type Rif = { sito: Sito; ref: string }
  app.post<{ Body: { sorgenti: Rif[] } }>('/api/anteprima', { schema: { body: oggetto({ sorgenti }) } }, async (r) => {
    const lette = await Promise.all(r.body.sorgenti.map(leggi))
    return { sorgenti: lette.map((x) => ({ serie: conPresenza([x.serie])[0], lingue: conta(x.capitoli) })), lingue: conta(lette.flatMap((x) => x.capitoli)) }
  })

  // ---- Serie
  app.get('/api/serie', async () => libreria.elenco({ ordine: 'titolo' }))
  // La prima sorgente dà titolo e copertina. Prima si leggono tutte: se una non risponde non si salva nulla.
  app.post<{ Body: { sorgenti: Rif[]; scarica: ModoScarica; lingue: Lingua[] } }>('/api/serie', { schema: { body: oggetto({ sorgenti, scarica, lingue }) } }, async (r) => {
    if (new Set(r.body.sorgenti.map((x) => x.sito)).size < r.body.sorgenti.length) throw new ErroreUtente('Per ogni sito si può scegliere una sola voce')
    const lette = await Promise.all(r.body.sorgenti.map(leggi))
    const n = transazione(db, () => { const id = libreria.aggiungi(lette[0]!.serie, r.body.scarica, r.body.lingue); for (const x of lette.slice(1)) libreria.collega(id, x.serie); for (const x of lette) libreria.completa(id, x.serie); return id })
    libreria.aggiorna(n, lette.map((x) => ({ sito: x.serie.sito, capitoli: x.capitoli }))); avvisa('serie')
    if (lette.length > 1) confrontaInSottofondo(n)
    return { id: n }
  })
  app.get<{ Params: { id: number } }>('/api/serie/:id', { schema: conId }, async (r) => {
    const s = serieO404(r.params.id), n = r.params.id, info = new Map(fonti.elenco().map((f) => [f.id, f])), pause = new Map(coda.stato().pause.map((x) => [x.sito, x.motivo]))
    const copie = Map.groupBy(db.prepare(`SELECT k.id, k.capitolo, k.sito, k.gruppo, k.lingua, k.accesso, k.stato, k.indirizzo, k.ritagliata = 1 OR EXISTS (SELECT 1 FROM taglio t JOIN pagina p ON p.id = t.pagina WHERE p.copia = k.id) ritagliata, q.errore FROM copia k JOIN capitolo c ON c.id = k.capitolo LEFT JOIN coda q ON q.copia = k.id WHERE c.serie = ? ORDER BY k.id`).all(n), (k) => k.capitolo)
    // La prima volta che si apre, le informazioni che mancano arrivano da sole.
    p.informazioni(n).then((x) => { if (x) avvisa('serie') }).catch((e) => console.error('Informazioni della serie:', e))
    const dette = db.prepare('SELECT sito, titolo, info FROM collegamento WHERE serie = ? ORDER BY ordine').all(n), nomi = nomiDiversi(String(s.titolo), dette.flatMap((l) => l.titolo === null ? [] : [String(l.titolo)]))
    const unite = unisciInfo(dette.filter((l) => l.info !== null).map((l) => ({ nome: info.get(String(l.sito))?.nome ?? String(l.sito), info: JSON.parse(String(l.info)) as InfoSerie })))
    return {
      ...s, fissabile: libreria.fissabile(n), info: unite, nomi, titoliAlt: JSON.parse(String(s.titoliAlt)), etichette: JSON.parse(String(s.etichette)), lingue: JSON.parse(String(s.lingue)),
      byte: db.prepare('SELECT coalesce(sum(p.byte), 0) n FROM pagina p JOIN copia k ON k.id = p.copia JOIN capitolo c ON c.id = k.capitolo WHERE c.serie = ?').get(n)!.n,
      collegamenti: db.prepare('SELECT sito, indirizzo, aggiornatoIl FROM collegamento WHERE serie = ? ORDER BY ordine').all(n).map((l) => { const f = info.get(String(l.sito)); return { ...l, nome: f?.nome ?? l.sito, modo: f?.modo ?? 'tolta', ...(pause.has(String(l.sito)) && { pausa: pause.get(String(l.sito)) }) } }),
      piattaforme: libreria.piattaforme(n), qualita: qualita.esiti(n), riprendi: lettura.riprendi(n),
      capitoli: db.prepare('SELECT id, numero, titolo, uscitoIl, lettoIl, scartatoIl FROM capitolo WHERE serie = ? ORDER BY ordine DESC, id DESC').all(n).map(({ scartatoIl, ...c }) => ({ ...c, scartato: scartatoIl !== null, copie: (copie.get(c.id!) ?? []).map(({ capitolo: _, ...k }) => ({ ...k, ritagliata: k.ritagliata === 1 })) })),
    }
  })
  app.patch<{ Params: { id: number }; Body: { stato?: StatoLettura; voto?: number | null; note?: string | null; etichette?: string[]; scarica?: ModoScarica } }>('/api/serie/:id', {
    schema: { ...conId, body: { ...oggetto({ stato, voto: { anyOf: [voto, { type: 'null' }] }, note: { type: ['string', 'null'], maxLength: 5000 }, etichette, scarica }, []), minProperties: 1 } },
  }, async (r) => {
    serieO404(r.params.id)
    for (const [k, v] of Object.entries(r.body)) db.prepare(`UPDATE serie SET ${k} = ? WHERE id = ?`).run(Array.isArray(v) ? JSON.stringify(v) : v, r.params.id) // k viene dallo schema
    avvisa('serie'); return { ok: true }
  })
  app.get<{ Params: { id: number } }>('/api/serie/:id/nomi', { schema: conId }, async (r) => {
    const s = serieO404(r.params.id), usati = db.prepare('SELECT sito, titolo FROM collegamento WHERE serie = ? AND titolo IS NOT NULL ORDER BY ordine').all(r.params.id)
    return [...new Set([String(s.titolo), ...usati.map((l) => String(l.titolo)), ...JSON.parse(String(s.titoliAlt)) as string[]])].map((nome) => ({ nome, siti: usati.filter((l) => l.titolo === nome).map((l) => l.sito) }))
  })
  app.put<{ Params: { id: number }; Body: { titolo: string } }>('/api/serie/:id/titolo', { schema: { ...conId, body: oggetto({ titolo: { type: 'string', minLength: 1, maxLength: 1000 } }) } }, async (r) => { serieO404(r.params.id); libreria.scegliTitolo(r.params.id, r.body.titolo); avvisa('serie'); return { ok: true } })
  app.delete<{ Params: { id: number }; Querystring: { file: 'tieni' | 'cestina' } }>('/api/serie/:id', { schema: { ...conId, querystring: oggetto({ file: { enum: ['tieni', 'cestina'] } }) } }, async (r) => {
    const s = serieO404(r.params.id)
    if (r.query.file === 'cestina' && s.cartella) await archivio.cestina(String(s.cartella)) // prima i file: se l'archivio manca non si perde nulla
    db.prepare('DELETE FROM serie WHERE id = ?').run(r.params.id); await p.copertine.togli(r.params.id)
    avvisa('serie'); return { ok: true }
  })
  app.get<{ Params: { id: number } }>('/api/serie/:id/copertina', { schema: conId }, async (r, a) => {
    const b = await p.copertine.leggi(r.params.id), tipo = b && tipoDi(Buffer.from(b))
    if (!tipo) throw manca('copertina')
    return a.type(tipo).header('cache-control', 'private, max-age=86400').send(Buffer.from(b))
  })

  // ---- Scelta della copertina: gli indirizzi restano qui, dal browser arriva solo il sito
  const legami = (n: number) => db.prepare('SELECT sito, ref, copertina FROM collegamento WHERE serie = ? ORDER BY ordine').all(n) as { sito: Sito; ref: string; copertina: string | null }[]
  const legame = (n: number, sito: Sito) => { const l = legami(n).find((x) => x.sito === sito); if (!l) throw manca('fonte'); return l }
  const misure = (b: Uint8Array | null) => { const m = b && misura(b); return m && { larghezza: m.larghezza, altezza: m.altezza } }
  const primaDi = new Map<number, string | null>()
  app.get<{ Params: { id: number } }>('/api/serie/:id/copertine', { schema: conId }, async (r) => {
    const n = r.params.id, u = serieO404(n).copertina as string | null, attuale = u ? await p.copertine.salvata(n, u) : null, viste = await Promise.all(legami(n).map(async (l) => ({ l, b: l.copertina ? await p.copertine.salvata(n, l.copertina) : null })))
    // Un sito può spostare la stessa immagine: se nessun indirizzo coincide si guarda il contenuto.
    const usata = u === null ? undefined : viste.find((x) => x.l.copertina === u) ?? viste.find((x) => x.b && attuale && Buffer.compare(x.b, attuale) === 0)
    return { attuale: misure(attuale), fonti: viste.map((x) => ({ sito: x.l.sito, inUso: x === usata, automatica: fonti.sorgenti.has(x.l.sito), misure: misure(x.b) })) }
  })
  app.post<{ Params: { id: number }; Body: { sito: Sito; ricarica: boolean } }>('/api/serie/:id/copertine/leggi', { schema: { ...conId, body: oggetto({ sito, ricarica: { type: 'boolean' } }) } }, async (r) => {
    const n = r.params.id, k = r.body.sito; serieO404(n); let l = legame(n, k)
    const gia = l.copertina && !r.body.ricarica ? await p.copertine.salvata(n, l.copertina) : null; if (gia) return misure(gia)
    const s = fonti.sorgenti.get(k), ferma = coda.stato().pause.find((x) => x.sito === k)
    if (!s) throw new ErroreUtente('Questo sito si apre solo a mano: KomaHwa non può scaricarne la copertina')
    if (ferma) throw new ErroreUtente(ferma.motivo)
    const b = await conPausa(coda, k, async () => {
      if (!l.copertina || r.body.ricarica) { const t = await s.serie(l.ref); if (db.prepare('SELECT 1 FROM serie WHERE id = ?').get(n)) libreria.completa(n, t); l = legame(n, k) }
      return l.copertina ? p.copertine.riprendi(n, l.copertina) : null
    })
    if (b === null) throw new ErroreUtente('Questa fonte non ha una copertina')
    if (fallito(b)) throw new ErroreUtente(b.messaggio)
    return misure(b)
  })
  app.get<{ Params: { id: number; sito: Sito } }>('/api/serie/:id/copertine/:sito', { schema: { params: oggetto({ id, sito }) } }, async (r, a) => {
    const u = legame(r.params.id, r.params.sito).copertina, b = u ? await p.copertine.salvata(r.params.id, u) : null, tipo = b && tipoDi(Buffer.from(b))
    if (!tipo) throw manca('copertina')
    return a.type(tipo).header('cache-control', 'private, max-age=86400').send(Buffer.from(b))
  })
  /** `null` rimette quella di prima. */
  app.put<{ Params: { id: number }; Body: { sito: Sito | null } }>('/api/serie/:id/copertina', { schema: { ...conId, body: oggetto({ sito: { anyOf: [sito, { type: 'null' }] } }) } }, async (r) => {
    const n = r.params.id, ora = serieO404(n).copertina as string | null
    if (r.body.sito === null && !primaDi.has(n)) throw new ErroreUtente('Non c’è una copertina precedente da rimettere')
    const u = r.body.sito === null ? primaDi.get(n)! : legame(n, r.body.sito).copertina
    if (r.body.sito !== null && (!u || !await p.copertine.salvata(n, u))) throw new ErroreUtente('La copertina di questa fonte non è ancora stata scaricata')
    db.prepare('UPDATE serie SET copertina = ? WHERE id = ?').run(u, n); primaDi.set(n, ora); avvisa('serie'); return { ok: true }
  })

  app.get<{ Params: { id: number } }>('/api/serie/:id/doppie', { schema: conId }, async (r) => { serieO404(r.params.id); return p.doppie.elenco(r.params.id) })
  app.post<{ Params: { id: number }; Body: { tieni: number[] } }>('/api/serie/:id/doppie', { schema: { ...conId, body: oggetto({ tieni: ids }) } }, async (r) => { serieO404(r.params.id); const x = await p.doppie.tieni(r.params.id, r.body.tieni); if (x.tolte) avvisa('serie'); return x })

  // ---- Importazione da Kenmei: prima si guarda, poi si salva
  const voce = oggetto({ titolo: testo, stato, voto, letto: { type: 'string', pattern: '^\\d{1,6}(\\.\\d{1,4})?$' }, lettoIl: { type: 'integer', minimum: 0 }, note: { type: 'string', maxLength: 4000 }, etichette, sito: { type: 'string', maxLength: 100 }, indirizzo: { type: 'string', pattern: '^https?://', maxLength: 500 }, aParte: { type: 'boolean' }, altre: { type: 'array', items: { type: 'string', pattern: '^https://', maxLength: 500 }, maxItems: 30, uniqueItems: true } }, ['titolo', 'stato', 'etichette'])
  const dopo = { enum: ['nuovi', 'avvisa'] }, riga = { type: 'integer', minimum: 1 }
  app.get('/api/importa/lavoro', async () => ({ lavoro: p.importazione.lavoro() }))
  app.post<{ Body: { nome: string; testo: string } }>('/api/importa/lavoro', { bodyLimit: 8 * 1024 ** 2, schema: { body: oggetto({ nome: testo, testo: { type: 'string' } }) } }, async (r) => ({ lavoro: p.importazione.apri(r.body.nome, r.body.testo) }))
  app.patch<{ Body: { scarica?: 'nuovi' | 'avvisa'; scelte?: { riga: number; dati: object }[] } }>('/api/importa/lavoro', { bodyLimit: 8 * 1024 ** 2, schema: { body: oggetto({ scarica: dopo, scelte: { type: 'array', maxItems: 10_000, items: oggetto({ riga, dati: { type: 'object' } }) } }, []) } }, async (r) => { p.importazione.annota(r.body); return {} })
  app.delete('/api/importa/lavoro', async () => { p.importazione.chiudiLavoro(); return {} })
  app.post<{ Body: { voci: Voce[]; scarica: 'nuovi' | 'avvisa'; righe?: number[] } }>('/api/importa', { bodyLimit: 8 * 1024 ** 2, schema: { body: oggetto({ voci: { type: 'array', items: voce, minItems: 1, maxItems: 10_000 }, scarica: dopo, righe: { type: 'array', maxItems: 10_000, items: riga } }, ['voci', 'scarica']) } }, async (r) => p.importazione.importa(r.body.voci, r.body.scarica, r.body.righe))
  app.post('/api/importa/riprendi', async () => { p.importazione.riprendi(); return {} })
  app.get<{ Querystring: { da: number } }>('/api/importa/cerca', { schema: { querystring: oggetto({ da: { type: 'integer', minimum: 0 } }) } }, async (r) => { const s = p.importazione.ricerca(r.query.da); for (const t of s.trovate) conPresenza([...t.esatte, ...t.simili]); return s })
  app.delete('/api/importa/cerca', async () => { p.importazione.fermaRicerca(); return {} })
  app.get('/api/importa', async () => p.importazione.stato())

  // ---- Sorgenti, lingue e qualità di una serie
  const riscegli = (serie: number) => coda.riscegli(serie, libreria.scelta(serie))
  const confronta = (serie: number, l: Lingua) => qualita.confronta(serie, l).then((e) => { riscegli(serie); return e }).finally(() => avvisa('serie'))
  /** Può durare un minuto. Se non ci sono capitoli in comune resta l'ordine dei collegamenti. */
  function confrontaInSottofondo(serie: number) {
    for (const l of JSON.parse(String(serieO404(serie).lingue)) as Lingua[]) confronta(serie, l).catch((e) => { if (!(e instanceof ErroreUtente)) console.error('Confronto della qualità:', e) })
  }
  app.post<{ Params: { id: number }; Body: { sito: Sito; ref: string } }>('/api/serie/:id/collegamenti', { schema: { ...conId, body: oggetto(corpoSerie) } }, async (r) => {
    serieO404(r.params.id); const { serie, capitoli } = await leggi(r.body)
    libreria.collega(r.params.id, serie); libreria.completa(r.params.id, serie); libreria.aggiornaCapitoli(r.params.id, r.body.sito, capitoli); avvisa('serie')
    confrontaInSottofondo(r.params.id)
    return { ok: true }
  })
  app.delete<{ Params: { id: number; sito: Sito } }>('/api/serie/:id/collegamenti/:sito', { schema: { params: oggetto({ id, sito }) } }, async (r) => { serieO404(r.params.id); const ref = libreria.scollega(r.params.id, r.params.sito); riscegli(r.params.id); avvisa('serie'); avvisa('coda'); return { ref } })
  app.put<{ Params: { id: number }; Body: { sito: Sito | null; automatica?: Automatica } }>('/api/serie/:id/sorgente', { schema: { ...conId, body: oggetto({ sito: { anyOf: [sito, { type: 'null' }] }, automatica: { enum: AUTOMATICHE } }, ['sito']) } }, async (r) => { serieO404(r.params.id); libreria.scegliSorgente(r.params.id, r.body.sito, r.body.automatica); const spostati = riscegli(r.params.id); avvisa('serie'); return { spostati } })
  app.put<{ Params: { id: number }; Body: { fissata: boolean; dal?: number } }>('/api/serie/:id/pin', { schema: { ...conId, body: oggetto({ fissata: { type: 'boolean' }, dal: { type: 'integer', minimum: 1 } }, ['fissata']) } }, async (r) => { serieO404(r.params.id); libreria.fissa(r.params.id, r.body.fissata, r.body.dal); avvisa('serie'); return { ok: true } })
  app.put<{ Params: { id: number }; Body: { lingue: Lingua[] } }>('/api/serie/:id/lingue', { schema: { ...conId, body: oggetto({ lingue }) } }, async (r) => { serieO404(r.params.id); libreria.scegliLingue(r.params.id, r.body.lingue); avvisa('serie'); return { ok: true } })
  app.post<{ Params: { id: number } }>('/api/serie/:id/aggiorna', { schema: conId }, async (r) => { serieO404(r.params.id); const x = await p.aggiorna(r.params.id); avvisa('serie'); return { nuovi: x.nuovi.length, errori: x.errori } })
  app.post<{ Params: { id: number }; Body: { lingua: Lingua } }>('/api/serie/:id/qualita', { schema: { ...conId, body: oggetto({ lingua: { enum: LINGUE } }) } }, async (r) => { serieO404(r.params.id); return confronta(r.params.id, r.body.lingua) })

  app.post<{ Params: { id: number }; Body: { lingua: Lingua } }>('/api/serie/:id/campioni', { schema: { ...conId, body: oggetto({ lingua: { enum: LINGUE } }) } }, async (r) => { serieO404(r.params.id); return campioni.prepara(r.params.id, r.body.lingua).finally(() => avvisa('serie')) })
  const codice = { type: 'string', pattern: '^[0-9a-f]{24}$' }
  app.get<{ Params: { codice: string; n: number } }>('/api/campioni/:codice/:n', { schema: { params: oggetto({ codice, n: { type: 'integer', minimum: 0 } }) } }, async (r, a) => {
    const f = campioni.file(r.params.codice, r.params.n), b = f && await readFile(f).catch(() => null), tipo = b && tipoDi(b)
    if (!tipo) throw manca('campione')
    return a.type(tipo).header('cache-control', 'no-store').send(b)
  })
  app.delete<{ Params: { codice: string } }>('/api/campioni/:codice', { schema: { params: oggetto({ codice }) } }, async (r) => { await campioni.chiudi(r.params.codice); return { ok: true } })

  // ---- Più serie insieme
  /** Fra una serie e l'altra si lascia rispondere l'app: con tutta la libreria ci vogliono secondi. */
  async function mancanti(serie: number[]) { const r: ReturnType<typeof libreria.mancanti>[] = []; for (const s of serie) { r.push(libreria.mancanti(s)); await new Promise((ok) => setImmediate(ok)) } return r }
  /** In coda a gruppi, per lo stesso motivo. */
  async function accoda(copie: number[]) { for (let i = 0; i < copie.length; i += 1000) { coda.aggiungiMolte(copie.slice(i, i + 1000)); await new Promise((ok) => setImmediate(ok)) } }
  const capitoliDi = (l: { capitolo: number }[]) => new Set(l.map((x) => x.capitolo)).size
  app.get('/api/serie/mancanti', async () => libreria.quantiMancano())
  app.post<{ Body: { serie: number[] } }>('/api/serie/mancanti', { schema: { body: oggetto({ serie: ids }) } }, async (r) => {
    const m = await mancanti(r.body.serie); return { tutti: capitoliDi(m.flat()), daLeggere: capitoliDi(m.flat().filter((x) => x.daLeggere)), serie: m.filter((x) => x.length).length }
  })
  app.post<{ Body: { serie: number[]; quali: 'tutti' | 'daLeggere' } }>('/api/serie/scarica', { schema: { body: oggetto({ serie: ids, quali: { enum: ['tutti', 'daLeggere'] } }) } }, async (r) => {
    const l = (await mancanti(r.body.serie)).flat().filter((x) => r.body.quali === 'tutti' || x.daLeggere); await accoda(l.map((x) => x.copia)); avvisa('serie'); return { aggiunti: capitoliDi(l) }
  })

  // ---- Capitoli e lettura
  app.get<{ Params: { id: number } }>('/api/serie/:id/lettore', { schema: conId }, async (r) => {
    const s = serieO404(r.params.id), lingue = String(s.lingue)
    return {
      titolo: s.titolo, riprendi: lettura.riprendi(r.params.id),
      capitoli: db.prepare(`SELECT c.id, c.numero, c.titolo, c.lettoIl IS NOT NULL letto, p.pagina, p.frazione, p.copia dove,
          (SELECT max(k.stato IN ('in coda', 'in corso')) FROM copia k WHERE k.capitolo = c.id) attesa, EXISTS (SELECT 1 FROM copia k WHERE k.capitolo = c.id AND k.accesso = 'libero' AND k.stato = 'disponibile' AND instr(?1, k.lingua)) scaricabile
        FROM capitolo c LEFT JOIN posizione p ON p.capitolo = c.id WHERE c.serie = ?2 AND c.scartatoIl IS NULL AND EXISTS (SELECT 1 FROM copia k WHERE k.capitolo = c.id AND (instr(?1, k.lingua) OR k.stato = 'archiviata')) ORDER BY c.ordine, c.id`).all(lingue, r.params.id).map((c) => {
        const copia = lettura.copiaDi(Number(c.id)) ?? null
        return { id: c.id, numero: c.numero, titolo: c.titolo, copia, letto: c.letto === 1, attesa: c.attesa === 1, scaricabile: c.scaricabile === 1, ...(copia !== null && c.dove === copia && { punto: { pagina: c.pagina, frazione: c.frazione } }) }
      }),
    }
  })
  app.post<{ Body: { capitoli: number[]; letto: boolean } }>('/api/capitoli/letti', { schema: { body: oggetto({ capitoli: ids, letto: { type: 'boolean' } }) } }, async (r) => { const cambiati = lettura.segna(r.body.capitoli, r.body.letto); avvisa('serie'); return { cambiati } })
  app.post<{ Body: { capitoli: number[]; file: 'tieni' | 'cestina' } }>('/api/capitoli/scarta', { schema: { body: oggetto({ capitoli: ids, file: { enum: ['tieni', 'cestina'] } }) } }, async (r) => { const x = await p.scarti.scarta(r.body.capitoli, r.body.file === 'cestina'); avvisa('serie'); return x })
  app.post<{ Body: { capitoli: number[] } }>('/api/capitoli/ripristina', { schema: { body: oggetto({ capitoli: ids }) } }, async (r) => { const cambiati = p.scarti.ripristina(r.body.capitoli); avvisa('serie'); return { cambiati } })
  app.post<{ Body: { capitoli: number[] } }>('/api/capitoli/scarica', { schema: { body: oggetto({ capitoli: ids }) } }, async (r) => {
    let aggiunti = 0, saltati = 0
    const ordine = db.prepare('SELECT serie, ordine FROM capitolo WHERE id = ?'), posto = new Map(r.body.capitoli.map((c) => [c, ordine.get(c)]))
    for (const c of r.body.capitoli.toSorted((a, b) => Number(posto.get(a)?.serie ?? 0) - Number(posto.get(b)?.serie ?? 0) || Number(posto.get(a)?.ordine ?? 0) - Number(posto.get(b)?.ordine ?? 0))) {
      const l = db.prepare('SELECT s.lingue FROM capitolo c JOIN serie s ON s.id = c.serie WHERE c.id = ?').get(c)?.lingue
      const k = (l ? JSON.parse(String(l)) as Lingua[] : []).flatMap((x) => (db.prepare("SELECT id FROM copia WHERE capitolo = ? AND lingua = ? AND stato = 'errore' AND accesso = 'libero'").get(c, x)?.id as number | undefined) ?? libreria.sceglieCopia(c, x) ?? [])
      for (const x of k) coda.aggiungi(x)
      k.length ? aggiunti++ : saltati++
    }
    return { aggiunti, saltati }
  })
  app.get<{ Params: { id: number } }>('/api/copie/:id/pagine', { schema: conId }, async (r) => {
    if (!db.prepare("SELECT 1 FROM copia WHERE id = ? AND stato = 'archiviata'").get(r.params.id)) throw manca('copia')
    const t = db.prepare('SELECT t.id, t.pagina, t.da, t.a FROM taglio t JOIN pagina p ON p.id = t.pagina WHERE p.copia = ? ORDER BY t.da').all(r.params.id)
    return db.prepare(`SELECT p.id, p.larghezza, p.altezza, p.impronta, EXISTS (SELECT 1 FROM immagine_nascosta n JOIN capitolo c ON c.serie = n.serie JOIN copia k ON k.capitolo = c.id WHERE k.id = p.copia AND n.impronta = p.impronta) nascosta
      FROM pagina p WHERE p.copia = ? ORDER BY p.ordine`).all(r.params.id).map((p) => ({ ...p, nascosta: p.nascosta === 1, tagli: t.filter((x) => x.pagina === p.id).map(({ id, da, a }) => ({ id, da, a })) }))
  })
  app.get<{ Params: { id: number } }>('/api/pagine/:id/file', { schema: conId }, async (r, a) => {
    const g = db.prepare('SELECT k.cartella, p.file, p.impronta FROM pagina p JOIN copia k ON k.id = p.copia WHERE p.id = ?').get(r.params.id)
    if (!g) throw manca('pagina')
    const file = await archivio.file(`${g.cartella}/${g.file}`), segno = `"${g.impronta}"`
    a.header('etag', segno).header('cache-control', 'private, no-cache')
    if (r.headers['if-none-match'] === segno) return a.code(304).send()
    const f = await open(file).catch(() => { throw manca('file') }), b = Buffer.alloc(16), n = await f.stat().then((x) => x.size)
    await f.read(b, 0, 16, 0).finally(() => f.close())
    const tipo = tipoDi(b)
    if (!tipo) throw manca('file')
    return a.type(tipo).header('content-length', n).send(createReadStream(file))
  })
  // POST per sendBeacon, che alla chiusura della pagina non sa fare altro
  app.route<{ Body: Posizione & { visto?: Punto } }>({ method: ['PUT', 'POST'], url: '/api/posizione', schema: { body: oggetto({ capitolo: id, copia: id, ...punto, quando: { type: 'integer', minimum: 0 }, visto: oggetto(punto) }, ['capitolo', 'copia', 'pagina', 'frazione', 'quando']) }, handler: async (r) => { const x = lettura.salva(r.body); if (x.letto || x.iniziata) avvisa('serie'); return x } })
  app.get<{ Params: { id: number } }>('/api/serie/:id/riprendi', { schema: conId }, async (r) => { serieO404(r.params.id); return lettura.riprendi(r.params.id) ?? {} })

  // ---- Ritaglio
  const { tagli } = p, impronta = { type: 'string', pattern: '^[0-9a-f]{64}$' }, conImpronta = { ...conId, headers: { type: 'object', properties: { 'x-komahwa-impronta': impronta }, required: ['x-komahwa-impronta'] } }, segnoDi = (r: { headers: object }) => (r.headers as Record<string, string>)['x-komahwa-impronta']!
  app.post<{ Body: { tagli: { pagina: number; da: number; a: number }[] } }>('/api/tagli', { schema: { body: oggetto({ tagli: { type: 'array', minItems: 1, maxItems: 500, items: oggetto({ pagina: id, da: { type: 'integer', minimum: 0 }, a: { type: 'integer', minimum: 1 } }, ['pagina', 'da', 'a']) } }, ['tagli']) } }, async (r) => ({ ids: await tagli.aggiungi(r.body.tagli) }))
  app.delete<{ Params: { id: number } }>('/api/tagli/:id', { schema: conId }, async (r) => { await tagli.togli(r.params.id); return { ok: true } })
  app.post<{ Params: { id: number }; Body: { impronta: string } }>('/api/serie/:id/immagini-nascoste', { schema: { ...conId, body: oggetto({ impronta }, ['impronta']) } }, async (r) => { serieO404(r.params.id); await tagli.nascondi(r.params.id, r.body.impronta, true); return { ok: true } })
  app.delete<{ Params: { id: number; impronta: string } }>('/api/serie/:id/immagini-nascoste/:impronta', { schema: { params: oggetto({ id, impronta }, ['id', 'impronta']) } }, async (r) => { serieO404(r.params.id); await tagli.nascondi(r.params.id, r.params.impronta, false); return { ok: true } })
  app.put<{ Params: { id: number } }>('/api/pagine/:id/file', { schema: conImpronta, bodyLimit: 60 * 1024 ** 2 }, async (r) => {
    const parti = String(r.headers['x-komahwa-tolti'] ?? '')
    if (!Buffer.isBuffer(r.body) || !/^\d{1,6}-\d{1,6}(,\d{1,6}-\d{1,6}){0,199}$/.test(parti)) throw new ErroreUtente('Le parti da eliminare non sono valide')
    await tagli.riscrivi(r.params.id, segnoDi(r), r.body, parti.split(',').map((x) => { const [da, a] = x.split('-').map(Number); return { da: da!, a: a! } })); return { ok: true }
  })
  app.delete<{ Params: { id: number } }>('/api/pagine/:id', { schema: conImpronta }, async (r) => { await tagli.elimina(r.params.id, segnoDi(r)); return { ok: true } })

  // ---- Compressione: le pagine le converte il browser di un computer
  const { compressione } = p, originali = { enum: ['cestino', 'elimina'] }
  app.get('/api/compressione', async () => compressione.stato())
  app.get('/api/compressione/spazio', async () => compressione.spazio())
  app.post<{ Body: { serie: number[]; originali: Originali } }>('/api/compressione', { schema: { body: oggetto({ serie: ids, originali }) } }, async (r) => ({ pagine: compressione.aggiungi(r.body.serie, r.body.originali) }))
  app.patch<{ Body: { pausa?: boolean; auto?: AutoCompressione } }>('/api/compressione', { schema: { body: oggetto({ pausa: { type: 'boolean' }, auto: { enum: ['cestino', 'elimina', 'no'] } }, []) } }, async (r) => { if (r.body.pausa !== undefined) compressione.sospendi(r.body.pausa); if (r.body.auto) compressione.automatica(r.body.auto); return { ok: true } })
  app.delete('/api/compressione', async () => { compressione.ferma(); return { ok: true } })
  app.post<{ Body: { chi: string; posti: number; soloScelte: boolean } }>('/api/compressione/lavoro', { schema: { body: oggetto({ chi: { type: 'string', minLength: 1, maxLength: 60 }, posti: { type: 'integer', minimum: 1, maximum: 32 }, soloScelte: { type: 'boolean' } }) } }, async (r) => await archivio.pronto() ? compressione.prendi(r.body.chi, r.body.posti, r.body.soloScelte) : { pagine: [], svelto: false, tra: MINUTO })
  app.put<{ Params: { id: number } }>('/api/pagine/:id/avif', { schema: conImpronta, bodyLimit: 60 * 1024 ** 2 }, async (r) => {
    const lunghe = String(r.headers['x-komahwa-parti'] ?? '')
    if (!Buffer.isBuffer(r.body) || !/^\d{1,9}(,\d{1,9}){0,25}$/.test(lunghe)) throw new ErroreUtente('Le parti della pagina non sono valide')
    const parti: Uint8Array[] = []; let da = 0
    for (const n of lunghe.split(',').map(Number)) { parti.push(r.body.subarray(da, da + n)); da += n }
    if (da !== r.body.length) throw new ErroreUtente('Le parti della pagina non sono valide')
    await compressione.consegna(r.params.id, segnoDi(r), parti); return { ok: true }
  })
  app.post<{ Params: { id: number } }>('/api/pagine/:id/lasciata', { schema: conImpronta }, async (r) => { compressione.lascia(r.params.id, segnoDi(r)); return { ok: true } })

  // ---- Download
  app.get('/api/coda', async () => {
    const su = await archivio.pronto(), avanti = coda.avanzamento()
    return {
      ...coda.stato(), archivio: su, libero: su ? await archivio.spazioLibero() : null, usato: db.prepare('SELECT coalesce(sum(byte), 0) n FROM pagina').get()!.n,
      righe: db.prepare(`WITH ${LETTI} SELECT k.id copia, c.id capitolo, c.serie, s.titolo, c.numero, k.sito, k.lingua, k.stato, q.errore, q.prossimo, ${PRECEDENZA} precedenza, EXISTS (SELECT 1 FROM copia x WHERE x.capitolo = c.id AND x.stato = 'archiviata') salvato FROM coda q JOIN copia k ON k.id = q.copia JOIN capitolo c ON c.id = k.capitolo JOIN serie s ON s.id = c.serie LEFT JOIN letti ON letti.serie = c.serie
        ORDER BY k.stato = 'in corso' DESC, precedenza, q.aggiuntaIl, c.serie, c.ordine`).all().map((x) => ({ ...x, salvato: x.salvato === 1, ...(avanti.has(Number(x.copia)) && { avanzamento: avanti.get(Number(x.copia)) }) })),
    }
  })
  // Il menu è in ogni pagina e si aggiorna a ogni pagina scaricata: con decine di migliaia di capitoli l'elenco intero pesa megabyte.
  app.get('/api/coda/conto', async () => ({ ...db.prepare("SELECT count(*) attivi, count(*) FILTER (WHERE k.stato = 'errore') errori FROM coda q JOIN copia k ON k.id = q.copia").get(), archivio: await archivio.pronto() }))
  app.put<{ Body: { sospesa: boolean } }>('/api/coda', { schema: { body: oggetto({ sospesa: { type: 'boolean' } }) } }, async (r) => { coda.sospendi(r.body.sospesa); return { ok: true } })
  app.post<{ Params: { id: number } }>('/api/coda/:id/riprova', { schema: conId }, async (r) => { coda.riprova(r.params.id); return { ok: true } })
  app.delete<{ Params: { id: number } }>('/api/coda/:id', { schema: conId }, async (r) => { coda.togli(r.params.id); return { ok: true } })

  // ---- Fonti
  const statoFonti = () => ({ ...fonti.stato(), fonti: fonti.elenco().map((f) => ({ ...f, ...coda.stato().pause.filter((x) => x.sito === f.id).map((x) => ({ pausa: x.motivo }))[0] })) })
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 5 * 1024 ** 2 }, (_, b, f) => f(null, b))
  app.get('/api/fonti', async () => statoFonti())
  app.post('/api/fonti', { bodyLimit: 5 * 1024 ** 2 }, async (r) => { if (!Buffer.isBuffer(r.body)) throw new ErroreUtente('Il file non è un pacchetto di fonti'); const x = await fonti.installa(r.body); lette.clear(); avvisa('fonti'); return x })
  app.post('/api/fonti/precedente', async () => { await fonti.precedente(); lette.clear(); avvisa('fonti'); return statoFonti() })
  app.post<{ Params: { sito: Sito } }>('/api/fonti/:sito/riprendi', { schema: { params: oggetto({ sito }) } }, async (r) => { coda.riprendi(r.params.sito); avvisa('fonti'); return { ok: true } })

  // ---- Capitoli salvati a mano: arrivano dalla finestra dell'app
  const { consegna } = p, vista = { bodyLimit: 8 * 1024 ** 2, schema: { body: oggetto({ sito, indirizzo: { ...testo, maxLength: 2000 }, html: { type: 'string', maxLength: 8 * 1024 ** 2 } }) } }, byte = (b: unknown) => { if (!Buffer.isBuffer(b)) throw new ErroreUtente('Manca l’immagine'); return b }
  app.get('/api/consegna/stato', async () => ({ versione: p.versione, fonti: fonti.elenco().filter((f) => f.modo === 'mano' && f.domini).map((f) => ({ id: f.id, nome: f.nome, domini: f.domini, ...(f.nellaPagina && { nellaPagina: true }) })) }))
  app.post<{ Body: Vista }>('/api/consegna/guarda', vista, async (r) => { const x = await consegna.guarda(r.body); if (x.tipo === 'serie' && x.serie !== undefined) { avvisa('serie'); if (x.nuovi) avvisa('novita') } return x })
  app.post<{ Body: Vista }>('/api/consegna/serie', vista, async (r) => { const x = await consegna.serie(r.body); avvisa('serie'); return x })
  app.post<{ Body: Vista }>('/api/consegna', vista, async (r) => consegna.apri(r.body))
  app.put<{ Params: { codice: string; n: number } }>('/api/consegna/:codice/:n', { bodyLimit: 50 * 1024 ** 2, schema: { params: oggetto({ codice, n: { type: 'integer', minimum: 0 } }) } }, async (r) => { await consegna.scrivi(r.params.codice, r.params.n, byte(r.body)); return { ok: true } })
  app.post<{ Params: { codice: string } }>('/api/consegna/:codice/fine', { schema: { params: oggetto({ codice }) } }, async (r, a) => { const x = await consegna.fine(r.params.codice); if ('mancano' in x) return a.code(422).send({ errore: 'Mancano delle pagine', ...x }); avvisa('serie'); return x })
  app.put<{ Params: { id: number } }>('/api/consegna/copertina/:id', { bodyLimit: 10 * 1024 ** 2, schema: conId }, async (r) => { serieO404(r.params.id); await consegna.copertina(r.params.id, byte(r.body)); avvisa('serie'); return { ok: true } })

  // ---- Novità
  const { uscite } = p
  app.get('/api/arrivo', async () => arrivo(db, p.ora()))
  app.get('/api/statistiche', async () => statistiche(db, libreria, p.ora()))
  app.get('/api/novita', async () => ({ ...uscite.stato(), righe: uscite.novita() }))
  app.get('/api/novita/stato', async () => uscite.stato())
  app.post('/api/novita/controlla', async (_, a) => { void uscite.controlla().catch((e) => console.error('Controllo delle uscite:', e)); avvisa('novita'); return a.code(202).send(uscite.stato()) })
  app.post('/api/novita/viste', async () => { uscite.viste(); avvisa('novita'); return { ok: true } })

  // ---- Impostazioni
  const impostazioni = () => ({ ...PREDEFINITE, ...Object.fromEntries(db.prepare("SELECT chiave, valore FROM impostazione WHERE chiave LIKE 'app:%'").all().map((x) => [String(x.chiave).slice(4), JSON.parse(String(x.valore))])), versione: p.versione, archivio: p.cartellaArchivio, avvio: p.avvio })
  app.get('/api/impostazioni', async () => impostazioni())
  app.patch<{ Body: Partial<typeof PREDEFINITE> }>('/api/impostazioni', { schema: { body: oggetto({ scarica }, []) } }, async (r) => { for (const [k, v] of Object.entries(r.body)) db.prepare('INSERT OR REPLACE INTO impostazione VALUES (?, ?)').run('app:' + k, JSON.stringify(v)); return impostazioni() })

  // ---- Copie della libreria
  app.get('/api/copie-libreria', async () => p.copie.elenco())
  app.post<{ Body: { nome: string } }>('/api/copie-libreria/ripristina', { schema: { body: oggetto({ nome: testo }) } }, async (r) => {
    await p.copie.prepara(r.body.nome)
    if (p.riavvia) setTimeout(p.riavvia, 200) // prima parte la risposta
    return { ok: true }
  })

  // ---- Interfaccia
  if (p.web) app.register(statici, { root: p.web, wildcard: false, setHeaders: (r, f) => { r.header('cache-control', f.includes(join(p.web!, 'assets')) ? 'public, max-age=31536000, immutable' : 'no-cache') } })
  app.setNotFoundHandler((r, a) => p.web && r.method === 'GET' && !r.url.startsWith('/api/') && !/\.\w+(\?|$)/.test(r.url) ? a.sendFile('index.html') : a.code(404).send({ errore: 'Non trovato' }))
  return { app, avvisa }
}
