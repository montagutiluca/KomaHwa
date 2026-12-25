import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bordo, daEliminare, sposta, tocco } from '../web/lettore/banda.ts'

test('i bordi non escono dal capitolo e non si incrociano', () => {
  const f = { a: 100, z: 200 }; assert.deepEqual(bordo(f, 'a', 150, 1000, 10), { a: 150, z: 200 }); assert.deepEqual(bordo(f, 'a', 500, 1000, 10), { a: 190, z: 200 }); assert.deepEqual(bordo(f, 'a', -5, 1000, 10), { a: 0, z: 200 })
  assert.deepEqual(bordo(f, 'z', 2000, 1000, 10), { a: 100, z: 1000 }); assert.deepEqual(bordo(f, 'z', 0, 1000, 10), { a: 100, z: 110 })
})
test('spostare tutta la fascia ne conserva l’altezza; un tocco porta lì il bordo più vicino', () => {
  assert.deepEqual(sposta({ a: 100, z: 200 }, -300, 1000), { a: 0, z: 100 }); assert.deepEqual(sposta({ a: 100, z: 200 }, 5000, 1000), { a: 900, z: 1000 })
  assert.deepEqual(tocco({ a: 100, z: 200 }, 40, 1000, 10), { a: 40, z: 200 }); assert.deepEqual(tocco({ a: 100, z: 200 }, 600, 1000, 10), { a: 100, z: 600 }); assert.deepEqual(tocco({ a: 100, z: 200 }, 120, 1000, 10), { a: 120, z: 200 })
})
test('dal file si toglie anche ciò che era già nascosto in mezzo; una pagina presa tutta si elimina', () => {
  assert.deepEqual(daEliminare([{ pagina: 0, da: 900, a: 1000 }, { pagina: 1, da: 0, a: 100 }, { pagina: 1, da: 200, a: 500 }, { pagina: 2, da: 0, a: 40 }], [1000, 500, 800]), [{ pagina: 0, da: 900, a: 1000, intera: false }, { pagina: 1, da: 0, a: 500, intera: true }, { pagina: 2, da: 0, a: 40, intera: false }])
})
