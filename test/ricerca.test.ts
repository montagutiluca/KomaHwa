import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as attendi } from 'node:timers/promises'
import { cercaPassi, type Passo } from '../motore/ricerca.ts'
import type { SerieTrovata } from '../comune/tipi.ts'

const S = (sito: string, titolo: string, titoliAlt: string[] = []): SerieTrovata => ({ sito, ref: titolo, titolo, titoliAlt, indirizzo: 'https://x.test/' })
type Cerca = (q: string) => Promise<SerieTrovata[] | { sito: string; messaggio: string }>
async function gira(q: string, siti: Record<string, Cerca>, o: { attesa?: number; fermo?: () => boolean } = {}) {
  const passi: Passo[] = []; await cercaPassi(q, Object.keys(siti), (k, n) => siti[k]!(n), (p) => passi.push(p), o)
  return { passi, di: (k: string) => passi.filter((p) => p.sito === k).map((p) => p.stato), titoli: passi.flatMap((p) => p.trovate ?? []).map((t) => `${t.sito}/${t.titolo}`) }
}
test('ogni sito dice com’è andata appena risponde, senza aspettare gli altri', async () => {
  const r = await gira('Kite', { lento: async () => { await attendi(40); return [] }, svelto: async () => [S('svelto', 'Kite')], rotto: async () => ({ sito: 'rotto', messaggio: 'Non risponde' }) })
  assert.deepEqual(r.passi.map((p) => [p.sito, p.stato]), [['svelto', 'trovata'], ['rotto', 'errore'], ['lento', 'vuota']]); assert.equal(r.passi[1]!.messaggio, 'Non risponde')
})
test('chi non l’ha trovata ricomincia con gli altri nomi; chi ha risposto male no', async () => {
  const chiesti: string[] = []
  const r = await gira('Kite School', { ricco: async () => [S('ricco', 'Paper Kite', ['Kite School'])], povero: async (q) => { chiesti.push(q); return q === 'Paper Kite' ? [S('povero', 'Paper Kite'), S('povero', 'Paper Kite Returns')] : [] }, altro: async (q) => q === 'Kite School' ? [S('altro', 'Kite School Days')] : [], rotto: async (q) => { chiesti.push('rotto ' + q); return { sito: 'rotto', messaggio: 'no' } } })
  assert.deepEqual(r.di('ricco'), ['trovata']); assert.deepEqual(r.di('povero'), ['vuota', 'cerco', 'trovata']); assert.deepEqual(r.di('altro'), ['trovata', 'cerco', 'trovata'], 'quello che aveva trovato resta'); assert.deepEqual(r.di('rotto'), ['errore'])
  assert.deepEqual(chiesti, ['Kite School', 'rotto Kite School', 'Paper Kite']); assert.deepEqual(r.titoli, ['ricco/Paper Kite', 'altro/Kite School Days', 'povero/Paper Kite'])
})
test('un sito lento non trattiene il secondo giro degli altri, e quando arriva lo fa anche lui', async () => {
  const quando: string[] = [], r = await gira('Q', { ricco: async () => [S('ricco', 'Vero', ['Q'])], povero: async (q) => { quando.push('povero ' + q); return q === 'Vero' ? [S('povero', 'Vero')] : [] }, lento: async (q) => { await attendi(80); quando.push('lento ' + q); return q === 'Vero' ? [S('lento', 'Vero')] : [] } }, { attesa: 15 })
  assert.deepEqual(quando, ['povero Q', 'povero Vero', 'lento Q', 'lento Vero']); assert.deepEqual(r.di('lento'), ['vuota', 'cerco', 'trovata'])
})
test('se chi cercava se n’è andato non si chiede più nulla', async () => {
  let n = 0; const r = await gira('Q', { ricco: async () => [S('ricco', 'Vero', ['Q'])], povero: async () => { n++; return [] } }, { fermo: () => n > 0 }); assert.equal(n, 1); assert.deepEqual(r.di('povero').includes('cerco'), false)
})
