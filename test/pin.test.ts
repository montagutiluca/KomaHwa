import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apriDb } from '../motore/db.ts'
import { creaLibreria, type StatoLettura } from '../motore/libreria.ts'
import { filtra, VUOTO } from '../web/filtri.ts'
import { nuova } from './mondo.ts'

function due() {
  const db = apriDb(':memory:'); let adesso = 1000
  const l = creaLibreria({ db, ora: () => ++adesso, manuale: () => false, accoda: () => {} })
  const fai = (titolo: string) => { const id = l.aggiungi({ sito: 'flame', ref: titolo, titolo, titoliAlt: [], indirizzo: 'https://a.test/' + titolo }, 'avvisa'); l.aggiornaCapitoli(id, 'flame', ['1', '2', '3'].map((n) => ({ ref: n, numero: n, indirizzo: 'https://a.test/' + n }))); return id }
  const a = fai('A'), b = fai('B')
  return { db, l, a, b, pin: (id: number) => l.elenco({ ordine: 'titolo' }).find((r) => r.id === id)!.fissataIl, leggi: (id: number, n: string) => db.prepare('UPDATE capitolo SET lettoIl = 5 WHERE serie = ? AND numero = ?').run(id, n), stato: (id: number, s: StatoLettura) => db.prepare('UPDATE serie SET stato = ? WHERE id = ?').run(s, id) }
}

test('una serie si fissa e si toglie; annullare la rimette al suo posto', () => {
  const x = due(); x.l.fissa(x.a, true); x.l.fissa(x.b, true); const prima = x.pin(x.a)!
  assert.ok(x.pin(x.b)! > prima); x.l.fissa(x.a, false); assert.equal(x.pin(x.a), undefined)
  x.l.fissa(x.a, true, prima); assert.equal(x.pin(x.a), prima)
})
test('il pin si toglie da solo quando non resta nulla da leggere, e non torna con un capitolo nuovo', () => {
  const x = due(); x.l.fissa(x.a, true); x.l.fissa(x.b, true)
  x.leggi(x.a, '1'); assert.ok(x.pin(x.a)); x.leggi(x.a, '3'); assert.equal(x.pin(x.a), undefined); assert.ok(x.pin(x.b))
  x.l.aggiornaCapitoli(x.a, 'flame', [{ ref: '4', numero: '4', indirizzo: 'https://a.test/4' }]); assert.equal(x.pin(x.a), undefined)
})
test('scartare gli ultimi capitoli da leggere toglie il pin', () => {
  const x = due(); x.leggi(x.a, '2'); x.l.fissa(x.a, true); x.db.prepare("UPDATE capitolo SET scartatoIl = 5 WHERE serie = ? AND numero = '3'").run(x.a); assert.equal(x.pin(x.a), undefined)
})
test('in pausa, completata o abbandonata toglie il pin; passare da "da leggere" a "in lettura" no', () => {
  for (const s of ['pausa', 'completata', 'abbandonata'] as const) { const x = due(); x.l.fissa(x.a, true); x.stato(x.a, 'lettura'); assert.ok(x.pin(x.a)); x.stato(x.a, s); assert.equal(x.pin(x.a), undefined, s); x.stato(x.a, 'lettura'); assert.equal(x.pin(x.a), undefined, s) }
})
test('non si fissa una serie in pari, in pausa o che non esiste', () => {
  const x = due(); x.leggi(x.a, '3'); assert.throws(() => x.l.fissa(x.a, true), /nulla da leggere/); x.stato(x.b, 'pausa'); assert.throws(() => x.l.fissa(x.b, true), /in lettura/); assert.throws(() => x.l.fissa(99, true), /non esiste/)
})
test('le fissate vanno prima con ogni ordine, l’ultima fissata per prima, e i filtri valgono anche per loro', () => {
  const x = due(); x.l.fissa(x.b, true); const righe = () => x.l.elenco({ ordine: 'titolo' }), titoli = (f = {}) => filtra(righe(), { ...VUOTO, stato: 'daLeggere', ...f }).map((r) => r.titolo)
  for (const ordine of ['titolo', 'uscita', 'leggere', 'lettura', 'voto'] as const) assert.deepEqual(titoli({ ordine }), ['B', 'A'], ordine)
  x.l.fissa(x.a, true); assert.deepEqual(titoli(), ['A', 'B']); assert.deepEqual(titoli({ testo: 'b' }), ['B']); assert.deepEqual(titoli({ stato: 'pausa' }), [])
})
test('API: il pin si vede nella libreria e nella scheda e resta dopo il riavvio', async (t) => {
  const x = await nuova(t), id = await x.aggiungi(); assert.equal((await x.chiedi('GET', `/api/serie/${id}`)).j.fissabile, true)
  const r = await x.chiedi('PUT', `/api/serie/${id}/pin`, { fissata: true }); assert.equal(r.stato, 200)
  await x.riavvia(); const il = (await x.chiedi('GET', '/api/serie')).j[0].fissataIl; assert.ok(il > 0); assert.equal((await x.chiedi('GET', `/api/serie/${id}`)).j.fissataIl, il)
  await x.chiedi('PUT', `/api/serie/${id}/pin`, { fissata: false }); assert.equal((await x.chiedi('GET', `/api/serie/${id}`)).j.fissataIl, null)
  await x.chiedi('PUT', `/api/serie/${id}/pin`, { fissata: true, dal: il }); assert.equal((await x.chiedi('GET', `/api/serie/${id}`)).j.fissataIl, il)
  assert.equal((await x.chiedi('PUT', `/api/serie/${id}/pin`, { fissata: 'x' })).stato, 400); assert.equal((await x.chiedi('PUT', '/api/serie/999/pin', { fissata: true })).stato, 404)
  await x.chiedi('PATCH', `/api/serie/${id}`, { stato: 'pausa' }); const s = (await x.chiedi('GET', `/api/serie/${id}`)).j; assert.deepEqual([s.fissataIl, s.fissabile], [null, false])
})
