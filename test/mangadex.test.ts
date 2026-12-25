import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creaMangaDex } from '../fonti/mangadex.ts'
import { ErroreSorgente } from '../motore/rete.ts'
import { reteFinta, campione } from './aiuti.ts'

const M = '7e87d84a-2b1d-4345-914c-3d9fc3e3dabe', C = '14d9c24f-149d-454e-8278-9edc2f3c7989', JPG = campione('a.jpg')
const json = (v: unknown) => new TextEncoder().encode(JSON.stringify(v))
const leggi = (n: string) => JSON.parse(new TextDecoder().decode(campione(n)))
function nuova(img: (u: string, n: number) => Uint8Array = () => JPG, extra: (u: URL) => Uint8Array | undefined = () => undefined) {
  let t = 0, server = 0, n = 0
  const r = reteFinta((s) => {
    const u = new URL(s), e = extra(u); if (e) return e
    if (u.pathname.startsWith('/at-home/')) { server++; return json({ ...leggi('mangadex-server.json'), baseUrl: `https://nodo${server}.mangadex.network` }) }
    if (u.pathname.endsWith('/feed')) return campione('mangadex-capitoli.json')
    if (u.pathname === '/manga') return campione('mangadex-cerca.json')
    if (u.pathname === '/manga/' + M) return json({ data: leggi('mangadex-cerca.json').data[0] })
    return img(s, ++n)
  })
  return { r, m: creaMangaDex(r.rete, { ora: () => t, attendi: async (ms) => { t += ms } }), avanti: (ms: number) => { t += ms }, tempo: () => t, server: () => server }
}

test('MangaDex: ricerca con titolo inglese, alternativi e copertina', async () => {
  const { m, r } = nuova(), [s] = await m.cerca('endless lantern & co')
  assert.equal(s!.titolo, 'The Endless Lantern'); assert.ok(s!.titoliAlt.includes('Endless Lantern') && s!.titoliAlt.includes('바다의 등대') && !s!.titoliAlt.includes(s!.titolo))
  assert.equal(s!.ref, M); assert.match(s!.copertina!, /^https:\/\/uploads\.mangadex\.org\/covers\/.+\.512\.jpg$/)
  assert.equal(new URL(r.richieste[0]!).searchParams.get('title'), 'endless lantern & co')
  assert.equal((await m.serie(M)).titolo, 'The Endless Lantern')
})
test('MangaDex riconosce gli indirizzi', () => { const { m } = nuova(); assert.equal(m.riconosci(`https://mangadex.org/title/${M}/endless-lantern`), M); assert.equal(m.riconosci('https://mangadex.org/title/x'), null) })
test('MangaDex: capitoli in italiano e inglese col gruppo, esclusi quelli esterni o non disponibili', async () => {
  const base = leggi('mangadex-capitoli.json'), [a] = base.data, con = (id: string, x: object) => ({ ...a, id, attributes: { ...a.attributes, ...x } })
  const { m, r } = nuova(undefined, (u) => u.pathname.endsWith('/feed') ? json({ ...base, total: 6, data: [a, con('b', { chapter: '2', externalUrl: 'https://x.test' }), con('c', { chapter: '3', isUnavailable: true }), con('d', { chapter: '4', pages: 0 }), con('e', { chapter: null, title: 'Oneshot', translatedLanguage: 'it' }), con('f', { chapter: '9', translatedLanguage: 'fr' })] }) : undefined)
  const c = await m.capitoli(M)
  assert.deepEqual(c.map((x) => x.numero), ['1', '0']); assert.equal(c[0]!.gruppo, 'Gruppo_Demo'); assert.equal(c[0]!.uscitoIl, Date.parse('2026-09-13T20:27:44+00:00')); assert.equal(c[0]!.indirizzo, 'https://mangadex.org/chapter/' + C)
  assert.equal(new URL(r.richieste[0]!).searchParams.getAll('translatedLanguage[]').join(), 'en,it'); assert.equal(r.richieste.length, 1); assert.deepEqual(c.map((x) => x.lingua), ['en', 'it'])
})
test('MangaDex: gli elenchi lunghi si leggono a pagine', async () => {
  const base = leggi('mangadex-capitoli.json'), [a] = base.data
  const { m, r } = nuova(undefined, (u) => u.pathname.endsWith('/feed') ? json({ ...base, total: 501, data: Array.from({ length: +u.searchParams.get('offset')! ? 1 : 500 }, (_, i) => ({ ...a, attributes: { ...a.attributes, chapter: String(i + 1 + +u.searchParams.get('offset')!) } })) }) : undefined)
  assert.equal((await m.capitoli(M)).length, 501); assert.equal(r.richieste.length, 2)
})
test('MangaDex: stesso nodo entro 15 minuti, uno nuovo dopo', async () => {
  const x = nuova()
  assert.equal((await x.m.pagine(C)).length, 2); await x.m.scaricaPagina!(C, 0); await x.m.scaricaPagina!(C, 1); assert.equal(x.server(), 1)
  assert.match(x.r.richieste.at(-1)!, /^https:\/\/nodo1\.mangadex\.network\/data\/542dc4d3f2b349db9a6b2cf639a961bb\/2-/)
  x.avanti(15 * 60_000); await x.m.scaricaPagina!(C, 0); assert.equal(x.server(), 2)
})
test('MangaDex: un 403 del nodo fa chiedere un altro nodo, una volta sola, senza bloccare il sito', async () => {
  const uno = nuova((_, n) => { if (n === 1) throw new ErroreSorgente('bloccata', 'no'); return JPG })
  assert.deepEqual(await uno.m.scaricaPagina!(C, 0), JPG); assert.equal(uno.server(), 2)
  const due = nuova(() => { throw new ErroreSorgente('bloccata', 'no') })
  await assert.rejects(due.m.scaricaPagina!(C, 0), { motivo: 'rete' }); assert.equal(due.server(), 2)
})
test('MangaDex: resoconto per ogni immagine dei nodi, non per mangadex.org, e un resoconto fallito non conta', async () => {
  const x = nuova((_, n) => { if (n === 1) throw new ErroreSorgente('rete', 'giù'); return JPG })
  await x.m.scaricaPagina!(C, 0)
  assert.deepEqual(x.r.inviati.map((i) => [i.url, i.json.success, i.json.bytes, i.json.cached]), [['https://api.mangadex.network/report', false, 0, false], ['https://api.mangadex.network/report', true, JPG.length, false]])
  assert.match(String(x.r.inviati[0]!.json.url), /^https:\/\/nodo1\./)
  const org = nuova(undefined, (u) => u.pathname.startsWith('/at-home/') ? json({ ...leggi('mangadex-server.json'), baseUrl: 'https://uploads.mangadex.org' }) : undefined)
  await org.m.scaricaPagina!(C, 0); assert.equal(org.r.inviati.length, 0)
  const rotto = nuova(); rotto.r.rete.invia = async () => { throw new ErroreSorgente('rete', 'x') }; assert.deepEqual(await rotto.m.scaricaPagina!(C, 0), JPG)
})
test('MangaDex: al massimo 40 richieste al minuto ad at-home/server', async () => {
  const x = nuova()
  for (let i = 0; i < 40; i++) await x.m.pagine(C.slice(0, -2) + String(10 + i)); assert.equal(x.tempo(), 0)
  await x.m.pagine(C.slice(0, -2) + '99'); assert.ok(x.tempo() >= 60_000)
})
test('MangaDex: un rifiuto dell’API non viene ritentato, neppure con un nodo scaduto in memoria', async () => {
  let chiusa = false
  const x = nuova(undefined, (u) => { if (chiusa && u.pathname.startsWith('/at-home/')) throw new ErroreSorgente('bloccata', 'no'); return undefined })
  await x.m.scaricaPagina!(C, 0); x.avanti(15 * 60_000); chiusa = true; const prima = x.r.richieste.length
  await assert.rejects(x.m.scaricaPagina!(C, 1), { motivo: 'bloccata' }); assert.equal(x.r.richieste.length, prima + 1)
})
test('MangaDex: se il servizio dei resoconti non risponde il download non aspetta e gli invii in sospeso restano pochi', { timeout: 2000 }, async () => {
  const x = nuova(); let sospesi = 0
  x.r.rete.invia = () => { sospesi++; return new Promise(() => {}) }
  for (let i = 0; i < 20; i++) assert.deepEqual(await x.m.scaricaPagina!(C, i % 2), JPG)
  assert.equal(sospesi, 5)
})
