import { test } from 'node:test'
import assert from 'node:assert/strict'
import { raggruppa, tratto, type RigaDownload } from '../web/gruppi.ts'

let copia = 0
const R = (serie: number, numero: string, precedenza: RigaDownload['precedenza']): RigaDownload => ({ copia: ++copia, capitolo: copia, salvato: false, serie, titolo: 'Serie ' + serie, numero, sito: 'flame', lingua: 'en', stato: 'in coda', errore: null, prossimo: 0, precedenza })

test('i download si dividono per precedenza e per serie, nell’ordine della coda', () => {
  const s = raggruppa([R(2, '9', 0), R(1, '5', 0), R(2, '10', 0), R(1, '3', 1), R(1, '4', 1), R(1, '1', 3)])
  assert.deepEqual(s.map((x) => [x.precedenza, x.capitoli, x.gruppi.map((g) => [g.chiave, g.titolo, g.righe.map((r) => r.numero)])]), [
    [0, 3, [['0:2', 'Serie 2', ['9', '10']], ['0:1', 'Serie 1', ['5']]]], [1, 2, [['1:1', 'Serie 1', ['3', '4']]]], [3, 1, [['3:1', 'Serie 1', ['1']]]]])
  assert.deepEqual(raggruppa([]), [])
})
test('il riassunto dei capitoli ordina per numero e non ripete le lingue', () => {
  const n = (...x: string[]) => tratto(x.map((numero) => ({ numero })))
  assert.equal(n('5'), 'Capitolo 5'); assert.equal(n('5', '5'), 'Capitolo 5'); assert.equal(n('10', '9'), 'Capitoli 9 e 10'); assert.equal(n('100', '9', '10.5'), 'Capitoli da 9 a 100')
})
