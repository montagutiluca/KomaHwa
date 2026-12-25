import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apriDb } from '../motore/db.ts'
import { creaDoppie } from '../motore/copie-doppie.ts'
import { creaLettura } from '../motore/lettura.ts'

// Capitolo 1 da due siti: la copia 2 pesa di più. Capitolo 2 in inglese e in italiano: non sono doppioni.
function nuova() {
  const db = apriDb(':memory:'), cestino: string[] = [], m = { rotto: '', monca: '' }
  db.exec(`INSERT INTO serie (id, titolo, lingue) VALUES (1, 'A', '["en","it"]'); INSERT INTO capitolo (id, serie, numero, ordine) VALUES (1, 1, '1', 1), (2, 1, '2', 2);
    INSERT INTO copia (id, capitolo, sito, gruppo, lingua, stato, cartella) VALUES (1, 1, 'atsumaru', 'QI', 'en', 'archiviata', 'A/1a'), (2, 1, 'asura', '', 'en', 'archiviata', 'A/1b'), (3, 2, 'flame', '', 'en', 'archiviata', 'A/2'), (4, 2, 'mangadex', '', 'it', 'archiviata', 'A/2it'), (5, 1, 'atsumaru', 'Altro', 'en', 'disponibile', NULL)`)
  const pagine = (copia: number, file: string, byte: number, n = 2, l = 800) => { db.prepare('DELETE FROM pagina WHERE copia = ?').run(copia); for (let i = 0; i < n; i++) db.prepare("INSERT INTO pagina (copia, ordine, file, larghezza, altezza, impronta, byte) VALUES (?, ?, ?, ?, ?, 'x', ?)").run(copia, i, `00${i + 1}.${file}`, l, l * 10, byte) }
  pagine(1, 'avif', 1000); pagine(2, 'webp', 2000); pagine(3, 'jpg', 9); pagine(4, 'jpg', 9)
  const lettura = creaLettura({ db, ora: () => 1 }), d = creaDoppie({ db, lettura, manuale: (s) => s === 'asura', archivio: { intero: async (p) => p !== m.monca, cestina: async (p) => { if (p === m.rotto) throw new Error('disco pieno'); cestino.push(p) } } })
  const stato = (id: number) => db.prepare('SELECT stato, cartella FROM copia WHERE id = ?').get(id)
  return { db, d, m, cestino, lettura, pagine, stato }
}
test('trova i capitoli salvati due volte nella stessa lingua e propone la copia migliore', () => {
  const { d } = nuova(), e = d.elenco(1); assert.equal(e.length, 1); assert.equal(e[0]!.numero, '1'); assert.equal(e[0]!.migliore, 2)
  assert.deepEqual(e[0]!.copie.map((k) => [k.id, k.punteggio, k.byte, k.larghezza, k.pagine]), [[2, 100, 4000, 800, 2], [1, 87, 2000, 800, 2]])
})
test('una copia a cui mancano pagine non è mai la migliore', () => { const x = nuova(); x.pagine(2, 'webp', 90000, 1); const [g] = x.d.elenco(1); assert.equal(g!.migliore, 1); assert.equal(g!.copie.find((k) => k.id === 2)!.incompleta, true) })
test('a parità di qualità resta la copia con i tagli', () => {
  const x = nuova(); x.pagine(2, 'avif', 1000); assert.equal(x.d.elenco(1)[0]!.migliore, 1)
  x.db.exec('INSERT INTO taglio (pagina, da, a) SELECT id, 0, 10 FROM pagina WHERE copia = 2 AND ordine = 0'); const [g] = x.d.elenco(1); assert.equal(g!.migliore, 2); assert.equal(g!.copie[0]!.tagli, 1)
})
test('le altre vanno nel Cestino, il punto di lettura passa alla copia tenuta', async () => {
  const x = nuova(); x.lettura.salva({ capitolo: 1, copia: 1, pagina: 1, frazione: 0.5, quando: 9 })
  assert.deepEqual(await x.d.tieni(1, [2]), { tolte: 1, byte: 2000, errori: [] }); assert.deepEqual(x.cestino, ['A/1a']); assert.deepEqual({ ...x.stato(1) }, { stato: 'disponibile', cartella: null }); assert.equal(x.stato(2)!.stato, 'archiviata')
  assert.deepEqual(x.lettura.riprendi(1), { capitolo: 1, copia: 2, pagina: 1, frazione: 0.5, quando: 9 }); assert.deepEqual(x.d.elenco(1), []); assert.equal(x.db.prepare('SELECT count(*) n FROM pagina WHERE copia = 1').get()!.n, 0)
})
test('una copia manuale tolta si può salvare di nuovo; copie di altre lingue o serie non si toccano', async () => {
  const x = nuova(); await x.d.tieni(1, [1, 3]); assert.deepEqual(x.cestino, ['A/1b']); assert.equal(x.stato(2)!.stato, 'da salvare a mano'); assert.equal(x.stato(4)!.stato, 'archiviata')
  const y = nuova(); await y.d.tieni(2, [2]); await y.d.tieni(1, [5]); await y.d.tieni(1, [1, 2]); assert.deepEqual(y.cestino, [])
})
test('se il Cestino non riesce, la copia resta dov’è e viene detto', async () => { const x = nuova(); x.m.rotto = 'A/1a'; const r = await x.d.tieni(1, [2]); assert.equal(r.tolte, 0); assert.match(r.errori[0]!, /capitolo 1.*disco pieno/i); assert.equal(x.stato(1)!.stato, 'archiviata'); assert.equal(x.d.elenco(1).length, 1) })
test('con due copie il lettore apre la migliore, ma non cambia un capitolo già iniziato; la sorgente scelta a mano vince', () => {
  const x = nuova(); assert.equal(x.lettura.copiaDi(1), 2); x.db.exec("UPDATE serie SET fonte = 'atsumaru'"); assert.equal(x.lettura.copiaDi(1), 1)
  x.db.exec('UPDATE serie SET fonte = NULL'); x.lettura.salva({ capitolo: 1, copia: 1, pagina: 0, frazione: 0.5, quando: 9 }); assert.equal(x.lettura.riprendi(1)!.copia, 1); assert.equal(x.lettura.copiaDi(1), 1)
})
test('se alla copia da tenere mancano dei file non si toglie nulla', async () => { const x = nuova(); x.m.monca = 'A/1b'; const r = await x.d.tieni(1, [2]); assert.equal(r.tolte, 0); assert.match(r.errori[0]!, /mancano dei file/); assert.deepEqual(x.cestino, []) })
