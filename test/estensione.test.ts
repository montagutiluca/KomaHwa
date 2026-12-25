import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { creaMotore } from '../motore/index.ts'
import { Annullato, clic, creaFile, provaCollegamento, type Pagina } from '../estensione/consegna.ts'
import type { PaginaVista } from '../fonti/tipi.ts'
import { cartella, jpegFinto, reteFinta } from './aiuti.ts'

type Corpo = NonNullable<RequestInit['body']>
const SERIE = { sito: 'mano', ref: 'x', titolo: 'Prova', titoliAlt: [], indirizzo: 'https://mano.test/x', copertina: 'https://cdn.mano.test/cop' }
const C = (n: string) => ({ ref: 'x/' + n, numero: n, indirizzo: 'https://mano.test/x/' + n })
const CAP = (n: string): PaginaVista => ({ tipo: 'capitolo', serie: SERIE, capitolo: C(n), pagine: [0, 1, 2, 3].map((i) => ({ url: `https://cdn.mano.test/${n}/${i}`, larghezza: 800, altezza: 1200 })) })
async function nuova(t: TestContext) {
  let k: Awaited<ReturnType<typeof creaMotore>> | undefined, codice = ''; t.after(() => k?.chiudi())
  const c = cartella(t), m = { spento: false, cadeA: '' , siti: 0 }, immagini: string[] = [], inviate: string[] = [], attese: number[] = [], passi: string[] = [], memoria = new Map<string, unknown>()
  k = await creaMotore({ ambiente: { dati: join(c, 'dati'), archivio: join(c, 'Archivio'), porta: 4778, host: '0.0.0.0', password: true, nomi: ['nas.test'] }, codice: (x) => { codice = x }, rete: reteFinta(() => { throw new Error('nessuna richiesta') }).rete, base: { versione: '2026.1.1', contratto: 1, fonti: ['mano', 'altro', 'scheda'].map((id) => ({ id, nome: id === 'mano' ? 'Mano' : id === 'altro' ? 'Altro' : 'Scheda', modo: 'mano' as const, cattura: () => ({ inizio: `https://${id}.test/`, domini: [`${id}.test`, `*.${id}.test`], ...(id === 'scheda' && { nellaPagina: true }), leggi: (h: string) => JSON.parse(h) as PaginaVista }) })) } })
  const casa = async (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object, cookie = '') => k!.app.inject({ method, url, headers: { host: 'nas.test:4778', cookie }, ...(payload && { payload }) })
  const cookie = String((await casa('POST', '/api/accesso', { password: 'una frase lunga', codice })).headers['set-cookie']).split(';')[0]!, chiave = (await casa('POST', '/api/accesso/chiavi', { nome: 'x' }, cookie)).json().chiave as string
  const rete = async (u: string, o: RequestInit = {}): Promise<Response> => {
    const url = new URL(u)
    if (url.hostname !== 'nas.test') { immagini.push(u); return new Response(jpegFinto(800, 1200, immagini.length) as Corpo) }
    if (m.spento || m.cadeA && url.pathname.endsWith(m.cadeA)) throw new TypeError('Failed to fetch')
    if (o.method === 'PUT') inviate.push(url.pathname.split('/').at(-1)!)
    const x = await k!.app.inject({ method: (o.method ?? 'GET') as 'GET', url: url.pathname, headers: { host: url.host, origin: 'chrome-extension://abc', ...o.headers as Record<string, string> }, ...(o.body && { payload: typeof o.body === 'string' ? o.body : Buffer.from(o.body as Uint8Array) }) })
    return new Response(x.rawPayload as Corpo, { status: x.statusCode, headers: { 'content-type': String(x.headers['content-type']) } })
  }
  const o = { file: creaFile(), nas: { indirizzo: 'http://nas.test:4778', chiave }, rete, memoria: { leggi: async (x: string) => memoria.get(x), scrivi: async (x: string, v: unknown) => { v === undefined ? memoria.delete(x) : memoria.set(x, v) } }, attendi: async (ms: number) => { attese.push(ms) }, passo: (x: { fatte: number; totale: number }) => { passi.push(`${x.fatte}/${x.totale}`) } }
  const pagina = (p: PaginaVista, dopo?: PaginaVista, indirizzo = 'https://mano.test/x/7'): Pagina => { let v = p; return { indirizzo, html: async () => JSON.stringify(v), scorri: async (s) => { assert.equal(s, '[data-p]'); v = dopo! } } }
  return { m, o, immagini, inviate, attese, passi, pagina, clic: (p: PaginaVista, d?: PaginaVista, u?: string) => clic(pagina(p, d, u), o), serie: async () => (await casa('GET', '/api/serie', undefined, cookie)).json(), revoca: async () => casa('DELETE', '/api/accesso/chiavi/1', undefined, cookie), capitoli: () => { try { return readdirSync(join(c, 'Archivio', 'Prova')).filter((n) => n.startsWith('0')) } catch { return [] } } }
}

test('un clic su un capitolo lo salva sul NAS, con una pausa fra le immagini', async (t) => {
  const x = await nuova(t); assert.match(await x.clic(CAP('7')), /Capitolo 7 .*salvato/); assert.deepEqual(x.capitoli(), ['0007 [mano]']); assert.deepEqual(x.passi, ['0/4', '1/4', '2/4', '3/4', '4/4']); assert.equal(x.attese.filter((n) => n > 900).length, 3)
  assert.equal(x.immagini.at(-1), SERIE.copertina); const n = x.immagini.length; assert.match(await x.clic(CAP('7')), /già nell’archivio/); assert.equal(x.immagini.length, n)
})
test('la connessione cade a metà: nulla è dato per salvato e il clic dopo manda solo le pagine mancanti', async (t) => {
  const x = await nuova(t); x.m.cadeA = '/2'; await assert.rejects(x.clic(CAP('7')), /non risponde/); assert.deepEqual(x.capitoli(), []); assert.deepEqual(await x.serie(), []); assert.deepEqual(x.inviate, ['0', '1'])
  x.m.cadeA = ''; assert.match(await x.clic(CAP('7')), /salvato/); assert.deepEqual(x.inviate.slice(0, 4), ['0', '1', '2', '3']); assert.deepEqual(x.capitoli(), ['0007 [mano]'])
})
test('cade proprio alla fine: il clic dopo conclude senza riscaricare', async (t) => {
  const x = await nuova(t); x.m.cadeA = '/fine'; await assert.rejects(x.clic(CAP('7')), /non risponde/); assert.equal(x.immagini.length, 4); x.m.cadeA = ''; assert.match(await x.clic(CAP('7')), /salvato/); assert.equal(x.immagini.filter((u) => u.includes('/7/')).length, 4)
})
test('NAS spento e chiave revocata si spiegano, senza chiedere immagini al sito', async (t) => {
  const x = await nuova(t); assert.match(await provaCollegamento(x.o), /Collegata a KomaHwa/); x.m.spento = true; await assert.rejects(x.clic(CAP('7')), /non risponde/); await assert.rejects(provaCollegamento(x.o), /non risponde/)
  x.m.spento = false; await x.revoca(); await assert.rejects(x.clic(CAP('7')), /chiave/i); assert.deepEqual(x.immagini, [])
})
test('la pagina di una serie la aggiunge; dopo, dice che c’è già', async (t) => {
  const x = await nuova(t), p: PaginaVista = { tipo: 'serie', serie: SERIE, capitoli: [C('1'), C('2')] }
  assert.match(await x.clic(p), /"Prova" è nella tua libreria/); assert.equal((await x.serie()).length, 1); assert.match(await x.clic({ ...p, capitoli: [C('1'), C('2'), C('3')] }), /1 capitolo nuovo/)
})
test('le pagine che compaiono scorrendo si fanno comparire prima di salvare', async (t) => {
  const x = await nuova(t); assert.match(await x.clic({ tipo: 'altro', motivo: 'Scorri.', scorri: '[data-p]' }, CAP('8')), /Capitolo 8 .*salvato/)
  await assert.rejects(x.clic({ tipo: 'altro', motivo: 'A pagamento.' }), /A pagamento/); await assert.rejects(x.clic({ tipo: 'altro' }), /Apri una serie o un capitolo/); await assert.rejects(x.clic(CAP('9'), undefined, 'https://boh.test/'), /non si salva/)
})
test('un’immagine rifiutata dal sito ferma tutto, senza insistere', async (t) => {
  const x = await nuova(t), rete = x.o.rete; let n = 0; x.o.rete = async (u, o) => u.includes('cdn') ? (n++, new Response('', { status: 403 })) : rete(u, o)
  await assert.rejects(x.clic(CAP('7')), /Mano ha rifiutato/); assert.equal(n, 1); assert.deepEqual(x.capitoli(), [])
})
test('siti diversi insieme, stesso sito in fila; dopo il clic la scheda si può chiudere', async (t) => {
  const x = await nuova(t), rete = x.o.rete, su = new Map<string, number>(); let insieme = 0, stesso = 0; const giri: string[] = [], attesa: number[] = []
  x.o.rete = async (u, o) => { if (!u.includes('cdn')) return rete(u, o); const h = new URL(u).host; su.set(h, (su.get(h) ?? 0) + 1); stesso = Math.max(stesso, su.get(h)!); insieme = Math.max(insieme, [...su.values()].filter(Boolean).length); if (!u.includes('cop')) giri.push(u.split('test/')[1]!); await new Promise((r) => setTimeout(r, 5)); su.set(h, su.get(h)! - 1); return rete(u, o) }
  const altro = JSON.parse(JSON.stringify(CAP('1')).replaceAll('mano', 'altro').replace('"Prova"', '"Seconda"')) as PaginaVista
  const chiusa = (p: PaginaVista, u: string): Pagina => { let n = 0; return { ...x.pagina(p, undefined, u), html: async () => { if (n++) throw new Error('scheda chiusa'); return JSON.stringify(p) } } }
  const r = await Promise.all([clic(chiusa(CAP('7'), 'https://mano.test/x/7'), x.o), clic(chiusa(CAP('8'), 'https://mano.test/x/8'), { ...x.o, inFila: (n) => attesa.push(n) }), clic(chiusa(altro, 'https://altro.test/x/1'), x.o)])
  assert.ok(r.every((y) => /salvato/.test(y))); assert.equal(stesso, 1); assert.equal(insieme, 2); assert.deepEqual(attesa, [1])
  const mano = giri.filter((g) => /^[78]/.test(g)).map((g) => g[0]).join(''); assert.match(mano, /^(77778888|88887777)$/); assert.deepEqual(x.capitoli(), ['0007 [mano]', '0008 [mano]'])
})
test('lo stesso capitolo premuto due volte entra in fila una volta sola', async (t) => {
  const x = await nuova(t), a = x.clic(CAP('7')); await assert.rejects(x.clic(CAP('7')), /già in lista/); assert.match(await a, /salvato/); assert.match(await x.clic(CAP('7')), /già nell’archivio/)
})
test('se un sito rifiuta, si fermano anche i suoi capitoli in fila ma non per sempre', async (t) => {
  const x = await nuova(t), rete = x.o.rete; let n = 0, no = true; x.o.rete = async (u, o) => u.includes('cdn') && no ? (n++, new Response('', { status: 403 })) : rete(u, o)
  const r = await Promise.allSettled([x.clic(CAP('7'), undefined, 'https://mano.test/x/7'), x.clic(CAP('8'), undefined, 'https://mano.test/x/8')]); assert.ok(r.every((y) => y.status === 'rejected' && /rifiutato/.test(y.reason.message))); assert.equal(n, 1)
  no = false; assert.match(await x.clic(CAP('7')), /salvato/)
})
test('annullare un capitolo in fila lo toglie subito e non ferma gli altri', async (t) => {
  const x = await nuova(t), ferma = new AbortController(), noti: object[] = [], a = x.clic(CAP('7')), b = clic(x.pagina(CAP('8'), undefined, 'https://mano.test/x/8'), { ...x.o, segnale: ferma.signal, noto: (n) => { noti.push(n) }, inFila: () => ferma.abort() })
  await assert.rejects(b, Annullato); assert.deepEqual(x.capitoli(), []); assert.deepEqual(noti, [{ sito: 'Mano' }, { titolo: 'Prova', numero: '8' }])
  assert.match(await a, /salvato/); assert.match(await x.clic(CAP('8'), undefined, 'https://mano.test/x/8'), /salvato/); assert.equal(x.immagini.filter((u) => u.includes('/8/')).length, 4)
})
test('annullare a metà ferma le richieste; premendo di nuovo riprende da lì', async (t) => {
  const x = await nuova(t), ferma = new AbortController(); await assert.rejects(clic(x.pagina(CAP('7')), { ...x.o, segnale: ferma.signal, passo: ({ fatte }) => { if (fatte === 2) ferma.abort() } }), Annullato)
  assert.equal(x.immagini.length, 2); assert.deepEqual(x.capitoli(), []); assert.match(await x.clic(CAP('7')), /salvato/); assert.equal(x.immagini.filter((u) => u.includes('/7/')).length, 4)
})
test('se le immagini rispondono solo alla pagina aperta, le chiede la scheda; chiusa lei, lo spiega', async (t) => {
  const x = await nuova(t), chieste: string[] = []; let resta = false, chiusa = false, stato = 200
  const o = { ...x.o, noto: (y: { resta?: boolean }) => { resta ||= !!y.resta }, daPagina: async (u: string) => { if (chiusa) throw new Error('No tab'); chieste.push(u); return { stato, byte: new Uint8Array(await (await x.o.rete(u)).arrayBuffer()) } } }
  const P = (n: string) => ({ ...x.pagina(JSON.parse(JSON.stringify(CAP(n)).replaceAll('mano', 'scheda').replace('"Prova"', '"Nella scheda"')) as PaginaVista), indirizzo: 'https://scheda.test/x/' + n })
  assert.match(await clic(P('7'), o), /salvato/); assert.equal(chieste.filter((u) => u.includes('/7/')).length, 4); assert.equal(resta, true)
  chiusa = true; await assert.rejects(clic(P('8'), o), /lascia la scheda/); chiusa = false; stato = 403; await assert.rejects(clic(P('9'), o), /rifiutato/)
})
