import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leggiTasti, leggiPreferenze, salvaPreferenze, togliPreferenze, STANDARD } from '../web/lettore/preferenze.ts'

const banco = (x: Record<string, string> = {}) => { const m = new Map(Object.entries(x)); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } } }
test('valori di partenza, poi quelli di tutte le serie, poi quelli della singola serie', () => {
  const b = banco(); assert.deepEqual(leggiPreferenze(b, 1), { ...STANDARD, propria: false })
  salvaPreferenze(b, null, { ...STANDARD, largo: 600 }); assert.equal(leggiPreferenze(b, 1).largo, 600); salvaPreferenze(b, 1, { ...STANDARD, largo: 1000 })
  assert.deepEqual([leggiPreferenze(b, 1).largo, leggiPreferenze(b, 1).propria, leggiPreferenze(b, 2).largo], [1000, true, 600]); togliPreferenze(b, 1); assert.equal(leggiPreferenze(b, 1).largo, 600)
})
test('valori rovinati o fuori misura non rompono il lettore', () => {
  assert.deepEqual(leggiPreferenze(banco({ kh_lettore: 'non è json' }), 1), { ...STANDARD, propria: false })
  const p = leggiPreferenze(banco({ kh_lettore: JSON.stringify({ largo: 99999, luce: -4, passo: 'x', avanza: 'boh' }) }), 1); assert.deepEqual([p.largo, p.luce, p.passo, p.avanza], [1400, 30, STANDARD.passo, STANDARD.avanza])
  const rotto = { getItem() { throw new Error('vietato') }, setItem() { throw new Error('vietato') }, removeItem() {} }; assert.equal(leggiPreferenze(rotto, 1).largo, STANDARD.largo); assert.doesNotThrow(() => salvaPreferenze(rotto, 1, STANDARD))
})
test('un tasto nuovo non toglie quello scelto da te', () => { const d = { getItem: () => JSON.stringify({ auto: 'r' }), setItem() {}, removeItem() {} }, t = leggiTasti(d); assert.equal(t.auto, 'r'); assert.equal(t.ritaglia, ''); assert.equal(leggiTasti({ ...d, getItem: () => null }).ritaglia, 'r') })
