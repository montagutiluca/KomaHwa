import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apriDb } from '../motore/db.ts'
import { qualitaJpeg } from '../motore/immagini.ts'
import { creaLibreria } from '../motore/libreria.ts'
import { creaQualita, punteggi, riassumi } from '../motore/qualita.ts'
import { ErroreSorgente } from '../comune/errore.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import { campione, reteFinta } from './aiuti.ts'

const pag = (larghezza: number, altezza: number, byte: number, tipo: 'jpeg' | 'webp' | 'png' = 'jpeg') => ({ misura: { tipo, larghezza, altezza }, byte, jpeg: null })
const STD = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99]
const jpegA = (q: number) => { const s = q < 50 ? 5000 / q : 200 - 2 * q; return Uint8Array.from([0xff, 0xd8, 0xff, 0xdb, 0, 67, 0, ...STD.map((x) => Math.min(255, Math.max(1, Math.floor((x * s + 50) / 100)))), 0xff, 0xda]) }

test('qualità dichiarata nei JPEG', () => {
  for (const q of [30, 50, 75, 95]) assert.ok(Math.abs(qualitaJpeg(jpegA(q))! - q) <= 1, `${q}: ${qualitaJpeg(jpegA(q))}`)
  assert.ok(qualitaJpeg(campione('a.jpg'))! > 0); assert.equal(qualitaJpeg(campione('a.png')), null); assert.equal(qualitaJpeg(jpegA(75).subarray(0, 30)), null)
})
test('più larga e più dettagliata vince', () => {
  const [a, b] = punteggi([riassumi([pag(1200, 12000, 3e6)]), riassumi([pag(720, 7200, 1.2e6)])])
  assert.equal(a!.punteggio, 100); assert.ok(b!.punteggio < 60)
})
test('lo stesso capitolo diviso in 1 o in 4 pagine vale uguale', () => {
  const [a, b] = punteggi([riassumi([pag(800, 16000, 4e6)]), riassumi(Array.from({ length: 4 }, () => pag(800, 4000, 1e6)))]); assert.deepEqual(a, b); assert.equal(a!.punteggio, 100)
})
test('i formati si confrontano a parità di resa', () => {
  const [w, j, p] = punteggi([riassumi([pag(800, 8000, 1e6, 'webp')]), riassumi([pag(800, 8000, 1.35e6)]), riassumi([pag(800, 8000, 3.375e6, 'png')])]); assert.deepEqual([w!.punteggio, j!.punteggio, p!.punteggio], [100, 100, 100])
})
test('chi ha meno del 70% del capitolo è incompleta e non fa da riferimento', () => {
  const r = punteggi([riassumi([pag(800, 16000, 4e6)]), riassumi([pag(1600, 16000, 9e6)])]); assert.deepEqual(r[1], { punteggio: 100, incompleta: true }); assert.deepEqual(r[0], { punteggio: 100, incompleta: false })
})

function banco(immagini: Record<string, () => Uint8Array>, capitoli: Record<string, string[]> = {}) {
  const db = apriDb(':memory:'), l = creaLibreria({ db, ora: () => 1, manuale: () => false, accoda() {} }), bloccati: string[] = []
  const r = reteFinta((u) => immagini[new URL(u).hostname.split('.')[0]!]!())
  const sorgenti = new Map(Object.keys(immagini).map((sito) => [sito, { sito, domini: [], pagine: async (ref: string) => [0, 1].map((i) => ({ url: `https://${sito}.test/${ref}/${i}` })) } as unknown as Sorgente]))
  let s = 0
  for (const sito of Object.keys(immagini)) { const t = { sito, ref: 'x', titolo: 'A', titoliAlt: [], indirizzo: '' }; s ? l.collega(s, t) : s = l.aggiungi(t, 'avvisa'); l.aggiornaCapitoli(s, sito, (capitoli[sito] ?? ['1', '2']).map((numero) => ({ ref: numero, numero, indirizzo: '' }))) }
  return { db, l, r, s, sorgenti, bloccati, q: creaQualita({ db, rete: r.rete, sorgenti, ora: () => 5, inPausa: () => false, bloccata: (x) => { bloccati.push(x) } }) }
}
const PNG = () => campione('a.png'), JPG = () => campione('a.jpg')
test('confronto: ultimo capitolo in comune, esiti salvati, sorgente migliore usata salvo scelta a mano', async () => {
  const x = banco({ uno: PNG, due: JPG }, { uno: ['1', '2', '3'], due: ['1', '2'] }); x.l.scegliSorgente(x.s, null, 'qualita'); const e = await x.q.confronta(x.s, 'en')
  assert.deepEqual(e.map((y) => y.capitolo), ['2', '2']); assert.deepEqual(x.q.esiti(x.s), e); assert.equal(x.r.richieste.length, 4); assert.ok(x.r.richieste.every((u) => /\/2\//.test(u)))
  const cap = Number(x.db.prepare("SELECT id FROM capitolo WHERE numero = '2'").get()!.id), scelta = () => x.db.prepare('SELECT sito FROM copia WHERE id = ?').get(x.l.sceglieCopia(cap, 'en')!)!.sito
  assert.equal(scelta(), e.toSorted((a, b) => b.punteggio - a.punteggio)[0]!.sito); x.l.scegliSorgente(x.s, 'uno'); assert.equal(scelta(), 'uno'); x.l.scegliSorgente(x.s, 'due'); assert.equal(scelta(), 'due')
})
test('confronto: chi fallisce non ferma gli altri e un blocco mette in pausa il sito', async () => {
  const x = banco({ uno: PNG, rotto: () => { throw new ErroreSorgente('bloccata', 'no') }, due: JPG }); assert.deepEqual((await x.q.confronta(x.s, 'en')).map((e) => e.sito).sort(), ['due', 'uno']); assert.deepEqual(x.bloccati, ['rotto'])
})
test('confronto: servono due sorgenti utili', async () => {
  const x = banco({ uno: PNG }); await assert.rejects(x.q.confronta(x.s, 'en'), /almeno due sorgenti/)
  const y = banco({ uno: PNG, html: () => new TextEncoder().encode('<html>') }); await assert.rejects(y.q.confronta(y.s, 'en'), /html/); assert.deepEqual(y.q.esiti(y.s), [])
  const z = banco({ uno: PNG, due: JPG }, { uno: ['1'], due: ['2'] }); await assert.rejects(z.q.confronta(z.s, 'en'), /almeno due sorgenti/); assert.equal(z.r.richieste.length, 0)
})
test('due confronti insieme sulla stessa serie sono uno solo', async () => { const x = banco({ uno: PNG, due: JPG }); await Promise.all([x.q.confronta(x.s, 'en'), x.q.confronta(x.s, 'en')]); assert.equal(x.r.richieste.length, 4) })
