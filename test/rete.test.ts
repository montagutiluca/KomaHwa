import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Sorgente } from '../fonti/tipi.ts'
import { creaCopertine } from '../motore/copertine.ts'
import { apriDb } from '../motore/db.ts'
import { creaRete, ErroreSorgente, type Limiti, type Rete } from '../motore/rete.ts'
import { campione, cartella } from './aiuti.ts'

// Orologio finto: attendi() fa avanzare il tempo senza aspettare davvero.
function banco(risposte: (url: string, n: number) => Response | Promise<Response>) {
  let t = 0
  const chiamate: { url: string; il: number; agente: string | null; metodo: string }[] = []
  const rete = creaRete({
    ora: () => t, versione: '0.1.0', attendi: async (ms) => { t += ms },
    fetch: (async (u: string | URL | Request, o?: RequestInit) => { chiamate.push({ url: String(u), il: t, agente: new Headers(o?.headers).get('user-agent'), metodo: o?.method ?? 'GET' }); return risposte(String(u), chiamate.length) }) as typeof fetch,
  })
  return { rete, chiamate }
}
const D = { domini: ['a.test'] }
const con = (motivo: string, extra: object = {}) => (e: unknown) => { assert.ok(e instanceof ErroreSorgente, String(e)); assert.equal(e.motivo, motivo); for (const [k, v] of Object.entries(extra)) assert.equal(e[k as keyof ErroreSorgente], v); return true }

test('stesso sito: mai insieme e con almeno un secondo di pausa', async () => {
  let attive = 0, massimo = 0
  const { rete, chiamate } = banco(async () => { massimo = Math.max(massimo, ++attive); await new Promise((r) => setImmediate(r)); attive--; return new Response('ok') })
  await Promise.all([1, 2, 3].map((n) => rete.chiedi('flame', `https://a.test/${n}`, D)))
  assert.equal(massimo, 1)
  for (let i = 1; i < 3; i++) assert.ok(chiamate[i]!.il - chiamate[i - 1]!.il >= 1000)
  assert.equal(chiamate[0]!.agente, 'KomaHwa/0.1.0')
})

test('siti diversi procedono in parallelo', async () => {
  let attive = 0, massimo = 0
  const { rete } = banco(async () => { massimo = Math.max(massimo, ++attive); await new Promise((r) => setTimeout(r, 5)); attive--; return new Response('ok') })
  await Promise.all([rete.chiedi('flame', 'https://a.test/', D), rete.chiedi('drake', 'https://a.test/', D)])
  assert.equal(massimo, 2)
})

test('un errore non blocca le richieste successive', async () => {
  const { rete } = banco((_, n) => { if (n === 1) throw new TypeError('fetch failed'); return new Response('ok') })
  await assert.rejects(rete.chiedi('flame', 'https://a.test/', D), con('rete'))
  assert.equal(new TextDecoder().decode((await rete.chiedi('flame', 'https://a.test/', D)).corpo), 'ok')
})

test('429 con Retry-After in secondi o come data', async () => {
  const uno = banco(() => new Response('', { status: 429, headers: { 'retry-after': '30' } }))
  await assert.rejects(uno.rete.chiedi('flame', 'https://a.test/', D), con('limite', { riprovaTra: 30_000 }))
  const due = banco(() => new Response('', { status: 503, headers: { 'retry-after': new Date(90_000).toUTCString() } }))
  await assert.rejects(due.rete.chiedi('flame', 'https://a.test/', D), con('limite', { riprovaTra: 90_000 }))
})

test('403 e verifica antibot: bloccata dopo una sola richiesta', async () => {
  for (const r of [() => new Response('', { status: 403 }), () => new Response('', { status: 503, headers: { 'cf-mitigated': 'challenge' } })]) {
    const { rete, chiamate } = banco(r)
    await assert.rejects(rete.chiedi('flame', 'https://a.test/', D), con('bloccata'))
    assert.equal(chiamate.length, 1)
  }
})

test('404 è un errore di formato, 500 di rete', async () => {
  await assert.rejects(banco(() => new Response('', { status: 404 })).rete.chiedi('flame', 'https://a.test/', D), con('formato'))
  await assert.rejects(banco(() => new Response('', { status: 500 })).rete.chiedi('flame', 'https://a.test/', D), con('rete'))
})

test('domini non previsti rifiutati, anche dopo un reindirizzamento', async () => {
  for (const u of ['https://b.test/', 'https://a.test.b.test/', 'http://a.test/', 'https://xa.test/', 'file:///c:/x']) {
    const { rete, chiamate } = banco(() => new Response('ok'))
    await assert.rejects(rete.chiedi('flame', u, D), con('formato')); assert.equal(chiamate.length, 0, u)
  }
  const { rete, chiamate } = banco(() => new Response(null, { status: 302, headers: { location: 'https://b.test/x' } }))
  await assert.rejects(rete.chiedi('flame', 'https://a.test/', D), con('formato')); assert.equal(chiamate.length, 1)
})

test('segue i reindirizzamenti ammessi, anche con sottodomini jolly, ma non all’infinito', async () => {
  const { rete } = banco((u) => u.endsWith('/vai') ? new Response(null, { status: 301, headers: { location: 'https://n1.rete.test/x' } }) : new Response('arrivato', { headers: { 'content-type': 'text/plain' } }))
  const r = await rete.chiedi('flame', 'https://a.test/vai', { domini: ['a.test', '*.rete.test'] })
  assert.equal(new TextDecoder().decode(r.corpo), 'arrivato'); assert.equal(r.tipo, 'text/plain')
  const giro = banco(() => new Response(null, { status: 302, headers: { location: '/' } }))
  await assert.rejects(giro.rete.chiedi('flame', 'https://a.test/', D), con('formato')); assert.ok(giro.chiamate.length <= 6)
})

test('oltre il massimo si interrompe senza leggere tutto', async () => {
  let letti = 0
  const { rete } = banco(() => new Response(new ReadableStream({ pull(c) { letti++; c.enqueue(new Uint8Array(100)); if (letti > 1000) c.close() } })))
  await assert.rejects(rete.chiedi('flame', 'https://a.test/', { ...D, massimo: 250 }), con('formato'))
  assert.ok(letti < 10)
})

test('invia manda un JSON senza passare dalla coda del sito e rispetta i domini', async () => {
  const visti: RequestInit[] = []
  const rete = creaRete({ ora: () => 0, versione: '1', attendi: async () => { assert.fail('non deve aspettare') }, fetch: (async (_: unknown, o?: RequestInit) => { visti.push(o!); return new Response('') }) as typeof fetch })
  await rete.invia('https://a.test/r', { x: 1 }, ['a.test'])
  assert.equal(visti[0]!.method, 'POST'); assert.equal(visti[0]!.body, '{"x":1}')
  await assert.rejects(rete.invia('https://b.test/', {}, ['a.test']), con('formato')); assert.equal(visti.length, 1)
})
test('la risposta dice se arriva dalla cache del nodo', async () => {
  assert.equal((await banco(() => new Response('', { headers: { 'x-cache': 'HIT, HIT' } })).rete.chiedi('flame', 'https://a.test/', D)).daCache, true)
  assert.equal((await banco(() => new Response('')).rete.chiedi('flame', 'https://a.test/', D)).daCache, false)
})

test('le miniature hanno una fila a parte e una pausa più breve, senza rallentare il resto', async () => {
  const attese: number[] = [], rete = creaRete({ ora: () => 0, versione: '1', attendi: async (n) => { attese.push(n) }, fetch: (async () => new Response('x')) as unknown as typeof fetch }), l = { domini: ['a.test'] }
  await rete.chiedi('a', 'https://a.test/1', { ...l, miniatura: true }); await rete.chiedi('a', 'https://a.test/2', { ...l, miniatura: true }); assert.deepEqual(attese, [250]); await rete.chiedi('a', 'https://a.test/3', l); assert.deepEqual(attese, [250]); await rete.chiedi('a', 'https://a.test/4', l); assert.deepEqual(attese, [250, 1000])
})

test('POST senza corpo per gli elenchi che lo richiedono, con le stesse pause', async () => {
  const { rete, chiamate } = banco(() => new Response('ok')); await rete.chiedi('gdscans', 'https://a.test/x', { ...D, metodo: 'POST' }); await rete.chiedi('gdscans', 'https://a.test/y', D)
  assert.deepEqual(chiamate.map((c) => c.metodo), ['POST', 'GET']); assert.ok(chiamate[1]!.il >= 1000)
})

test('le copertine passano davanti a chi aspetta sullo stesso sito, fra loro in ordine e sempre con la pausa', async () => {
  const { rete, chiamate } = banco((_, n) => { if (n === 2) throw new TypeError('fetch failed'); return new Response('ok') }), chiedi = (n: string, prima = false) => rete.chiedi('flame', `https://a.test/${n}`, { ...D, prima }).catch(() => {})
  await Promise.all([chiedi('cap1'), chiedi('cap2'), chiedi('cap3'), chiedi('cop1', true), chiedi('cop2', true)])
  assert.deepEqual(chiamate.map((c) => c.url.slice(15)), ['cap1', 'cop1', 'cop2', 'cap2', 'cap3'])
  for (let i = 1; i < 5; i++) assert.ok(chiamate[i]!.il - chiamate[i - 1]!.il >= 1000)
})
test('la copertina di una serie si chiede con la precedenza', async (t) => {
  const db = apriDb(':memory:'), viste: Limiti[] = []; t.after(() => db.close()); db.exec("INSERT INTO serie (id, titolo, copertina) VALUES (1, 'Prova', 'https://a.test/cop')")
  const rete: Rete = { chiedi: async (_, __, l) => { viste.push(l); return { corpo: campione('a.jpg'), tipo: '', daCache: false } }, invia: async () => {} }
  assert.ok(await creaCopertine({ db, rete, ora: Date.now, cartella: cartella(t), sorgenti: new Map([['a', { sito: 'a', domini: ['a.test'] } as unknown as Sorgente]]) }).leggi(1))
  assert.deepEqual(viste.map((l) => l.prima), [true])
})

test('una fonte può chiedere una pausa più lunga, mai più corta di un secondo', async () => {
  const { rete, chiamate } = banco(() => new Response('ok'))
  await rete.chiedi('atsumaru', 'https://a.test/1', D); await rete.chiedi('atsumaru', 'https://a.test/2', { ...D, pausa: 5000 }); await rete.chiedi('atsumaru', 'https://a.test/3', { ...D, pausa: 10 })
  assert.deepEqual(chiamate.map((c) => c.il), [0, 5000, 6000])
})
