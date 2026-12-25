import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { apriDb } from '../motore/db.ts'
import { applicaRipristino, creaCopie } from '../motore/copie.ts'
import { cartella } from './aiuti.ts'
import { nuova } from './mondo.ts'

const GIORNO = 86_400_000, ORA = new Date(2026, 5, 1, 12).getTime()
const titoli = (f: string) => { const d = new DatabaseSync(f); try { return d.prepare('SELECT titolo FROM serie ORDER BY id').all().map((x) => x.titolo) } finally { d.close() } }

test('una copia al giorno, le ultime 14; quelle fatte prima di un’importazione restano', async (t) => {
  let db: DatabaseSync; t.after(() => db.close()); const c = cartella(t), copie = join(c, 'copie'); db = apriDb(join(c, 'komahwa.db')); let ora = ORA
  const k = creaCopie({ db, dati: c, ora: () => ora })
  await k.oggi(); assert.ok(!existsSync(copie) || !readdirSync(copie).length, 'una libreria vuota non si copia')
  db.exec("INSERT INTO serie (titolo) VALUES ('Uno')"); mkdirSync(copie, { recursive: true }); writeFileSync(join(copie, 'prima-dell-importazione-2026-01-01T00-00-00-000Z.db'), 'x'); writeFileSync(join(copie, 'appunti.txt'), 'x')
  await Promise.all([k.oggi(), k.oggi()]); db.exec("UPDATE serie SET titolo = 'Due'"); await k.oggi()
  assert.deepEqual(titoli(join(copie, 'libreria-2026-06-01.db')), ['Uno'], 'la copia del giorno non si rifà')
  for (let i = 0; i < 16; i++) { ora += GIORNO; await k.oggi() }
  const f = readdirSync(copie).filter((x) => x.startsWith('libreria-')).sort(); assert.equal(f.length, 14); assert.equal(f[0], 'libreria-2026-06-04.db'); assert.equal(f.at(-1), 'libreria-2026-06-17.db')
  assert.equal(readdirSync(copie).length, 16, 'nessun file provvisorio, e gli altri file restano')
  const e = await k.elenco(); assert.equal(e.length, 15); assert.equal(e[0]!.nome, 'libreria-2026-06-17.db'); assert.equal(e[0]!.tipo, 'giorno'); assert.ok(e[0]!.byte > 0); assert.equal(e.find((x) => x.tipo === 'importazione')!.nome, 'prima-dell-importazione-2026-01-01T00-00-00-000Z.db')
})
test('ripristino: prima salva com’è adesso, tiene la cartella dell’archivio, rifiuta file rovinati o più recenti', async (t) => {
  let db: DatabaseSync; t.after(() => db.close()); const c = cartella(t), file = join(c, 'komahwa.db'), copie = join(c, 'copie'); db = apriDb(file)
  const k = creaCopie({ db, dati: c, ora: () => ORA })
  db.exec("INSERT INTO serie (titolo) VALUES ('Prima'); INSERT INTO impostazione VALUES ('archivio', 'D:\\vecchia'), ('app:scarica', '\"tutto\"')"); await k.oggi()
  db.exec("UPDATE serie SET titolo = 'Dopo'; UPDATE impostazione SET valore = 'D:\\nuova' WHERE chiave = 'archivio'")
  writeFileSync(join(copie, 'libreria-2026-01-01.db'), 'non è un database'); const troppo = new DatabaseSync(join(copie, 'libreria-2026-01-02.db')); troppo.exec('CREATE TABLE serie (id); PRAGMA user_version = 999'); troppo.close(); new DatabaseSync(join(copie, 'libreria-2026-01-03.db')).close()
  await assert.rejects(k.prepara('libreria-2026-01-01.db'), /rovinata/); await assert.rejects(k.prepara('libreria-2026-01-02.db'), /più recente/); await assert.rejects(k.prepara('libreria-2026-01-03.db'), /vuota|rovinata/)
  for (const n of ['../komahwa.db', 'appunti.txt', 'libreria-2026-01-09.db', '..\\komahwa.db']) await assert.rejects(k.prepara(n), /non c’è più/)
  assert.ok(!existsSync(join(c, 'ripristino.db')) && !readdirSync(c).some((x) => x.includes('.tmp')), 'un tentativo fallito non lascia nulla')
  await k.prepara('libreria-2026-06-01.db'); assert.deepEqual(titoli(file), ['Dopo'], 'fino al riavvio la libreria in uso non cambia')
  db.close(); applicaRipristino(c); db = apriDb(file)
  assert.equal(db.prepare('SELECT titolo FROM serie').get()!.titolo, 'Prima'); assert.equal(db.prepare("SELECT valore FROM impostazione WHERE chiave = 'archivio'").get()!.valore, 'D:\\nuova'); assert.ok(!existsSync(join(c, 'ripristino.db')))
  const salva = readdirSync(copie).filter((x) => x.startsWith('prima-del-ripristino-')); assert.equal(salva.length, 1); assert.deepEqual(titoli(join(copie, salva[0]!)), ['Dopo'])
})
test('ripristino interrotto a metà: alla partenza si completa', (t) => {
  const c = cartella(t); const n = apriDb(join(c, 'ripristino.db')); n.exec("INSERT INTO serie (titolo) VALUES ('Giusta')"); n.close(); writeFileSync(join(c, 'komahwa.db-wal'), 'resto'); applicaRipristino(c); assert.deepEqual(titoli(join(c, 'komahwa.db')), ['Giusta']); applicaRipristino(c)
})
test('dall’interfaccia: torna la libreria di prima e i capitoli seguono i file che ci sono davvero', async (t) => {
  let riavvii = 0; const x = await nuova(t, { riavvia: () => { riavvii++ } }), a = await x.aggiungi({ scarica: 'tutto' }), d = await x.pronta(a, 2), uno = d.capitoli.find((c: any) => c.numero === '1'), due = d.capitoli.find((c: any) => c.numero === '2')
  await x.riavvia(); const e = (await x.chiedi('GET', '/api/copie-libreria')).j; assert.equal(e.length, 1, 'copia fatta all’avvio')
  await x.chiedi('POST', '/api/capitoli/scarta', { capitoli: [uno.id], file: 'cestina' }) // dopo la copia: file nel Cestino
  x.m.capitoli.uno!.push({ ref: '4', numero: '4', indirizzo: 'https://uno.test/4' }); await x.chiedi('POST', `/api/serie/${a}/aggiorna`); await x.pronta(a, 2) // dopo la copia: un capitolo in più
  await x.aggiungi({ sorgenti: [{ sito: 'due', ref: 'x' }] })
  const prima = (await x.chiedi('GET', '/api/impostazioni')).j.avvio, r = await x.chiedi('POST', '/api/copie-libreria/ripristina', { nome: e[0].nome }); assert.equal(r.stato, 200); await new Promise((s) => setTimeout(s, 400)); assert.equal(riavvii, 1)
  await x.riavvia(); assert.notEqual((await x.chiedi('GET', '/api/impostazioni')).j.avvio, prima); const s = (await x.chiedi('GET', '/api/serie')).j; assert.equal(s.length, 1, 'la serie aggiunta dopo non c’è')
  const di = (n: string) => dopo.capitoli.find((c: any) => c.numero === n), dopo = (await x.chiedi('GET', `/api/serie/${a}`)).j
  assert.equal(di('1').scartato, false); assert.notEqual(di('1').copie[0].stato, 'archiviata', 'il file non c’è più'); assert.equal(di('2').copie[0].stato, 'archiviata'); assert.equal(di('2').id, due.id); assert.equal(di('4').copie[0].stato, 'archiviata', 'il capitolo salvato dopo si ritrova')
  assert.equal((await x.chiedi('POST', '/api/copie-libreria/ripristina', { nome: '../komahwa.db' })).stato, 400)
})
test('con l’archivio scollegato si ripristina lo stesso, senza perdere i capitoli', async (t) => {
  const x = await nuova(t, { riavvia: () => {} }), a = await x.aggiungi({ scarica: 'tutto' }); await x.pronta(a, 2); await x.riavvia(); const [k] = (await x.chiedi('GET', '/api/copie-libreria')).j
  rmSync(join(x.archivio, '.komahwa')); renameSync(x.archivio, x.archivio + '-via'); assert.equal((await x.chiedi('POST', '/api/copie-libreria/ripristina', { nome: k.nome })).stato, 200); await x.riavvia(); assert.equal((await x.chiedi('GET', '/api/serie')).j[0].archiviati, 2)
})
