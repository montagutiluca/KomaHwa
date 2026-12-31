import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { apriDb } from '../motore/db.ts'
import { nuova } from './mondo.ts'

test('all’avvio un sito deprecato esce dalle serie e la pausa di un sito a mano si toglie', async (t) => {
  const x = await nuova(t), id = await x.aggiungi(), db = apriDb(join(x.c, 'dati', 'komahwa.db')); t.after(() => { if (db.isOpen) db.close() })
  db.prepare("INSERT INTO collegamento (serie, sito, ref, indirizzo, ordine) VALUES (?, 'tapas', 'x', 'https://tapas.io/series/x', 5)").run(id)
  db.exec("INSERT INTO impostazione VALUES ('pausa:mano', 'verifica'), ('pausa:uno', 'verifica')"); db.close()
  await x.riavvia()
  assert.deepEqual((await x.chiedi('GET', `/api/serie/${id}`)).j.collegamenti.map((l: { sito: string }) => l.sito), ['uno'])
  assert.deepEqual((await x.chiedi('GET', '/api/coda')).j.pause.map((p: { sito: string }) => p.sito), ['uno'], 'chi scarica da solo resta in pausa finché non la togli tu')
})
