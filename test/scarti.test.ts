import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apriDb } from '../motore/db.ts'
import { creaLettura } from '../motore/lettura.ts'
import { creaLibreria } from '../motore/libreria.ts'
import { creaScarti } from '../motore/scarti.ts'
import type { CapitoloTrovato, SerieTrovata } from '../comune/tipi.ts'

const C = (numero: string): CapitoloTrovato => ({ ref: 'r' + numero, numero, indirizzo: 'https://a.test/' + numero, uscitoIl: Number(numero) * 1000 })
const S: SerieTrovata = { sito: 'flame', ref: 'x', titolo: 'A', titoliAlt: [], indirizzo: 'https://a.test/x' }
// Capitoli 1, 2 e l'avviso 2.5; 1 e 2.5 sono nell'archivio.
function nuova(scarica: 'tutto' | 'nuovi' | 'avvisa' = 'avvisa') {
  const db = apriDb(':memory:'), coda: number[] = [], tolti: number[] = [], cestino: string[] = [], m = { rotto: '' }
  const l = creaLibreria({ db, ora: () => 1000, manuale: () => false, accoda: (c) => coda.push(c) }), lettura = creaLettura({ db, ora: () => 5 }), serie = l.aggiungi(S, scarica)
  l.aggiornaCapitoli(serie, 'flame', [C('1'), C('2'), C('2.5')]); coda.length = 0
  const id = (n: string) => db.prepare('SELECT id FROM capitolo WHERE numero = ?').get(n)!.id as number, copia = (n: string) => db.prepare('SELECT id, stato, cartella FROM copia WHERE capitolo = ?').get(id(n)) as { id: number; stato: string; cartella: string | null }
  const archivia = (n: string) => { const k = copia(n).id; db.prepare("UPDATE copia SET stato = 'archiviata', cartella = ? WHERE id = ?").run('A/' + n, k); db.prepare("INSERT INTO pagina (copia, ordine, file, larghezza, altezza, impronta, byte) VALUES (?, 0, '001.jpg', 800, 8000, 'x', 70)").run(k) }
  archivia('1'); archivia('2.5')
  const s = creaScarti({ db, ora: () => 7, manuale: () => false, coda: { togli: (k) => { tolti.push(k) } }, archivio: { cestina: async (p) => { if (p === m.rotto) throw new Error('disco pieno'); cestino.push(p) } } })
  return { db, l, lettura, s, serie, coda, tolti, cestino, m, id, copia, riga: () => l.elenco({ ordine: 'titolo' })[0]! }
}
test('un capitolo scartato non conta fra quelli da leggere, usciti o pronti', async () => {
  const x = nuova(); assert.equal(x.riga().daLeggere, 3); assert.equal(x.riga().ultimo, '2.5')
  assert.deepEqual(await x.s.scarta([x.id('2.5')], false), { cambiati: [x.id('2.5')], tolte: 0, byte: 0, errori: [] })
  const r = x.riga(); assert.equal(r.daLeggere, 2); assert.equal(r.ultimo, '2'); assert.equal(r.pronti, 1); assert.equal(r.uscitoIl, 2000); assert.equal(x.l.piattaforme(x.serie)[0]!.totale, 2); assert.equal(x.l.piattaforme(x.serie)[0]!.ultimo, '2')
  assert.deepEqual(x.cestino, []); assert.equal(x.copia('2.5').stato, 'archiviata', 'senza dirlo i file restano')
})
test('scartare con i file: vanno nel Cestino e la copia torna da scaricare', async () => {
  const x = nuova(); x.lettura.salva({ capitolo: x.id('2.5'), copia: x.copia('2.5').id, pagina: 0, frazione: 0.1, quando: 9 })
  assert.deepEqual(await x.s.scarta([x.id('2.5')], true), { cambiati: [x.id('2.5')], tolte: 1, byte: 70, errori: [] })
  assert.deepEqual(x.cestino, ['A/2.5']); assert.equal(x.copia('2.5').stato, 'disponibile'); assert.equal(x.copia('2.5').cartella, null); assert.equal(x.db.prepare('SELECT count(*) n FROM pagina').get()!.n, 1); assert.equal(x.db.prepare('SELECT count(*) n FROM posizione').get()!.n, 0)
})
test('se i file non si spostano il capitolo resta scartato e la copia resta com’era', async () => {
  const x = nuova(); x.m.rotto = 'A/2.5'; const r = await x.s.scarta([x.id('1'), x.id('2.5')], true); assert.equal(r.tolte, 1); assert.deepEqual(r.errori, ['Capitolo 2.5: disco pieno']); assert.equal(x.copia('2.5').stato, 'archiviata')
  x.m.rotto = ''; assert.deepEqual(await x.s.scarta([x.id('2.5')], true), { cambiati: [], tolte: 1, byte: 70, errori: [] }, 'si può riprovare sui file di un capitolo già scartato')
})
test('uno scartato esce dai download e non ci torna, neppure ai controlli seguenti', async () => {
  const x = nuova('tutto'); x.db.prepare("UPDATE copia SET stato = 'errore' WHERE id = ?").run(x.copia('2').id); await x.s.scarta([x.id('2')], false); assert.deepEqual(x.tolti, [x.copia('2').id])
  x.db.prepare("UPDATE copia SET stato = 'disponibile' WHERE id = ?").run(x.copia('2').id); assert.equal(x.l.sceglieCopia(x.id('2'), 'en'), undefined)
  assert.deepEqual(x.l.aggiornaCapitoli(x.serie, 'flame', [C('1'), C('2'), C('2.5'), C('3')]).nuovi, [x.id('3')]); assert.deepEqual(x.coda, [x.copia('3').id])
})
test('un avviso uscito a pagamento e scartato non torna fra le novità quando si libera', async () => {
  const x = nuova('nuovi'); x.l.aggiornaCapitoli(x.serie, 'flame', [{ ...C('4'), accesso: 'pagamento' }]); await x.s.scarta([x.id('4')], false); assert.deepEqual(x.l.aggiornaCapitoli(x.serie, 'flame', [C('4')]).nuovi, []); assert.deepEqual(x.coda, [])
})
test('la lettura salta gli scartati, anche se era l’ultimo aperto', async () => {
  const x = nuova(); x.lettura.segna([x.id('1')], true); x.lettura.salva({ capitolo: x.id('2.5'), copia: x.copia('2.5').id, pagina: 0, frazione: 0.1, quando: 9 }); assert.equal(x.lettura.riprendi(x.serie)!.capitolo, x.id('2.5')); assert.equal(x.riga().aMeta, 1)
  await x.s.scarta([x.id('2.5')], false); assert.equal(x.lettura.riprendi(x.serie), null); assert.equal(x.riga().aMeta, undefined)
})
test('ripristinare riporta tutto com’era', async () => {
  const x = nuova(); await x.s.scarta([x.id('2.5')], false); assert.deepEqual(x.s.ripristina([x.id('2.5'), x.id('1')]), [x.id('2.5')]); assert.equal(x.riga().daLeggere, 3)
})
test('salvare a mano un capitolo scartato lo ripristina; togliere la sorgente non fa dimenticare lo scarto', async () => {
  const x = nuova(); await x.s.scarta([x.id('2'), x.id('2.5')], true); x.l.registra(x.serie, 'flame', C('2')); assert.equal(x.riga().daLeggere, 2)
  x.l.collega(x.serie, { ...S, sito: 'drake' }); x.l.scollega(x.serie, 'flame'); x.l.aggiornaCapitoli(x.serie, 'drake', [C('2.5')]); assert.equal(x.riga().ultimo, '1')
})
