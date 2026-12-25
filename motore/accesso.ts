import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

// Password, sessioni e chiavi per quando KomaHwa si apre da altri dispositivi.
// Stanno in un file a parte, così le copie del database non le contengono. Di gettoni e chiavi si conserva solo l'impronta.
type Sessione = { impronta: string; usata: number }
type Chiave = { id: number; nome: string; impronta: string; creataIl: number; usataIl?: number }
type Dati = { sale: string; impronta: string; sessioni: Sessione[]; chiavi: Chiave[] }
export class ErroreAccesso extends Error { statusCode: number; constructor(m: string, statusCode: number) { super(m); this.statusCode = statusCode } }

const MINUTO = 60_000, ORA = 60 * MINUTO, GIORNO = 24 * ORA, DURATA = 90 * GIORNO, TENTATIVI = 5, PAUSA = 15 * MINUTO, MINIMO = 10
/** Prove da fuori casa in tutto, da qualunque indirizzo; poi una al minuto finché non passa un'ora tranquilla. */
const DA_FUORI = 30
export const TESTATA = 'x-komahwa-chiave'
const COOKIE = 'komahwa_sessione', CONSEGNA = '/api/consegna'
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const uguali = (a: string, b: string) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)))

export interface Accesso {
  /** Se la richiesta porta una chiave valida per quella rotta. Va chiesto prima dei controlli sull'origine: l'estensione ne ha una sua. */
  conChiave(r: FastifyRequest): boolean
  /** Le rotte dell'accesso. Da chiamare prima delle altre: aggiunge il controllo della sessione. */
  proteggi(app: FastifyInstance): void
  creaChiave(nome: string): string
  revocaChiave(id: number): void
}

/** `codice`: riceve il codice che serve per creare la prima password; chi non legge il registro del programma non può crearla. */
export function creaAccesso({ file, ora, codice: annuncia }: { file: string; ora(): number; codice(c: string): void }): Accesso {
  let dati: Dati | null = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
  const codice = randomBytes(5).toString('hex')
  if (!dati) annuncia(codice)
  const salva = () => { writeFileSync(file + '.nuovo', JSON.stringify(dati), { mode: 0o600 }); renameSync(file + '.nuovo', file) }

  // Un calcolo alla volta: molte prove insieme non devono occupare processore e memoria del NAS.
  let turno: Promise<unknown> = Promise.resolve()
  const cifra = (password: string, sale: string) => {
    const p = turno.then(() => new Promise<string>((si, no) => scrypt(password.normalize('NFC'), sale, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 ** 2 }, (e, k) => e ? no(e) : si(k.toString('hex')))))
    turno = p.catch(() => {}); return p
  }
  const nuovaPassword = async (password: string) => { if (password.length < MINIMO) throw new ErroreAccesso(`La password deve avere almeno ${MINIMO} caratteri`, 400); const sale = randomBytes(16).toString('hex'); return { sale, impronta: await cifra(password, sale) } }

  // ---- Limite ai tentativi. Si conta prima di controllare: tante richieste insieme non lo superano.
  const errori = new Map<string, { n: number; fino: number }>(), fuori = { n: 0, ultima: 0 }
  function prova(r: FastifyRequest) {
    const t = ora()
    for (const [k, e] of errori) if (e.fino <= t) errori.delete(k)
    const e = errori.get(r.ip)
    if (e && e.n >= TENTATIVI) throw new ErroreAccesso(`Troppi tentativi. Riprova tra ${Math.ceil((e.fino - t) / MINUTO)} minuti`, 429)
    errori.set(r.ip, { n: (e?.n ?? 0) + 1, fino: t + PAUSA })
    if (r.protocol !== 'https') return // in casa si deve poter entrare anche durante un attacco da fuori
    if (t - fuori.ultima > ORA) fuori.n = 0
    if (fuori.n >= DA_FUORI && t - fuori.ultima < MINUTO) throw new ErroreAccesso('Troppi tentativi da fuori casa. Riprova tra un minuto', 429)
    fuori.n++; fuori.ultima = t
  }
  const riuscita = (r: FastifyRequest) => { errori.delete(r.ip); if (r.protocol === 'https') fuori.n = 0 }

  // ---- Sessioni
  const improntaDi = (r: FastifyRequest) => { const g = r.headers.cookie?.split(';').map((c) => c.trim().split('=')).find(([n]) => n === COOKIE)?.[1]; return g && sha(g) }
  const sessione = (r: FastifyRequest) => { const i = improntaDi(r); return i ? dati?.sessioni.find((s) => s.impronta === i && ora() - s.usata < DURATA) : undefined }
  const biscotto = (r: FastifyRequest, a: FastifyReply, v: string, durata: number) => a.header('set-cookie', `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${durata}${r.protocol === 'https' ? '; Secure' : ''}`)
  function entra(r: FastifyRequest, a: FastifyReply) {
    const g = randomBytes(32).toString('base64url')
    dati!.sessioni = [...dati!.sessioni.filter((s) => ora() - s.usata < DURATA), { impronta: sha(g), usata: ora() }].slice(-50)
    salva(); biscotto(r, a, g, DURATA / 1000)
  }
  const rotta = (r: FastifyRequest) => r.routeOptions.url ?? '' // quella riconosciuta, non l'indirizzo scritto: "/%61pi/serie" arriva a /api/serie

  const accesso: Accesso = {
    conChiave(r) {
      const k = r.headers[TESTATA], q = rotta(r)
      if (typeof k !== 'string' || !(q === CONSEGNA || q.startsWith(CONSEGNA + '/'))) return false
      const i = sha(k), c = dati?.chiavi.find((x) => x.impronta === i)
      if (!c) return false
      if (ora() - (c.usataIl ?? 0) > ORA) { c.usataIl = ora(); salva() }
      return true
    },
    creaChiave(nome) {
      const k = 'kh_' + randomBytes(32).toString('base64url')
      dati!.chiavi.push({ id: Math.max(0, ...dati!.chiavi.map((c) => c.id)) + 1, nome, impronta: sha(k), creataIl: ora() }); salva(); return k
    },
    revocaChiave(id) { dati!.chiavi = dati!.chiavi.filter((c) => c.id !== id); salva() },

    proteggi(app) {
      app.addHook('onRequest', async (r, a) => {
        const q = rotta(r)
        if (!q.startsWith('/api/') || q === '/api/accesso' || accesso.conChiave(r)) return
        const s = sessione(r)
        if (!s) return a.code(401).send({ errore: 'Serve la password' })
        if (ora() - s.usata > GIORNO) { s.usata = ora(); salva() }
      })
      const testo = (minLength: number, maxLength: number) => ({ type: 'string', minLength, maxLength }), corpo = (properties: object, required: string[]) => ({ bodyLimit: 4096, schema: { body: { type: 'object', additionalProperties: false, properties, required } } })

      app.get('/api/accesso', async (r) => ({ attivo: true, impostata: !!dati, dentro: !!sessione(r) }))
      app.post<{ Body: { password: string; codice?: string } }>('/api/accesso', corpo({ password: testo(1, 200), codice: testo(0, 40) }, ['password']), async (r, a) => {
        prova(r); const { password, codice: c } = r.body
        if (dati) { if (c !== undefined || !uguali(await cifra(password, dati.sale), dati.impronta)) throw new ErroreAccesso(c === undefined ? 'Password sbagliata' : 'La password esiste già', 403) }
        else {
          if (!uguali(c?.trim().toLowerCase() ?? '', codice)) throw new ErroreAccesso('Codice sbagliato: lo trovi nel registro del contenitore', 403)
          const x = await nuovaPassword(password)
          if (dati) throw new ErroreAccesso('La password esiste già', 403)
          dati = { ...x, sessioni: [], chiavi: [] }
        }
        riuscita(r); entra(r, a); return { ok: true }
      })
      app.put<{ Body: { attuale: string; nuova: string } }>('/api/accesso/password', corpo({ attuale: testo(1, 200), nuova: testo(1, 200) }, ['attuale', 'nuova']), async (r, a) => {
        prova(r)
        if (!uguali(await cifra(r.body.attuale, dati!.sale), dati!.impronta)) throw new ErroreAccesso('La password attuale non è giusta', 403)
        riuscita(r); dati = { ...dati!, ...await nuovaPassword(r.body.nuova), sessioni: [] }; entra(r, a); return { ok: true }
      })
      app.post('/api/accesso/esci', async (r, a) => { const i = improntaDi(r); dati!.sessioni = dati!.sessioni.filter((s) => s.impronta !== i); salva(); biscotto(r, a, '', 0); return { ok: true } })
      app.get('/api/accesso/chiavi', async () => dati!.chiavi.map(({ id, nome, creataIl, usataIl }) => ({ id, nome, creataIl, usataIl: usataIl ?? null })))
      app.post<{ Body: { nome: string } }>('/api/accesso/chiavi', corpo({ nome: testo(1, 60) }, ['nome']), async (r) => {
        if (dati!.chiavi.length >= 20) throw new ErroreAccesso('Ci sono già 20 chiavi: revocane una', 400)
        return { chiave: accesso.creaChiave(r.body.nome.trim() || 'Estensione') }
      })
      app.delete<{ Params: { id: number } }>('/api/accesso/chiavi/:id', { schema: { params: { type: 'object', properties: { id: { type: 'integer', minimum: 1 } } } } }, async (r) => { accesso.revocaChiave(r.params.id); return { ok: true } })
    },
  }
  return accesso
}
