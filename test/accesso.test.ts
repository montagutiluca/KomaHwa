import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { leggiAmbiente } from '../motore/ambiente.ts'
import { creaMotore } from '../motore/index.ts'
import type { PaginaVista } from '../fonti/tipi.ts'
import { cartella, reteFinta } from './aiuti.ts'

const BUONA = 'una frase lunga', MIN = 60_000
type Testate = Record<string, string>
async function nuova(t: TestContext, o: { proxy?: string; nomeHttps?: string } = {}) {
  let k: Awaited<ReturnType<typeof creaMotore>> | undefined, codice = ''; t.after(() => k?.chiudi())
  const c = cartella(t), dati = join(c, 'dati'), m = { ora: Date.now() }
  const crea = () => creaMotore({ ambiente: { dati, archivio: join(c, 'Archivio'), porta: 4778, host: '0.0.0.0', password: true, nomi: ['nas.test'], ...o }, codice: (x) => { codice = x }, rete: reteFinta(() => { throw new Error('nessuna richiesta') }).rete, ora: () => m.ora, base: { versione: '2026.1.1', contratto: 1, fonti: [{ id: 'mano', nome: 'Mano', modo: 'mano', cattura: () => ({ inizio: 'https://mano.test/', domini: ['mano.test'], leggi: (h) => JSON.parse(h) as PaginaVista }) }] } })
  k = await crea()
  const chiedi = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object, headers: Testate = {}, da = '10.0.0.5') => { const x = await k!.app.inject({ method, url, remoteAddress: da, headers: { host: 'nas.test:4778', ...headers }, ...(payload && { payload }) }); return { stato: x.statusCode, j: x.headers['content-type']?.toString().includes('json') ? x.json() : null, x } }
  const biscotto = (r: { x: { headers: Record<string, unknown> } }) => String(r.x.headers['set-cookie'] ?? '')
  const entra = async (password = BUONA, h: Testate = {}, da?: string) => { const r = await chiedi('POST', '/api/accesso', { password }, h, da); return { ...r, cookie: biscotto(r).split(';')[0]!, intero: biscotto(r) } }
  return { m, dati, chiedi, entra, codice: () => codice, riavvia: async () => { await k!.chiudi(); codice = ''; k = await crea() }, primo: async () => { const r = await chiedi('POST', '/api/accesso', { password: BUONA, codice }); return { ...r, cookie: biscotto(r).split(';')[0]!, intero: biscotto(r) } } }
}

test('senza sessione si vede solo l’accesso; ogni risposta chiede ai motori di ricerca di stare fuori', async (t) => {
  const x = await nuova(t)
  for (const u of ['/api/serie', '/api/pagine/1/file', '/api/serie/1/copertina', '/api/impostazioni', '/api/eventi', '/api/consegna/stato', '/%61pi/serie']) { const r = await x.chiedi('GET', u); assert.equal(r.stato, 401, u); assert.match(String(r.x.headers['x-robots-tag']), /noindex/) }
  const a = await x.chiedi('GET', '/api/accesso'); assert.deepEqual(a.j, { attivo: true, impostata: false, dentro: false }); assert.match(String(a.x.headers['x-robots-tag']), /noindex/)
  assert.equal((await x.chiedi('GET', '/api/accesso', undefined, { host: 'altro.test' })).stato, 403)
})
test('la prima password richiede il codice del registro e non resta scritta in chiaro', async (t) => {
  const x = await nuova(t); assert.match(x.codice(), /^[0-9a-f]{10}$/)
  assert.equal((await x.chiedi('POST', '/api/accesso', { password: BUONA, codice: 'sbagliato' })).stato, 403); assert.equal((await x.chiedi('POST', '/api/accesso', { password: 'corta', codice: x.codice() })).stato, 400)
  const r = await x.primo(); assert.equal(r.stato, 200); assert.match(r.intero, /^komahwa_sessione=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+$/); assert.equal((await x.chiedi('GET', '/api/serie', undefined, { cookie: r.cookie })).stato, 200)
  const f = readFileSync(join(x.dati, 'accesso.json'), 'utf8'); assert.ok(!f.includes(BUONA)); assert.ok(!f.includes(r.cookie.split('=')[1]!))
  assert.equal((await x.chiedi('POST', '/api/accesso', { password: 'un’altra frase', codice: x.codice() })).stato, 403)
  await x.riavvia(); assert.equal(x.codice(), ''); assert.equal((await x.chiedi('GET', '/api/serie', undefined, { cookie: r.cookie })).stato, 200)
})
test('cinque errori bloccano per 15 minuti quel dispositivo, non gli altri', async (t) => {
  const x = await nuova(t); await x.primo()
  for (let i = 0; i < 5; i++) assert.equal((await x.entra('sbagliata')).stato, 403)
  const b = await x.entra(); assert.equal(b.stato, 429); assert.match(b.j.errore, /15 minuti/); assert.equal((await x.entra(BUONA, {}, '10.0.0.6')).stato, 200)
  x.m.ora += 14 * MIN; assert.equal((await x.entra()).stato, 429); x.m.ora += 2 * MIN; assert.equal((await x.entra()).stato, 200)
})
test('l’indirizzo dichiarato conta solo se arriva dal proxy; con https il cookie è Secure', async (t) => {
  const x = await nuova(t, { proxy: '172.29.78.2' }); await x.primo(); const F = (n: number) => ({ 'x-forwarded-for': `203.0.113.${n}`, 'x-forwarded-proto': 'https' })
  for (let i = 0; i < 5; i++) await x.entra('sbagliata', F(i)); assert.equal((await x.entra(BUONA, F(9))).stato, 429, 'cambiare la testata non basta')
  for (let i = 0; i < 5; i++) await x.entra('sbagliata', F(1), '172.29.78.2'); assert.equal((await x.entra(BUONA, F(1), '172.29.78.2')).stato, 429)
  const r = await x.entra(BUONA, F(2), '172.29.78.2'); assert.equal(r.stato, 200); assert.match(r.intero, /; Secure$/); assert.ok(!(await x.entra(BUONA, F(2), '10.0.0.7')).intero.includes('Secure'))
})
test('cambiare password chiude le altre sessioni; uscire chiude la propria; dopo 90 giorni si rientra', async (t) => {
  const x = await nuova(t), a = await x.primo(), b = await x.entra(), con = async (c: string) => (await x.chiedi('GET', '/api/serie', undefined, { cookie: c })).stato
  assert.equal((await x.chiedi('PUT', '/api/accesso/password', { attuale: 'no', nuova: 'nuova frase lunga' }, { cookie: a.cookie })).stato, 403); assert.equal((await x.chiedi('PUT', '/api/accesso/password', { attuale: BUONA, nuova: 'corta' }, { cookie: a.cookie })).stato, 400)
  const r = await x.chiedi('PUT', '/api/accesso/password', { attuale: BUONA, nuova: 'nuova frase lunga' }, { cookie: a.cookie }); assert.equal(r.stato, 200); const nuovo = String(r.x.headers['set-cookie']).split(';')[0]!
  assert.equal(await con(a.cookie), 401); assert.equal(await con(b.cookie), 401); assert.equal(await con(nuovo), 200); assert.equal((await x.entra()).stato, 403)
  await x.chiedi('POST', '/api/accesso/esci', undefined, { cookie: nuovo }); assert.equal(await con(nuovo), 401)
  const c = await x.entra('nuova frase lunga'); x.m.ora += 91 * 24 * 60 * MIN; assert.equal(await con(c.cookie), 401)
})
test('la chiave dell’estensione vale solo per consegnare, anche da un’altra origine, e smette appena revocata', async (t) => {
  const x = await nuova(t), a = await x.primo(), c = { cookie: a.cookie }, E = (k: string) => ({ 'x-komahwa-chiave': k, origin: 'chrome-extension://abc', 'sec-fetch-site': 'cross-site' })
  const r = await x.chiedi('POST', '/api/accesso/chiavi', { nome: 'Chrome' }, c); assert.equal(r.stato, 200); assert.match(r.j.chiave, /^kh_[\w-]{43}$/); assert.ok(!readFileSync(join(x.dati, 'accesso.json'), 'utf8').includes(r.j.chiave))
  const s = await x.chiedi('GET', '/api/consegna/stato', undefined, E(r.j.chiave)); assert.equal(s.stato, 200); assert.deepEqual(s.j.fonti, [{ id: 'mano', nome: 'Mano', domini: ['mano.test'] }])
  assert.equal((await x.chiedi('POST', '/api/consegna/guarda', { sito: 'mano', indirizzo: 'https://mano.test/', html: '{"tipo":"altro"}' }, E(r.j.chiave))).stato, 200)
  for (const u of ['/api/serie', '/api/accesso/chiavi', '/api/impostazioni']) assert.notEqual((await x.chiedi('GET', u, undefined, { 'x-komahwa-chiave': r.j.chiave })).stato, 200, u)
  assert.equal((await x.chiedi('GET', '/api/consegna/stato', undefined, E('kh_falsa'))).stato, 401); assert.equal((await x.chiedi('GET', '/api/consegna/stato', undefined, { ...c, origin: 'chrome-extension://abc' })).stato, 403)
  const l = (await x.chiedi('GET', '/api/accesso/chiavi', undefined, c)).j; assert.deepEqual(Object.keys(l[0]).sort(), ['creataIl', 'id', 'nome', 'usataIl']); assert.equal(l[0].usataIl, x.m.ora)
  assert.equal((await x.chiedi('DELETE', `/api/accesso/chiavi/${l[0].id}`, undefined, c)).stato, 200); assert.equal((await x.chiedi('GET', '/api/consegna/stato', undefined, E(r.j.chiave))).stato, 401)
})
test('il nome per l’accesso da fuori vale solo in https attraverso il proxy; in casa non cambia nulla', async (t) => {
  const x = await nuova(t, { proxy: '172.29.77.2', nomeHttps: 'casa.test' }), chiede = async (host: string, headers = {}, remoteAddress = '172.29.77.2') => (await x.chiedi('GET', '/api/accesso', undefined, { host, ...headers }, remoteAddress)).stato, https = { 'x-forwarded-for': '203.0.113.9', 'x-forwarded-proto': 'https' }
  assert.equal(await chiede('casa.test:4778', https), 200)
  assert.equal(await chiede('casa.test:4778'), 403); assert.equal(await chiede('casa.test:4778', https, '203.0.113.9'), 403); assert.equal(await chiede('altro.test:4778', https), 403)
  assert.equal(await chiede('nas.test:4778', {}, '192.168.1.20'), 200)
})
test('KH_HOST_HTTPS e KH_PROXY si leggono dall’ambiente', () => { const a = leggiAmbiente({ KH_HOST_HTTPS: 'Casa.test', KH_PROXY: '172.29.77.2' }); assert.equal(a.nomeHttps, 'casa.test'); assert.equal(a.proxy, '172.29.77.2'); assert.equal(leggiAmbiente({}).nomeHttps, undefined); assert.throws(() => leggiAmbiente({ KH_HOST_HTTPS: 'casa.test' }), /KH_PROXY/) })
