import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creaAsura } from '../fonti/asura.ts'
import { campione } from './aiuti.ts'

const leggi = (n: string) => new TextDecoder().decode(campione(n)), SERIE = 'https://asurascans.com/comics/the-cartographer-s-second-map-1c8e16ae', a = creaAsura(() => Date.parse('2026-12-24T19:00:00Z'))
test('Asura: la pagina della serie dà titoli, copertina e capitoli; quelli in anticipo sono a pagamento', () => {
  const p = a.leggi(leggi('asura-serie.html'), SERIE); assert.ok(p.tipo === 'serie')
  assert.equal(p.serie.ref, 'the-cartographer-s-second-map'); assert.equal(p.serie.titolo, 'The Cartographer’s Second Map'); assert.ok(p.serie.titoliAlt.includes('제도사의 두 번째 지도')); assert.match(p.serie.copertina!, /^https:\/\/cdn\.asurascans\.com\/asura-images\/covers\//)
  assert.deepEqual(p.capitoli.map((c) => [c.numero, c.accesso]), [['21', 'pagamento'], ['20', 'libero'], ['19', 'libero'], ['18', 'libero']])
  assert.equal(p.capitoli[1]!.ref, 'the-cartographer-s-second-map/20'); assert.equal(p.capitoli[1]!.indirizzo, SERIE + '/chapter/20'); assert.equal(p.capitoli[1]!.uscitoIl, Date.parse('2026-12-17T22:31:49.274Z'))
})
test('Asura: passato l’anticipo il capitolo è libero', () => {
  const p = creaAsura(() => Date.parse('2026-12-26T00:00:00Z')).leggi(leggi('asura-serie.html').replace('is_premium&quot;:[0,true]', 'is_premium&quot;:[0,false]'), SERIE); assert.ok(p.tipo === 'serie'); assert.equal(p.capitoli[0]!.accesso, 'libero')
})
test('Asura: il capitolo dà le pagine con le misure, senza copertine', () => {
  const p = a.leggi(leggi('asura-capitolo.html'), SERIE + '/chapter/17#resume'); assert.ok(p.tipo === 'capitolo')
  assert.equal(p.serie.ref, 'the-cartographer-s-second-map'); assert.equal(p.serie.indirizzo, SERIE); assert.equal(p.capitolo.numero, '17'); assert.equal(p.capitolo.indirizzo, SERIE + '/chapter/17')
  assert.equal(p.pagine.length, 3); assert.deepEqual([p.pagine[1]!.larghezza, p.pagine[1]!.altezza], [900, 14962]); assert.ok(p.pagine.every((x) => x.url.startsWith('https://cdn.asurascans.com/asura-images/chapters/')))
})
test('Asura: verifica, altre pagine e capitoli bloccati non si salvano', () => {
  assert.deepEqual(a.leggi('<html><title>Just a moment...</title></html>', SERIE), { tipo: 'altro' }); assert.deepEqual(a.leggi(leggi('asura-serie.html'), 'https://asurascans.com/comics'), { tipo: 'altro' }); assert.deepEqual(a.leggi(leggi('asura-serie.html'), 'https://cattivo.test/comics/x'), { tipo: 'altro' })
  const b = a.leggi(leggi('asura-capitolo.html').replace('isLocked&quot;:[0,false]', 'isLocked&quot;:[0,true]'), SERIE + '/chapter/17'); assert.equal(b.tipo, 'altro'); assert.match((b as { motivo: string }).motivo, /a pagamento/)
})
test('Asura: se il nome in fondo all’indirizzo cambia, la serie è la stessa', () => {
  const p = a.leggi(leggi('asura-serie.html'), SERIE.replace('1c8e16ae', 'aabbccdd')); assert.ok(p.tipo === 'serie'); assert.equal(p.serie.ref, 'the-cartographer-s-second-map')
})
test('Asura: i capitoli vecchi hanno le immagini unite in un’altra cartella; il capitolo 0 è un capitolo', () => {
  const casa = 'https://asurascans.com/comics/the-lighthouse-of-a-thousand-floors-1c8e16ae', h = leggi('asura-capitolo-unito.html'), p = a.leggi(h, casa + '/chapter/0#resume'); assert.ok(p.tipo === 'capitolo')
  assert.equal(p.capitolo.numero, '0'); assert.equal(p.capitolo.ref, 'the-lighthouse-of-a-thousand-floors/0'); assert.deepEqual(p.pagine.map((x) => x.altezza), [5487, 8130, 7479]); assert.match(p.pagine[0]!.url, /chapters-merged\/.*\/001\.webp/)
  for (const altra of ['covers/', 'chapters/../covers/', 'altro/']) assert.equal(a.leggi(h.replace('chapters-merged/', altra), casa + '/chapter/0').tipo, 'altro')
})
