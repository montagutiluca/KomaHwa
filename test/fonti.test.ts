import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, type KeyObject } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { creaFonti, firmaPacchetto, type Pacchetto } from '../motore/fonti.ts'
import { impacchetta } from '../strumenti/crea-fonti.ts'
import { cartella, reteFinta } from './aiuti.ts'

const chiavi = generateKeyPairSync('ed25519')
const codice = (v: string, ids: string[], extra = '') => `const s = (id) => ({ id, nome: id.toUpperCase(), modo: 'auto', crea: () => ({ sito: id, domini: ['a.test'], riconosci: () => null }) })
export default { versione: '${v}', contratto: 1, fonti: ${JSON.stringify(ids)}.map(s) }; ${extra}`
const file = (v: string, ids: string[], o: { contratto?: number; chiave?: KeyObject; extra?: string } = {}) => firmaPacchetto({ versione: v, contratto: o.contratto ?? 1, codice: codice(v, ids, o.extra) }, o.chiave ?? chiavi.privateKey)
const base = (versione = '2026.12.1', ids = ['flame', 'drake']): Pacchetto => ({ versione, contratto: 1, fonti: [...ids.map((id) => ({ id, nome: id, modo: 'auto' as const, crea: () => ({ sito: id, domini: [], riconosci: () => null }) as never })), { id: 'asura', nome: 'Asura', modo: 'mano' as const }] })
async function nuova(t: TestContext, b = base(), dove = cartella(t)) {
  let cambi = 0
  const f = creaFonti({ cartella: dove, base: b, chiave: chiavi.publicKey, contesto: { rete: reteFinta(() => new Uint8Array()).rete, ora: () => 0, attendi: async () => {} }, cambiate: () => { cambi++ } })
  await f.carica()
  return { f, dove, ids: () => [...f.sorgenti.keys()], cambi: () => cambi }
}

test('fonti di base: automatiche nel motore, manuali solo in elenco', async (t) => {
  const { f, ids } = await nuova(t)
  assert.deepEqual(ids(), ['flame', 'drake']); assert.deepEqual(f.elenco().map((x) => x.id), ['flame', 'drake', 'asura'])
  assert.ok(f.manuale('asura') && !f.manuale('flame') && !f.manuale('sparita')); assert.deepEqual(f.stato(), { versione: '2026.12.1', origine: 'app' })
})
test('un pacchetto aggiunge e toglie fonti senza riavvio, e si ricarica all’avvio', async (t) => {
  const x = await nuova(t), stessa = x.f.sorgenti
  assert.deepEqual(await x.f.installa(file('2026.12.2', ['flame', 'nuovosito'])), { versione: '2026.12.2', aggiunte: ['NUOVOSITO'], tolte: ['drake', 'Asura'] })
  assert.equal(x.f.sorgenti, stessa); assert.deepEqual(x.ids(), ['flame', 'nuovosito']); assert.equal(x.cambi(), 2)
  const y = await nuova(t, base(), x.dove); assert.deepEqual(y.ids(), ['flame', 'nuovosito']); assert.equal(y.f.stato().origine, 'pacchetto')
})
test('pacchetti rifiutati: le fonti di prima restano', async (t) => {
  const x = await nuova(t), buono = file('2026.12.2', ['uno']), testo = Buffer.from(buono).toString(), j = JSON.parse(testo)
  const altra = generateKeyPairSync('ed25519').privateKey, dopo = (o: object) => Buffer.from(JSON.stringify({ ...j, ...o }))
  for (const [f, atteso] of [
    [Buffer.from('ciao'), /non è un pacchetto/], [dopo({ firma: '' }), /firma/], [dopo({ codice: j.codice.replace('uno', 'due') }), /firma/], [dopo({ versione: '2027.1.1' }), /firma/], [file('2026.12.2', ['uno'], { chiave: altra }), /firma/],
    [file('2026.12.2', ['uno'], { contratto: 2 }), /versione più recente di KomaHwa/], [file('2026.12.1', ['uno']), /già installata/], [file('2026.11.30', ['uno']), /più vecchia/],
    [file('2026.12.2', ['uno', 'uno']), /non è valido/], [file('2026.12.2', ['../x']), /non è valido/], [file('2026.12.2', ['uno'], { extra: 'throw new Error("rotto")' }), /non è valido/], [file('../../x', ['uno']), /non è un pacchetto/],
  ] as const) await assert.rejects(x.f.installa(f), atteso)
  assert.deepEqual(x.ids(), ['flame', 'drake']); assert.equal(x.cambi(), 1); assert.deepEqual(readdirSync(x.dove), [])
  await x.f.installa(buono); assert.deepEqual(x.ids(), ['uno'])
})
test('le versioni si confrontano come numeri', async (t) => { const x = await nuova(t); await x.f.installa(file('2026.12.9', ['uno'])); await x.f.installa(file('2026.12.10', ['due'])); assert.deepEqual(x.ids(), ['due']) })
test('si torna alla versione precedente, poi a quella dell’app; e si può reinstallare', async (t) => {
  const x = await nuova(t); await assert.rejects(x.f.precedente(), /Nessuna versione precedente/)
  await x.f.installa(file('2026.12.2', ['uno'])); await x.f.installa(file('2026.12.3', ['due'])); assert.equal(x.f.stato().precedente, '2026.12.2')
  await x.f.precedente(); assert.deepEqual(x.ids(), ['uno']); await x.f.precedente(); assert.deepEqual(x.ids(), ['flame', 'drake'])
  const y = await nuova(t, base(), x.dove); assert.deepEqual(y.ids(), ['flame', 'drake']); await y.f.installa(file('2026.12.3', ['due'])); assert.deepEqual(y.ids(), ['due'])
})
test('pacchetto rovinato sul disco: si usa il precedente, poi quello dell’app', async (t) => {
  const x = await nuova(t); await x.f.installa(file('2026.12.2', ['uno'])); await x.f.installa(file('2026.12.3', ['due']))
  const rovina = (v: string) => { const p = join(x.dove, v + '.khfonti'); writeFileSync(p, readFileSync(p, 'utf8').replace('test', 'tesx')) }
  rovina('2026.12.3'); assert.deepEqual((await nuova(t, base(), x.dove)).ids(), ['uno']); rovina('2026.12.2'); assert.deepEqual((await nuova(t, base(), x.dove)).ids(), ['flame', 'drake'])
})
test('se l’app aggiornata porta fonti più recenti, vincono quelle', async (t) => { const x = await nuova(t); await x.f.installa(file('2026.12.2', ['uno'])); assert.deepEqual((await nuova(t, base('2027.1.1'), x.dove)).ids(), ['flame', 'drake']) })
test('il file generato con le fonti vere si installa', async (t) => {
  const x = await nuova(t, base('2000.1.1', ['vecchia']))
  const b = await impacchetta(chiavi.privateKey); await x.f.installa(b)
  assert.ok(x.ids().includes('flame') && x.ids().includes('mangadex')); assert.equal(x.f.sorgenti.get('flame')!.riconosci('https://flamecomics.xyz/series/2'), '2')
  assert.ok(b.length < 200_000, `${b.length} byte`)
})
