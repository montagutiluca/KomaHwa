import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creaCoda, riassunto, type Voce } from '../estensione/coda.ts'

const N = (x: Partial<Voce> = {}) => ({ indirizzo: 'https://mano.test/1', titolo: 'Prova', sito: 'Mano', scheda: 1, ...x })
test('ogni cambiamento si scrive, così il pannello lo vede anche a scheda chiusa', () => {
  const scritte: Voce[][] = [], c = creaCoda([], (v) => scritte.push(structuredClone(v))), id = c.aggiungi(N()); c.cambia(id, { stato: 'salva', fatte: 1, totale: 4 })
  assert.equal(scritte.length, 2); assert.equal(scritte[1]![0]!.fatte, 1); assert.equal(scritte[1]![0]!.stato, 'salva')
})
test('se il browser si chiude, quello che non era finito risulta interrotto', () => {
  const c = creaCoda([{ ...N(), id: 3, stato: 'salva', fatte: 1, totale: 4 }, { ...N({ indirizzo: 'b' }), id: 4, stato: 'fatto', fatte: 4, totale: 4 }], () => {})
  assert.deepEqual(c.voci().map((v) => v.stato), ['interrotto', 'fatto']); assert.ok(c.aggiungi(N({ indirizzo: 'c' })) > 4)
})
test('riprovare lo stesso capitolo prende il posto della voce vecchia', () => {
  const c = creaCoda([], () => {}), a = c.aggiungi(N()); c.cambia(a, { stato: 'errore' }); c.aggiungi(N()); assert.equal(c.voci().length, 1); assert.equal(c.voci()[0]!.stato, 'legge')
})
test('si tolgono solo le voci finite, e le più vecchie escono da sole', () => {
  const c = creaCoda([], () => {}), viva = c.aggiungi(N({ indirizzo: 'viva' })); for (let i = 0; i < 60; i++) c.cambia(c.aggiungi(N({ indirizzo: 'x' + i })), { stato: 'fatto' })
  assert.equal(c.voci().length, 51); assert.ok(c.voci().some((v) => v.id === viva)); assert.ok(!c.voci().some((v) => v.indirizzo === 'x0'))
  c.togli(viva); assert.equal(c.voci().length, 51); c.togliFinite(); assert.deepEqual(c.voci().map((v) => v.id), [viva])
})
test('il riassunto si legge in una frase', () => {
  const v = (stato: Voce['stato']) => ({ ...N(), id: 1, stato, fatte: 0, totale: 0 })
  assert.equal(riassunto([]), 'Nessun capitolo in lista'); assert.equal(riassunto([v('salva'), v('scorre'), v('fila')]), '2 in corso, 1 in fila'); assert.equal(riassunto([v('fatto'), v('errore')]), 'Finito: 1 salvato, 1 da rifare'); assert.equal(riassunto([v('fatto')]), 'Finito: 1 salvato')
})
