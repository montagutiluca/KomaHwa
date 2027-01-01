import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apriDb } from '../motore/db.ts'
import { leggiAmbiente } from '../motore/ambiente.ts'

test('un database nuovo ha tutte le tabelle', () => {
  const db = apriDb(':memory:')
  const t = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name)
  assert.deepEqual(t, ['capitolo', 'coda', 'collegamento', 'comprimi', 'copia', 'immagine_nascosta', 'impostazione', 'pagina', 'posizione', 'qualita', 'serie', 'taglio'])
})

test('riaprire lo stesso file conserva i dati', () => {
  const c = mkdtempSync(join(tmpdir(), 'kh-')), f = join(c, 'x', 'komahwa.db')
  try {
    const a = apriDb(f); a.exec("INSERT INTO serie (titolo) VALUES ('Prova')"); a.close()
    const b = apriDb(f); assert.equal(b.prepare('SELECT titolo FROM serie').get()?.titolo, 'Prova'); b.close()
  } finally { rmSync(c, { recursive: true, force: true }) }
})

test('un database di una versione più recente viene rifiutato', () => {
  const c = mkdtempSync(join(tmpdir(), 'kh-')), f = join(c, 'k.db')
  try {
    const a = apriDb(f); a.exec('PRAGMA user_version = 999'); a.close()
    assert.throws(() => apriDb(f), /versione più recente/)
  } finally { rmSync(c, { recursive: true, force: true }) }
})

test('capitoli e copie sono unici e si eliminano con la serie', () => {
  const db = apriDb(':memory:')
  db.exec("INSERT INTO serie (id, titolo) VALUES (1, 'S'); INSERT INTO capitolo (id, serie, numero, ordine) VALUES (1, 1, '139', 139)")
  assert.throws(() => db.exec("INSERT INTO capitolo (serie, numero, ordine) VALUES (1, '139', 139)"), /UNIQUE/)
  db.exec("INSERT INTO copia (id, capitolo, sito) VALUES (1, 1, 'flame'); INSERT INTO pagina (copia, ordine, file, larghezza, altezza, impronta) VALUES (1, 1, '001.jpg', 1, 1, 'x')")
  assert.throws(() => db.exec("INSERT INTO copia (capitolo, sito) VALUES (1, 'flame')"), /UNIQUE/)
  db.exec("INSERT INTO copia (capitolo, sito, gruppo) VALUES (1, 'flame', 'altro')")
  db.exec('DELETE FROM serie')
  for (const t of ['capitolo', 'copia', 'pagina']) assert.equal(db.prepare(`SELECT count(*) n FROM ${t}`).get()?.n, 0, t)
})

test('ambiente: valori predefiniti e password obbligatoria fuori da questo computer', () => {
  assert.equal(leggiAmbiente({}).porta, 4778)
  assert.equal(leggiAmbiente({}).host, '127.0.0.1')
  assert.equal(leggiAmbiente({}).password, false)
  assert.equal(leggiAmbiente({ KH_HOST: '0.0.0.0' }).password, true)
  assert.throws(() => leggiAmbiente({ KH_PORTA: 'abc' }), /KH_PORTA/)
})

test('le serie con due voci dello stesso sito tengono la prima', () => {
  const c = mkdtempSync(join(tmpdir(), 'kh-')), f = join(c, 'k.db')
  try {
    const a = apriDb(f); a.exec("DROP INDEX copia_capitolo; DROP TABLE comprimi; ALTER TABLE pagina DROP COLUMN resa; ALTER TABLE pagina DROP COLUMN lasciata; DROP TRIGGER pin_stato; DROP TRIGGER pin_letta; ALTER TABLE serie DROP COLUMN fissataIl; DROP INDEX IF EXISTS collegamento_sito; ALTER TABLE serie DROP COLUMN automatica; ALTER TABLE serie DROP COLUMN lettoFino; ALTER TABLE serie DROP COLUMN lettoFinoIl; ALTER TABLE capitolo DROP COLUMN scartatoIl; ALTER TABLE collegamento DROP COLUMN nomi; ALTER TABLE collegamento DROP COLUMN titolo; ALTER TABLE collegamento DROP COLUMN info; ALTER TABLE collegamento DROP COLUMN infoIl; ALTER TABLE collegamento DROP COLUMN copertina; ALTER TABLE copia DROP COLUMN ritagliata; PRAGMA user_version = 2; INSERT INTO serie (id, titolo) VALUES (1, 'A'), (2, 'B'); INSERT INTO collegamento (serie, sito, ref, ordine) VALUES (1, 'x', 'volumi', 1), (1, 'x', 'giusta', 0), (1, 'y', 'a', 2), (2, 'x', 'b', 0)"); a.close()
    const b = apriDb(f); assert.deepEqual(b.prepare('SELECT ref FROM collegamento ORDER BY ref').all().map((r) => r.ref), ['a', 'b', 'giusta']); assert.deepEqual(b.prepare('SELECT automatica FROM serie').all().map((r) => r.automatica), ['qualita', 'qualita'])
    assert.throws(() => b.exec("INSERT INTO collegamento (serie, sito, ref) VALUES (1, 'x', 'z')"), /UNIQUE/); b.close()
  } finally { rmSync(c, { recursive: true, force: true }) }
})
test('le copie di un capitolo in un certo stato si trovano dal capitolo, non scorrendo tutte quelle in quello stato', () => {
  const db = apriDb(':memory:'), piano = (q: string) => db.prepare('EXPLAIN QUERY PLAN ' + q).all().map((p) => String(p.detail)).join()
  for (const q of ["SELECT id FROM copia WHERE capitolo = 1 AND stato = 'archiviata'", "SELECT id, EXISTS (SELECT 1 FROM copia x WHERE x.capitolo = c.id AND x.stato = 'archiviata') FROM capitolo c", "SELECT id FROM copia WHERE capitolo = 1 AND lingua = 'en' AND stato = 'errore' AND accesso = 'libero'"]) assert.match(piano(q), /copia_capitolo/)
  db.close()
})
