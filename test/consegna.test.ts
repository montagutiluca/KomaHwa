import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { apriDb } from '../motore/db.ts'
import { creaMotore } from '../motore/index.ts'
import type { PaginaVista } from '../fonti/tipi.ts'
import { cartella, jpegFinto, reteFinta } from './aiuti.ts'

const SERIE = { sito: 'mano', ref: 'x', titolo: 'Prova', titoliAlt: ['Altra'], indirizzo: 'https://mano.test/x', copertina: 'https://cdn.mano.test/cop' }
const C = (n: string, accesso: 'libero' | 'pagamento' = 'libero') => ({ ref: 'x/' + n, numero: n, indirizzo: 'https://mano.test/x/' + n, accesso })
const CAP = (n: string, pagine = 3): PaginaVista => ({ tipo: 'capitolo', serie: SERIE, capitolo: C(n), pagine: Array.from({ length: pagine }, (_, i) => ({ url: `https://cdn.mano.test/${n}/${i}`, larghezza: 800, altezza: 1200 })) })
async function nuova(t: TestContext) {
  let k: Awaited<ReturnType<typeof creaMotore>> | undefined; t.after(() => k?.chiudi()) // prima della cartella, che va tolta per ultima
  const c = cartella(t), dati = join(c, 'dati'), archivio = join(c, 'Archivio'), m = { ora: Date.now() }
  k = await creaMotore({ ambiente: { dati, archivio, porta: 4778, host: '127.0.0.1', password: false }, rete: reteFinta(() => { throw new Error('nessuna richiesta') }).rete, ora: () => m.ora, base: { versione: '2026.1.1', contratto: 1, fonti: [{ id: 'mano', nome: 'Mano', modo: 'mano', cattura: () => ({ inizio: 'https://mano.test/', domini: ['mano.test', '*.mano.test'], leggi: (h) => JSON.parse(h) as PaginaVista }) }, { id: 'altro', nome: 'Altro', modo: 'mano', cattura: () => ({ inizio: 'https://altro.test/', domini: ['altro.test'], leggi: (h) => JSON.parse(h) as PaginaVista }) }] } })
  const chiedi = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object | Buffer) => { const x = await k!.app.inject({ method, url, headers: { host: '127.0.0.1:4778', ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }) }, ...(payload && { payload }) }); return { stato: x.statusCode, j: x.json() } }
  const vista = (p: PaginaVista) => ({ sito: 'mano', indirizzo: 'https://mano.test/x', html: JSON.stringify(p) }), apri = (p: PaginaVista) => chiedi('POST', '/api/consegna', vista(p)), img = (i: number) => Buffer.from(jpegFinto(800, 1200, i))
  return { m, dati, archivio, chiedi, vista, apri, img, manda: async (id: string, n: number) => { for (let i = 0; i < n; i++) assert.equal((await chiedi('PUT', `/api/consegna/${id}/${i}`, img(i))).stato, 200) } }
}

test('un capitolo consegnato per intero entra in libreria e nell’archivio, pronto da leggere', async (t) => {
  const x = await nuova(t), a = await x.apri(CAP('7')); assert.equal(a.stato, 200); assert.deepEqual(a.j.pagine, ['0', '1', '2'].map((i) => 'https://cdn.mano.test/7/' + i)); assert.deepEqual((await x.chiedi('GET', '/api/serie')).j, [])
  await x.manda(a.j.id, 3); const f = await x.chiedi('POST', `/api/consegna/${a.j.id}/fine`); assert.equal(f.stato, 200)
  const d = (await x.chiedi('GET', `/api/serie/${f.j.serie}`)).j; assert.equal(d.titolo, 'Prova'); assert.equal(d.scarica, 'avvisa'); assert.equal(d.capitoli.length, 1); assert.equal(d.capitoli[0].copie[0].stato, 'archiviata')
  assert.equal((await x.chiedi('GET', `/api/copie/${f.j.copia}/pagine`)).j.length, 3); assert.ok(existsSync(join(x.archivio, 'Prova', '0007 [mano]', 'capitolo.json'))); assert.deepEqual(readdirSync(join(x.dati, 'consegne')), [])
  assert.equal(f.j.copertina, SERIE.copertina); assert.equal((await x.chiedi('PUT', `/api/consegna/copertina/${f.j.serie}`, x.img(9))).stato, 200)
})
test('con pagine mancanti non si archivia nulla; mandate quelle, si conclude', async (t) => {
  const x = await nuova(t), { id } = (await x.apri(CAP('7'))).j; await x.manda(id, 2); const f = await x.chiedi('POST', `/api/consegna/${id}/fine`); assert.equal(f.stato, 422); assert.deepEqual(f.j.mancano, [2]); assert.deepEqual((await x.chiedi('GET', '/api/serie')).j, [])
  await x.chiedi('PUT', `/api/consegna/${id}/2`, x.img(2)); assert.equal((await x.chiedi('POST', `/api/consegna/${id}/fine`)).stato, 200)
})
test('ogni pagina passa i controlli della coda: immagine intera e misure dichiarate', async (t) => {
  const x = await nuova(t), { id } = (await x.apri(CAP('7'))).j
  for (const b of [Buffer.from('<html>'), Buffer.from(jpegFinto(800, 900)), x.img(0).subarray(0, 15)]) assert.equal((await x.chiedi('PUT', `/api/consegna/${id}/0`, b)).stato, 400)
  assert.equal((await x.chiedi('PUT', `/api/consegna/${id}/3`, x.img(0))).stato, 400); assert.deepEqual((await x.chiedi('POST', `/api/consegna/${id}/fine`)).j.mancano, [0, 1, 2])
})
test('ripetere la consegna non crea doppioni', async (t) => {
  const x = await nuova(t), a = (await x.apri(CAP('7'))).j, b = (await x.apri(CAP('7'))).j; await x.manda(a.id, 3); await x.manda(b.id, 3)
  const f = (await x.chiedi('POST', `/api/consegna/${a.id}/fine`)).j, g = (await x.chiedi('POST', `/api/consegna/${b.id}/fine`)).j; assert.equal(f.copia, g.copia); assert.equal(readdirSync(join(x.archivio, 'Prova')).filter((n) => n.startsWith('0007')).length, 1)
  assert.equal((await x.chiedi('POST', '/api/consegna/guarda', x.vista(CAP('7')))).j.salvato, f.capitolo); const h = await x.apri(CAP('7')); assert.equal(h.stato, 400); assert.match(h.j.errore, /già nell’archivio/)
})
test('troppe pagine, domini estranei e siti sconosciuti rifiutati; una consegna ferma da un’ora sparisce', async (t) => {
  const x = await nuova(t); assert.equal((await x.apri(CAP('7', 501))).stato, 400)
  const m = CAP('7'); assert.ok(m.tipo === 'capitolo'); m.pagine[1] = { url: 'https://altrove.test/1' }; assert.equal((await x.apri(m)).stato, 400)
  assert.equal((await x.chiedi('POST', '/api/consegna', { ...x.vista(CAP('7')), sito: 'boh' })).stato, 400); assert.equal((await x.apri({ tipo: 'altro', motivo: 'A pagamento.' })).j.errore, 'A pagamento.')
  const { id } = (await x.apri(CAP('7'))).j; x.m.ora += 3601_000; assert.equal((await x.chiedi('PUT', `/api/consegna/${id}/0`, x.img(0))).stato, 400); assert.deepEqual(readdirSync(join(x.dati, 'consegne')), [])
})
test('la barra sa cosa c’è nella pagina; aprire la serie seguita aggiorna l’elenco dei capitoli', async (t) => {
  const x = await nuova(t), serie = (...c: ReturnType<typeof C>[]) => x.vista({ tipo: 'serie', serie: SERIE, capitoli: c }), guarda = async (b: object) => (await x.chiedi('POST', '/api/consegna/guarda', b)).j
  assert.deepEqual(await guarda(serie(C('1'))), { tipo: 'serie', titolo: 'Prova', capitoli: 1 }); assert.deepEqual((await x.chiedi('GET', '/api/serie')).j, [])
  const s = (await x.chiedi('POST', '/api/consegna/serie', serie(C('1')))).j.serie; assert.deepEqual(await guarda(serie(C('1'), C('2'), C('3', 'pagamento'))), { tipo: 'serie', titolo: 'Prova', capitoli: 3, serie: s, nuovi: 1, copertina: SERIE.copertina })
  assert.deepEqual((await x.chiedi('GET', '/api/novita')).j.righe.map((r: any) => [r.numero, r.stato]), [['2', 'da salvare a mano']]); assert.deepEqual(await guarda(x.vista(CAP('2'))), { tipo: 'capitolo', titolo: 'Prova', numero: '2', pagine: 3, serie: s })
  assert.equal((await guarda(x.vista({ tipo: 'altro' }))).tipo, 'altro')
})
test('un capitolo salvato da una serie già seguita altrove si collega; il primo elenco non riempie le Novità', async (t) => {
  const x = await nuova(t), a = (await x.apri(CAP('7'))).j; await x.manda(a.id, 3); await x.chiedi('POST', `/api/consegna/${a.id}/fine`)
  assert.equal((await x.chiedi('POST', '/api/consegna/guarda', x.vista({ tipo: 'serie', serie: SERIE, capitoli: [C('6'), C('7'), C('8')] }))).j.nuovi, 0); assert.deepEqual((await x.chiedi('GET', '/api/novita')).j.righe, [])
  const altra = { ...SERIE, sito: 'altro', ref: 'y', titolo: 'ALTRA!', titoliAlt: [] }; const v = await x.chiedi('POST', '/api/consegna/guarda', { ...x.vista({ tipo: 'serie', serie: altra, capitoli: [] }), sito: 'altro' }); assert.deepEqual(v.j.simile, { id: 1, titolo: 'Prova' })
})
test('l’elenco delle fonti dice dove si apre un sito a mano', async (t) => {
  const x = await nuova(t), f = (await x.chiedi('GET', '/api/fonti')).j.fonti[0]; assert.deepEqual(f, { id: 'mano', nome: 'Mano', modo: 'mano', inizio: 'https://mano.test/', domini: ['mano.test', '*.mano.test'] })
})
test('un sito che mostra l’elenco a pezzi: i capitoli vecchi non sono Novità, i nuovi e quelli diventati gratuiti sì', async (t) => {
  const x = await nuova(t), serie = (...c: ReturnType<typeof C>[]) => x.vista({ tipo: 'serie', serie: SERIE, capitoli: c }), nuovi = async (b: object) => (await x.chiedi('POST', '/api/consegna/guarda', b)).j.nuovi
  await x.chiedi('POST', '/api/consegna/serie', serie(C('20', 'pagamento'), C('19'), C('18')))
  assert.equal(await nuovi(serie(C('20', 'pagamento'), C('19'), C('18'), C('17'), C('16'))), 0); assert.equal(await nuovi(serie(C('21'), C('20'), C('19'))), 2)
  assert.deepEqual((await x.chiedi('GET', '/api/novita')).j.righe.map((r: any) => r.numero).sort(), ['20', '21']); assert.equal((await x.chiedi('GET', '/api/serie/1')).j.capitoli.length, 6)
})
test('un’altra serie dello stesso sito con lo stesso titolo resta a parte', async (t) => {
  const x = await nuova(t), S = (ref: string): PaginaVista => ({ tipo: 'serie', serie: { ...SERIE, ref }, capitoli: [C('1')] })
  const a = (await x.chiedi('POST', '/api/consegna/serie', x.vista(S('x')))).j; assert.equal((await x.chiedi('POST', '/api/consegna/guarda', x.vista(S('y')))).j.simile, undefined)
  const b = await x.chiedi('POST', '/api/consegna/serie', x.vista(S('y'))); assert.equal(b.stato, 200); assert.notEqual(b.j.serie, a.serie)
})
test('con troppi salvataggi lasciati a metà esce il più fermo, non quello in corso', async (t) => {
  const x = await nuova(t), id: string[] = []; for (let n = 1; n <= 10; n++) { id.push((await x.apri(CAP(String(n)))).j.id); x.m.ora += 1000 }
  await x.manda(id[0]!, 1); await x.apri(CAP('11'))
  assert.equal((await x.chiedi('POST', `/api/consegna/${id[0]}/fine`)).stato, 422); assert.notEqual((await x.chiedi('POST', `/api/consegna/${id[1]}/fine`)).stato, 422); assert.equal((await x.chiedi('POST', `/api/consegna/${id[9]}/fine`)).stato, 422)
})
test('un capitolo salvato a mano esce dai download delle altre sorgenti', async (t) => {
  const x = await nuova(t), salva = async (n: string) => { const { id } = (await x.apri(CAP(n))).j; await x.manda(id, 3); return (await x.chiedi('POST', `/api/consegna/${id}/fine`)).j }
  const { serie } = await salva('7'), db = apriDb(join(x.dati, 'komahwa.db'))
  db.exec(`INSERT INTO capitolo (id, serie, numero, ordine) VALUES (80, ${serie}, '8', 8); INSERT INTO copia (id, capitolo, sito, stato) VALUES (800, 80, 'flame', 'in coda'); INSERT INTO coda (copia, prossimo, aggiuntaIl) VALUES (800, 9e15, 1)`)
  await salva('8'); assert.equal(db.prepare('SELECT stato FROM copia WHERE id = 800').get()!.stato, 'disponibile'); assert.equal(db.prepare('SELECT count(*) n FROM coda').get()!.n, 0); db.close()
})
test('un capitolo salvato a mano viene misurato subito, anche se è l’unico', async (t) => {
  const x = await nuova(t), { id } = (await x.apri(CAP('7'))).j; await x.manda(id, 3); const { serie } = (await x.chiedi('POST', `/api/consegna/${id}/fine`)).j, d = (await x.chiedi('GET', `/api/serie/${serie}`)).j
  assert.equal(d.automatica, 'comoda'); assert.deepEqual(d.qualita.map((q: any) => [q.sito, q.capitolo, q.punteggio, q.larghezza]), [['mano', '7', 100, 800]])
  assert.equal((await x.chiedi('PUT', `/api/serie/${serie}/sorgente`, { sito: null, automatica: 'qualita' })).stato, 200); assert.equal((await x.chiedi('GET', `/api/serie/${serie}`)).j.automatica, 'qualita'); assert.equal((await x.chiedi('PUT', `/api/serie/${serie}/sorgente`, { sito: null, automatica: 'boh' })).stato, 400)
})
test('il numero di un capitolo già noto vale più di quello letto nella pagina', async (t) => {
  const x = await nuova(t), s = (await x.chiedi('POST', '/api/consegna/serie', x.vista({ tipo: 'serie', serie: SERIE, capitoli: [{ ...C('12'), ref: 'r' }] }))).j.serie, p = CAP('1'); assert.ok(p.tipo === 'capitolo'); p.capitolo.ref = 'r'
  const g = (await x.chiedi('POST', '/api/consegna/guarda', x.vista(p))).j; assert.equal(g.serie, s); assert.equal(g.numero, '12')
})
test('la copertina di un sito a mano arriva anche se la serie ne usa un’altra, senza cambiarla', async (t) => {
  const x = await nuova(t), pagina = (sito: string, dominio: string) => ({ sito, indirizzo: `https://${dominio}/x`, html: JSON.stringify({ tipo: 'serie', serie: { ...SERIE, sito, indirizzo: `https://${dominio}/x`, copertina: `https://${dominio}/cop` }, capitoli: [] }) })
  const s = (await x.chiedi('POST', '/api/consegna/serie', pagina('altro', 'altro.test'))).j, u = `/api/consegna/copertina/${s.serie}`; assert.equal(s.copertina, 'https://altro.test/cop'); await x.chiedi('PUT', u, x.img(1))
  const due = (await x.chiedi('POST', '/api/consegna/serie', pagina('mano', 'mano.test'))).j; assert.equal(due.serie, s.serie); assert.equal(due.copertina, 'https://mano.test/cop'); await x.chiedi('PUT', u, Buffer.from(jpegFinto(900, 1300, 2)))
  const d = (await x.chiedi('GET', `/api/serie/${s.serie}/copertine`)).j; assert.deepEqual(d.fonti.map((f: any) => [f.sito, f.inUso, f.misure?.larghezza]), [['altro', true, 800], ['mano', false, 900]])
  assert.equal((await x.chiedi('POST', '/api/consegna/serie', pagina('mano', 'mano.test'))).j.copertina, undefined)
  assert.equal((await x.chiedi('PUT', `/api/serie/${s.serie}/copertina`, { sito: 'mano' })).stato, 200)
})
