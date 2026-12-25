import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { nomeSicuro } from '../comune/cbz.ts'
import { creaArchivio, nomeCapitolo } from '../motore/archivio.ts'
import { apriDb } from '../motore/db.ts'
import type { DatiCapitolo, SerieArchivio } from '../comune/tipi.ts'
import { campione, cartella } from './aiuti.ts'

const JPG = campione('a.jpg'), PNG = campione('a.png')
const S = (titolo: string, ref = titolo): SerieArchivio => ({ titolo, titoliAlt: ['Altro ' + titolo], collegamenti: [{ sito: 'flame', ref }] })
const D = (numero: string, extra: Partial<DatiCapitolo> = {}): DatiCapitolo => ({ numero, sito: 'flame', indirizzo: 'https://a.test/' + numero, pagine: [], ...extra })
async function nuovo(t: TestContext) { const c = join(cartella(t), 'Archivio'); const a = creaArchivio(c); await a.inizializza(); return { a, c } }
async function salva(a: Awaited<ReturnType<typeof nuovo>>['a'], s: SerieArchivio, numero: string, extra: Partial<DatiCapitolo> = {}) {
  const k = await a.prepara(s, numero, 'flame')
  const pagine = [await k.scrivi(0, JPG), await k.scrivi(1, PNG)]
  return k.concludi(D(numero, { pagine, ...extra }))
}

test('nomeSicuro produce nomi validi su Windows e Linux', () => {
  assert.doesNotMatch(nomeSicuro('A: B/C?'), /[<>:"/\\|?*\x00-\x1f]/)
  assert.equal(nomeSicuro('A: B/C?'), 'A B C')
  for (const n of ['CON', 'nul.txt', 'COM1', 'Fine...', '..', '.nascosto', '   ', '\\..\\..\\x', '가'.repeat(300), 'a'.repeat(400)]) {
    const s = nomeSicuro(n)
    assert.ok(s && !/[. ]$/.test(s) && !s.startsWith('.') && Buffer.byteLength(s) <= 180 && !/^(con|nul|com1)(\.|$)/i.test(s), `${n} -> ${s}`)
  }
})

test('nomeCapitolo ordina anche i decimali', () => {
  assert.equal(nomeCapitolo('139', 'flame'), '0139 [flame]')
  assert.equal(nomeCapitolo('139.5', 'drake'), '0139.5 [drake]')
})

test('la cartella definitiva compare solo alla fine', async (t) => {
  const { a, c } = await nuovo(t), k = await a.prepara(S('Prova'), '139', 'flame')
  const p = await k.scrivi(0, JPG), finale = join(c, 'Prova', '0139 [flame]')
  assert.deepEqual({ ...p, impronta: p.impronta.length }, { file: '001.jpg', larghezza: 37, altezza: 53, impronta: 64, byte: JPG.length })
  assert.equal(existsSync(finale), false)
  assert.equal(await k.concludi(D('139', { pagine: [p] })), 'Prova/0139 [flame]')
  assert.deepEqual(readdirSync(finale).sort(), ['001.jpg', 'capitolo.json'])
  assert.deepEqual(new Uint8Array(readFileSync(join(finale, '001.jpg'))), JPG)
  assert.deepEqual(readdirSync(join(c, 'Prova')).sort(), ['0139 [flame]', 'serie.json'])
})

test('un file che non è un’immagine non entra e un capitolo incompleto non si conclude', async (t) => {
  const { a } = await nuovo(t), k = await a.prepara(S('Prova'), '1', 'flame')
  await assert.rejects(k.scrivi(0, new TextEncoder().encode('<html>')), /immagine/)
  await assert.rejects(k.concludi(D('1')), /pagine/)
  await assert.rejects(k.concludi(D('1', { pagine: [{ file: '001.jpg', larghezza: 1, altezza: 1, impronta: 'x' }] })), /pagine/)
})

test('annulla e pulisci non lasciano cartelle provvisorie', async (t) => {
  const { a, c } = await nuovo(t)
  const k = await a.prepara(S('Prova'), '1', 'flame'); await k.scrivi(0, JPG); await k.annulla()
  const j = await a.prepara(S('Prova'), '2', 'flame'); await j.scrivi(0, JPG)
  assert.equal(readdirSync(join(c, 'Prova')).filter((x) => x.startsWith('.parziale-')).length, 1)
  await a.pulisci()
  assert.deepEqual(readdirSync(join(c, 'Prova')), ['serie.json'])
})

test('nessun titolo o percorso esce dall’archivio', async (t) => {
  const { a, c } = await nuovo(t)
  const p = await salva(a, S('..\\..\\x'), '1')
  assert.ok(existsSync(join(c, p, 'capitolo.json'))); assert.doesNotMatch(p, /\.\./)
  for (const x of ['../fuori', '..', '.', '', 'C:\\Windows', '/etc']) await assert.rejects(a.cestina(x), /Percorso/, x)
  await assert.rejects(a.prepara({ ...S('x'), cartella: '../fuori' }, '1', 'flame'), /Percorso/)
})

test('serie diverse con lo stesso nome hanno cartelle diverse, la stessa serie riusa la sua', async (t) => {
  const { a } = await nuovo(t)
  assert.equal(await salva(a, S('A?', 'uno'), '1'), 'A/0001 [flame]')
  assert.equal(await salva(a, S('A*', 'due'), '1'), 'A (2)/0001 [flame]')
  assert.equal(await salva(a, S('A?', 'uno'), '2'), 'A/0002 [flame]')
  assert.equal(await salva(a, S('A?', 'uno'), '2'), 'A/0002 [flame] (2)')
})

test('cestina sposta nel cestino dell’archivio o usa quello del sistema', async (t) => {
  const { a, c } = await nuovo(t), p = await salva(a, S('A'), '1')
  await a.cestina(p)
  assert.equal(existsSync(join(c, p)), false)
  const giorno = readdirSync(join(c, '.cestino'))[0]!
  assert.ok(existsSync(join(c, '.cestino', giorno, p, '001.jpg')))
  const visti: string[] = [], b = creaArchivio(c, async (x) => { visti.push(x) })
  await b.cestina('A'); assert.deepEqual(visti, [join(c, 'A')])
})

test('ricostruisci ricrea serie, capitoli, pagine e tagli e segnala gli scarti', async (t) => {
  const { a, c } = await nuovo(t)
  await salva(a, S('Uno'), '139', { titolo: 'T', gruppo: 'G', uscitoIl: 5, tagli: [{ pagina: 1, da: 10, a: 20 }] })
  await salva(a, S('Uno'), '139.5'); await salva(a, S('Due'), '1')
  mkdirSync(join(c, 'Uno', '.parziale-x')); mkdirSync(join(c, 'Uno', '0200 [flame]')); mkdirSync(join(c, 'Senza serie'))
  await salva(a, S('Due'), '7'); rmSync(join(c, 'Due', '0007 [flame]', '002.png'))
  await salva(a, S('Due'), '8'); writeFileSync(join(c, 'Due', '0008 [flame]', 'capitolo.json'), '{rotto')
  const db = apriDb(':memory:'), r = await a.ricostruisci(db)
  assert.equal(r.serie, 2); assert.equal(r.capitoli, 3)
  assert.deepEqual(r.scartati.sort(), ['Due/0007 [flame]', 'Due/0008 [flame]', 'Senza serie', 'Uno/.parziale-x', 'Uno/0200 [flame]'])
  assert.deepEqual({ ...db.prepare("SELECT s.titolo s, s.titoliAlt alt, s.cartella, c.numero, c.ordine, c.titolo t, c.uscitoIl, k.gruppo, k.stato, k.cartella k FROM serie s JOIN capitolo c ON c.serie = s.id JOIN copia k ON k.capitolo = c.id WHERE c.numero = '139'").get() },
    { s: 'Uno', alt: '["Altro Uno"]', cartella: 'Uno', numero: '139', ordine: 139, t: 'T', uscitoIl: 5, gruppo: 'G', stato: 'archiviata', k: 'Uno/0139 [flame]' })
  assert.deepEqual(db.prepare('SELECT p.ordine, p.file, t.da, t.a FROM taglio t JOIN pagina p ON p.id = t.pagina').all().map((x) => ({ ...x })), [{ ordine: 1, file: '002.png', da: 10, a: 20 }])
  assert.equal(db.prepare("SELECT ref FROM collegamento WHERE ref = 'Due'").get()?.ref, 'Due')
  const foto = () => JSON.stringify(['serie', 'collegamento', 'capitolo', 'copia', 'pagina', 'taglio'].map((x) => db.prepare(`SELECT * FROM ${x}`).all()))
  const prima = foto(); await a.ricostruisci(db); assert.equal(foto(), prima, 'ripetere non cambia nulla')
})

test('archivio assente: pronto è falso, nulla viene creato e il database non cambia', async (t) => {
  const { a, c } = await nuovo(t); await salva(a, S('Uno'), '1')
  const db = apriDb(':memory:'); await a.ricostruisci(db)
  const foto = () => JSON.stringify(db.prepare('SELECT * FROM copia').all()), prima = foto()
  assert.equal(await a.pronto(), true)
  renameSync(c, c + '-via')
  assert.equal(await a.pronto(), false)
  mkdirSync(c); assert.equal(await a.pronto(), false, 'una cartella vuota al suo posto non è l’archivio')
  await assert.rejects(a.prepara(S('Uno'), '2', 'flame'), /non raggiungibile/)
  await assert.rejects(a.ricostruisci(db), /non raggiungibile/)
  assert.deepEqual(readdirSync(c), []); assert.equal(foto(), prima)
})

test('spazioLibero risponde in byte', async (t) => { const { a } = await nuovo(t); assert.ok(await a.spazioLibero() > 1e6) })

test('due serie omonime preparate insieme non si mescolano', async (t) => {
  const { a } = await nuovo(t)
  const k = await Promise.all([a.prepara(S('A?', 'uno'), '1', 'flame'), a.prepara(S('A*', 'due'), '1', 'flame')])
  assert.deepEqual(k.map((x) => x.cartellaSerie).sort(), ['A', 'A (2)'])
})
test('il Cestino del NAS si svuota dopo 30 giorni; il resto non si tocca', async (t) => {
  const c = cartella(t), a = creaArchivio(c); await a.inizializza()
  for (const g of ['2026-10-01', '2026-11-23', '2026-11-24', '2026-12-24', 'appunti']) { mkdirSync(join(c, '.cestino', g, 'Serie'), { recursive: true }); writeFileSync(join(c, '.cestino', g, 'Serie', 'x.jpg'), 'x') }
  mkdirSync(join(c, '2026-01-01')); assert.equal(await a.svuotaCestino(new Date(2026, 10, 24, 12).getTime()), 2)
  assert.deepEqual(readdirSync(join(c, '.cestino')).sort(), ['2026-11-24', '2026-12-24', 'appunti']); assert.ok(existsSync(join(c, '2026-01-01')))
  const w = creaArchivio(c, async () => {}); assert.equal(await w.svuotaCestino(Date.now() + 1e12), 0)
})
