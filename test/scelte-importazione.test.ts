import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chiusura, indecise, pronte, type Riga } from '../web/scelte.ts'

const t = (sito: string) => ({ sito, ref: 'x', titolo: 'Il faro', titoliAlt: [], indirizzo: 'https://esempio.test/x' }) as Riga['candidate'][number]
const R = (riga: number, x: Partial<Riga> = {}): Riga => ({ riga, titolo: `Serie ${riga}`, stato: 'lettura', etichette: [], problemi: [], scelta: true, aParte: false, fonti: { a: { t: t('a'), si: true } }, candidate: [], piu: [], ...x })
const RIGHE = [
  R(1),
  R(2, { fonti: { a: { t: t('a'), si: false, dubbia: true } } }), // solo un titolo alternativo: nessuno ha deciso
  R(3, { fonti: {} }), // nessuna fonte
  R(4, { piu: ['b'] }), // più voci uguali su un sito
  R(5, { scelta: false }), // tolta dalla persona
  R(6, { problemi: ['Voto non valido'] }),
  R(7, { titolo: '' }),
  R(8, { fonti: { a: { t: t('a'), si: true, dubbia: false } } }), // proposta accettata dalla persona
]
const n = (l: Riga[]) => l.map((r) => r.riga)

test('le pronte sono solo quelle decise e con la spunta', () => assert.deepEqual(n(pronte(RIGHE, () => true)), [1, 8]))
test('durante la ricerca una serie non ancora cercata non è pronta', () => assert.deepEqual(n(pronte(RIGHE, (r) => r.riga !== 1)), [8]))
test('le altre si importano solo a parte, e mai quelle tolte o senza titolo', () => {
  assert.deepEqual(n(indecise(RIGHE, () => true, 'scegliere')), [2, 3, 4]); assert.deepEqual(n(indecise(RIGHE, () => true, 'controllare')), [6])
})
test('l’elenco si chiude da solo solo quando è tutto importato; con serie senza spunta si chiede', () => {
  assert.equal(chiusura([]), 'da sola'); assert.equal(chiusura([R(1, { titolo: '' })]), 'da sola')
  assert.equal(chiusura([R(1, { scelta: false })]), 'a richiesta'); assert.equal(chiusura([R(1, { scelta: false }), R(2)]), 'no')
})
