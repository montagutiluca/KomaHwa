import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apriDb } from '../motore/db.ts'
import { creaArchivio, nomeCapitolo } from '../motore/archivio.ts'
import { creaLibreria } from '../motore/libreria.ts'
import { type CapitoloTrovato, type SerieTrovata, type Sito } from '../comune/tipi.ts'
import { campione, cartella } from './aiuti.ts'

const S = (titolo: string, sito: Sito): SerieTrovata => ({ sito, ref: titolo + sito, titolo, titoliAlt: [], indirizzo: 'https://a.test/' + titolo })
const C = (numero: string, x: Partial<CapitoloTrovato> = {}): CapitoloTrovato => ({ ref: `r${numero}${x.lingua ?? ''}`, numero, indirizzo: 'https://a.test/' + numero, ...x })
function nuova() {
  const db = apriDb(':memory:'), coda: number[] = []
  const l = creaLibreria({ db, ora: () => 1000, manuale: (s) => s === 'hive', accoda: (c) => { coda.push(c); db.prepare("UPDATE copia SET stato = 'in coda' WHERE id = ?").run(c) } })
  return { db, l, prese: () => coda.map((c) => { const r = db.prepare('SELECT c.numero, k.sito, k.lingua FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE k.id = ?').get(c)!; return `${r.numero} ${r.sito} ${r.lingua}` }) }
}
const DUE = [C('1', { lingua: 'it' }), C('1', { lingua: 'en' }), C('2', { lingua: 'en' })]

test('due lingue: un capitolo, due copie, e si scarica solo la lingua scelta', () => {
  for (const [lingue, attese] of [[['it'], ['1 mangadex it']], [['en'], ['1 mangadex en', '2 mangadex en']], [['it', 'en'], ['1 mangadex it', '1 mangadex en', '2 mangadex en']]] as const) {
    const x = nuova(), s = x.l.aggiungi(S('A', 'mangadex'), 'tutto', [...lingue])
    x.l.aggiornaCapitoli(s, 'mangadex', DUE)
    assert.equal(x.db.prepare('SELECT count(*) n FROM capitolo').get()!.n, 2); assert.equal(x.db.prepare('SELECT count(*) n FROM copia').get()!.n, 3)
    assert.deepEqual(x.prese(), attese)
  }
})
test('la traduzione italiana che arriva dopo l’inglese è una novità per chi legge in italiano', () => {
  const x = nuova(), s = x.l.aggiungi(S('A', 'mangadex'), 'nuovi', ['it'])
  x.l.aggiornaCapitoli(s, 'mangadex', [C('1', { lingua: 'en' })])
  assert.equal(x.l.aggiornaCapitoli(s, 'mangadex', [C('1', { lingua: 'en' }), C('1', { lingua: 'it' }), C('2', { lingua: 'en' })]).nuovi.length, 1)
  assert.deepEqual(x.prese(), ['1 mangadex it'])
})
test('si contano da leggere solo i capitoli usciti nelle lingue scelte', () => {
  const x = nuova(), s = x.l.aggiungi(S('A', 'mangadex'), 'avvisa', ['it']); x.l.aggiornaCapitoli(s, 'mangadex', DUE)
  const riga = () => { const { daLeggere, ultimo } = x.l.elenco({ ordine: 'titolo' })[0]!; return [daLeggere, ultimo] }
  assert.deepEqual(riga(), [1, '1']); x.l.scegliLingue(s, ['en']); assert.deepEqual(riga(), [2, '2'])
  assert.throws(() => x.l.scegliLingue(s, []), /almeno una lingua/)
})
test('a pagamento su un sito e gratuito su un altro: si prende il gratuito, anche se l’altro è il preferito', () => {
  const x = nuova(), s = x.l.aggiungi(S('A', 'thunder'), 'tutto'); x.l.collega(s, S('A', 'flame')); x.l.scegliSorgente(s, 'thunder')
  x.l.aggiorna(s, [{ sito: 'thunder', capitoli: [C('1'), C('2', { accesso: 'pagamento' }), C('3', { accesso: 'registrazione' })] }, { sito: 'flame', capitoli: [C('1'), C('2')] }])
  assert.deepEqual(x.prese(), ['1 thunder en', '2 flame en'])
})
test('un capitolo nuovo ma a pagamento si scarica quando diventa gratuito', () => {
  const x = nuova(), s = x.l.aggiungi(S('A', 'thunder'), 'nuovi'); x.l.aggiornaCapitoli(s, 'thunder', [C('1')])
  assert.deepEqual(x.l.aggiornaCapitoli(s, 'thunder', [C('1'), C('2', { accesso: 'pagamento' })]).nuovi, []); assert.deepEqual(x.prese(), [])
  assert.equal(x.l.aggiornaCapitoli(s, 'thunder', [C('1'), C('2')]).nuovi.length, 1); assert.deepEqual(x.prese(), ['2 thunder en'])
})
test('migliore qualità sceglie il punteggio più alto, la scelta a mano prevale, l’incompleta va in fondo', () => {
  const x = nuova(), s = x.l.aggiungi(S('A', 'flame'), 'avvisa'); x.l.collega(s, S('A', 'mangadex')); x.l.collega(s, S('A', 'thunder'))
  x.l.aggiorna(s, (['flame', 'mangadex', 'thunder'] as const).map((sito) => ({ sito, capitoli: [C('1')] })))
  const cap = Number(x.db.prepare('SELECT id FROM capitolo').get()!.id), scelta = () => x.db.prepare('SELECT sito FROM copia WHERE id = ?').get(x.l.sceglieCopia(cap, 'en')!)!.sito
  assert.equal(scelta(), 'flame')
  const q = x.db.prepare("INSERT INTO qualita (serie, sito, lingua, capitolo, punteggio, incompleta, misure, il) VALUES (?, ?, 'en', '1', ?, ?, '{}', 1)")
  q.run(s, 'flame', 60, 0); q.run(s, 'mangadex', 90, 0); q.run(s, 'thunder', 99, 1)
  assert.equal(scelta(), 'mangadex'); x.l.scegliSorgente(s, 'flame'); assert.equal(scelta(), 'flame'); x.l.scegliSorgente(s, null); assert.equal(scelta(), 'mangadex')
  assert.equal(x.l.sceglieCopia(cap, 'it'), undefined); assert.throws(() => x.l.scegliSorgente(s, 'deathtoll'), /non è collegata/)
})
test('capitoli per piattaforma: gratuiti, a pagamento, con registrazione', () => {
  const x = nuova(), s = x.l.aggiungi(S('A', 'gourmet'), 'avvisa'); x.l.collega(s, S('A', 'mangadex'))
  x.l.aggiorna(s, [{ sito: 'gourmet', capitoli: [C('1'), C('2', { accesso: 'registrazione' }), C('10', { accesso: 'pagamento' })] }, { sito: 'mangadex', capitoli: DUE }])
  x.db.exec("UPDATE copia SET stato = 'archiviata' WHERE id = 1")
  assert.deepEqual(x.l.piattaforme(s), [
    { sito: 'gourmet', lingua: 'en', totale: 3, liberi: 1, aPagamento: 1, registrazione: 1, archiviati: 1, ultimo: '10', ultimoLibero: '1' },
    { sito: 'mangadex', lingua: 'en', totale: 2, liberi: 2, aPagamento: 0, registrazione: 0, archiviati: 0, ultimo: '2', ultimoLibero: '2' },
    { sito: 'mangadex', lingua: 'it', totale: 1, liberi: 1, aPagamento: 0, registrazione: 0, archiviati: 0, ultimo: '1', ultimoLibero: '1' },
  ])
})
test('nei siti manuali nulla va in coda', () => {
  const x = nuova(), s = x.l.aggiungi(S('A', 'hive'), 'tutto'); x.l.aggiornaCapitoli(s, 'hive', [C('1')])
  assert.deepEqual(x.prese(), []); assert.equal(x.db.prepare('SELECT stato FROM copia').get()!.stato, 'da salvare a mano')
})
test('la cartella dice la lingua italiana e la ricostruzione la conserva', async (t) => {
  assert.equal(nomeCapitolo('139', 'mangadex', 'it'), '0139 [mangadex it]'); assert.equal(nomeCapitolo('139', 'mangadex', 'en'), '0139 [mangadex]')
  const a = creaArchivio(cartella(t)); await a.inizializza()
  for (const lingua of ['it', 'en'] as const) {
    const k = await a.prepara({ titolo: 'A', titoliAlt: [], collegamenti: [{ sito: 'mangadex', ref: 'x' }] }, '1', 'mangadex', lingua)
    await k.concludi({ numero: '1', sito: 'mangadex', lingua, indirizzo: 'https://a.test', pagine: [await k.scrivi(0, campione('a.png'))] })
  }
  const db = apriDb(':memory:'); assert.equal((await a.ricostruisci(db)).capitoli, 2)
  assert.deepEqual(db.prepare('SELECT lingua FROM copia ORDER BY lingua').all().map((r) => r.lingua), ['en', 'it'])
  assert.deepEqual(JSON.parse(String(db.prepare('SELECT lingue FROM serie').get()!.lingue)).sort(), ['en', 'it'])
})
