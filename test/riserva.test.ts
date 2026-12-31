import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creaAqua } from '../fonti/aqua.ts'
import { RIFIUTATI } from '../fonti/deprecati.ts'
import pacchetto from '../fonti/indice.ts'
import { creaWeeb } from '../fonti/weeb.ts'
import { campione, reteFinta } from './aiuti.ts'

const ORA = Date.UTC(2026, 11, 31, 12), ora = () => ORA, da = (m: Record<string, string>) => reteFinta((u) => campione(m[u] ?? assert.fail(u)))
const formato = (e: Error & { motivo?: string }) => { assert.equal(e.motivo, 'formato', String(e)); return true }
const W = 'https://weebcentral.com', ID = '01ABCDEFGHJKMNPQRSTVWXYZ01', C = '01ABCDEFGHJKMNPQRSTVWXYZ13', A = 'https://aquamanga.io/manga/the-harbour/'
const info = { pubblicazione: 'corso', sinossi: 'Un porto.\n\nE la nebbia.', tag: ['Drama', 'Fantasy'], tipo: 'Manhwa', anno: 2021, autori: ['Uno', 'Due'] }

test('Weeb Central: serie, capitoli, pagine e ricerca', async () => {
  const f = creaWeeb(da({ [`${W}/series/${ID}`]: 'weeb-serie.html', [`${W}/series/${ID}/full-chapter-list`]: 'weeb-capitoli.html', [`${W}/chapters/${C}/images?is_prev=False&current_page=1&reading_style=long_strip`]: 'weeb-pagine.html', [`${W}/search/data?limit=32&offset=0&text=the+fog&sort=Best+Match&order=Descending&official=Any&anime=Any&adult=Any&display_mode=Full+Display`]: 'weeb-cerca.html' }).rete)
  assert.deepEqual(await f.serie(ID), { sito: 'weeb', ref: ID, titolo: 'The Harbour & the Fog', titoliAlt: ['Fog Harbour', '안개 항구'], copertina: `https://temp.compsci88.com/cover/fallback/${ID}.jpg`, indirizzo: `${W}/series/${ID}`, info })
  assert.deepEqual(await f.capitoli(ID), [{ ref: C, numero: '12.5', uscitoIl: Date.UTC(2026, 11, 30, 4, 44, 36, 792), indirizzo: `${W}/chapters/${C}`, accesso: 'libero' }, { ref: '01ABCDEFGHJKMNPQRSTVWXYZ12', numero: '12', uscitoIl: Date.UTC(2026, 11, 23, 14, 7, 11, 95), indirizzo: `${W}/chapters/01ABCDEFGHJKMNPQRSTVWXYZ12`, accesso: 'libero' }])
  assert.deepEqual(await f.pagine(C), [{ url: 'https://scans.lastation.us/manga/The-Harbour/0012-001.png' }, { url: 'https://official.lowee.us/manga/The-Harbour/0012-002.png' }])
  const t = await f.cerca(' the fog '); assert.deepEqual(t.map((x) => [x.ref, x.titolo]), [[ID, 'The Harbour & the Fog'], ['01ABCDEFGHJKMNPQRSTVWXYZ02', 'Fog']]); assert.ok(t.every((x) => !x.copertina && !x.miniatura), 'le copertine stanno su un server che vuole dieci secondi fra una e l’altra')
})
test('Weeb Central: dieci secondi fra un’immagine e l’altra, come chiede il suo server', () => { assert.equal(creaWeeb(da({}).rete).pausa, 10_000) })
test('Weeb Central: indirizzi', () => {
  const f = creaWeeb(da({}).rete); assert.equal(f.riconosci(`${W}/series/${ID}/The-Harbour`), ID); assert.equal(f.riconosci(`${W}/series/${ID}`), ID); for (const u of [`${W}/chapters/${C}`, `${W}/series/x`, `https://cattivo.test/series/${ID}`]) assert.equal(f.riconosci(u), null)
})
test('Aqua Manga: serie e capitoli dalla stessa pagina', async () => {
  const f = creaAqua(da({ [A]: 'aqua-serie.html' }).rete, ora)
  assert.deepEqual(await f.serie('the-harbour'), { sito: 'aqua', ref: 'the-harbour', titolo: 'The Harbour & the Fog', titoliAlt: ['Fog Harbour', '안개 항구'], copertina: 'https://aquamanga.io/wp-content/uploads/2026/10/harbour-hd.png', indirizzo: A, info: { ...info, pubblicazione: 'pausa', tag: ['Drama'], autori: ['Uno', 'Due', 'Tre'] } })
  assert.deepEqual(await f.capitoli('the-harbour'), [{ ref: 'the-harbour/chapter-12-5', numero: '12.5', uscitoIl: ORA - 2 * 86_400_000, indirizzo: A + 'chapter-12-5/', accesso: 'libero' }, { ref: 'the-harbour/chapter-12', numero: '12', uscitoIl: Date.UTC(2026, 9, 23), indirizzo: A + 'chapter-12/', accesso: 'libero' }])
  assert.equal(f.riconosci(A + 'chapter-12/'), 'the-harbour')
})
test('fonti di riserva: pagina cambiata = errore di formato; riferimenti estranei = nessuna richiesta', async () => {
  const vuota = () => reteFinta(() => new TextEncoder().encode('<html></html>'))
  for (const [f, s, c] of [[creaWeeb(vuota().rete), ID, C], [creaAqua(vuota().rete, ora), 'x', 'x/chapter-1']] as const) for (const p of [f.serie(s), f.capitoli(s), f.pagine(c)]) await assert.rejects(p, formato)
  const r = vuota(); for (const f of [creaWeeb(r.rete), creaAqua(r.rete, ora)]) for (const x of ['../x', 'x/../../y', 'x?y=1', 'https://a.test/', '']) for (const p of [f.serie(x), f.capitoli(x), f.pagine(x)]) await assert.rejects(p, formato)
  assert.equal(r.richieste.length, 0)
})
test('le due fonti di riserva sono nel pacchetto, automatiche e con l’icona', () => { for (const id of ['weeb', 'aqua']) { const f = pacchetto.fonti.find((x) => x.id === id); assert.equal(f?.modo, 'auto'); assert.match(f?.logo ?? '', /^data:image\/webp;base64,[\w+/=]{100,}$/) } })
test('i siti che hanno rifiutato i programmi non sono fra le fonti', () => {
  assert.equal(new Set(RIFIUTATI.map((r) => r.dominio)).size, RIFIUTATI.length)
  const c = { rete: reteFinta(() => new Uint8Array()).rete, ora, attendi: async () => {} }, domini = pacchetto.fonti.flatMap((f) => [...f.crea?.(c).domini ?? [], ...f.cattura?.(c).domini ?? []])
  assert.ok(domini.length > 10); for (const r of RIFIUTATI) { assert.ok(r.motivo.length > 10, r.nome); assert.ok(!domini.some((d) => d.includes(r.dominio)), r.nome) }
})
