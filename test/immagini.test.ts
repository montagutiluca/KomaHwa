import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { misura } from '../motore/immagini.ts'

const campione = (n: string) => new Uint8Array(readFileSync(new URL(`./campioni/${n}`, import.meta.url)))
const CASI = { 'a.jpg': 'jpeg', 'progressivo.jpg': 'jpeg', 'exif.jpg': 'jpeg', 'a.png': 'png', 'a.gif': 'gif', 'perdita.webp': 'webp', 'senza.webp': 'webp', 'esteso.webp': 'webp', 'a.avif': 'avif' }

for (const [n, tipo] of Object.entries(CASI)) {
  test(`misura legge ${n}`, () => assert.deepEqual(misura(campione(n)), { tipo, larghezza: 37, altezza: 53 }))
  test(`misura rifiuta ${n} troncato in qualsiasi punto`, () => {
    const b = campione(n)
    for (let l = 0; l < b.length; l++) assert.equal(misura(b.subarray(0, l)), null, `${l} byte su ${b.length}`)
  })
}
test('una pagina HTML non è un’immagine', () => assert.equal(misura(new TextEncoder().encode('<!doctype html><title>Errore</title>')), null))
