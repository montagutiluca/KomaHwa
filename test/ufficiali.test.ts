import { test } from 'node:test'
import assert from 'node:assert/strict'
import { numeraEpisodi } from '../fonti/episodi.ts'
import { creaTapas } from '../fonti/tapas.ts'
import { creaMappa } from '../fonti/episodi.ts'
import { catturaTappytoon, creaTappytoon } from '../fonti/tappytoon.ts'
import { catturaWebtoon, creaWebtoon } from '../fonti/webtoon.ts'
import { reteFinta } from './aiuti.ts'

const E = new TextEncoder(), ORA = Date.parse('2026-12-24T20:00:00Z')
const finta = (p: Record<string, string>) => reteFinta((u) => E.encode(p[u] ?? assert.fail(u)))

test('numeri degli episodi: dal titolo se sono in ordine, altrimenti la posizione', () => {
  assert.deepEqual(numeraEpisodi(['Prologue', 'Episode 1', 'Ep. 2 - The Kite', 'Notice', 'Episode 3']), ['0', '1', '2', '2.1', '3'])
  assert.deepEqual(numeraEpisodi(['Episode 0', 'Episode 1', 'Episode 2']), ['0', '1', '2'])
  assert.deepEqual(numeraEpisodi(['[Season 1] Ep. 0', '[Season 1] Ep. 1', '[Season 2] Ep. 1'], [1, 2, 4]), ['1', '2', '4'])
  assert.deepEqual(numeraEpisodi(['Episode 1', 'Episode 2', 'Episode 1']), ['1', '2', '3']); assert.deepEqual(numeraEpisodi([]), [])
  assert.deepEqual(numeraEpisodi(['Episode 1', 'Episode 2', 'Episode 3 (Finale)', 'Special Episode 1', 'Special Episode 2 (End)']), ['1', '2', '3', '4', '5']); assert.deepEqual(numeraEpisodi(['Episode 1', 'Episode 2', 'Back on May 5']), ['1', '2', '2.1'])
})

// ---- Tapas
const TS = 'https://tapas.io/series/paper-tiger-bakery/info', elenco = (page: number, sort = '') => `https://tapas.io/series/777/episodes?page=${page}&sort=OLDEST&max_limit=20${sort}`
const tapasSerie = (n = 3) => `<meta property="og:image" content="https://us-a.tapas.io/sa/aa/cop.jpg" /><meta property="al:android:url" content="tapastic://series/777/info"><a class="title" href="/series/paper-tiger-bakery/info">Paper Tiger&#39;s Bakery</a><p class="episode-cnt">${n} episodes</p>`
const voce = (id: number, t: string, chiuso: '' | 'pay' | 'wuf' = '') => `<li class="js-tiara-tracking body__item" data-href="/episode/${id}" data-id="${id}"><div class="thumb__overlay js-thumb-overlay ${chiuso && 'thumb__overlay--locked'}"></div><a class="info__label">Episode ${id}</a><a class="info__title">${t}</a>${chiuso === 'wuf' ? '<i class="sp2-ico-clock-10"></i>' : ''}</li>`
const pezzo = (body: string, has_next: boolean) => JSON.stringify({ code: 200, data: { pagination: { has_next }, body } })
const mappa = (...s: string[]) => `<urlset>${s.map((x) => `<url><loc>https://tapas.io/series/${x}</loc></url>`).join('')}</urlset>`
const TAPAS = { [TS]: tapasSerie(), [elenco(1)]: pezzo(voce(11, 'Episode 0') + voce(12, 'Episode 1', 'wuf'), true), [elenco(2)]: pezzo(voce(13, 'Episode 2', 'pay'), false), 'https://tapas.io/sitemap-comic.xml': mappa('paper-tiger-bakery', 'tiger-lily', '123') }
test('Tapas: serie, e capitoli gratuiti distinti da quelli a pagamento o con attesa', async () => {
  const { rete } = finta(TAPAS), s = creaTapas(rete, () => ORA)
  assert.equal(s.riconosci(TS), 'paper-tiger-bakery'); assert.equal(s.riconosci('https://tapas.io/series/paper-tiger-bakery'), 'paper-tiger-bakery'); assert.equal(s.riconosci('https://tapas.io/episode/11'), null)
  assert.deepEqual(await s.serie('paper-tiger-bakery'), { sito: 'tapas', ref: 'paper-tiger-bakery', titolo: 'Paper Tiger\'s Bakery', titoliAlt: [], copertina: 'https://us-a.tapas.io/sa/aa/cop.jpg', indirizzo: TS })
  assert.deepEqual((await s.capitoli('paper-tiger-bakery')).map((c) => [c.ref, c.numero, c.accesso]), [['11', '0', 'libero'], ['12', '1', 'registrazione'], ['13', '2', 'pagamento']])
  await assert.rejects(s.serie('../x'), { motivo: 'formato' })
})
test('Tapas: se il numero di episodi non cambia l’elenco non si rilegge, per un giorno', async () => {
  let ora = ORA; const { rete, richieste } = finta(TAPAS), s = creaTapas(rete, () => ora)
  await s.capitoli('paper-tiger-bakery'); assert.equal(richieste.length, 3); assert.equal((await s.capitoli('paper-tiger-bakery')).length, 3); assert.equal(richieste.length, 4)
  ora += 25 * 3600_000; await s.capitoli('paper-tiger-bakery'); assert.equal(richieste.length, 7)
})
test('Tapas: la ricerca usa la mappa del sito, mai la pagina di ricerca', async () => {
  const { rete, richieste } = finta(TAPAS), s = creaTapas(rete, () => ORA)
  assert.deepEqual((await s.cerca('Paper TIGER')).map((x) => x.ref), ['paper-tiger-bakery']); assert.deepEqual(await s.cerca('zebra'), []); assert.equal(richieste.length, 2)
})
test('Tapas: pagine del capitolo; se è chiuso lo si dice', async () => {
  const img = (n: number) => `<img class="content__img js-lazy" data-src="https://us-a.tapas.io/pc/a-${n}.jpg?__token__=exp=1~hmac=a&amp;b=2">`
  const s = creaTapas(finta({ 'https://tapas.io/episode/11': img(0) + img(1), 'https://tapas.io/episode/13': '<div class="js-episode-viewer"></div>' }).rete, () => ORA)
  assert.deepEqual(await s.pagine('11'), [0, 1].map((n) => ({ url: `https://us-a.tapas.io/pc/a-${n}.jpg?__token__=exp=1~hmac=a&b=2` }))); await assert.rejects(s.pagine('13'), /a pagamento/)
})

// ---- Webtoon
const WL = 'https://www.webtoons.com/en/fantasy/lantern-fish/list?title_no=77', WV = 'https://www.webtoons.com/en/fantasy/lantern-fish/episode-2/viewer?title_no=77&episode_no=2'
const wSerie = `<link rel="canonical" href="${WL.replace('&', '&amp;')}" /><meta property="og:title" content="Lantern &amp; Fish" /><meta property="og:image" content="https://swebtoon-phinf.pstatic.net/a/77.png?type=crop540_540" />`
const wEp = JSON.stringify({ result: { episodeList: [1, 2].map((n) => ({ episodeNo: n, episodeTitle: 'Episode ' + n, viewerLink: `/en/fantasy/lantern-fish/episode-${n}/viewer?title_no=77&episode_no=${n}`, exposureDateMillis: 1000 * n })) } })
const wElenco = (...v: [number, string][]) => v.map(([n, t]) => `<a href="https://www.webtoons.com/en/fantasy/x/list?title_no=${n}" class="link _originals_title_a" data-title-no="${n}"><strong class="title">${t}</strong></a>`).join('')
const GIORNI = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'complete'], ELENCHI = Object.fromEntries(GIORNI.map((g, i) => [`https://www.webtoons.com/en/originals/${g}`, wElenco([i + 1, 'Serie ' + g], ...(i < 2 ? [[77, 'Lantern &amp; Fish'] as [number, string]] : []))]))
test('Webtoon: serie, capitoli in una sola richiesta e ricerca dagli elenchi pubblici', async () => {
  const { rete, richieste } = finta({ 'https://www.webtoons.com/episodeList?titleNo=77': wSerie, 'https://m.webtoons.com/api/v1/webtoon/77/episodes?pageSize=99999': wEp, ...ELENCHI }), s = creaWebtoon(rete, () => ORA)
  assert.equal(s.riconosci(WL), '77'); assert.equal(s.riconosci(WV), '77'); assert.equal(s.riconosci('https://www.webtoons.com/en/canvas/x/list?title_no=77'), null); assert.equal(s.riconosci('https://altro.test/list?title_no=77'), null)
  assert.deepEqual(await s.serie('77'), { sito: 'webtoon', ref: '77', titolo: 'Lantern & Fish', titoliAlt: [], copertina: 'https://swebtoon-phinf.pstatic.net/a/77.png?type=crop540_540', indirizzo: WL })
  assert.deepEqual((await s.capitoli('77'))[1], { ref: '77/2', numero: '2', titolo: 'Episode 2', uscitoIl: 2000, indirizzo: WV }); assert.equal(richieste.length, 2)
  const t = await s.cerca('lantern'); assert.deepEqual(t.map((x) => x.ref), ['77']); assert.equal(s.riconosci(t[0]!.indirizzo), '77'); await s.cerca('serie'); assert.equal(richieste.length, 10)
  await assert.rejects(s.pagine('77/2'), /a mano/)
})
test('Webtoon: il capitolo si legge dalla pagina aperta, con le immagini originali', () => {
  const c = catturaWebtoon(), img = (n: number) => `<img src="https://webtoons-static.pstatic.net/vuota.png" class="_images" data-url="https://webtoon-phinf.pstatic.net/b/${n}.jpg?type=q90">`
  const p = c.leggi(`<link rel="canonical" href="${WV}"/><a href="${WL}" class="subj" title="Lantern &amp; Fish">x</a><h1 class="subj_episode" title="Episode 2">Episode 2</h1>${img(1)}${img(2)}`, WV)
  assert.ok(p.tipo === 'capitolo'); assert.deepEqual([p.serie.ref, p.serie.titolo, p.serie.indirizzo, p.capitolo.ref, p.capitolo.numero], ['77', 'Lantern & Fish', WL, '77/2', '2']); assert.deepEqual(p.pagine, [1, 2].map((n) => ({ url: `https://webtoon-phinf.pstatic.net/b/${n}.jpg` })))
  const s = c.leggi(wSerie, WL); assert.ok(s.tipo === 'serie'); assert.equal(s.serie.titolo, 'Lantern & Fish'); assert.equal(c.leggi('<p>x</p>', 'https://www.webtoons.com/en/').tipo, 'altro'); assert.equal(c.leggi('<p>x</p>', WV).tipo, 'altro'); assert.equal(c.nellaPagina, true)
})

// ---- Tappytoon
const TP = 'https://www.tappytoon.com/en/book/umbrella-knight', cap = (id: number, order: number, isFree: boolean, x: object = {}) => ({ id, comicId: 9, order, title: 'Episode ' + (order + 1), subtitle: '', isPublished: true, isAccessible: true, isFree, willAccessibleAt: '2026-01-02T00:00:00Z', ...x })
const dati = (capitoli: object[]) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { initialState: { entities: { comics: { 9: { id: 9, category: 'comic', locale: 'en', title: 'Umbrella Knight', slug: 'umbrella-knight', coverImageUrl: 'https://image-repository-cdn.tappytoon.com/series/1/c.jpg' } }, chapters: Object.fromEntries(capitoli.map((c: any) => [c.id, c])) } } } })}</script>`
const TAPPY = dati([cap(502, 1, false), cap(501, 0, true), cap(503, 2, false, { isAccessible: false })])
test('Tappytoon: serie e capitoli dai dati della pagina, ricerca dalla mappa', async () => {
  const s = creaTappytoon(finta({ [TP]: TAPPY, 'https://www.tappytoon.com/sitemap-series.xml': `<loc>${TP}</loc><loc>https://www.tappytoon.com/fr/book/umbrella-knight</loc>` }).rete, () => ORA)
  assert.equal(s.riconosci(TP), 'umbrella-knight'); assert.equal(s.riconosci('https://www.tappytoon.com/fr/book/x'), null)
  assert.deepEqual(await s.serie('umbrella-knight'), { sito: 'tappytoon', ref: 'umbrella-knight', titolo: 'Umbrella Knight', titoliAlt: [], copertina: 'https://image-repository-cdn.tappytoon.com/series/1/c.jpg', indirizzo: TP })
  assert.deepEqual((await s.capitoli('umbrella-knight')).map((c) => [c.ref, c.numero, c.accesso, c.indirizzo]), [['501', '1', 'libero', 'https://www.tappytoon.com/en/chapters/501'], ['502', '2', 'pagamento', 'https://www.tappytoon.com/en/chapters/502']])
  assert.deepEqual((await s.cerca('umbrella')).map((x) => x.titolo), ['Umbrella Knight']); await assert.rejects(s.pagine('501'), /a mano/)
})
test('Tappytoon: il capitolo aperto si legge solo se la pagina mostra proprio quello, fino in fondo', () => {
  const c = catturaTappytoon(), U = 'https://www.tappytoon.com/en/chapters/501', img = (n: number, cap = 501) => `<div><img src="data:image/jpeg;base64,AA"><img src="https://content-repository-cdn.tappytoon.com/tappytoon:chapter:${cap}/high/rev-1/${n}.jpeg"></div>`
  const vuoto = '<div class="x" style="height: 8000px;"></div>', fondo = '<div><img src="https://static.tappytoon.com/assets/images/copyright/copyright_light.png?v=1"></div>', leggi = (h: string) => c.leggi(TAPPY + h, U)
  // In fondo al capitolo le pagine di mezzo non ci sono più: si ricavano dal numero dell'ultima.
  const p = leggi(img(1) + img(2) + vuoto + img(5) + img(6) + fondo); assert.ok(p.tipo === 'capitolo'); assert.equal(p.capitolo.numero, '1'); assert.equal(p.serie.ref, 'umbrella-knight')
  assert.deepEqual(p.pagine.map((x) => x.url), [1, 2, 3, 4, 5, 6].map((n) => `https://content-repository-cdn.tappytoon.com/tappytoon:chapter:501/high/rev-1/${n}.jpeg`))
  // Non ancora in fondo: mai un capitolo a metà.
  for (const h of [img(1) + img(2) + vuoto + fondo, img(1) + vuoto + img(4) + vuoto + fondo]) { const x = leggi(h); assert.ok(x.tipo === 'altro' && x.scorri && /fondo/.test(x.motivo!)) }
  // Sequenze che non tornano, o senza la fine: nulla da salvare.
  for (const h of [img(1) + img(2), img(3) + img(4) + fondo, img(1) + img(3) + fondo, img(1) + img(2).replace('rev-1', 'rev-2') + fondo, img(1, 777) + fondo, '']) assert.equal(leggi(h).tipo, 'altro')
  const vecchia = (n: number) => `<img src="https://content-repository-cdn.tappytoon.com/9/501/revision-1/720w-93q-${n}.jpg">`, v = leggi(vecchia(0) + vecchia(1) + fondo); assert.ok(v.tipo === 'capitolo'); assert.equal(v.pagine.length, 2)
  assert.equal(c.leggi(TAPPY + img(1, 777) + fondo, 'https://www.tappytoon.com/en/chapters/777').tipo, 'altro'); assert.equal(c.leggi(TAPPY, TP).tipo, 'serie')
  const chiuso = c.leggi(TAPPY, 'https://www.tappytoon.com/en/chapters/502'); assert.ok(chiuso.tipo === 'altro' && /pagamento/.test(chiuso.motivo!))
})
test('la ricerca dalla mappa non bada agli articoli, che alcuni indirizzi perdono', async () => {
  const lista = ['gardeners-secret-garden', 'the-kite', 'kite', 'red-kite-club', 'a'], cerca = creaMappa({ leggi: async () => lista.map((x) => `<loc>${x}</loc>`).join(''), slug: /<loc>([\w-]+)<\/loc>/g, ora: () => ORA, serie: async (ref) => ({ sito: 'x', ref, titolo: ref, titoliAlt: [], indirizzo: 'https://x.test/' + ref }) })
  const di = async (q: string) => (await cerca(q)).map((x) => x.ref)
  assert.deepEqual(await di("A Gardener's Secret Garden"), ['gardeners-secret-garden']); assert.deepEqual(await di('The Kite'), ['the-kite', 'kite', 'red-kite-club'], 'prima il titolo uguale'); assert.deepEqual(await di('Kite'), ['kite', 'the-kite', 'red-kite-club']); assert.deepEqual(await di('A'), ['a'])
})
