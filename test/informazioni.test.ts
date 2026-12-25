import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { InfoSerie, SerieTrovata, Sito } from '../comune/tipi.ts'
import { unisciInfo } from '../comune/info.ts'
import { creaAsura } from '../fonti/asura.ts'
import { creaAtsumaru } from '../fonti/atsumaru.ts'
import { creaDrake } from '../fonti/drake.ts'
import { creaFlame } from '../fonti/flame.ts'
import { creaGenz } from '../fonti/genz.ts'
import { informa } from '../fonti/html.ts'
import { creaMadara } from '../fonti/madara.ts'
import { creaMangaDex } from '../fonti/mangadex.ts'
import { creaMangaReader } from '../fonti/mangareader.ts'
import { creaTapas } from '../fonti/tapas.ts'
import { creaTappytoon } from '../fonti/tappytoon.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import { creaWebtoon } from '../fonti/webtoon.ts'
import { creaAggiornamento, creaInformazioni } from '../motore/aggiornamento.ts'
import type { Coda } from '../motore/coda.ts'
import { apriDb } from '../motore/db.ts'
import { creaLibreria } from '../motore/libreria.ts'
import type { Rete } from '../motore/rete.ts'
import { gruppiPagine, nomeTag } from '../web/testi.ts'
import { campione, reteFinta } from './aiuti.ts'

const ora = () => Date.UTC(2026, 11, 25), pagina = (t: string) => reteFinta(() => new TextEncoder().encode(t)).rete
const info = async (f: (r: Rete) => Sorgente, ref: string, t: string) => (await f(pagina(t)).serie(ref)).info

test('informa: stato, testo pulito, niente segnaposto', () => {
  assert.deepEqual(informa({ stato: 'OnGoing', sinossi: '<p>Un &amp; due.<br />Tre.</p><p>**Quattro** [qui](https://a.test)</p>', tag: ['Action', ' action ', 'Manhwa', ''], tipo: 'MANHWA', anno: '2021', autori: ['Updating', 'Uno', 'Uno', '2021'] }),
    { info: { pubblicazione: 'corso', sinossi: 'Un & due.\nTre.\n\nQuattro qui', tag: ['Action'], tipo: 'Manhwa', anno: 2021, autori: ['Uno'] } })
  assert.equal(informa({ sinossi: 'Storia.\n\n---\n**Links:** https://a.test' }).info?.sinossi, 'Storia.')
  for (const [a, b] of [['Completed', 'completa'], ['Hiatus', 'pausa'], ['Cancelled', 'interrotta'], ['Dropped', 'interrotta'], ['boh', undefined]] as const) assert.equal(informa({ stato: a, tag: ['x'] }).info?.pubblicazione, b)
  assert.deepEqual(informa({ stato: null, sinossi: ' ', tag: [], autori: ['-'] }), {})
})

test('Atsumaru: i tag che anticipano la trama restano fuori', async () => {
  assert.deepEqual(await info(creaAtsumaru, 'aB1', JSON.stringify({ mangaPage: { id: 'aB1', title: 'Il faro', status: 'Ongoing', type: 'Manwha', released: Date.UTC(2025, 0, 1), synopsis: 'Un *faro*.', genres: [{ name: 'Action' }], tags: [{ name: 'Sea', isSpoiler: false }, { name: 'Twin Brother', isSpoiler: true }], authors: [{ name: 'Uno' }] } })),
    { pubblicazione: 'corso', sinossi: 'Un faro.', tag: ['Action', 'Sea'], tipo: 'Manhwa', anno: 2025, autori: ['Uno'] })
})
test('MangaDex: sinossi in inglese, tipo dalla lingua originale', async () => {
  const id = '0bc90acb-ccc1-44ca-a34a-b9f3a73259d0', t = JSON.stringify({ data: { id, attributes: { title: { en: 'Il faro' }, altTitles: [], description: { it: 'Faro', en: 'Lighthouse' }, status: 'completed', year: 2020, originalLanguage: 'ko', tags: [{ attributes: { name: { en: 'Drama' } } }] }, relationships: [{ type: 'author', attributes: { name: 'Uno' } }] } })
  const r = reteFinta(() => new TextEncoder().encode(t)), s = await creaMangaDex(r.rete, { ora, attendi: async () => {} }).serie(id)
  assert.deepEqual(s.info, { pubblicazione: 'completa', sinossi: 'Lighthouse', tag: ['Drama'], tipo: 'Manhwa', anno: 2020, autori: ['Uno'] }); assert.match(r.richieste[0]!, /includes\[\]=author/)
})
test('Flame e Drake', async () => {
  const next = (v: object) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { series: v } } })}</script>`
  assert.deepEqual(await info((r) => creaFlame(r, ora), '5', next({ series_id: 5, title: 'Il faro', description: '<p class="x">Un faro.</p>', type: 'Manhwa', tags: ['Action'], author: ['Uno'], year: 2024, status: 'Hiatus' })), { pubblicazione: 'pausa', sinossi: 'Un faro.', tag: ['Action'], tipo: 'Manhwa', anno: 2024, autori: ['Uno'] })
  const pezzo = JSON.stringify(`x:{"series":${JSON.stringify({ title: 'Il faro', slug: 'il-faro', description: 'Un faro.', status: 'ONGOING', type: 'MANHUA', genres: [{ name: 'Fantasy' }], tags: [{ name: 'Sea' }] })}}`)
  assert.deepEqual(await info(creaDrake, 'il-faro', `<script>self.__next_f.push([1,${pezzo}])</script>`), { pubblicazione: 'corso', sinossi: 'Un faro.', tag: ['Fantasy', 'Sea'], tipo: 'Manhua' })
})
test('Madara e MangaReader', async () => {
  const riga = (n: string, v: string) => `<div class="post-content_item"><div class="summary-heading"> <h5> ${n} </h5> </div> <div class="summary-content"> ${v} </div> </div>`
  const m = `<div class="post-title"><h1>Il faro</h1></div>${riga('Author(s)', '<div class="author-content"> <a rel="tag">Uno</a> </div>')}${riga('Genre(s)', '<div class="genres-content"> <a href="x" rel="tag">Drama</a>, <a href="y" rel="tag">Josei</a> </div>')}${riga('Type', 'Manga')}${riga('Release', '<a rel="tag">2022</a>')}${riga('Status', 'OnGoing')}<div class="description-summary"> <div class="summary__content show-more"> <p>Un faro.</p><p>E il mare.</p> </div> <div class="c-content-readmore">Show more</div></div>`
  assert.deepEqual(await info((r) => creaMadara(r, ora, { sito: 'gdscans', base: 'https://gdscans.com', percorso: 'manga', ajax: true }), 'il-faro', m), { pubblicazione: 'corso', sinossi: 'Un faro.\n\nE il mare.', tag: ['Drama', 'Josei'], tipo: 'Manga', anno: 2022, autori: ['Uno'] })
  const v = (n: string, x: string) => `<div class="imptdt"> <h1> ${n} </h1> <i>${x}</i> </div>`
  const t = `<h1 class="entry-title">Il faro</h1><div class="imptdt"><div class="status"><i>Ongoing</i></div></div>${v('Type', 'Manhwa')}${v('Status', 'Completed')}${v('Released', '2026')}${v('Author', 'Uno')}<span class="mgen"><a rel="tag">Action</a> <a rel="tag">Drama</a></span><div class="entry-content entry-content-single" itemprop="description"> <p>Un faro.</p> </div>`
  assert.deepEqual(await info((r) => creaMangaReader(r, ora, { sito: 'thunder', base: 'https://en-thunderscans.com' }), 'il-faro', t), { pubblicazione: 'completa', sinossi: 'Un faro.', tag: ['Action', 'Drama'], tipo: 'Manhwa', anno: 2026, autori: ['Uno'] })
})
test('GenzToons', async () => {
  const casella = (n: string, v: string) => `<div class="p"><div class="text-xs">${n}</div> <div class="flex"> <span class="w-2"></span> <span class="b">${v}</span> </div></div>`
  assert.deepEqual(await info(creaGenz, 'il-faro', `<h1>Il faro</h1>${casella('Status', 'Ongoing')}${casella('Type', 'MANHWA')}<span class="t">Author</span> </div> <span class="r">Uno</span><p id="series-desc" class="x"> Un faro. </p><div id="chapters-list"></div>`), { pubblicazione: 'corso', sinossi: 'Un faro.', tipo: 'Manhwa', autori: ['Uno'] })
})
test('Tapas, Webtoon e Tappytoon', async () => {
  assert.deepEqual(await info((r) => creaTapas(r, ora), 'il-faro', '<a href="tapastic://series/7/info"></a><a class="title">Il faro</a><div class="creator"> <a class="creator__item x">Uno</a></div><div class="info-detail__row"> <a class="genre-btn js" href="g">Fantasy</a> </div><div class="altro"><a class="genre-btn">Horror</a></div><span class="description__body">Un faro.<br> <br> Fine.</span>'), { sinossi: 'Un faro.\n\nFine.', tag: ['Fantasy'], autori: ['Uno'] })
  const u = 'https://www.webtoons.com/en/fantasy/il-faro/list?title_no=7', w = (g: string) => `<meta property="og:title" content="Il faro" /><link rel="canonical" href="${u}" /><h2 class="genre g_fantasy">Fantasy</h2><div class="author_area"> Uno <button type="button">author info</button></div><p class="day_info"><span class="txt_ico_up">UP</span>${g}</p><p class="summary">Un faro. </p>`
  assert.deepEqual(await info((r) => creaWebtoon(r, ora), '7', w('EVERY MONDAY')), { pubblicazione: 'corso', sinossi: 'Un faro.', tag: ['Fantasy'], autori: ['Uno'] }); assert.equal((await info((r) => creaWebtoon(r, ora), '7', w('COMPLETED')))!.pubblicazione, 'completa')
  const c = { id: 9, category: 'comic', locale: 'en', title: 'Il faro', slug: 'il-faro', longDescription: 'Un faro.', isCompleted: false, isHiatus: false, genres: [{ name: 'Drama' }], authors: [{ name: 'Uno' }] }
  assert.deepEqual(await info((r) => creaTappytoon(r, ora), 'il-faro', `<script id="__NEXT_DATA__">${JSON.stringify({ props: { initialState: { entities: { comics: { 9: c } } } } })}</script>`), { pubblicazione: 'corso', sinossi: 'Un faro.', tag: ['Drama'], autori: ['Uno'] })
})
test('Asura: stato e generi dalla pagina aperta', () => {
  const h = new TextDecoder().decode(campione('asura-serie.html')), u = /https:\/\/asurascans\.com\/comics\/[\w-]+/.exec(h)?.[0] ?? 'https://asurascans.com/comics/the-cartographers-second-map-1a2b3c4d'
  const p = creaAsura(ora).leggi(h, u); assert.ok(p.tipo === 'serie'); assert.equal(p.serie.info?.pubblicazione, 'corso'); assert.ok(p.serie.info?.tag?.includes('Action')); assert.equal(p.serie.info?.tipo, 'Manhwa')
})

test('più fonti: ogni voce viene da quella più completa che ce l’ha', () => {
  assert.equal(unisciInfo([]), null); assert.equal(unisciInfo([{ nome: 'A', info: {} }]), null)
  assert.deepEqual(unisciInfo([{ nome: 'A', info: { pubblicazione: 'completa', autori: ['Uno'] } }, { nome: 'B', info: { pubblicazione: 'corso', sinossi: 'S', tag: ['x'] } }]), { pubblicazione: 'corso', sinossi: 'S', tag: ['x'], autori: ['Uno'], da: ['B', 'A'] })
})

const S = (titolo: string, sito: Sito, x: Partial<SerieTrovata> = {}): SerieTrovata => ({ sito, ref: 'r', titolo, titoliAlt: [], indirizzo: 'https://a.test', ...x })
function banco(schede: Record<string, () => SerieTrovata>) {
  const db = apriDb(':memory:'), m = { ora: 1e12 }, lette: string[] = [], l = creaLibreria({ db, ora: () => m.ora, manuale: () => false, accoda: () => {} }), pause: { sito: Sito; motivo: string }[] = []
  const coda = { stato: () => ({ pause }), pausa: (sito: Sito, motivo: string) => { pause.push({ sito, motivo }) } } as unknown as Coda
  const sorgenti = new Map(Object.entries(schede).map(([sito, f]) => [sito, { sito, capitoli: async () => [], serie: async () => { lette.push(sito); return f() } } as unknown as Sorgente]))
  const informazioni = creaInformazioni({ db, libreria: l, sorgenti, coda, ora: () => m.ora }), info = (sito: string) => JSON.parse(String(db.prepare('SELECT info FROM collegamento WHERE sito = ?').get(sito)!.info)) as InfoSerie | null
  return { db, m, l, lette, informazioni, info, aggiorna: creaAggiornamento({ db, libreria: l, sorgenti, coda, informazioni }) }
}

test('i nomi usati dalle fonti e la scelta del titolo', () => {
  const { l } = banco({}), id = l.aggiungi(S('Il faro', 'a', { titoliAlt: ['Mercusuar'] }), 'avvisa'); l.collega(id, S('Dal CSV', 'b'))
  assert.deepEqual(l.elenco({ ordine: 'titolo' })[0]!.nomi, []) // finché la fonte non risponde il suo nome non si sa
  l.completa(id, S('Il faro', 'a')); l.completa(id, S('The Lighthouse', 'b')); assert.deepEqual(l.elenco({ ordine: 'titolo' })[0]!.nomi, ['The Lighthouse'])
  l.scegliTitolo(id, 'The Lighthouse'); const r = l.elenco({ ordine: 'titolo' })[0]!; assert.equal(r.titolo, 'The Lighthouse'); assert.deepEqual(r.nomi, ['Il faro']); assert.deepEqual(new Set(r.titoliAlt), new Set(['Il faro', 'Mercusuar', 'Dal CSV']))
  l.completa(id, S('Il faro', 'a')); assert.equal(l.elenco({ ordine: 'titolo' })[0]!.titolo, 'The Lighthouse') // un controllo non annulla la scelta
  assert.throws(() => l.scegliTitolo(id, 'Inventato'), /nomi della serie/)
})
test('le informazioni si leggono una volta, poi ogni due settimane', async () => {
  const x = banco({ a: () => S('Il faro', 'a', { info: { sinossi: 'S' } }) }), id = x.l.aggiungi(S('Il faro', 'a'), 'avvisa')
  await x.aggiorna(id, () => true); assert.deepEqual(x.lette, ['a']); assert.deepEqual(x.info('a'), { sinossi: 'S' }) // anche se non c'è nulla di nuovo da leggere
  assert.equal(await x.informazioni(id), false); x.m.ora += 15 * 86_400_000; assert.equal(await x.informazioni(id), true); assert.equal(x.lette.length, 2)
  x.l.completa(id, S('Il faro', 'a')); assert.deepEqual(x.info('a'), { sinossi: 'S' }) // un capitolo salvato a mano non le porta: restano
})
test('se una fonte non dà le informazioni le altre arrivano, e non si insiste', async () => {
  const x = banco({ a: () => { throw new Error('giù') }, b: () => S('Il faro', 'b', { info: { tag: ['x'] } }) }), id = x.l.aggiungi(S('Il faro', 'a'), 'avvisa'); x.l.collega(id, S('Il faro', 'b'))
  const muto = console.error; console.error = () => {}
  try { assert.equal(await x.informazioni(id), true); assert.deepEqual(x.info('b'), { tag: ['x'] }); assert.equal(await x.informazioni(id), false); assert.equal(x.lette.filter((s) => s === 'a').length, 1) } finally { console.error = muto }
})

test('capitoli: gruppi di cinque pagine', () => {
  const n = Array.from({ length: 222 }, (_, i) => String(222 - i))
  assert.deepEqual(gruppiPagine(n, 10, 5), [[0, '222–173'], [5, '172–123'], [10, '122–73'], [15, '72–23'], [20, '22–1']].map(([pagina, nome]) => ({ pagina, nome })))
  assert.deepEqual(gruppiPagine(['3'], 10, 5), [{ pagina: 0, nome: '3' }]); assert.equal(nomeTag('Action'), 'Azione'); assert.equal(nomeTag('Overpowered Cook'), 'Overpowered Cook')
})
