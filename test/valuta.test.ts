import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ordinaFonti, type VoceFonte } from '../comune/scelta-fonte.ts'
import { apriDb } from '../motore/db.ts'
import { creaLibreria } from '../motore/libreria.ts'
import { creaQualita, type Misure } from '../motore/qualita.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import { misura } from '../motore/immagini.ts'
import { campione, reteFinta } from './aiuti.ts'

// Una serie da tre siti: "mano" si salva a mano.
function nuova() {
  const db = apriDb(':memory:'), l = creaLibreria({ db, ora: () => 1, manuale: (s) => s === 'mano', accoda() {} }), T = (sito: string) => ({ sito, ref: 'x', titolo: 'A', titoliAlt: [], indirizzo: '' })
  const s = l.aggiungi(T('mano'), 'avvisa'); l.collega(s, T('uno')); l.collega(s, T('due'))
  const salva = (sito: string, numero: string, larghezza: number, byte: number, altezza = larghezza * 10, n = 2) => {
    const { copia } = l.registra(s, sito, { ref: numero, numero, indirizzo: '' }); db.prepare("UPDATE copia SET stato = 'archiviata' WHERE id = ?").run(copia); db.prepare('DELETE FROM pagina WHERE copia = ?').run(copia)
    for (let i = 0; i < n; i++) db.prepare("INSERT INTO pagina (copia, ordine, file, larghezza, altezza, impronta, byte) VALUES (?, ?, 'a.jpg', ?, ?, 'x', ?)").run(copia, i, larghezza, altezza, byte)
  }
  const misurata = (sito: string, capitolo: string, punteggio: number, m: Partial<Misure>) => db.prepare("INSERT INTO qualita VALUES (?, ?, 'en', ?, ?, 0, ?, 1)").run(s, sito, capitolo, punteggio, JSON.stringify({ pagine: 2, larghezza: 800, rapporto: 20, resa: 1000, ...m }))
  const q = creaQualita({ db, rete: reteFinta(() => { throw new Error('nessuna richiesta') }).rete, sorgenti: new Map(), ora: () => 7, inPausa: () => false, bloccata() {} }), voto = (sito: string) => q.esiti(s).find((e) => e.sito === sito)
  return { db, l, s, q, salva, misurata, voto }
}
test('basta un capitolo salvato a mano per avere una misura, senza richieste ai siti', () => {
  const x = nuova(); assert.equal(x.q.valuta(x.s, 'en'), false); x.salva('mano', '5', 900, 9000); assert.equal(x.q.valuta(x.s, 'en'), true)
  const v = x.voto('mano')!; assert.equal(v.capitolo, '5'); assert.equal(v.larghezza, 900); assert.equal(v.pagine, 2); assert.equal(v.punteggio, 100); assert.equal(v.daArchivio, true); assert.equal(x.q.valuta(x.s, 'en'), false)
})
test('lo stesso capitolo salvato da due siti si confronta direttamente', () => { const x = nuova(); x.salva('mano', '1', 800, 8000); x.salva('uno', '1', 800, 4000); x.q.valuta(x.s, 'en'); assert.equal(x.voto('mano')!.punteggio, 100); assert.equal(x.voto('uno')!.punteggio, 75) })
test('capitoli diversi: il capitolo in comune fa da ponte e corregge il confronto', () => {
  // Sul 202 "uno" rende 1000 per larghezza; sul capitolo 0, più leggero per tutti, ne rende 500 e "mano" 750: a pari capitolo "mano" vale 1500.
  const x = nuova(); x.misurata('uno', '202', 100, {}); x.salva('uno', '0', 800, 5000); x.salva('mano', '0', 800, 7500); assert.equal(x.q.valuta(x.s, 'en'), true)
  assert.equal(x.voto('mano')!.punteggio, 100); assert.equal(x.voto('uno')!.punteggio, 83); assert.equal(x.voto('mano')!.resa, 750); assert.equal(x.voto('mano')!.capitolo, '0'); assert.equal(x.voto('uno')!.capitolo, '202')
})
test('senza capitoli in comune resta una stima fra capitoli diversi; appena c’è un ponte si corregge', () => {
  const x = nuova(); x.misurata('uno', '202', 100, {}); x.salva('mano', '0', 800, 7500); x.q.valuta(x.s, 'en'); assert.equal(x.voto('mano')!.punteggio, 88); assert.equal(x.voto('mano')!.approssimata, true)
  x.salva('uno', '0', 800, 5000); assert.equal(x.q.valuta(x.s, 'en'), true); assert.equal(x.voto('mano')!.punteggio, 100); assert.equal(x.voto('mano')!.approssimata, undefined)
})
test('una copia a mano a cui mancano pagine non risulta la migliore', () => { const x = nuova(); x.misurata('uno', '0', 100, {}); x.salva('mano', '0', 1600, 90000, 8000, 2); x.q.valuta(x.s, 'en'); assert.equal(x.voto('mano')!.incompleta, true); assert.equal(x.voto('uno')!.punteggio, 100) })
test('un nuovo confronto sui siti tiene la misura dei capitoli a mano; tolte le copie, la misura resta', () => {
  const x = nuova(); x.salva('mano', '1', 800, 8000); x.q.valuta(x.s, 'en'); x.db.exec("UPDATE copia SET stato = 'da salvare a mano'; DELETE FROM pagina"); x.misurata('uno', '1', 100, {}); x.q.valuta(x.s, 'en'); assert.equal(x.voto('mano')!.capitolo, '1')
})

const V = (sito: string, liberi: number, punteggio: number | null, altro: Partial<VoceFonte> = {}): VoceFonte => ({ sito, liberi, mano: false, voto: punteggio === null ? null : { punteggio, incompleta: false }, ...altro })
const ordine = (v: VoceFonte[], automatica: 'comoda' | 'qualita', fonte: string | null = null) => ordinaFonti(v, fonte, automatica).map((x) => x.sito)
test('quality of life: prima le automatiche, poi chi ha più capitoli, poi la qualità', () => {
  const v = [V('asura', 203, 100, { mano: true }), V('mangadex', 8, 90), V('atsumaru', 203, 78)]
  assert.deepEqual(ordine(v, 'comoda'), ['atsumaru', 'mangadex', 'asura']); assert.deepEqual(ordine(v, 'qualita'), ['asura', 'mangadex', 'atsumaru']); assert.deepEqual(ordine(v, 'comoda', 'asura')[0], 'asura')
  assert.equal(ordine([V('a', 200, 60), V('b', 195, 95)], 'comoda')[0], 'b'); assert.equal(ordine([V('a', 200, 60), V('b', 150, 95)], 'comoda')[0], 'a') // pochi capitoli in meno non contano
  assert.equal(ordine([V('a', 200, 60, { voto: { punteggio: 99, incompleta: true } }), V('b', 200, 50)], 'comoda')[0], 'b'); assert.deepEqual(ordine([V('a', 0, null), V('b', 3, null)], 'comoda'), ['b', 'a']); assert.equal(ordine([V('via', 200, 99, { tolta: true }), V('b', 3, null)], 'comoda')[0], 'b')
  assert.deepEqual(ordine([V('solo', 5, null, { mano: true })], 'comoda'), ['solo'])
})
test('le serie nuove usano quality of life, quelle già in libreria restano sulla qualità', () => {
  const x = nuova(), modo = () => x.db.prepare('SELECT fonte, automatica FROM serie').get(); assert.deepEqual({ ...modo() }, { fonte: null, automatica: 'comoda' })
  const C = (n: number) => Array.from({ length: n }, (_, i) => ({ ref: String(i + 1), numero: String(i + 1), indirizzo: '' })); x.l.aggiorna(x.s, [{ sito: 'uno', capitoli: C(20) }, { sito: 'due', capitoli: C(2) }]); x.misurata('uno', '1', 70, {}); x.misurata('due', '1', 95, {})
  const cap = Number(x.db.prepare("SELECT id FROM capitolo WHERE numero = '1'").get()!.id), scelta = () => x.db.prepare('SELECT sito FROM copia WHERE id = ?').get(x.l.sceglieCopia(cap, 'en')!)!.sito
  assert.equal(scelta(), 'uno'); x.l.scegliSorgente(x.s, null, 'qualita'); assert.equal(scelta(), 'due'); x.l.scegliSorgente(x.s, 'uno'); assert.deepEqual({ ...modo() }, { fonte: 'uno', automatica: 'qualita' }); x.l.scegliSorgente(x.s, null); assert.equal(scelta(), 'due')
})
test('senza ponte in archivio si misura quel solo capitolo da una sorgente automatica, una volta', async () => {
  const x = nuova(), chieste: string[] = [], png = campione('a.png'), m = misura(png)!, C = (n: string) => ({ ref: 'r' + n, numero: n, indirizzo: '' })
  const uno = { sito: 'uno', domini: [], pagine: async (ref: string) => { chieste.push(ref); return [{ url: 'https://uno.test/1' }] } } as unknown as Sorgente
  const q = creaQualita({ db: x.db, rete: reteFinta(() => png).rete, sorgenti: new Map([['uno', uno]]), ora: () => 7, inPausa: () => false, bloccata() {} })
  assert.equal(await q.accosta(x.s, 'en'), false); x.l.aggiorna(x.s, [{ sito: 'uno', capitoli: [C('0'), C('202')] }])
  const resa = Math.round(png.length * 0.4 / (m.altezza / m.larghezza)); x.misurata('uno', '202', 100, { larghezza: m.larghezza, resa: resa * 2 }); x.salva('mano', '0', m.larghezza, resa * 10 * 1.5, m.larghezza * 10); q.valuta(x.s, 'en'); assert.equal(x.voto('mano')!.approssimata, true)
  const alto = m.altezza / m.larghezza; x.db.prepare('UPDATE pagina SET altezza = ?, byte = ? WHERE ordine = 0').run(m.altezza, Math.round(resa * 1.5 * alto)); x.db.exec('DELETE FROM pagina WHERE ordine > 0')
  assert.equal(await q.accosta(x.s, 'en'), true); assert.deepEqual(chieste, ['r0']); assert.equal(x.voto('mano')!.approssimata, undefined); assert.equal(x.voto('mano')!.punteggio, 100); assert.equal(x.voto('uno')!.punteggio, 83)
  assert.equal(await q.accosta(x.s, 'en'), false); assert.equal(chieste.length, 1)
})
