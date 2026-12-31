import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { altezzeParti, risparmio } from '../comune/compressione.ts'
import type { DatiCapitolo } from '../comune/tipi.ts'
import { creaArchivio, registraPagine } from '../motore/archivio.ts'
import { creaCompressione, type Compressione } from '../motore/comprimi.ts'
import { apriDb } from '../motore/db.ts'
import { misureDi } from '../motore/qualita.ts'
import { creaTagli, type Tagli } from '../motore/tagli.ts'
import { avifFinto, cartella, jpegFinto } from './aiuti.ts'
import { JPG, nuova } from './mondo.ts'

const MIN = 60_000
const jpeg = (l: number, h: number, segno: number, byte = 4000) => { const f = jpegFinto(l, h, segno), b = new Uint8Array(byte); b.set(f.subarray(0, -2)); b.set([0xff, 0xd9], byte - 2); return b }
/** Una serie con un capitolo di pagine JPEG vere sul disco. */
async function banco(t: TestContext, o: { altezze?: number[]; byte?: number[] } = {}) {
  const radice = join(cartella(t), 'A'); mkdirSync(radice); const archivio = creaArchivio(radice); await archivio.inizializza(); const db = apriDb(':memory:'); t.after(() => db.close()); let ora = 100 * MIN, avvisi = 0
  const tagli: Tagli = creaTagli({ db, archivio, ritagliata: (k) => c.arrivata(k) }), c: Compressione = creaCompressione({ db, tagli, ora: () => ora, cambiata: () => { avvisi++ } })
  const capitolo = async (serie: number, id: number, altezze = o.altezze ?? [1000, 2000, 3000]) => {
    db.prepare("INSERT OR IGNORE INTO serie (id, titolo, stato, cartella) VALUES (?, ?, 'lettura', ?)").run(serie, 'S' + serie, 'S' + serie); db.prepare('INSERT OR IGNORE INTO collegamento (serie, sito, ref) VALUES (?, ?, ?)').run(serie, 'flame', 'r' + serie)
    db.prepare('INSERT INTO capitolo (id, serie, numero, ordine) VALUES (?, ?, ?, ?)').run(id, serie, String(id), id); db.prepare("INSERT INTO copia (id, capitolo, sito) VALUES (?, ?, 'flame')").run(id, id)
    const k = await archivio.prepara({ titolo: 'S' + serie, titoliAlt: [], cartella: 'S' + serie, collegamenti: [{ sito: 'flame', ref: 'r' + serie }] }, String(id), 'flame'), pagine = []
    for (const [i, h] of altezze.entries()) pagine.push(await k.scrivi(i, jpeg(800, h, id * 10 + i, o.byte?.[i])))
    const d: DatiCapitolo = { numero: String(id), sito: 'flame', indirizzo: 'https://a.test/', pagine }; registraPagine(db, id, await k.concludi(d), d)
  }
  await capitolo(1, 1)
  const dir = (id = 1) => join(radice, String(db.prepare('SELECT cartella FROM copia WHERE id = ?').get(id)!.cartella)), json = (id = 1) => JSON.parse(readFileSync(join(dir(id), 'capitolo.json'), 'utf8')) as DatiCapitolo
  const pag = (id = 1) => db.prepare('SELECT id, ordine, file, altezza, impronta, byte FROM pagina WHERE copia = ? ORDER BY ordine').all(id) as { id: number; ordine: number; file: string; altezza: number; impronta: string; byte: number }[]
  /** Fa quello che fa il browser: prende, converte, consegna. */
  const lavora = async (chi = 'x', posti = 99) => { const r = c.prendi(chi, posti, false); for (const p of r.pagine) await c.consegna(p.id, p.impronta, [avifFinto(p.larghezza, p.altezza, 1000)]); return r.pagine.length }
  const cestino = () => existsSync(join(radice, '.cestino')) ? (readdirSync(join(radice, '.cestino'), { recursive: true }) as string[]).filter((x) => /\.\w+$/.test(x)).length : 0
  return { db, archivio, tagli, c, capitolo, dir, json, pag, lavora, cestino, passa: (m: number) => { ora += m }, avvisi: () => avvisi }
}

test('dividere: solo le pagine che superano il limite, dove la riga è più uniforme', () => {
  assert.deepEqual(altezzeParti(800, 16383, () => 0), [16383]); assert.deepEqual(altezzeParti(800, 20000, () => 5), [10000, 10000])
  assert.deepEqual(altezzeParti(800, 20000, (y) => y === 9700 ? 0 : 50), [9700, 10300])
  const tre = altezzeParti(800, 41398, (y) => y % 97); assert.equal(tre.length, 3); assert.equal(tre.reduce((a, b) => a + b), 41398); assert.ok(tre.every((h) => h <= 16383))
  assert.ok(altezzeParti(2400, 27000, () => 0).every((h) => h * 2400 <= 17e6)) // larga e alta: la memoria conta
})
test('stima: quanto si libera, mai sotto zero', () => { assert.equal(risparmio(800, 10000, 2_400_000), 1_800_000); assert.equal(risparmio(800, 10000, 500_000), 0) })

test('comprimere: file, capitolo.json e libreria restano d’accordo, l’originale va nel Cestino', async (t) => {
  const b = await banco(t); b.c.aggiungi([1], 'cestino'); assert.equal(await b.lavora(), 3)
  assert.deepEqual(b.pag().map((p) => [p.file, p.altezza, p.byte]), [['001.avif', 1000, 1000], ['002.avif', 2000, 1000], ['003.avif', 3000, 1000]]); assert.deepEqual(b.json().pagine.map((p) => p.impronta), b.pag().map((p) => p.impronta))
  assert.deepEqual(readdirSync(b.dir()).toSorted(), ['001.avif', '002.avif', '003.avif', 'capitolo.json']); assert.equal(b.cestino(), 3); assert.equal(b.json().ritagliato, undefined); assert.ok(await b.archivio.intero('S1/' + b.dir().split(/[\\/]/).at(-1)))
  const g = b.c.stato().giro!; assert.deepEqual([g.pagine, g.fatte, g.lasciate, g.da, g.a], [3, 3, 0, 12000, 3000]); assert.ok(g.finito); assert.equal(b.c.prendi('x', 9, false).pagine.length, 0)
})
test('comprimere: con «elimina» l’originale non resta da nessuna parte', async (t) => { const b = await banco(t); b.c.aggiungi([1], 'elimina'); await b.lavora(); assert.equal(b.cestino(), 0); assert.equal(readdirSync(b.dir()).length, 4) })
test('comprimere: il voto della sorgente non cambia', async (t) => { const b = await banco(t), prima = misureDi(b.db, 1); b.c.aggiungi([1], 'elimina'); await b.lavora(); assert.deepEqual(misureDi(b.db, 1), prima); registraPagine(b.db, 1, String(b.db.prepare('SELECT cartella FROM copia').get()!.cartella), b.json()); assert.deepEqual(misureDi(b.db, 1), prima) })

test('non conviene: la pagina resta com’è e non si riprova', async (t) => {
  const b = await banco(t); b.c.aggiungi([1], 'cestino'); const [p, q] = b.c.prendi('x', 9, false).pagine
  await assert.rejects(b.c.consegna(p!.id, p!.impronta, [avifFinto(800, 1000, 3900)]), /leggera/); await assert.rejects(b.c.consegna(p!.id, p!.impronta, [avifFinto(800, 900, 100)]), /corrisponde/); await assert.rejects(b.c.consegna(p!.id, p!.impronta, [jpeg(800, 1000, 1, 100)]), /AVIF/); await assert.rejects(b.c.consegna(p!.id, q!.impronta, [avifFinto(800, 1000, 100)]), /cambiata/)
  assert.equal(b.pag()[0]!.file, '001.jpg'); assert.equal(b.cestino(), 0); b.c.lascia(p!.id, p!.impronta); b.passa(5 * MIN); assert.equal(await b.lavora('y'), 2); assert.equal(b.c.stato().giro!.lasciate, 1); assert.ok(b.c.stato().giro!.finito)
  b.c.aggiungi([1], 'cestino'); assert.equal(b.c.prendi('y', 9, false).pagine.length, 0)
})

test('pagina altissima divisa: ordine, tagli, punto di lettura e immagine nascosta seguono', async (t) => {
  const b = await banco(t, { altezze: [1000, 20000, 3000] }), [, alta, ultima] = b.pag()
  await b.tagli.aggiungi([{ pagina: alta!.id, da: 9000, a: 11000 }, { pagina: ultima!.id, da: 10, a: 20 }]); await b.tagli.nascondi(1, alta!.impronta, true)
  const punto = b.db.prepare('INSERT OR REPLACE INTO posizione VALUES (1, 1, ?, ?, 0)'); punto.run(1, 0.75); b.c.aggiungi([1], 'cestino')
  await b.c.consegna(alta!.id, alta!.impronta, [avifFinto(800, 10000, 900, 1), avifFinto(800, 10000, 900, 2)])
  assert.deepEqual(b.pag().map((p) => [p.ordine, p.file, p.altezza]), [[0, '001.jpg', 1000], [1, '002a.avif', 10000], [2, '002b.avif', 10000], [3, '003.jpg', 3000]]); assert.deepEqual(b.json().pagine.map((p) => p.file), b.pag().map((p) => p.file))
  assert.deepEqual(b.json().tagli, [{ pagina: 1, da: 9000, a: 10000 }, { pagina: 2, da: 0, a: 1000 }, { pagina: 3, da: 10, a: 20 }]); assert.equal(b.db.prepare('SELECT count(*) n FROM taglio').get()!.n, 3)
  assert.deepEqual({ ...b.db.prepare('SELECT pagina, frazione FROM posizione').get() }, { pagina: 2, frazione: 0.5 }); assert.equal(b.pag().some((p) => p.id === alta!.id), false)
  assert.equal(b.db.prepare('SELECT count(*) n FROM immagine_nascosta').get()!.n, 3); assert.ok(await b.archivio.intero('S1/' + b.dir().split(/[\\/]/).at(-1)))
  punto.run(3, 0.2); const prima = b.pag()[0]!; await b.c.consegna(prima.id, prima.impronta, [avifFinto(800, 1000, 900)]); assert.equal(b.db.prepare('SELECT pagina FROM posizione').get()!.pagina, 3)
})

test('un solo computer alla volta; se sparisce, dopo un po’ subentra un altro', async (t) => {
  const b = await banco(t); b.c.aggiungi([1], 'cestino'); assert.equal(b.c.prendi('a', 2, false).pagine.length, 2); assert.equal(b.c.prendi('a', 9, false).pagine.length, 1); const r = b.c.prendi('b', 9, false); assert.equal(r.pagine.length, 0); assert.ok(r.tra! > 0)
  b.passa(3 * MIN); assert.equal(b.c.prendi('b', 9, false).pagine.length, 3)
})
test('la serie che si sta leggendo aspetta', async (t) => {
  const b = await banco(t); await b.capitolo(2, 2); b.db.prepare('INSERT INTO posizione VALUES (1, 1, 0, 0, ?)').run(98 * MIN); b.c.aggiungi([1, 2], 'cestino')
  assert.equal(await b.lavora(), 3); assert.equal(b.pag(2)[0]!.file, '001.avif'); assert.equal(b.pag(1)[0]!.file, '001.jpg'); assert.equal(b.c.stato().attesa, 'lettura'); const r = b.c.prendi('x', 9, false); assert.ok(r.tra! > 0 && r.tra! <= 15 * MIN); b.passa(20 * MIN); assert.equal(await b.lavora(), 3)
})
test('pausa e ferma: non si perde nulla', async (t) => {
  const b = await banco(t); b.c.aggiungi([1], 'cestino'); b.c.sospendi(true); assert.equal(b.c.prendi('x', 9, false).pagine.length, 0); b.c.sospendi(false); assert.equal(b.c.prendi('x', 1, false).pagine.length, 1); b.c.ferma(); assert.equal(b.c.stato().giro, null); assert.equal(b.c.prendi('x', 9, false).pagine.length, 0); assert.equal(b.pag()[0]!.file, '001.jpg')
})
test('man mano: capitoli nuovi e ritagli, dopo le serie scelte e solo se la voce è accesa', async (t) => {
  const b = await banco(t); await b.capitolo(2, 2); await b.capitolo(3, 3); assert.equal(b.c.stato().auto, 'cestino'); b.c.arrivata(2); b.c.aggiungi([1], 'elimina')
  assert.deepEqual(b.c.prendi('x', 9, false).pagine.map((p) => b.db.prepare('SELECT copia FROM pagina WHERE id = ?').get(p.id)!.copia), [1, 1, 1, 2, 2, 2]); assert.equal(b.c.stato().giro!.pagine, 3)
  b.passa(5 * MIN); assert.equal(b.c.prendi('y', 9, true).pagine.length, 3) // da fuori casa solo le scelte
  b.c.automatica('no'); b.c.arrivata(3); assert.equal(b.db.prepare('SELECT count(*) n FROM comprimi WHERE copia = 3').get()!.n, 0); b.passa(5 * MIN); assert.equal(b.c.prendi('x', 9, false).pagine.length, 3)
})
test('spazio: per serie, quanto pesa e quanto si può liberare', async (t) => {
  const b = await banco(t, { altezze: [1000, 1000, 1000], byte: [400_000, 40_000, 100_000] }), s = b.c.spazio()
  assert.equal(s.usato, 540_000); assert.deepEqual(s.serie.map((x) => [x.id, x.capitoli, x.byte, x.libera, x.pagine]), [[1, 1, 540_000, 380_000, 3]]) // 60.000 byte stimati a pagina
})

test('ritaglio di una pagina: si comprime man mano e nel Cestino resta solo l’originale', async (t) => {
  const b = await banco(t), [p] = b.pag(), voto = misureDi(b.db, 1)!.resa; await b.tagli.riscrivi(p!.id, p!.impronta, jpeg(800, 500, 77, 9000), [{ da: 0, a: 500 }]); assert.equal(b.cestino(), 1); assert.ok(Math.abs(misureDi(b.db, 1)!.resa - voto) < voto * 0.1)
  assert.equal(await b.lavora(), 3); assert.deepEqual([b.cestino(), b.pag()[0]!.file, b.json().ritagliato], [3, '001.avif', true])
})
test('dal vivo: rotte, pagina consegnata in un solo invio e permesso al convertitore', async (t) => {
  const s = await nuova(t); s.m.immagine = (u) => /uno.*\/\d/.test(u) ? jpeg(800, 1200, u.length, 50_000) : JPG; const id = await s.aggiungi({ scarica: 'tutto' }); await s.pronta(id, 1)
  const x = await s.chiedi('GET', '/api/compressione/spazio'); assert.match(String(x.x.headers['content-security-policy']), /script-src 'self' 'wasm-unsafe-eval'/); assert.ok(x.j.usato > 0)
  const l = (await s.chiedi('POST', '/api/compressione/lavoro', { chi: 'pc', posti: 1, soloScelte: false })).j; assert.equal(l.pagine.length, 1); const p = l.pagine[0], avif = Buffer.from(avifFinto(p.larghezza, p.altezza, 120)), testate = { 'content-type': 'application/octet-stream', 'x-komahwa-impronta': p.impronta }
  assert.equal((await s.chiedi('PUT', `/api/pagine/${p.id}/avif`, avif, { ...testate, 'x-komahwa-parti': '60,59' })).x.statusCode, 400)
  const r = await s.chiedi('PUT', `/api/pagine/${p.id}/avif`, avif, { ...testate, 'x-komahwa-parti': '120' }); assert.equal(r.x.statusCode, 200, r.x.body); assert.equal((await s.chiedi('GET', `/api/pagine/${p.id}/file`)).x.headers['content-type'], 'image/avif')
  assert.equal((await s.chiedi('PATCH', '/api/compressione', { auto: 'no' })).x.statusCode, 200); assert.equal((await s.chiedi('GET', '/api/compressione')).j.auto, 'no')
})
