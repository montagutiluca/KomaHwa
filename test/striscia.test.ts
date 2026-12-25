import { test } from 'node:test'
import assert from 'node:assert/strict'
import { altezzaDi, disponi, fine, puntoA, visibili, type Misura } from '../comune/striscia.ts'
import type { Segmento } from '../comune/tipi.ts'

const misure = new Map<number, Misura>([[0, { l: 800, h: 15081 }], [1, { l: 1778, h: 1000 }], [2, { l: 800, h: 600 }], [3, { l: 1200, h: 4321 }]])
const intere: Segmento[] = [...misure].map(([pagina, m]) => ({ pagina, da: 0, a: m.h }))
const vicino = (a: number, b: number, scarto: number) => assert.ok(Math.abs(a - b) <= scarto, `${a} e ${b}`)

test('le pagine si adattano alla colonna, anche le doppie più larghe, una sotto l’altra senza spazi', () => {
  const r = disponi(intere, misure, 800); vicino(r[1]!.altezza, 1000 * 800 / 1778, 0.001); assert.equal(r[0]!.alto, 0)
  for (const [i, x] of r.entries()) if (i) vicino(x.alto, r[i - 1]!.alto + r[i - 1]!.altezza, 0.001)
  vicino(fine(r), [...misure.values()].reduce((n, m) => n + m.h * 800 / m.l, 0), 0.001)
})
test('dal punto all’altezza e ritorno: scarto sotto un pixel a ogni larghezza', () => {
  for (const larghezza of [390, 800, 1200]) { const r = disponi(intere, misure, larghezza)
    for (const pagina of misure.keys()) for (const frazione of [0, 0.1234, 0.5, 0.987]) { const p = puntoA(r, altezzaDi(r, { pagina, frazione })); assert.equal(p.pagina, pagina); vicino(altezzaDi(r, p), altezzaDi(r, { pagina, frazione }), 0.5); vicino(p.frazione, frazione, 0.001) } }
})
test('lo stesso punto resta lo stesso cambiando larghezza', () => { const a = disponi(intere, misure, 390), b = disponi(intere, misure, 1200), p = puntoA(a, 4000); vicino(altezzaDi(a, puntoA(b, altezzaDi(b, p))), 4000, 0.5) })
test('con una fascia tolta le altezze si accorciano e un punto dentro la fascia va al suo bordo', () => {
  const r = disponi([{ pagina: 0, da: 0, a: 1000 }, { pagina: 0, da: 3000, a: 15081 }, { pagina: 2, da: 0, a: 600 }], misure, 800)
  assert.equal(fine(r), 15081 - 2000 + 600); assert.equal(altezzaDi(r, { pagina: 0, frazione: 2000 / 15081 }), 1000); vicino(puntoA(r, 1000).frazione, 3000 / 15081, 1e-9)
  assert.equal(altezzaDi(r, { pagina: 1, frazione: 0.5 }), 13081) // pagina tolta per intero: si passa a quella dopo
})
test('fuori dai bordi si resta dentro il capitolo', () => { const r = disponi(intere, misure, 800); assert.deepEqual(puntoA(r, -50), { pagina: 0, frazione: 0 }); assert.deepEqual(puntoA(r, 1e9), { pagina: 3, frazione: 1 }); assert.equal(altezzaDi(r, { pagina: 9, frazione: 0 }), fine(r)); assert.deepEqual(puntoA([], 10), { pagina: 0, frazione: 0 }) })
test('si tengono solo i riquadri vicini allo schermo', () => {
  const r = disponi(Array.from({ length: 30 }, (_, i) => ({ pagina: i, da: 0, a: 1000 })), new Map(Array.from({ length: 30 }, (_, i) => [i, { l: 1000, h: 1000 }])), 1000)
  assert.deepEqual(visibili(r, 10_000, 800).map((x) => x.pagina), [8, 9, 10, 11, 12]) // da 10.000 a 10.800, con due schermi sopra e sotto
})
