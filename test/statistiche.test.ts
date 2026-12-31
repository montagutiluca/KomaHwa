import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apriDb } from '../motore/db.ts'
import { creaLibreria, type StatoLettura } from '../motore/libreria.ts'
import { arrivo, ritmo, statistiche } from '../motore/statistiche.ts'
import { quando } from '../web/giorni.ts'
import { tacche } from '../web/grafico.ts'
import { nuova } from './mondo.ts'

const G = 86_400_000, ADESSO = new Date(2026, 11, 31, 12).getTime(), fa = (g: number, ora = 0) => new Date(2026, 11, 31 - g, 12, 0, ora).getTime()
function banco() {
  const db = apriDb(':memory:'); let t = fa(40)
  const l = creaLibreria({ db, ora: () => t, manuale: () => false, accoda: () => {} })
  return { db, l, quando: (x: number) => { t = x }, serie(titolo: string, giorni: number[], stato: StatoLettura = 'lettura') {
    const id = l.aggiungi({ sito: 'flame', ref: titolo, titolo, titoliAlt: [], indirizzo: 'https://a.test/' + titolo }, 'avvisa')
    l.aggiornaCapitoli(id, 'flame', giorni.map((_, i) => ({ ref: `${i + 1}`, numero: `${i + 1}`, indirizzo: 'https://a.test/' + i })))
    giorni.forEach((g, i) => db.prepare('UPDATE capitolo SET uscitoIl = ? WHERE serie = ? AND numero = ?').run(fa(g), id, `${i + 1}`)); db.prepare('UPDATE serie SET stato = ? WHERE id = ?').run(stato, id); return id
  }, leggi: (id: number, n: number, il: number) => db.prepare('UPDATE capitolo SET lettoIl = ? WHERE serie = ? AND numero = ?').run(il, id, `${n}`) }
}

test('il ritmo è la mediana dei giorni fra le ultime uscite; senza un ritmo chiaro o con poche date non si indovina', () => {
  assert.equal(ritmo([4, 11, 18, 25, 32].map((g) => fa(g))), 7)
  assert.equal(ritmo([4, 4, 11, 18, 26, 32].map((g, i) => fa(g, i))), 7, 'due capitoli lo stesso giorno contano una volta')
  assert.equal(ritmo([4, 11, 18, 25].map((g) => fa(g))), null, 'poche date')
  assert.equal(ritmo([1, 3, 12, 17, 33, 45].map((g) => fa(g))), null, 'irregolare')
  assert.equal(ritmo([1, 41, 81, 121, 161].map((g) => fa(g))), null, 'più di quattro settimane')
})
test('in arrivo: solo serie in lettura e attive, dalla più vicina; chi non ha un ritmo resta a parte', () => {
  const x = banco(); const a = x.serie('Domani', [34, 27, 20, 13, 6]), b = x.serie('Ritardo', [37, 30, 23, 16, 9]); x.serie('Ferma', [60, 53, 46, 39, 32]); x.serie('Pausa', [34, 27, 20, 13, 6], 'pausa'); const c = x.serie('Strana', [36, 24, 8, 3, 1]); x.serie('SenzaDate', [])
  const r = arrivo(x.db, ADESSO)
  assert.deepEqual(r.previste.map((p) => [p.serie, p.il, p.ogni, p.capitolo]), [[b, '2026-12-29', 7, '6'], [a, '2027-01-01', 7, '6']]); assert.deepEqual(r.senzaRitmo.map((s) => s.serie), [c])
})
test('il numero previsto salta i capitoli intermedi e ignora gli scartati', () => {
  const x = banco(), a = x.serie('A', [34, 27, 20, 13, 6]); x.db.prepare("UPDATE capitolo SET numero = '10.5', ordine = 10.5 WHERE serie = ? AND numero = '5'").run(a); assert.equal(arrivo(x.db, ADESSO).previste[0]!.capitolo, '11')
  x.db.prepare("UPDATE capitolo SET scartatoIl = 1 WHERE serie = ? AND numero = '10.5'").run(a); assert.equal(arrivo(x.db, ADESSO).previste.length, 0, 'quattro date non bastano')
})
test('statistiche: contano i capitoli letti qui, non quelli importati o segnati in blocco', () => {
  const x = banco(), a = x.serie('A', [9, 8, 7, 6, 5, 4]), b = x.serie('B', [9, 8, 7, 6])
  x.leggi(a, 1, fa(300)); x.leggi(a, 2, fa(3)); x.leggi(a, 3, fa(3)); x.leggi(a, 4, fa(2)); x.leggi(a, 5, fa(0)); x.leggi(b, 1, fa(35)); x.leggi(b, 4, fa(2, 5))
  const s = statistiche(x.db, x.l, ADESSO), giorno = (g: string) => s.giorni.find((y) => y.il === g)?.letti
  assert.equal(s.letti, 4); assert.equal(s.esclusi, 3); assert.equal(s.dal, fa(35)); assert.equal(s.settimana, 3); assert.equal(s.giorni.length, 30); assert.equal(s.giorni.at(-1)!.il, '2026-12-31')
  assert.deepEqual([giorno('2026-12-31'), giorno('2026-12-29'), giorno('2026-12-28')], [1, 2, 0]); assert.equal(s.mesi.length, 12); assert.deepEqual(s.mesi.slice(-2), [{ il: '2026-11', letti: 1 }, { il: '2026-12', letti: 3 }]); assert.equal(s.mesi[0]!.il, '2026-01')
  assert.deepEqual(s.piuLetti.map((p) => [p.serie, p.letti]), [[a, 2], [b, 1]]); assert.deepEqual([s.inPari, s.inLettura], [1, 2])
})
test('statistiche: spazio per serie, dalla più grande, e libreria vuota senza errori', () => {
  const x = banco(); const v = statistiche(x.db, x.l, ADESSO); assert.deepEqual([v.letti, v.dal, v.byte, v.spazio, v.piuLetti], [0, null, 0, [], []])
  const a = x.serie('A', [9]), b = x.serie('B', [9]); for (const [id, n] of [[a, 10], [b, 30]] as const) { const k = Number(x.db.prepare('SELECT k.id FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE c.serie = ?').get(id)!.id); x.db.prepare("UPDATE copia SET stato = 'archiviata' WHERE id = ?").run(k); x.db.prepare("INSERT INTO pagina (copia, ordine, file, larghezza, altezza, impronta, byte) VALUES (?, 0, 'a', 1, 1, 'x', ?)").run(k, n) }
  const s = statistiche(x.db, x.l, ADESSO); assert.deepEqual([s.byte, s.archiviati, s.spazio.map((y) => [y.serie, y.byte])], [40, 2, [[b, 30], [a, 10]]])
})
test('l’API risponde con le due pagine', async (t) => {
  const x = await nuova(t); assert.deepEqual((await x.chiedi('GET', '/api/arrivo')).j, { previste: [], senzaRitmo: [] }); assert.equal((await x.chiedi('GET', '/api/statistiche')).j.giorni.length, 30)
})
test('i giorni si dicono come si parla', () => {
  const d = new Date(ADESSO); assert.deepEqual(['2026-12-31', '2027-01-01', '2027-01-03', '2027-01-12'].map((g) => quando(g, d)), ['Oggi', 'Domani', 'Domenica 3 gennaio', 'Martedì 12 gennaio'])
})
test('la scala del grafico ha numeri interi e tondi', () => {
  assert.deepEqual(tacche(0), [0, 1]); assert.deepEqual(tacche(3), [0, 1, 2, 3]); assert.deepEqual(tacche(14), [0, 5, 10, 15]); assert.deepEqual(tacche(130), [0, 50, 100, 150])
})
