import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indirizzoCopertina, quantiCapitoli, quantiDoppi } from '../web/testi.ts'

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
