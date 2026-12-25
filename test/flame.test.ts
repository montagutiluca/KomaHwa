import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creaFlame } from '../fonti/flame.ts'
import { numeroPulito } from '../comune/numero.ts'
import { reteFinta, campione } from './aiuti.ts'

const PAGINE = { 'https://flamecomics.xyz/series/512': 'flame-serie.html', 'https://flamecomics.xyz/series/512/63347c845ca18bc7': 'flame-capitolo.html', 'https://flamecomics.xyz/browse': 'flame-elenco.html' }
const nuova = () => { const r = reteFinta((u) => campione(PAGINE[u as keyof typeof PAGINE] ?? assert.fail(u))); return { r, f: creaFlame(r.rete, () => 0) } }

test('numeroPulito', () => {
  for (const [a, b] of [['139.00', '139'], ['139.50', '139.5'], ['0139', '139'], [139.5, '139.5'], ['0', '0'], [' 12 ', '12'], ['100', '100']] as const) assert.equal(numeroPulito(a), b)
})
test('Flame riconosce gli indirizzi delle serie', () => {
  const { f } = nuova()
  assert.equal(f.riconosci('https://flamecomics.xyz/series/512'), '512'); assert.equal(f.riconosci('https://www.flamecomics.xyz/series/512/63347c845ca18bc7?x=1'), '512')
  for (const x of ['https://altro.test/series/512', 'https://flamecomics.xyz/browse', 'ciao']) assert.equal(f.riconosci(x), null)
})
test('Flame: serie con titoli alternativi e copertina', async () => {
  const { info, ...s } = await nuova().f.serie('512'); assert.equal(info?.pubblicazione, 'corso')
  assert.deepEqual(s, { sito: 'flame', ref: '512', titolo: 'The King of Kites Who Returned to Floor 2', titoliAlt: ['2층으로 돌아온 연의 왕', 'The Kite King who Went Back to Floor 2', 'Kite King Returned to Floor 2'], copertina: 'https://cdn.flamecomics.xyz/uploads/images/series/512/thumbnail.webp', indirizzo: 'https://flamecomics.xyz/series/512' })
})
test('Flame: capitoli con numero pulito e data in millisecondi', async () => {
  const c = await nuova().f.capitoli('512')
  assert.deepEqual(c.map((x) => x.numero), ['140', '139', '138'])
  assert.deepEqual(c[1], { ref: '512/63347c845ca18bc7', numero: '139', uscitoIl: 1797270574000, indirizzo: 'https://flamecomics.xyz/series/512/63347c845ca18bc7' })
})
test('Flame: pagine del capitolo in ordine, con misure e senza banner', async () => {
  const p = await nuova().f.pagine('512/63347c845ca18bc7')
  assert.equal(p.length, 3); assert.deepEqual(p[0], { url: 'https://cdn.flamecomics.xyz/uploads/images/series/512/63347c845ca18bc7/KOK-139-00.jpg', larghezza: 1778, altezza: 1000 })
  assert.ok(p.every((x) => !x.url.includes('/assets/')))
})
test('Flame: la ricerca ignora accenti e maiuscole e scarica l’elenco una volta', async () => {
  const { r, f } = nuova()
  assert.deepEqual((await f.cerca('KÌNG of kites')).map((x) => x.ref), ['512']); assert.deepEqual(await f.cerca('zzz'), []); assert.equal(r.richieste.length, 1)
})
test('Flame: una pagina cambiata dà un errore di formato', async () => {
  const f = creaFlame(reteFinta(() => new TextEncoder().encode('<html></html>')).rete, () => 0)
  for (const p of [f.serie('512'), f.capitoli('512'), f.pagine('512/ab'), f.cerca('x')]) await assert.rejects(p, { motivo: 'formato' })
})
test('Flame rifiuta riferimenti che non sono suoi', async () => { const { f, r } = nuova(); await assert.rejects(f.serie('../x')); await assert.rejects(f.pagine('512/../../x')); assert.equal(r.richieste.length, 0) })
test('i romanzi in testo, che nell’elenco hanno un numero d’altro tipo, non compaiono nella ricerca', async () => {
  const series = [{ series_id: 152, title: 'Gardening With The Gods', type: 'Manhwa', cover: 'a.webp' }, { novel_id: 10, title: 'Gardening with the Gods', type: 'Web Novel', cover: 'a.webp' }, { novel_id: 12, title: "I'm a Small God, Please Don't Wake Me", type: 'Web Novel' }]
  const f = creaFlame(reteFinta(() => new TextEncoder().encode(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { series } } })}</script>`)).rete, () => 0)
  assert.deepEqual((await f.cerca('god')).map((s) => s.ref), ['152'])
})
test('se nessuna serie dell’elenco ha il numero, il formato è cambiato', async () => {
  const f = creaFlame(reteFinta(() => new TextEncoder().encode('<script id="__NEXT_DATA__">{"props":{"pageProps":{"series":[{"id":1,"title":"God"}]}}}</script>')).rete, () => 0)
  await assert.rejects(f.cerca('god'), /formato previsto/)
})
