import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nuova } from './mondo.ts'

test('più serie insieme: quanti capitoli mancano, e partono solo quelli chiesti', async (t) => {
  const x = await nuova(t), a = await x.aggiungi(), b = await x.aggiungi({ sorgenti: [{ sito: 'due', ref: 'x' }] })
  const [primo] = (await x.chiedi('GET', `/api/serie/${a}`)).j.capitoli.filter((c: any) => c.numero === '1'); await x.chiedi('POST', '/api/capitoli/letti', { capitoli: [primo.id], letto: true })
  await x.chiedi('PUT', '/api/coda', { sospesa: true })
  // "uno" ha due capitoli liberi e uno a pagamento, "due" uno in inglese e lo stesso in italiano, non seguito
  assert.deepEqual((await x.chiedi('POST', '/api/serie/mancanti', { serie: [a, b] })).j, { tutti: 3, daLeggere: 2, serie: 2 })
  assert.deepEqual((await x.chiedi('POST', '/api/serie/scarica', { serie: [a, b], quali: 'daLeggere' })).j, { aggiunti: 2 })
  assert.deepEqual((await x.chiedi('POST', '/api/serie/mancanti', { serie: [a, b] })).j, { tutti: 1, daLeggere: 0, serie: 1 }, 'quelli in coda non mancano più')
  assert.deepEqual((await x.chiedi('POST', '/api/serie/scarica', { serie: [a, b], quali: 'tutti' })).j, { aggiunti: 1 })
  assert.deepEqual((await x.chiedi('GET', '/api/coda')).j.righe.length, 3)
  await x.chiedi('PUT', '/api/coda', { sospesa: false }); await x.pronta(a, 2); await x.pronta(b, 1)
  assert.equal((await x.chiedi('POST', '/api/serie/scarica', { serie: [a], quali: 'altro' })).stato, 400)
})
test('la modalità di download è nell’elenco, per poterla rimettere com’era', async (t) => {
  const x = await nuova(t), a = await x.aggiungi(); await x.chiedi('PATCH', `/api/serie/${a}`, { scarica: 'tutto' }); assert.equal((await x.chiedi('GET', '/api/serie')).j[0].scarica, 'tutto')
})
test('migliaia di capitoli in coda in un colpo solo', async (t) => {
  const x = await nuova(t); x.m.capitoli.uno = Array.from({ length: 4000 }, (_, i) => ({ ref: String(i), numero: String(i + 1), indirizzo: 'https://uno.test/' + i })); const a = await x.aggiungi()
  await x.chiedi('PUT', '/api/coda', { sospesa: true }); const da = Date.now()
  assert.equal((await x.chiedi('POST', '/api/serie/scarica', { serie: [a], quali: 'tutti' })).j.aggiunti, 4000); assert.ok(Date.now() - da < 4000, `${Date.now() - da} ms`)
})
test('l’elenco porta gli indirizzi della serie su ogni sorgente', async (t) => {
  const x = await nuova(t); await x.aggiungi({ sorgenti: [{ sito: 'uno', ref: 'x' }, { sito: 'due', ref: 'x' }] })
  assert.deepEqual((await x.chiedi('GET', '/api/serie')).j[0].indirizzi, { uno: 'https://uno.test/x', due: 'https://due.test/x' })
})
