import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apriDb } from '../motore/db.ts'
import { creaLettura } from '../motore/lettura.ts'

// Serie 1, capitoli 1-3 archiviati (copia = capitolo), 4 non scaricato. Due pagine 100×1000 per copia.
function nuova() {
  const db = apriDb(':memory:'); db.exec("INSERT INTO serie (id, titolo) VALUES (1, 'A')")
  for (let n = 1; n <= 4; n++) { db.exec(`INSERT INTO capitolo (id, serie, numero, ordine) VALUES (${n}, 1, '${n}', ${n}); INSERT INTO copia (id, capitolo, sito, stato) VALUES (${n}, ${n}, 'flame', '${n < 4 ? 'archiviata' : 'disponibile'}')`); if (n < 4) pagine(n, [[100, 1000], [100, 1000]]) }
  function pagine(copia: number, m: number[][]) { m.forEach(([l, a], i) => db.prepare("INSERT INTO pagina (copia, ordine, file, larghezza, altezza, impronta) VALUES (?, ?, 'x', ?, ?, 'x')").run(copia, i, l!, a!)) }
  const letti = () => db.prepare('SELECT id FROM capitolo WHERE lettoIl IS NOT NULL ORDER BY id').all().map((r) => r.id)
  return { db, pagine, letti, l: creaLettura({ db, ora: () => 500 }) }
}
const P = (capitolo: number, pagina: number, frazione: number, quando: number) => ({ capitolo, copia: capitolo, pagina, frazione, quando })

test('una posizione più vecchia non sostituisce quella salvata', () => {
  const { l } = nuova(); l.salva(P(1, 1, 0.5, 100)); l.salva(P(1, 0, 0.1, 90)); assert.deepEqual(l.riprendi(1), P(1, 1, 0.5, 100)); l.salva(P(1, 0, 0.1, 110)); assert.deepEqual(l.riprendi(1), P(1, 0, 0.1, 110))
})
test('al 95% il capitolo diventa letto, contando il punto più basso visto', () => {
  const x = nuova(); assert.equal(x.l.salva(P(1, 1, 0.89, 1)).letto, false); assert.equal(x.l.salva(P(1, 1, 0.9, 2)).letto, true); assert.deepEqual(x.letti(), [1])
  assert.equal(x.l.salva({ ...P(2, 1, 0.2, 3), visto: { pagina: 1, frazione: 1 } }).letto, true); assert.equal(x.l.salva(P(2, 0, 0, 4)).letto, false); assert.deepEqual(x.letti(), [1, 2])
})
test('annullare il letto ripristina stato e posizione', () => {
  const x = nuova(); x.l.salva(P(1, 1, 0.95, 1)); assert.deepEqual(x.l.segna([1], false), [1]); assert.deepEqual(x.letti(), []); assert.deepEqual(x.l.riprendi(1), P(1, 1, 0.95, 1))
  assert.deepEqual(x.l.segna([1, 2], true), [1, 2]); assert.deepEqual(x.l.segna([1, 2, 3], true), [3])
})
test('finito un capitolo si riprende dal successivo archiviato, altrimenti si resta alla fine', () => {
  const x = nuova(); x.l.salva(P(1, 1, 1, 7)); assert.deepEqual(x.l.riprendi(1), P(2, 0, 0, 0)); x.l.salva(P(3, 1, 1, 8)); assert.deepEqual(x.l.riprendi(1), P(3, 1, 1, 8))
})
test('senza posizione: il primo archiviato dopo l’ultimo letto; senza archivio nulla', () => {
  const x = nuova(); assert.deepEqual(x.l.riprendi(1), P(1, 0, 0, 0)); x.l.segna([1, 2], true); assert.deepEqual(x.l.riprendi(1), P(3, 0, 0, 0)); x.l.segna([3], true); assert.equal(x.l.riprendi(1), null)
})
test('segnati come letti altri capitoli, non si torna a quello lasciato a metà prima', () => { const x = nuova(); x.l.salva(P(1, 0, 0.5, 1)); x.l.segna([1, 2], true); assert.deepEqual(x.l.riprendi(1), P(3, 0, 0, 0)) })
test('se la copia letta non c’è più, il punto si riporta su un’altra divisa diversamente', () => {
  const x = nuova(); x.l.salva(P(1, 1, 0.5, 1)) // 75% del capitolo
  x.db.exec("INSERT INTO copia (id, capitolo, sito, stato) VALUES (9, 1, 'drake', 'archiviata'); UPDATE copia SET stato = 'disponibile' WHERE id = 1"); x.pagine(9, Array.from({ length: 4 }, () => [200, 1000]))
  const p = x.l.riprendi(1)!; assert.equal(p.copia, 9); assert.ok(Math.abs(p.pagina + p.frazione - 3) < 1e-6)
})
test('si apre la prima lingua scelta fra quelle archiviate', () => {
  const x = nuova(); x.db.exec("UPDATE serie SET lingue = '[\"it\",\"en\"]'; INSERT INTO copia (id, capitolo, sito, lingua, stato) VALUES (9, 1, 'mangadex', 'it', 'archiviata')"); x.pagine(9, [[1, 1]]); assert.equal(x.l.riprendi(1)!.copia, 9)
})
test('parti nascoste: il 95% si conta su ciò che si vede e si riprende dal primo punto visibile', () => {
  const x = nuova(), id = (c: number, o: number) => Number(x.db.prepare('SELECT id FROM pagina WHERE copia = ? AND ordine = ?').get(c, o)!.id), taglia = (c: number, o: number, da: number, a: number) => x.db.prepare('INSERT INTO taglio (pagina, da, a) VALUES (?, ?, ?)').run(id(c, o), da, a)
  taglia(1, 1, 0, 1000); assert.equal(x.l.salva(P(1, 0, 0.94, 1)).letto, false); assert.equal(x.l.salva(P(1, 0, 0.96, 2)).letto, true) // la seconda pagina non si vede
  x.l.salva(P(2, 0, 0.5, 3)); taglia(2, 0, 400, 700); assert.deepEqual(x.l.riprendi(1), P(2, 0, 0.7, 3)); taglia(2, 0, 700, 1000); assert.deepEqual(x.l.riprendi(1), P(2, 1, 0, 3))
  x.db.exec("UPDATE pagina SET impronta = 'crediti' WHERE copia = 2 AND ordine = 1; INSERT INTO immagine_nascosta VALUES (1, 'crediti')"); assert.deepEqual([x.l.riprendi(1)!.pagina, x.l.riprendi(1)!.frazione], [0, 0.4])
})
test('da metà capitolo la serie passa da "Da leggere" a "In lettura"; gli altri stati non cambiano', () => {
  const x = nuova(), stato = () => x.db.prepare('SELECT stato FROM serie').get()!.stato; x.db.exec("UPDATE serie SET stato = 'daLeggere'")
  assert.equal(x.l.salva(P(1, 0, 0.98, 1)).iniziata, undefined); assert.equal(stato(), 'daLeggere')
  assert.equal(x.l.salva({ ...P(1, 0, 0, 2), visto: { pagina: 1, frazione: 0 } }).iniziata, true); assert.equal(stato(), 'lettura')
  for (const s of ['pausa', 'completata', 'abbandonata']) { x.db.exec(`UPDATE serie SET stato = '${s}'`); x.l.salva(P(2, 1, 0.5, 3)); assert.equal(stato(), s) }
})
