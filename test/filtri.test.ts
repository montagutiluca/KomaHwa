import { test } from 'node:test'
import assert from 'node:assert/strict'
import { capitoloVicino, cercaCapitolo, daIndirizzo, filtra, fontiInOrdine, inIndirizzo, SENZA_SORGENTE, statoCapitolo, VUOTO, type Filtro } from '../web/filtri.ts'
import type { RigaLibreria } from '../motore/libreria.ts'

const R = (id: number, titolo: string, x: Partial<RigaLibreria> = {}): RigaLibreria => ({ id, titolo, titoliAlt: [], nomi: [], stato: 'lettura', etichette: [], siti: ['flame'], lingue: ['en'], daLeggere: 0, pronti: 0, archiviati: 0, scarica: 'nuovi', indirizzi: {}, ...x })
const RIGHE = [R(1, 'Zèta', { titoliAlt: ['Thunderous Gardener'], uscitoIl: 5, daLeggere: 1 }), R(2, 'Alfa', { siti: ['drake'], voto: 9, etichette: ['Azione', 'Torre'], lettoIl: 3, daLeggere: 4, pronti: 2 }), R(3, 'Beta 10', { stato: 'pausa' }), R(4, 'Beta 9', { stato: 'pausa', uscitoIl: 9 })]
const f = (x: Partial<Filtro>) => filtra(RIGHE, { ...VUOTO, ...x }).map((r) => r.id)

test('stato, sorgente, etichette e "pronte da leggere"', () => {
  assert.deepEqual(f({}), [1, 2]); assert.deepEqual(f({ stato: 'tutte', ordine: 'titolo' }), [2, 4, 3, 1]); assert.deepEqual(f({ sito: 'drake' }), [2]); assert.deepEqual(f({ etichetta: 'Torre' }), [2]); assert.deepEqual(f({ pronte: true }), [2])
})
test('il testo ignora accenti e maiuscole, guarda i titoli alternativi e cerca in tutti gli stati', () => { assert.deepEqual(f({ testo: 'zeta' }), [1]); assert.deepEqual(f({ testo: 'THUNDER' }), [1]); assert.deepEqual(f({ testo: 'beta' }), [4, 3]); assert.deepEqual(f({ testo: 'beta', stato: 'lettura', soloStato: true }), []) })
test('ordini', () => { assert.deepEqual(f({ stato: 'tutte', ordine: 'uscita' }), [4, 1, 2, 3]); assert.deepEqual(f({ ordine: 'leggere' }), [2, 1]); assert.deepEqual(f({ ordine: 'lettura' }), [2, 1]); assert.deepEqual(f({ ordine: 'voto' }), [2, 1]) })
test('i filtri vivono nell’indirizzo e i valori strani si ignorano', () => {
  const x: Filtro = { ...VUOTO, stato: 'pausa', testo: 'a&b', sito: 'drake', ordine: 'voto', pronte: true, etichetta: 'Torre', griglia: true }
  assert.deepEqual(daIndirizzo(inIndirizzo(x)), x); assert.equal(inIndirizzo(VUOTO), ''); assert.deepEqual(daIndirizzo('?stato=boh&ordine=__proto__'), VUOTO)
})
test('stato di un capitolo: vince la copia più utile, solo fra le lingue scelte', () => {
  const k = (stato: string, x: object = {}) => ({ id: 1, sito: 'a', gruppo: '', lingua: 'en' as const, accesso: 'libero' as const, stato, indirizzo: null, errore: null, ...x })
  assert.equal(statoCapitolo([k('disponibile'), k('archiviata')], ['en']).tipo, 'archiviata'); assert.equal(statoCapitolo([k('disponibile'), k('in coda')], ['en']).tipo, 'in coda'); assert.equal(statoCapitolo([k('disponibile', { accesso: 'pagamento' }), k('disponibile')], ['en']).tipo, 'disponibile')
  assert.equal(statoCapitolo([k('disponibile', { accesso: 'pagamento' })], ['en']).tipo, 'pagamento'); assert.equal(statoCapitolo([k('archiviata', { lingua: 'it' })], ['en']).tipo, 'assente'); assert.deepEqual(statoCapitolo([k('archiviata'), k('disponibile', { lingua: 'it' })], ['it', 'en']).mancano, ['it'])
})
test('500 serie si filtrano in meno di 100 ms', () => { const m = Array.from({ length: 500 }, (_, i) => R(i, 'Serie numero ' + i, { titoliAlt: ['Àlternativo ' + i, '바다의 등대'] })); const t = performance.now(); assert.equal(filtra(m, { ...VUOTO, testo: 'alternativo 49' }).length, 11); assert.ok(performance.now() - t < 100) })

test('a pari stato si mostra la sorgente che userebbe il motore: quella scelta, poi la migliore, poi l’ordine dei collegamenti', () => {
  const k = (sito: string, stato = 'disponibile') => ({ id: 1, sito, gruppo: '', lingua: 'en' as const, accesso: 'libero' as const, stato, indirizzo: null, errore: null }), q = (sito: string, punteggio: number, incompleta = false) => ({ sito, lingua: 'en' as const, punteggio, incompleta })
  const auto = (sito: string) => ({ sito, modo: 'auto' as const }), s = { fonte: null, automatica: 'qualita' as const, lingue: ['en' as const], piattaforme: [{ sito: 'a', lingua: 'en' as const, liberi: 90 }, { sito: 'b', lingua: 'en' as const, liberi: 5 }], collegamenti: [auto('a'), auto('b'), auto('c')], qualita: [q('a', 50), q('b', 90), q('c', 95, true)] }
  assert.deepEqual(fontiInOrdine(s), ['b', 'a', 'c']); assert.deepEqual(fontiInOrdine({ ...s, fonte: 'c' }), ['c', 'a', 'b']); assert.deepEqual(fontiInOrdine({ ...s, qualita: [] }), ['a', 'b', 'c']); assert.deepEqual(fontiInOrdine(s, 'comoda'), ['a', 'b', 'c'])
  assert.equal(statoCapitolo([k('a'), k('b')], ['en'], ['b', 'a']).copia!.sito, 'b'); assert.equal(statoCapitolo([k('a', 'archiviata'), k('b')], ['en'], ['b', 'a']).copia!.sito, 'a')
})
test('le serie senza sorgente si trovano con il loro filtro', () => {
  const r = [{ id: 1, titolo: 'A', titoliAlt: [], nomi: [], stato: 'lettura', etichette: [], siti: [], lingue: ['en'], daLeggere: 0, pronti: 0, archiviati: 0, scarica: 'nuovi', indirizzi: {} }, { id: 2, titolo: 'B', titoliAlt: [], nomi: [], stato: 'lettura', etichette: [], siti: ['uno'], lingue: ['en'], daLeggere: 0, pronti: 0, archiviati: 0, scarica: 'nuovi', indirizzi: {} }] as RigaLibreria[]
  assert.deepEqual(filtra(r, { ...VUOTO, sito: SENZA_SORGENTE }).map((x) => x.id), [1]); assert.deepEqual(filtra(r, VUOTO).length, 2)
})
test('cerca un capitolo: prima quello esatto, poi i suoi decimali, poi i numeri che cominciano così', () => {
  const N = ['171', '170', '17.5', '17', '16.1', '16', '1'], c = (q: string) => cercaCapitolo(N, q, (n) => n)
  assert.deepEqual(c('17'), ['17', '17.5', '171', '170']); assert.deepEqual(c('17,5'), ['17.5']); assert.deepEqual(c('17.'), ['17.5']); assert.deepEqual(c(' cap. 016 '), ['16', '16.1'])
  assert.deepEqual(c(''), N); assert.deepEqual(c('  '), N); assert.deepEqual(c('99'), []); assert.deepEqual(c('abc'), [])
})
test('se il capitolo cercato non c’è si propone il più vicino', () => {
  assert.equal(capitoloVicino(['171', '169.5', '12'], '172'), '171'); assert.equal(capitoloVicino(['171', '169.5', '12'], '30,2'), '12'); assert.equal(capitoloVicino(['1'], 'abc'), undefined); assert.equal(capitoloVicino([], '3'), undefined)
})
test('"da scaricare": solo le serie a cui manca almeno un capitolo, insieme agli altri filtri', () => {
  const m = { 1: 3, 3: 1 }, g = (x: Partial<Filtro>) => filtra(RIGHE, { ...VUOTO, mancano: true, ...x }, m).map((r) => r.id)
  assert.deepEqual(g({}), [1]); assert.deepEqual(g({ stato: 'tutte' }), [1, 3]); assert.deepEqual(g({ stato: 'tutte', sito: 'drake' }), [])
  assert.equal(daIndirizzo(inIndirizzo({ ...VUOTO, mancano: true })).mancano, true); assert.equal(daIndirizzo('').mancano, false)
})
