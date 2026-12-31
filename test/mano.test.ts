import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creaHive } from '../fonti/hive.ts'
import { catturaMadara } from '../fonti/madara.ts'
import { creaStoneScape } from '../fonti/stonescape.ts'
import { cifrato } from '../comune/indirizzo.ts'
import { DEPRECATI } from '../fonti/deprecati.ts'
import pacchetto from '../fonti/indice.ts'
import { campione } from './aiuti.ts'

const leggi = (n: string) => new TextDecoder().decode(campione(n)), ORA = Date.parse('2026-12-24T20:00:00Z'), ora = () => ORA
const HIVE = 'https://hivetoons.org/series/midnight-canteen', KS = 'https://ksgroupscans.com/manga/tsuki-no-ura-no-tegami/', ST = 'https://stonescape.xyz/series/paper-comet-express-4040'
const hive = creaHive(), ks = catturaMadara(ora, { sito: 'ksgroup', base: 'https://ksgroupscans.com', percorso: 'manga' }), stone = creaStoneScape(ora)
const VERIFICA = '<html><title>Just a moment...</title><body>Enable JavaScript</body></html>'

test('Hive: la serie dà titoli, copertina e capitoli mostrati; quelli con il lucchetto sono a pagamento', () => {
  const p = hive.leggi(leggi('hive-serie.html'), HIVE); assert.ok(p.tipo === 'serie')
  assert.equal(p.serie.ref, 'midnight-canteen'); assert.equal(p.serie.titolo, 'Midnight Canteen'); assert.deepEqual(p.serie.titoliAlt, ['Midnight\'s Kitchen', 'Canteen of the Late Hours', '자정의 식당']); assert.match(p.serie.copertina!, /^https:\/\/storage\.hivetoon\.com\/.*\.png$/)
  assert.deepEqual(p.capitoli.map((c) => [c.numero, c.titolo, c.accesso]), [['149', 'Lanterns', 'pagamento'], ['148', 'Soup', 'libero'], ['125', undefined, 'libero']])
  assert.equal(p.capitoli[1]!.ref, 'midnight-canteen/chapter-148'); assert.equal(p.capitoli[1]!.indirizzo, HIVE + '/chapter-148'); assert.equal(p.capitoli[1]!.uscitoIl, Date.parse('2026-12-21T17:10:10.543Z'))
})
test('Hive: il capitolo dà le pagine con le misure', () => {
  const p = hive.leggi(leggi('hive-capitolo.html'), HIVE + '/chapter-0'); assert.ok(p.tipo === 'capitolo')
  assert.equal(p.serie.titolo, 'Midnight Canteen'); assert.equal(p.serie.indirizzo, HIVE); assert.equal(p.capitolo.numero, '0'); assert.equal(p.capitolo.ref, 'midnight-canteen/chapter-0'); assert.equal(p.capitolo.uscitoIl, Date.parse('2026-07-15T17:07:32.884Z'))
  assert.deepEqual(p.pagine.map((x) => [x.larghezza, x.altezza]), [[1208, 3722], [800, 5000]]); assert.ok(p.pagine.every((x) => x.url.startsWith('https://storage.hivetoon.com/')))
})
test('Hive: capitolo a pagamento, pagina ancora del capitolo di prima e pagine mancanti non si salvano', () => {
  const c = hive.leggi(leggi('hive-chiuso.html'), HIVE + '/chapter-149'); assert.equal(c.tipo, 'altro'); assert.match((c as { motivo: string }).motivo, /a pagamento/)
  assert.deepEqual(hive.leggi(leggi('hive-capitolo.html'), HIVE + '/chapter-1'), { tipo: 'altro' })
  assert.equal(hive.leggi(leggi('hive-capitolo.html').replace('data-reader-index="1"', 'data-reader-index="2"'), HIVE + '/chapter-0').tipo, 'altro')
})
test('KS: serie e capitolo si leggono come gli altri siti Madara', () => {
  const p = ks.leggi(leggi('ksgroup-serie.html'), KS); assert.ok(p.tipo === 'serie')
  assert.equal(p.serie.titolo, 'Tsuki no Ura no Tegami'); assert.deepEqual(p.serie.titoliAlt, ['月の裏の手紙']); assert.equal(p.serie.copertina, 'https://ksgroupscans.com/wp-content/uploads/2023/09/TSUKI-NO-URA.jpg')
  assert.deepEqual(p.capitoli.map((c) => [c.numero, c.accesso]), [['100', 'libero'], ['1', 'libero']]); assert.equal(p.capitoli[0]!.uscitoIl, Date.UTC(2026, 11, 16))
  const c = ks.leggi(leggi('ksgroup-capitolo.html'), KS + 'chapter-1/'); assert.ok(c.tipo === 'capitolo')
  assert.equal(c.serie.ref, p.serie.ref); assert.equal(c.serie.titolo, p.serie.titolo); assert.equal(c.capitolo.numero, '1'); assert.equal(c.capitolo.ref, p.capitoli[1]!.ref); assert.equal(c.capitolo.indirizzo, KS + 'chapter-1/')
  assert.equal(c.pagine.length, 2); assert.match(c.pagine[1]!.url, /^https:\/\/ksgroupscans\.com\/wp-content\/.*\/58\.jpg$/)
})
test('KS: immagini protette rifiutate con il motivo', () => {
  const p = ks.leggi('<div class="reading-content"></div><script id="chapter-protector-data"></script>', KS + 'chapter-1/'); assert.equal(p.tipo, 'altro'); assert.match((p as { motivo: string }).motivo, /protette/)
})
test('StoneScape: serie con copertina, capitoli mostrati e date relative', () => {
  const p = stone.leggi(leggi('stonescape-serie.html'), ST); assert.ok(p.tipo === 'serie')
  assert.equal(p.serie.titolo, 'Paper Comet Express 4040'); assert.equal(p.serie.copertina, 'https://stonescape.xyz/pub/covers/fd81acfd-373d-4b6b-9494-3e7b623893be.webp')
  assert.deepEqual(p.capitoli.map((c) => [c.numero, c.ref, c.uscitoIl]), [['115', 'paper-comet-express-4040/ch-115', ORA - 31 * 86_400_000], ['106', 'paper-comet-express-4040/ch-106', ORA - 41 * 86_400_000]])
})
test('StoneScape: finché manca una pagina dice quante ne mancano; caricate tutte, si salva', () => {
  const h = leggi('stonescape-capitolo.html'), p = stone.leggi(h, ST + '/ch-114'); assert.equal(p.tipo, 'altro'); assert.match((p as { motivo: string }).motivo, /1 su 2/)
  const c = stone.leggi(h.replace(/(max-width: 690px;">)<\/div>/, '$1<img class="s-page-image__surface" src="/pub/public-content/a/b/v1/due.webp" width="690" height="8220" alt="Page 2"></div>'), ST + '/ch-114'); assert.ok(c.tipo === 'capitolo')
  assert.equal(c.serie.titolo, 'Paper Comet Express 4040'); assert.equal(c.capitolo.numero, '114'); assert.equal(c.capitolo.ref, 'paper-comet-express-4040/ch-114')
  assert.deepEqual(c.pagine.map((x) => [x.url.slice(0, 43), x.altezza]), [['https://stonescape.xyz/pub/public-content/ad'.slice(0, 43), 9475], ['https://stonescape.xyz/pub/public-content/a/'.slice(0, 43), 8220]])
  assert.deepEqual(stone.leggi(h, ST + '/ch-115'), { tipo: 'altro' })
})
test('verifiche, elenchi generali e indirizzi estranei non sono né serie né capitoli', () => {
  for (const [c, u, f] of [[hive, HIVE, 'hive-serie.html'], [ks, KS, 'ksgroup-serie.html'], [stone, ST, 'stonescape-serie.html']] as const) {
    assert.deepEqual(c.leggi(VERIFICA, u), { tipo: 'altro' }); assert.deepEqual(c.leggi(leggi(f), new URL(u).origin + '/'), { tipo: 'altro' }); assert.deepEqual(c.leggi(leggi(f), u.replace(/\/\/[^/]+/, '//cattivo.test')), { tipo: 'altro' })
  }
})
test('i siti a mano sono nel pacchetto, quelli deprecati no', () => {
  for (const id of DEPRECATI) assert.ok(!pacchetto.fonti.some((f) => f.id === id), id)
  for (const id of ['hive', 'ksgroup', 'stonescape']) { const f = pacchetto.fonti.find((x) => x.id === id); assert.equal(f?.modo, 'mano'); assert.ok(f?.cattura && !f.crea) }
})
test('StoneScape: il titolo è quello della serie, non quello del logo', () => {
  const h = leggi('stonescape-serie.html'), con = (x: string) => stone.leggi(x, ST), logo = '<h1 class="s-logo">STONE <span>SCAPE</span></h1>'
  for (const p of [con(logo + h), con(h + logo)]) { assert.ok(p.tipo === 'serie'); assert.equal(p.serie.titolo, 'Paper Comet Express 4040') }
  const altro = stone.leggi((logo + h).replaceAll('Paper Comet Express 4040', 'Un nome cambiato'), ST); assert.ok(altro.tipo === 'serie'); assert.equal(altro.serie.titolo, 'Un nome cambiato')
  assert.deepEqual(con(logo), { tipo: 'altro' })
})
test('StoneScape: se mancano pagine dice all’app quali riquadri scorrere', () => {
  const p = stone.leggi(leggi('stonescape-capitolo.html'), ST + '/ch-114'); assert.equal((p as { scorri?: string }).scorri, '[data-page-number]')
})
test('ogni sito a mano ha la sua icona e una pagina di partenza che non rimanda altrove', () => {
  for (const f of pacchetto.fonti.filter((x) => x.modo === 'mano')) assert.match(f.logo ?? '', /^data:image\/webp;base64,[\w+/=]{100,}$/, f.id)
  assert.equal(hive.inizio, 'https://hivetoons.org/series/')
})
test('un indirizzo non cifrato dello stesso sito si apre cifrato, gli altri no', () => {
  const d = ['a.test', '*.a.test']; assert.equal(cifrato('http://a.test/series/?x=1', d), 'https://a.test/series/?x=1'); assert.equal(cifrato('http://www.a.test/', d), 'https://www.a.test/')
  for (const u of ['http://b.test/', 'http://a.test:8080/', 'file:///c', 'boh', 'http://u:p@a.test/']) assert.equal(cifrato(u, d), undefined, u)
})
test('dal solo indirizzo si riconosce la serie dei siti a mano, senza aprirli', () => {
  const c = (id: string) => pacchetto.fonti.find((f) => f.id === id)!.cattura!({ ora } as never).riconosci!
  assert.equal(c('asura')('https://asurascans.com/comics/paper-tiger'), 'paper-tiger'); assert.equal(c('asura')('https://asurascans.com/comics/paper-tiger-0a1b2c3d/chapter/4'), 'paper-tiger')
  assert.equal(c('hive')(HIVE + '/chapter-1'), 'midnight-canteen'); assert.equal(c('ksgroup')(KS), 'tsuki-no-ura-no-tegami'); assert.equal(c('stonescape')(ST), 'paper-comet-express-4040')
  for (const id of ['asura', 'hive', 'ksgroup', 'stonescape']) for (const u of ['https://altro.test/comics/a', 'https://asurascans.com/', '']) assert.equal(c(id)(u), null)
})
