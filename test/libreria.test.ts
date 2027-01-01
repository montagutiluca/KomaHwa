import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apriDb } from '../motore/db.ts'
import { creaLibreria } from '../motore/libreria.ts'
import type { CapitoloTrovato, SerieTrovata, Sito } from '../comune/tipi.ts'

const S = (titolo: string, sito: Sito = 'flame', titoliAlt: string[] = []): SerieTrovata => ({ sito, ref: titolo, titolo, titoliAlt, indirizzo: 'https://a.test/' + titolo })
const C = (numero: string, x: Partial<CapitoloTrovato> = {}): CapitoloTrovato => ({ ref: 'r' + numero + (x.gruppo ?? ''), numero, indirizzo: 'https://a.test/' + numero, ...x })
function nuova() { const db = apriDb(':memory:'), coda: number[] = []; return { db, coda, l: creaLibreria({ db, ora: () => 1000, manuale: () => false, accoda: (c) => { coda.push(c); db.prepare("UPDATE copia SET stato = 'in coda' WHERE id = ?").run(c) } }), numeri: () => coda.map((c) => db.prepare('SELECT c.numero, k.gruppo FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE k.id = ?').get(c)).map((x) => `${x!.numero}${x!.gruppo}`) } }
const tutti = { ordine: 'titolo' } as const

test('i numeri si ordinano come numeri e aggiornare due volte non crea doppioni', () => {
  const { db, l } = nuova(), s = l.aggiungi(S('A'), 'avvisa'), c = [C('140'), C('139.50'), C('139.00'), C('9')]
  l.aggiornaCapitoli(s, 'flame', c); l.aggiornaCapitoli(s, 'flame', c)
  assert.deepEqual(db.prepare('SELECT numero FROM capitolo ORDER BY ordine').all().map((x) => x.numero), ['9', '139', '139.5', '140'])
})
test('due gruppi per lo stesso capitolo: un capitolo, due copie, un solo download', () => {
  const { db, l, coda } = nuova(), s = l.aggiungi(S('A'), 'tutto')
  l.aggiornaCapitoli(s, 'flame', [C('139', { gruppo: 'X' }), C('139', { gruppo: 'Y' })])
  assert.equal(db.prepare('SELECT count(*) n FROM capitolo').get()?.n, 1); assert.equal(db.prepare('SELECT count(*) n FROM copia').get()?.n, 2); assert.equal(coda.length, 1)
})
test('si scarica il gruppo scelto, se c’è', () => {
  const x = nuova(), s = x.l.aggiungi(S('A'), 'tutto'); x.db.exec("UPDATE collegamento SET gruppo = 'Y'")
  x.l.aggiornaCapitoli(s, 'flame', [C('1', { gruppo: 'X' }), C('1', { gruppo: 'Y' }), C('2', { gruppo: 'X' })]); assert.deepEqual(x.numeri(), ['1Y', '2X'])
})
test('tutto, nuovi e avvisa', () => {
  for (const [modo, primo, dopo] of [['tutto', ['1', '2'], ['1', '2', '3']], ['nuovi', [], ['3']], ['avvisa', [], []]] as const) {
    const x = nuova(), s = x.l.aggiungi(S('A'), modo)
    assert.deepEqual(x.l.aggiornaCapitoli(s, 'flame', [C('2'), C('1')]).nuovi, []); assert.deepEqual(x.numeri(), primo, modo)
    assert.equal(x.l.aggiornaCapitoli(s, 'flame', [C('3'), C('2'), C('1')]).nuovi.length, 1); assert.deepEqual(x.numeri(), dopo, modo)
  }
})
test('la seconda sorgente non riscarica ciò che c’è e i suoi arretrati non sono novità', () => {
  const x = nuova(), s = x.l.aggiungi(S('A'), 'nuovi'); x.l.aggiornaCapitoli(s, 'flame', [C('1')])
  x.l.collega(s, S('B', 'drake')); assert.deepEqual(x.l.aggiornaCapitoli(s, 'drake', [C('1'), C('2')]).nuovi, [])
  assert.equal(x.l.aggiornaCapitoli(s, 'flame', [C('1'), C('3')]).nuovi.length, 1); assert.deepEqual(x.l.aggiornaCapitoli(s, 'drake', [C('1'), C('2'), C('3')]).nuovi, []); assert.deepEqual(x.numeri(), ['3'])
})
test('a pagamento mai in coda, finché non diventa libero', () => {
  const x = nuova(), s = x.l.aggiungi(S('A'), 'tutto')
  x.l.aggiornaCapitoli(s, 'flame', [C('1', { accesso: 'pagamento' })]); assert.deepEqual(x.numeri(), [])
  x.l.aggiornaCapitoli(s, 'flame', [C('1')]); assert.deepEqual(x.numeri(), ['1'])
})
test('aggiungere due volte la stessa serie dà la stessa riga; collegarla a un’altra è un errore', () => {
  const { l } = nuova(), a = l.aggiungi(S('A'), 'nuovi'), b = l.aggiungi(S('B'), 'nuovi')
  assert.equal(l.aggiungi(S('A'), 'nuovi'), a); assert.throws(() => l.collega(b, S('A')), /già collegata/); l.collega(a, S('A'))
  assert.throws(() => l.collega(999, S('Z')), /non esiste/)
})
test('elenco: conteggi, ultimo letto e ultimo uscito', () => {
  const { db, l } = nuova(), s = l.aggiungi(S('A'), 'avvisa')
  l.aggiornaCapitoli(s, 'flame', ['1', '2', '9', '10', '11'].map((n) => C(n, { uscitoIl: +n })))
  db.exec("UPDATE capitolo SET lettoIl = 7 WHERE numero IN ('1', '9'); UPDATE copia SET stato = 'archiviata' WHERE id IN (1, 2)")
  assert.deepEqual(l.elenco(tutti), [{ id: s, titolo: 'A', scarica: 'avvisa', indirizzi: { flame: 'https://a.test/A' }, titoliAlt: [], nomi: [], stato: 'daLeggere', etichette: [], siti: ['flame'], lingue: ['en'], letto: '9', ultimo: '11', daLeggere: 2, pronti: 0, archiviati: 2, lettoIl: 7, uscitoIl: 11 }])
})
test('elenco: filtri e ordini', () => {
  const { db, l } = nuova(), a = l.aggiungi(S('Zèta', 'flame', ['Disastrous']), 'avvisa'), b = l.aggiungi(S('Alfa', 'drake'), 'avvisa'), t = (f: object) => l.elenco({ ...tutti, ...f }).map((x) => x.id)
  l.aggiornaCapitoli(a, 'flame', [C('1', { uscitoIl: 5 })]); db.exec(`UPDATE serie SET stato = 'pausa', etichette = '["X","Y"]', voto = 9 WHERE id = ${b}`)
  assert.deepEqual(t({}), [b, a]); assert.deepEqual(t({ ordine: 'uscita' }), [a, b]); assert.deepEqual(t({ ordine: 'voto' }), [b, a])
  assert.deepEqual(t({ testo: 'zeta' }), [a]); assert.deepEqual(t({ testo: 'DISASTR' }), [a]); assert.deepEqual(t({ sito: 'drake' }), [b]); assert.deepEqual(t({ stato: 'pausa' }), [b])
  assert.deepEqual(t({ etichette: ['X', 'Y'] }), [b]); assert.deepEqual(t({ etichette: ['X', 'Z'] }), []); assert.deepEqual(t({ soloDaLeggere: true }), [a])
})
test('titoli in comune segnalano un doppione', () => {
  const { l } = nuova(), a = l.aggiungi(S('Stormy Gardener', 'atsumaru', ['Thunderous Gardener']), 'nuovi'), b = l.aggiungi(S('Thunderous  gardener!', 'drake'), 'nuovi'); l.aggiungi(S('Altro', 'drake', ['!!']), 'nuovi'); l.aggiungi(S('Ancora', 'drake', ['??']), 'nuovi')
  assert.deepEqual(l.doppioni(), [[a, b]])
})
test('togliere una sorgente: archivio, letti e capitoli delle altre restano', () => {
  const x = nuova(), s = x.l.aggiungi(S('A'), 'avvisa'); assert.throws(() => x.l.scollega(s, 'flame'), /unica sorgente/); x.l.aggiornaCapitoli(s, 'flame', [C('1'), C('2'), C('3'), C('4')]); x.l.collega(s, S('B', 'drake')); x.l.aggiornaCapitoli(s, 'drake', [C('1')]); x.l.scegliSorgente(s, 'flame')
  x.db.exec("UPDATE copia SET stato = 'archiviata', cartella = 'x' WHERE sito = 'flame' AND capitolo = (SELECT id FROM capitolo WHERE numero = '2'); UPDATE capitolo SET lettoIl = 5 WHERE numero = '3'")
  assert.throws(() => x.l.scollega(s, 'mangadex'), /non è collegata/); assert.equal(x.l.scollega(s, 'flame'), S('A').ref)
  assert.deepEqual(x.db.prepare('SELECT numero FROM capitolo ORDER BY ordine').all().map((r) => r.numero), ['1', '2', '3']) // il 4 era solo lì, mai letto né salvato
  assert.deepEqual(x.db.prepare('SELECT sito, stato FROM copia ORDER BY id').all().map((r) => [r.sito, r.stato]), [['flame', 'archiviata'], ['drake', 'disponibile']]); assert.equal(x.db.prepare('SELECT fonte FROM serie').get()!.fonte, null)
  x.l.collega(s, S('A')); x.l.aggiornaCapitoli(s, 'flame', [C('1'), C('2')]); x.db.exec("UPDATE copia SET stato = 'in corso' WHERE sito = 'flame' AND stato = 'disponibile'"); assert.throws(() => x.l.scollega(s, 'flame'), /in corso/)
})
test('togliere una sorgente porta via i nomi che dava solo lei', () => {
  const x = nuova(), nomi = () => JSON.parse(String(x.db.prepare('SELECT titoliAlt FROM serie').get()!.titoliAlt)), A = S('Uno', 'flame', ['Comune']), B = S('Due', 'drake', ['Comune', 'Solo due'])
  const s = x.l.aggiungi(A, 'avvisa'); x.l.completa(s, A); x.l.collega(s, B); x.l.completa(s, B); assert.deepEqual(nomi(), ['Comune', 'Due', 'Solo due'])
  x.l.scollega(s, 'drake'); assert.deepEqual(nomi(), ['Comune']); x.l.collega(s, B); x.l.completa(s, B); assert.deepEqual(nomi(), ['Comune', 'Due', 'Solo due'], 'annullando tornano')
  x.l.scegliTitolo(s, 'Due'); x.l.scollega(s, 'drake'); assert.equal(x.db.prepare('SELECT titolo FROM serie').get()!.titolo, 'Due', 'il nome scelto resta'); assert.deepEqual(nomi(), ['Uno', 'Comune'])
})
test('togliere una sorgente mai riletta: va via solo il nome che si conosce', () => {
  const x = nuova(), s = x.l.aggiungi(S('Uno'), 'avvisa'); x.l.collega(s, S('Due', 'drake', ['Altro'])); x.db.exec("UPDATE collegamento SET titolo = 'Due' WHERE sito = 'drake'")
  x.l.scollega(s, 'drake'); assert.deepEqual(JSON.parse(String(x.db.prepare('SELECT titoliAlt FROM serie').get()!.titoliAlt)), ['Altro'])
})
test('un sito deprecato si toglie da tutte le serie che ne hanno un altro, e i nomi restano', () => {
  const x = nuova(), s = x.l.aggiungi(S('Uno'), 'avvisa'), B = S('Due', 'drake'); x.l.collega(s, B); x.l.completa(s, B); x.l.aggiornaCapitoli(s, 'drake', [C('1'), C('2')]); x.db.exec("UPDATE copia SET stato = 'archiviata', cartella = 'x' WHERE ref = 'r1'")
  const sola = x.l.aggiungi(S('Sola', 'drake'), 'avvisa'); assert.equal(x.l.togliSito('drake'), 1); assert.equal(x.l.togliSito('drake'), 0)
  assert.deepEqual(x.db.prepare('SELECT serie, sito FROM collegamento ORDER BY serie').all().map((r) => [r.serie, r.sito]), [[s, 'flame'], [sola, 'drake']]); assert.deepEqual(x.db.prepare('SELECT ref, stato FROM copia').all().map((r) => [r.ref, r.stato]), [['r1', 'archiviata']])
  assert.match(String(x.db.prepare('SELECT titoliAlt FROM serie WHERE id = ?').get(s)!.titoliAlt), /Due/)
})
test('togliere una sorgente: i capitoli in coda passano a un’altra che li ha', () => {
  const x = nuova(), s = x.l.aggiungi(S('A'), 'tutto'); x.l.aggiornaCapitoli(s, 'flame', [C('1'), C('2')]); x.l.collega(s, S('B', 'drake')); x.l.aggiornaCapitoli(s, 'drake', [C('1')])
  x.l.scollega(s, 'flame'); assert.deepEqual(x.db.prepare('SELECT sito, stato FROM copia').all().map((r) => [r.sito, r.stato]), [['drake', 'in coda']])
})
test('una sola voce per sito: un’altra edizione mescolerebbe i suoi numeri ai capitoli', () => {
  const { db, l } = nuova(), s = l.aggiungi(S('A', 'atsumaru'), 'avvisa'), volumi = { ...S('A (Volume)', 'atsumaru', ['A']), ref: 'v' }
  assert.throws(() => l.collega(s, volumi), /già collegat/); assert.equal(db.prepare('SELECT count(*) n FROM collegamento').get()?.n, 1)
  assert.equal(l.simile(volumi), undefined); assert.equal(l.simile(S('A', 'drake'))?.id, s)
})
test('una serie nuova parte da leggere', () => { const { l } = nuova(); l.aggiungi(S('A'), 'avvisa'); assert.equal(l.elenco(tutti)[0]!.stato, 'daLeggere') })
test('i mancanti di una serie si cercano capitolo per capitolo, senza scorrere tutte le copie della libreria', () => {
  const { db, l } = nuova(), s = l.aggiungi(S('A'), 'avvisa'); l.collega(s, S('B', 'drake'))
  l.aggiornaCapitoli(s, 'flame', [C('1'), C('2')]); l.aggiornaCapitoli(s, 'drake', [C('1'), C('2')])
  const chieste = new Set<string>(), spia = new Proxy(db, { get: (d, k) => k === 'prepare' ? (q: string) => { chieste.add(q); return d.prepare(q) } : Reflect.get(d, k).bind?.(d) ?? Reflect.get(d, k) })
  assert.equal(creaLibreria({ db: spia, ora: () => 1000, manuale: () => false, accoda() {} }).mancanti(s).length, 2)
  const passi = [...chieste].flatMap((q) => db.prepare('EXPLAIN QUERY PLAN ' + q).all().map((p) => String(p.detail)))
  assert.deepEqual(passi.filter((p) => /copia_stato|SCAN (k|copia)\b/.test(p)), [])
})
