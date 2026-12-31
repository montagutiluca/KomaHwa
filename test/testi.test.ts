import { test } from 'node:test'
import assert from 'node:assert/strict'
import { durata, indirizzoCopertina, piuDefinita, quantiCapitoli, quantiDoppi } from '../web/testi.ts'

test('la copertina ha un indirizzo suo: una serie nuova con lo stesso numero non riprende quella vecchia dalla memoria del browser', () => {
  const a = indirizzoCopertina({ id: 5, copertina: 'https://uno.test/a/cop.jpg' }), b = indirizzoCopertina({ id: 5, copertina: 'https://due.test/b/cop.jpg' })
  assert.match(a, /^\/api\/serie\/5\/copertina\?v=\w+$/); assert.notEqual(a, b); assert.equal(a, indirizzoCopertina({ id: 5, copertina: 'https://uno.test/a/cop.jpg' }))
})
test('di ogni sorgente si dice quanti capitoli ha, non solo l’ultimo', () => {
  assert.equal(quantiCapitoli({ totale: 8, ultimo: '202' }), '8 capitoli, ultimo 202'); assert.equal(quantiCapitoli({ totale: 1, ultimo: '6' }), 'Solo il capitolo 6'); assert.equal(quantiCapitoli(undefined), 'Nessun capitolo')
})
test('sono doppioni solo le copie archiviate dello stesso capitolo nella stessa lingua', () => {
  const k = (lingua: string, stato = 'archiviata') => ({ lingua, stato }); assert.equal(quantiDoppi([{ copie: [k('en'), k('en')] }, { copie: [k('en'), k('it')] }, { copie: [k('en'), k('en', 'disponibile')] }]), 1)
})
test('la copertina più definita: solo se ce n’è più di una e una vince', () => {
  const m = (sito: string, larghezza: number) => ({ sito, larghezza, altezza: larghezza * 1.5 })
  assert.equal(piuDefinita([m('a', 300), m('b', 700)]), 'b'); assert.equal(piuDefinita([m('a', 300)]), undefined); assert.equal(piuDefinita([m('a', 300), m('b', 300)]), undefined)
})
test('durate a occhio', () => { assert.deepEqual([20, 60, 400, 1500, 3500, 5400, 7300].map((s) => durata(s)), ['un minuto', 'un minuto', '7 minuti', '25 minuti', 'un’ora', 'un’ora e mezza', '2 ore'].map((x) => 'ci vuole circa ' + x)); assert.equal(durata(3600, true), 'ancora un’ora circa') })
