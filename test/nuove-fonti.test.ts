import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creaAtsumaru } from '../fonti/atsumaru.ts'
import { creaDeathToll } from '../fonti/deathtoll.ts'
import { creaDrake } from '../fonti/drake.ts'
import { creaGenz } from '../fonti/genz.ts'
import { decodifica, leggiData, leggiNumero, testo } from '../fonti/html.ts'
import { creaMadara } from '../fonti/madara.ts'
import { creaMangaReader } from '../fonti/mangareader.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import { campione, reteFinta } from './aiuti.ts'

const ORA = Date.UTC(2026, 11, 24, 12), ora = () => ORA
const da = (m: Record<string, string>) => reteFinta((u) => campione(m[u] ?? assert.fail(u)))
const errore = (motivo: string, testo = /./) => (e: Error & { motivo?: string }) => { assert.equal(e.motivo, motivo, String(e)); assert.match(e.message, testo); return true }

test('html: entità, date e numeri come li scrivono i siti', () => {
  assert.equal(decodifica('A &amp; B&#8217;s &#x27;x&#x27; &quot;y&quot; &hellip;&nbsp;z'), 'A & B’s \'x\' "y" … z'); assert.equal(testo(' <b>Uno</b>\n  <i>due</i> '), 'Uno due')
  assert.equal(leggiData('December 6, 2026', ORA), Date.UTC(2026, 11, 6)); assert.equal(leggiData('2026.12.04', ORA), Date.UTC(2026, 11, 4)); assert.equal(leggiData('3 hours ago', ORA), ORA - 3 * 3600_000); assert.equal(leggiData('2 days ago', ORA), ORA - 48 * 3600_000); assert.equal(leggiData('boh', ORA), undefined)
  for (const [t, n, r] of [['Ch.12.2', '12.2', undefined], ['Chapter 634.5', '634.5', undefined], ['Chapter 130 - Part 26: The Deputy (5)', '130', 'Part 26: The Deputy (5)'], ['Vol.4 Chapter 22: Battle', '22', 'Battle'], ['Episode 007', '7', undefined], ['S2 - 14', '14', undefined], ['Prologue', 'Prologue', undefined]] as const) assert.deepEqual(leggiNumero(t), { numero: n, ...(r && { titolo: r }) }, t)
})

// ---- Drake
const DRAKE = 'https://drakecomic.net', SD = DRAKE + '/series/comic/thunderous-gardener'
const drake = (extra: Record<string, string> = {}) => { const r = da({ [SD]: 'drake-serie.html', [SD + '/chapter/1']: 'drake-capitolo.html', [SD + '/chapter/89']: 'drake-capitolo.html', [DRAKE + '/series?q=stormy%20gardener']: 'drake-cerca.html', [DRAKE + '/feed.xml']: 'drake-feed.xml', ...extra }); return { r, f: creaDrake(r.rete) } }
test('Drake: serie, ricerca e indirizzi', async () => {
  const { f } = drake(); assert.equal(f.riconosci(SD + '/chapter/89'), 'thunderous-gardener'); assert.equal(f.riconosci('https://drakecomic.org/series/comic/thunderous-gardener'), 'thunderous-gardener'); assert.equal(f.riconosci(DRAKE + '/series/novel/x'), null)
  const s = await f.serie('thunderous-gardener'); assert.equal(s.titolo, 'Thunderous Gardener'); assert.equal(s.titoliAlt[0], 'Stormy Gardener'); assert.equal(s.titoliAlt.length, new Set(s.titoliAlt).size); assert.equal(s.copertina, DRAKE + '/uploads/series/thunderous-gardener/cover.webp')
  assert.deepEqual((await f.cerca('stormy gardener')).map((x) => [x.ref, x.titolo]), [['thunderous-gardener', 'Thunderous Gardener']])
})
test('Drake: la pagina della serie si ferma a 100 capitoli, il resto arriva da un capitolo', async () => {
  const { f, r } = drake(), c = await f.capitoli('thunderous-gardener'); assert.deepEqual(c.map((x) => x.numero), ['1', '2', '3', '330', '331']); assert.equal(r.richieste.length, 2)
  assert.deepEqual(c[0], { ref: 'thunderous-gardener/1', numero: '1', uscitoIl: Date.parse('2025-09-08T06:17:33.000Z'), indirizzo: SD + '/chapter/1', accesso: 'libero' })
})
test('Drake: pagine con misure; capitoli a pagamento e immagini protette non si scaricano', async () => {
  const p = await drake().f.pagine('thunderous-gardener/89'); assert.equal(p.length, 3); assert.deepEqual(p[0], { url: DRAKE + '/uploads/series/thunderous-gardener/c9900/p0001.webp', larghezza: 800, altezza: 12125 })
  const con = (a: string, b: string) => creaDrake(reteFinta((u) => new TextEncoder().encode(new TextDecoder().decode(campione(u.includes('/chapter/') ? 'drake-capitolo.html' : 'drake-serie.html')).replaceAll(a, b))).rete)
  await assert.rejects(con('\\"isEncrypted\\":false', '\\"isEncrypted\\":true').pagine('thunderous-gardener/89'), errore('formato', /protette/)); await assert.rejects(con('\\"isRedacted\\":false', '\\"isRedacted\\":true').pagine('thunderous-gardener/89'), errore('formato', /pagamento/))
  const c = await con('\\"isLocked\\":false,\\"coinPrice\\":0,\\"hasAccess\\":true', '\\"isLocked\\":true,\\"coinPrice\\":50,\\"hasAccess\\":false').capitoli('thunderous-gardener'); assert.equal(c.at(-1)!.accesso, 'pagamento')
})
test('Drake: le ultime uscite dicono quali serie aprire', async () => { const u = await drake().f.uscite!(); assert.ok(u.serie.has('my-borrowed-road-to-the-moon')); assert.ok(u.dal <= Math.min(...u.serie.values())) })

// ---- Atsumaru
const AT = 'https://atsu.moe'
const atsu = () => { const r = reteFinta((u) => campione(u.startsWith(AT + '/collections/manga/documents/search?') ? 'atsumaru-cerca.json' : ({ [AT + '/api/manga/page?id=jWWxe']: 'atsumaru-serie.json', [AT + '/api/manga/info?mangaId=jWWxe']: 'atsumaru-capitoli.json', [AT + '/api/read/chapter?mangaId=jWWxe&chapterId=S1PZUA']: 'atsumaru-capitolo.json' })[u] ?? assert.fail(u))); return { r, f: creaAtsumaru(r.rete) } }
test('Atsumaru: serie e ricerca, senza romanzi', async () => {
  const { f } = atsu(); assert.equal(f.riconosci(AT + '/manga/jWWxe'), 'jWWxe'); assert.equal(f.riconosci(AT + '/read/jWWxe/S1PZUA'), 'jWWxe'); assert.equal(f.riconosci(AT + '/user/x'), null)
  const s = await f.serie('jWWxe'); assert.equal(s.titolo, 'Baker\'s Comeback (Remake)'); assert.equal(s.copertina, 'https://cdn.atsu.moe/static/posters/xL71e3t8MaWdE2dv.jpg'); assert.ok(s.titoliAlt.includes('Baker\'s Comeback'))
  assert.deepEqual((await f.cerca('baker')).map((x) => x.ref), ['b4Lb'])
})
test('Atsumaru: ogni gruppo è una copia; i mezzi capitoli doppi si scartano', async () => {
  const c = await atsu().f.capitoli('jWWxe'); assert.deepEqual([...new Set(c.map((x) => x.numero))].sort(), ['209', '210', '211', '275']); assert.ok(!c.some((x) => x.gruppo === 'Gamma'))
  assert.deepEqual(new Set(c.filter((x) => x.numero === '210').map((x) => x.gruppo)), new Set(['Asura', 'Delta', 'Beta', 'Epsilon', 'Alpha'])); assert.ok(c.every((x) => x.ref.startsWith('jWWxe/') && x.accesso !== 'pagamento'))
})
test('Atsumaru: pagine dal CDN con misure', async () => { const p = await atsu().f.pagine('jWWxe/S1PZUA'); assert.deepEqual(p[0], { url: 'https://cdn.atsu.moe/static/pages/S1PZUA/0.jpeg', larghezza: 720, altezza: 18280 }); assert.equal(p.length, 3) })
test('Atsumaru: un capitolo elencato senza pagine non esiste più', async () => {
  const v = JSON.parse(Buffer.from(campione('atsumaru-capitoli.json')).toString()), vuoto = { ...v.chapters[0], id: 'Vuoto1', number: 300, pageCount: 0 }; v.chapters.push(vuoto)
  const r = reteFinta((u) => u.includes('/api/manga/info') ? Buffer.from(JSON.stringify(v)) : u.includes('/api/read/') ? Buffer.from('{"readChapter":{"id":"Vuoto1","pages":[]}}') : campione('atsumaru-serie.json')), f = creaAtsumaru(r.rete)
  assert.ok(!(await f.capitoli('jWWxe')).some((c) => c.numero === '300')); await assert.rejects(f.pagine('jWWxe/Vuoto1'), /non ha pagine/)
})

// ---- Madara
const GD = 'https://gdscans.com', SR = GD + '/manga/kumo-shounen/'
const madara = (m: Record<string, string>, o = { sito: 'gdscans', base: GD, percorso: 'manga', ajax: true }) => { const r = da(m); return { r, f: creaMadara(r.rete, ora, o) } }
test('Madara: serie, ricerca e capitoli con i volumi nell’indirizzo', async () => {
  const { f, r } = madara({ [SR]: 'madara-gdscans-serie.html', [SR + 'ajax/chapters/']: 'madara-gdscans-capitoli.html', [GD + '/?s=shounen&post_type=wp-manga']: 'madara-gdscans-cerca.html' }); assert.equal(f.riconosci(SR + 'volume-4/ch-16/'), 'kumo-shounen'); assert.equal(f.riconosci(GD + '/altro/x/'), null)
  const s = await f.serie('kumo-shounen'); assert.equal(s.titolo, 'Kumo wo Atsumeru Shounen'); assert.equal(s.copertina, GD + '/wp-content/uploads/2024/11/Kumo_Cover_Webp.webp'); assert.ok(s.titoliAlt.some((t) => t.startsWith('The Boy Who Gathers Clouds')))
  const c = await f.capitoli('kumo-shounen'); assert.equal(c.length, 25); assert.deepEqual(c[0], { ref: 'kumo-shounen/volume-4/ch-18', numero: '18', uscitoIl: Date.UTC(2026, 11, 6), indirizzo: SR + 'volume-4/ch-18/', accesso: 'libero' }); assert.equal(c.at(-1)!.numero, '1.1'); assert.deepEqual(r.metodi.at(-1), 'POST')
  const t = await f.cerca('shounen'); assert.equal(t[0]!.ref, 'kumo-shounen'); assert.ok(t[0]!.miniatura!.includes('193x278'))
})
test('Madara: pagine nell’elenco o già pronte nello script', async () => {
  const p = await madara({ [SR + 'volume-4/ch-16/']: 'madara-gdscans-capitolo.html' }).f.pagine('kumo-shounen/volume-4/ch-16'); assert.equal(p.length, 3); assert.match(p[0]!.url, /^https:\/\/gdscans\.com\/.*\/000\.webp$/)
  const T = 'https://tritinia.org'; const q = await madara({ [T + '/manga/x/ch-15/']: 'madara-tritinia-capitolo.html' }, { sito: 'tritinia', base: T, percorso: 'manga', ajax: true }).f.pagine('x/ch-15'); assert.equal(q.length, 4); assert.match(q[0]!.url, /000-\(2\)\.png$/)
})
test('Madara: registrazione, romanzi e immagini protette', async () => {
  const G = 'https://gourmetsupremacy.com', o = { sito: 'gourmet', base: G, percorso: 'project', ajax: false }, S = G + '/project/the-retired-captain-opens-a-bookshop/'
  const c = await madara({ [S]: 'madara-gourmet-serie.html' }, o).f.capitoli('the-retired-captain-opens-a-bookshop'); assert.deepEqual(c.map((x) => [x.numero, x.accesso]), [['130', 'registrazione'], ['1', 'libero']])
  await assert.rejects(madara({ [S + 'chapter-1/']: 'madara-romanzo.html' }, o).f.pagine('the-retired-captain-opens-a-bookshop/chapter-1'), errore('formato', /^È un romanzo in testo: KomaHwa archivia solo capitoli a immagini$/)); await assert.rejects(madara({ [G + '/project/b/chapter-8/']: 'madara-protetto.html' }, o).f.pagine('b/chapter-8'), errore('formato', /protette/))
})

// ---- MangaReader
const TH = { sito: 'thunder', base: 'https://en-thunderscans.com' }, VI = { sito: 'violet', base: 'https://violetmanga.com' }
test('MangaReader: serie, ricerca, capitoli liberi e a pagamento', async () => {
  const t = creaMangaReader(da({ [TH.base + '/comics/12-steps-my-own-stage/']: 'reader-thunder-serie.html', [TH.base + '/?s=steps']: 'reader-thunder-cerca.html' }).rete, ora, TH); assert.equal(t.riconosci(TH.base + '/comics/12-steps-my-own-stage/'), '12-steps-my-own-stage'); assert.equal(t.riconosci(TH.base + '/12-steps-my-own-stage-chapter-1/'), null)
  const s = await t.serie('12-steps-my-own-stage'); assert.equal(s.titolo, '12 Steps: My Own Stage'); assert.deepEqual(s.titoliAlt, ['12 걸음 : 나만의 무대']); assert.ok(s.copertina!.endsWith('.webp')); assert.deepEqual((await t.cerca('steps')).map((x) => x.ref), ['12-steps-my-own-stage'])
  const c = await t.capitoli('12-steps-my-own-stage'); assert.deepEqual(c[0], { ref: '12-steps-my-own-stage-chapter-6', numero: '6', uscitoIl: Date.UTC(2026, 11, 3), indirizzo: TH.base + '/12-steps-my-own-stage-chapter-6/', accesso: 'libero' })
  const S = VI.base + '/comics/anyone-can-bake-the-moon/', v = await creaMangaReader(da({ [S]: 'reader-violet-serie.html' }).rete, ora, VI).capitoli('anyone-can-bake-the-moon'); assert.deepEqual(v.map((x) => [x.numero, x.accesso]), [['103', 'pagamento'], ['102', 'libero'], ['101', 'libero'], ['1', 'libero']]); assert.equal(v[0]!.indirizzo, S)
})
test('MangaReader: pagine del capitolo; una bloccata non fa richieste', async () => {
  const r = da({ [TH.base + '/12-steps-my-own-stage-chapter-1/']: 'reader-thunder-capitolo.html' }), t = creaMangaReader(r.rete, ora, TH), p = await t.pagine('12-steps-my-own-stage-chapter-1'); assert.equal(p.length, 3); assert.ok(p[0]!.url.endsWith('/0001_44a42ee7.jpg'))
  await assert.rejects(t.pagine('bloccato:990088'), errore('formato', /pagamento/)); assert.equal(r.richieste.length, 1)
})

// ---- GenzToons
test('GenzToons: serie, ricerca, capitoli e pagine', async () => {
  const G = 'https://genztoons.net', S = 'even-the-moon-keeper-takes-the-night-bus', r = da({ [`${G}/${S}`]: 'genz-serie.html', [`${G}/?_chapters_html=1&series_uid=144fafe84c4&series_slug=${S}`]: 'genz-capitoli.json', [`${G}/${S}-chapter-1`]: 'genz-capitolo.html', [`${G}/?browse&q=keeper`]: 'genz-cerca.html' }), f = creaGenz(r.rete)
  assert.equal(f.riconosci(`${G}/${S}`), S); assert.equal(f.riconosci(`${G}/${S}-chapter-1`), S); assert.equal(f.riconosci(`${G}/recently-updated`), null); const s = await f.serie(S); assert.equal(s.titolo, 'Even the Moon Keeper Takes the Night Bus'); assert.ok(s.copertina!.startsWith('https://wsrv.nl/'))
  assert.deepEqual((await f.cerca('keeper')).map((x) => x.ref), [S]); const c = await f.capitoli(S); assert.deepEqual(c.map((x) => [x.numero, x.accesso]), [['114', 'pagamento'], ['113', 'pagamento'], ['2', 'libero'], ['1', 'libero']]); assert.equal(c[3]!.uscitoIl, 1742641817000)
  const p = await f.pagine(`${S}-chapter-1`); assert.equal(p.length, 3); assert.equal(p[0]!.url, 'https://cdn.meowing.org/uploads/kYKvw4v2MrF')
  const senza = creaGenz(reteFinta((u) => u.includes('_chapters_html') ? new TextEncoder().encode('{"success":true,"chapter_count":0,"rows_html":""}') : campione('genz-serie.html')).rete); assert.deepEqual(await senza.capitoli(S), []) // il sito dichiara che non ce ne sono
  await assert.rejects(creaGenz(reteFinta(() => new TextEncoder().encode('<script>window.__READER_LOCKED__ = true</script>')).rete).pagine(`${S}-chapter-114`), errore('formato', /pagamento/))
})

// ---- Death Toll
test('Death Toll: serie, elenco, capitoli dal lettore e pagine nascoste escluse', async () => {
  const D = 'https://reader.deathtollscans.net', S = 'the_chronicle_of_nine_harbors', r = da({ [`${D}/series/${S}/`]: 'deathtoll-serie.html', [`${D}/read/${S}/en/4/21/`]: 'deathtoll-capitolo.html', [D + '/directory/']: 'deathtoll-elenco.html', [D + '/directory/2/']: 'deathtoll-elenco.html' }), f = creaDeathToll(r.rete, ora)
  assert.equal(f.riconosci(`${D}/read/${S}/en/4/21/page/1`), S); const s = await f.serie(S); assert.equal(s.titolo, 'The Chronicle of Nine Harbors'); assert.ok(s.copertina!.endsWith('/thumb_v1.jpg'))
  const c = await f.capitoli(S); assert.deepEqual(c[0], { ref: S + '/en/4/22', numero: '22', titolo: 'Storm at the Pier ④', uscitoIl: Date.UTC(2026, 11, 4), indirizzo: `${D}/read/${S}/en/4/22/`, accesso: 'libero' })
  const p = await f.pagine(S + '/en/4/21'); assert.equal(p.length, 2); assert.equal(p[0]!.larghezza, 1662); assert.ok(!p[0]!.url.includes(' '))
  assert.deepEqual((await f.cerca('gentle')).map((x) => x.titolo), ['A Gentle Tide']); await f.cerca('diary'); assert.equal(r.richieste.filter((x) => x.includes('directory')).length, 2)
})

test('ogni nuova fonte: pagina cambiata = errore di formato; riferimenti estranei = nessuna richiesta', async () => {
  const vuota = () => reteFinta(() => new TextEncoder().encode('<html></html>')), tutte = (r: ReturnType<typeof vuota>): Sorgente[] => [creaDrake(r.rete), creaAtsumaru(r.rete), creaMadara(r.rete, ora, { sito: 'gdscans', base: GD, percorso: 'manga', ajax: true }), creaMangaReader(r.rete, ora, TH), creaGenz(r.rete), creaDeathToll(r.rete, ora)]
  const cap = ['x/1', 'x/y', 'x/ch-1', 'x-chapter-1', 'x-chapter-1', 'x/en/0/1']
  for (const [i, f] of tutte(vuota()).entries()) for (const [n, p] of Object.entries({ serie: f.serie('x'), capitoli: f.capitoli('x'), pagine: f.pagine(cap[i]!) })) await assert.rejects(p, errore('formato'), `${f.sito} ${n}`)
  const r = vuota(); for (const f of tutte(r)) for (const x of ['../x', 'x/../../y', 'x?y=1', 'https://a.test/', '']) { await assert.rejects(f.serie(x), errore('formato'), f.sito); await assert.rejects(f.pagine(x), errore('formato'), f.sito) }
  assert.equal(r.richieste.length, 0)
})
test('MangaReader: i romanzi in testo non compaiono nella ricerca, anche se il titolo parla di romanzi il fumetto resta', async () => {
  const carta = (slug: string, titolo: string, segno = '') => `<div class="bsx"> <a href="${TH.base}/comics/${slug}/" title="${titolo}"> <div class="limit">${segno}<img src="${TH.base}/a.webp"/></div></a></div>`
  const html = carta('level-up-novel', 'Level Up [Novel]', '<span class="novelabel"><i class="fas fa-book"></i> Novel</span>') + carta('my-novel-life', 'My Novel Life')
  assert.deepEqual((await creaMangaReader(reteFinta(() => new TextEncoder().encode(html)).rete, ora, TH).cerca('novel')).map((s) => s.ref), ['my-novel-life'])
})
test('Madara: capitoli messi nel riquadro dei video, tutti e senza immagini del sito', async () => {
  const B = 'https://manhuaplus.com', u = B + '/manga/paper-mountain/chapter-3862/', html = (dentro: string) => `<img src="/logo.png"><div class="reading-content"><input id="wp-manga-current-chap"><div class="chapter-video-frame" id="chapter-video-frame">${dentro}</div></div><div class="entry-header footer" id="manga-reading-nav-foot"><img src="/altra.png"></div>`
  const f = (h: string) => creaMadara(reteFinta((x) => { assert.equal(x, u); return new TextEncoder().encode(h) }).rete, ora, { sito: 'manhuaplus', base: B, percorso: 'manga', ajax: false }).pagine('paper-mountain/chapter-3862')
  assert.deepEqual(await f(html('<p><img decoding="async" src="https://cdn.manhuaplus.com/a/1.jpg" alt="1"><br /></p><div><img src="https://cdn.manhuaplus.com/a/2.jpg"></div>')), [1, 2].map((n) => ({ url: `https://cdn.manhuaplus.com/a/${n}.jpg` })))
  await assert.rejects(f(html('')), /formato previsto/)
})

test('Atsumaru: elenchi molto distanziati, ricerca svelta', async () => {
  const pause: [string, number | undefined][] = [], f = creaAtsumaru({ async chiedi(_: string, u: string, l: { pausa?: number }) { pause.push([u, l.pausa]); return { corpo: campione(u.includes('/search?') ? 'atsumaru-cerca.json' : u.includes('/api/read/') ? 'atsumaru-capitolo.json' : u.includes('/info') ? 'atsumaru-capitoli.json' : 'atsumaru-serie.json'), tipo: 'application/json', daCache: false } }, async invia() {} } as unknown as Parameters<typeof creaAtsumaru>[0])
  await f.cerca('x'); await f.capitoli('jWWxe'); await f.pagine('jWWxe/abc')
  assert.deepEqual(pause.map(([, p]) => p), [0, 5000, 5000, 5000]); assert.equal(f.pausa, 2000)
})

const elencoAtsu = (pages: object[]) => creaAtsumaru(reteFinta(() => Buffer.from(JSON.stringify({ readChapter: { id: 'Cap1', pages } }))).rete).pagine('Serie1/Cap1')
const pagAtsu = (i: number, x: object = {}) => ({ id: `Cap1-${i}`, number: i, image: `/static/pages/Cap1/${'cafe'[i]}.webp`, width: 800, height: 1000 + i, ...x })
test('Atsumaru: un elenco di pagine in disordine non si scarica e si riprova dopo un’ora', async () => {
  const buono = [0, 1, 2, 3].map((i) => pagAtsu(i)); assert.deepEqual((await elencoAtsu(buono)).map((p) => p.altezza), [1000, 1001, 1002, 1003])
  assert.equal((await elencoAtsu(buono.map(({ id: _, ...p }) => p))).length, 4, 'senza codici bastano i numeri')
  assert.equal((await elencoAtsu([0, 1, 3].map((i) => pagAtsu(i)))).length, 3, 'un numero saltato non cambia l’ordine')
  assert.equal((await elencoAtsu([1, 2, 3].map((i, n) => pagAtsu(i, { number: n })))).length, 3, 'i codici possono partire da 1 (Atsumaru, 29 dicembre 2026)')
  const casi: Record<string, object[]> = {
    'due vicine scambiate': [1, 3, 2].map((i, n) => pagAtsu(i, { number: n })),
    'numeri mancanti': [2, 0, 3, 1].map((i) => pagAtsu(i, { number: undefined })), 'numeri vuoti': [2, 0, 3, 1].map((i) => pagAtsu(i, { number: null })), 'numeri tutti uguali': [2, 0, 3, 1].map((i) => pagAtsu(i, { number: 0 })),
    'numeri che smentiscono i codici': [2, 0, 3, 1].map((i, n) => pagAtsu(i, { number: n })), 'arrivate mescolate': [2, 0, 3, 1].map((i) => pagAtsu(i)),
  }
  for (const [nome, pagine] of Object.entries(casi)) await assert.rejects(elencoAtsu(pagine), (e: Error & { riprovaTra?: number; rimanda?: boolean }) => { errore('limite', /ordine/)(e); assert.deepEqual([e.riprovaTra, e.rimanda], [3600_000, true], nome); return true }, nome)
})
