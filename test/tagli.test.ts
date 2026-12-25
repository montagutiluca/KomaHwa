import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dopoEliminazione, fascia, segmenti, spostaTagli, unisci } from '../comune/tagli.ts'
import { disponi } from '../comune/striscia.ts'

const T = (pagina: number, da: number, a: number) => ({ pagina, da, a })
test('unire: sovrapposti e contigui diventano uno, in ordine di pagina', () => { assert.deepEqual(unisci([T(1, 0, 5), T(0, 150, 300), T(0, 100, 200), T(0, 300, 310)]), [T(0, 100, 310), T(1, 0, 5)]) })
test('segmenti che restano visibili', () => {
  assert.deepEqual(segmenti([{ altezza: 1000 }], [T(0, 100, 200), T(0, 150, 300)]), [T(0, 0, 100), T(0, 300, 1000)]); assert.deepEqual(segmenti([{ altezza: 1000 }], [T(0, 0, 1000)]), [])
  assert.deepEqual(segmenti([{ altezza: 10 }, { altezza: 20, nascosta: true }, { altezza: 30 }], []), [T(0, 0, 10), T(2, 0, 30)]); assert.deepEqual(segmenti([{ altezza: 100 }], [T(0, 50, 900)]), [T(0, 0, 50)])
})
const misure = new Map([0, 1, 2].map((i) => [i, { l: 800, h: 1000 }]))
test('dallo schermo ai pixel originali: una fascia su tre pagine, a metà larghezza', () => { assert.deepEqual(fascia(disponi(segmenti([{ altezza: 1000 }, { altezza: 1000 }, { altezza: 1000 }], []), misure, 400), 450, 1100), [T(0, 900, 1000), T(1, 0, 1000), T(2, 0, 200)]) })
test('una fascia sopra un taglio già presente non lo ripete; pezzi sotto il pixel si ignorano', () => {
  const r = disponi(segmenti([{ altezza: 1000 }], [T(0, 100, 200)]), misure, 800); assert.deepEqual(fascia(r, 50, 150), [T(0, 50, 100), T(0, 200, 250)]); assert.deepEqual(fascia(r, 100, 100.2), []); assert.deepEqual(fascia(r, -50, 9999), [T(0, 0, 100), T(0, 200, 1000)])
})
test('dopo l’eliminazione: altezze e tagli rimasti si spostano', () => {
  assert.equal(dopoEliminazione(500, [T(0, 100, 200)]), 400); assert.equal(dopoEliminazione(150, [T(0, 100, 200)]), 100); assert.equal(dopoEliminazione(50, [T(0, 100, 200)]), 50)
  assert.deepEqual(spostaTagli([T(0, 0, 20), T(0, 120, 180), T(0, 190, 260), T(0, 500, 600)], [T(0, 100, 200)]), [T(0, 0, 20), T(0, 100, 160), T(0, 400, 500)])
})
