import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Novita } from '../motore/uscite.ts'
import { elencoNumeri, perGiorno } from '../web/giorni.ts'

const N = (serie: number, numero: string, quando: string, x: Partial<Novita> = {}): Novita => ({ capitolo: serie * 100 + +numero, serie, titolo: 'S' + serie, copertina: null, numero, nome: null, trovatoIl: +new Date(quando), letto: false, stato: 'archiviata', sito: 'a', indirizzo: null, ...x })
test('novità per giorno e per serie: più capitoli della stessa serie in una riga', () => {
  const g = perGiorno([N(1, '12', '2026-12-24T15:00:00'), N(1, '11', '2026-12-24T12:00:00', { letto: true }), N(2, '5', '2026-12-24T12:00:00'), N(1, '10', '2026-12-23T21:00:00')], new Date('2026-12-24T16:00:00'))
  assert.deepEqual(g.map((x) => [x.giorno, x.righe.map((r) => [r.titolo, r.capitoli.map((c) => c.numero)])]), [['Oggi', [['S1', ['11', '12']], ['S2', ['5']]]], ['Ieri', [['S1', ['10']]]]]); assert.equal(g[0]!.righe[0]!.trovatoIl, +new Date('2026-12-24T15:00:00'))
  assert.match(perGiorno([N(1, '1', '2026-12-20T15:00:00')], new Date('2026-12-24T16:00:00'))[0]!.giorno, /^Domenica 20 dicembre$/)
})
test('numeri dei capitoli scritti in breve', () => { assert.equal(elencoNumeri(['5']), 'Capitolo 5'); assert.equal(elencoNumeri(['5', '6']), 'Capitoli 5 e 6'); assert.equal(elencoNumeri(['5', '5.5', '6']), 'Capitoli 5, 5.5 e 6'); assert.equal(elencoNumeri(['5', '6', '7', '8', '9']), '5 capitoli, da 5 a 9') })
