import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32 as crcNode } from 'node:zlib'
import { comicInfo, crc32, creaZip, nomeCbz } from '../comune/cbz.ts'
import { campione, cartella } from './aiuti.ts'

const T = new TextEncoder(), D = new TextDecoder()
const byte = async (b: Blob) => new Uint8Array(await b.arrayBuffer())
/** Legge un archivio dal suo indice, come fanno i lettori di fumetti. */
function leggi(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset), fine = b.length - 22; assert.equal(v.getUint32(fine, true), 0x06054b50)
  let p = v.getUint32(fine + 16, true); const r: { nome: string; dati: Uint8Array }[] = []
  for (let i = 0; i < v.getUint16(fine + 10, true); i++) {
    assert.equal(v.getUint32(p, true), 0x02014b50); const crc = v.getUint32(p + 16, true), n = v.getUint32(p + 24, true), l = v.getUint16(p + 28, true), q = v.getUint32(p + 42, true), nome = D.decode(b.subarray(p + 46, p + 46 + l))
    assert.equal(v.getUint32(q, true), 0x04034b50); assert.equal(v.getUint16(p + 8, true) & 0x800, 0x800, 'nomi in UTF-8'); const da = q + 30 + v.getUint16(q + 26, true) + v.getUint16(q + 28, true), dati = b.slice(da, da + n)
    assert.equal(crcNode(dati), crc); assert.equal(v.getUint32(q + 14, true), crc); r.push({ nome, dati }); p += 46 + l
  }
  return r
}
test('crc32 anche a pezzi', () => { const b = campione('a.jpg'); assert.equal(crc32(b), crcNode(b)); assert.equal(crc32(b.subarray(100), crc32(b.subarray(0, 100))), crcNode(b)) })
test('l’archivio contiene i file com’erano, nell’ordine; un CBZ può stare dentro uno ZIP', async () => {
  const z = creaZip(); z.aggiungi('001.jpg', campione('a.jpg')); z.aggiungi('002.png', campione('a.png')); z.aggiungi('ComicInfo.xml', T.encode('<x/>')); const c = z.chiudi()
  assert.deepEqual(leggi(await byte(c.blob)).map((x) => x.nome), ['001.jpg', '002.png', 'ComicInfo.xml']); assert.deepEqual(leggi(await byte(c.blob))[1]!.dati, campione('a.png')); assert.equal(c.crc, crcNode(await byte(c.blob)))
  const f = creaZip(); f.aggiungi('Però è così.cbz', c.blob, c.crc); const [d] = leggi(await byte(f.chiudi().blob)); assert.equal(d!.nome, 'Però è così.cbz'); assert.equal(leggi(d!.dati).length, 3)
})
test('oltre 4 GB si ferma con una spiegazione', () => { const z = creaZip(); assert.throws(() => z.aggiungi('x', { size: 5 * 1024 ** 3 } as Blob, 0), /meno capitoli/) })
test('ComicInfo: campi nell’ordine dello schema, testo pulito', () => {
  const x = comicInfo({ serie: 'Il "faro" & <mare>\u0001', numero: '12.5', titolo: 'L’onda', lingua: 'it', pagine: 3, uscitoIl: Date.UTC(2026, 0, 5, 12), indirizzo: 'https://esempio.test/a?b=1&c=2', gruppo: 'Gruppo' })
  assert.deepEqual([...x.matchAll(/<(\w+)>/g)].map((m) => m[1]), ['Title', 'Series', 'Number', 'Year', 'Month', 'Day', 'Web', 'PageCount', 'LanguageISO', 'ScanInformation']); assert.match(x, /<Series>Il &quot;faro&quot; &amp; &lt;mare&gt;<\/Series>/); assert.match(x, /b=1&amp;c=2/); assert.match(x, /<Day>5<\/Day>/)
  assert.deepEqual([...comicInfo({ serie: 'A', numero: '1', titolo: null, lingua: 'en', pagine: 1, uscitoIl: null, indirizzo: null }).matchAll(/<(\w+)>/g)].map((m) => m[1]), ['Series', 'Number', 'PageCount', 'LanguageISO'])
})
test('il nome del file va bene su ogni sistema e si ordina per numero', () => { assert.equal(nomeCbz('Chi: è?', '7'), 'Chi è - 0007.cbz'); assert.equal(nomeCbz('A', '12.5'), 'A - 0012.5.cbz'); assert.ok(T.encode(nomeCbz('è'.repeat(400), '1')).length < 200) })
test('un programma diverso apre il CBZ e il suo ComicInfo.xml', (t) => {
  const py = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs/Python/Python313/python.exe'); const z = creaZip(); z.aggiungi('001.jpg', campione('a.jpg')); z.aggiungi('ComicInfo.xml', T.encode(comicInfo({ serie: 'Però & co', numero: '1', titolo: null, lingua: 'it', pagine: 1, uscitoIl: null, indirizzo: null })))
  const f = join(cartella(t), 'a.cbz'); return byte(z.chiudi().blob).then((b) => {
    writeFileSync(f, b); const r = py ? spawnSync(py, ['-X', 'utf8', '-c', "import sys,zipfile,xml.etree.ElementTree as E\nz=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None\nprint(z.namelist(),E.fromstring(z.read('ComicInfo.xml')).findtext('Series'))", f], { encoding: 'utf8' }) : null
    if (!r || r.error) return t.skip('Python non c’è'); assert.equal(r.stdout.trim(), "['001.jpg', 'ComicInfo.xml'] Però & co", r.stderr)
  })
})
