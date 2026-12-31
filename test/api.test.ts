import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as attendi } from 'node:timers/promises'
import { creaMotore } from '../motore/index.ts'
import { creaArchivio } from '../motore/archivio.ts'
import { apriDb } from '../motore/db.ts'
import { campione, cartella, jpegFinto, reteFinta } from './aiuti.ts'
import { cap, JPG, nuova, PNG } from './mondo.ts'

test('Host non ammesso e richieste da un’altra origine rifiutati', async (t) => {
  const x = await nuova(t); assert.equal((await x.chiedi('GET', '/api/serie', undefined, { host: 'cattivo.test' })).stato, 403); assert.equal((await x.chiedi('GET', '/api/serie', undefined, { host: 'localhost:4778' })).stato, 200)
  assert.equal((await x.chiedi('POST', '/api/riconosci', { indirizzo: 'https://uno.test/x' }, { origin: 'https://cattivo.test' })).stato, 403); assert.equal((await x.chiedi('POST', '/api/riconosci', { indirizzo: 'https://uno.test/x' }, { origin: 'http://127.0.0.1:4778' })).stato, 200)
  assert.equal((await x.chiedi('GET', '/api/serie', undefined, { 'sec-fetch-site': 'cross-site' })).stato, 403)
})
test('ricerca: un sito giù non ferma l’altro; riconosce gli indirizzi; segnala le serie già presenti', async (t) => {
  const x = await nuova(t); x.m.giu.add('due'); const r = (await x.cerca('prova'))
  assert.deepEqual(r.trovate.map((s: any) => s.sito), ['uno']); assert.deepEqual(r.errori, [{ sito: 'due', messaggio: 'due.test non accetta richieste (403)' }]); x.m.giu.clear()
  await x.chiedi('POST', '/api/fonti/due/riprendi'); const id = await x.aggiungi(), dopo = (await x.cerca('prova')).trovate; assert.equal(dopo[0].serie, id); assert.deepEqual(dopo[1].simile, { id, titolo: 'Prova' })
  assert.equal((await x.chiedi('POST', '/api/riconosci', { indirizzo: 'https://due.test/x' })).j.sito, 'due'); const no = await x.chiedi('POST', '/api/riconosci', { indirizzo: 'https://boh.test/x' }); assert.equal(no.stato, 400); assert.match(no.j.errore, /nessuna sorgente/)
})
test('anteprima: capitoli per lingua e accesso prima di aggiungere, senza salvare nulla', async (t) => {
  const x = await nuova(t); assert.deepEqual((await x.chiedi('POST', '/api/anteprima', { sorgenti: [{ sito: 'uno', ref: 'x' }] })).j.lingue, { en: { totale: 3, liberi: 2, aPagamento: 1, registrazione: 0 } })
  assert.deepEqual(Object.keys((await x.chiedi('POST', '/api/anteprima', { sorgenti: [{ sito: 'due', ref: 'x' }] })).j.lingue).sort(), ['en', 'it']); assert.deepEqual((await x.chiedi('GET', '/api/serie')).j, [])
})
test('dal download alla lettura: pagine servite per identificativo, con il tipo letto dal contenuto', async (t) => {
  const x = await nuova(t), id = await x.aggiungi({ scarica: 'tutto' }), d = await x.pronta(id, 2); assert.equal(d.capitoli.length, 3); assert.equal(d.capitoli[0].numero, '3'); assert.equal(d.capitoli[0].copie[0].accesso, 'pagamento')
  const copia = d.capitoli.at(-1).copie[0].id, p = (await x.chiedi('GET', `/api/copie/${copia}/pagine`)).j; assert.deepEqual(p.map((y: any) => [y.larghezza, y.altezza]), [[37, 53], [37, 53]])
  const f = await x.chiedi('GET', `/api/pagine/${p[0].id}/file`); assert.equal(f.x.headers['content-type'], 'image/jpeg'); assert.equal(f.x.headers['x-content-type-options'], 'nosniff'); assert.deepEqual(new Uint8Array(f.x.rawPayload), JPG)
  assert.equal((await x.chiedi('GET', `/api/pagine/${p[0].id}/file`, undefined, { 'if-none-match': String(f.x.headers.etag) })).stato, 304)
  for (const y of ['999999', '..%2f..%2fx', 'abc', '-1']) assert.ok([400, 404].includes((await x.chiedi('GET', `/api/pagine/${y}/file`)).stato), y)
  await x.chiedi('PUT', '/api/posizione', { capitolo: d.capitoli.at(-1).id, copia, pagina: 1, frazione: 0.3, quando: 5 }); assert.equal((await x.chiedi('GET', `/api/serie/${id}/riprendi`)).j.pagina, 1); assert.equal((await x.chiedi('GET', '/api/serie')).j[0].aMeta, 1)
  assert.equal((await x.chiedi('PUT', '/api/posizione', { capitolo: 1, copia, pagina: 1, frazione: 7, quando: 5 })).stato, 400)
  const c = (await x.chiedi('GET', '/api/coda')).j; assert.equal(c.usato, 2 * 2 * JPG.length); assert.ok(c.libero > 0)
})
test('archivio assente: 503 e nessuna copia persa', async (t) => {
  const x = await nuova(t), id = await x.aggiungi({ scarica: 'tutto' }), d = await x.pronta(id, 2), copia = d.capitoli.at(-1).copie[0].id, p = (await x.chiedi('GET', `/api/copie/${copia}/pagine`)).j
  rmSync(join(x.archivio, '.komahwa')); for (const [m, u] of [['GET', `/api/pagine/${p[0].id}/file`], ['DELETE', `/api/serie/${id}?file=cestina`]] as const) { const r = await x.chiedi(m, u); assert.equal(r.stato, 503); assert.equal(r.j.errore, 'Cartella dell’archivio non raggiungibile') }
  assert.equal((await x.chiedi('GET', '/api/serie')).j[0].archiviati, 2); await x.riavvia(); assert.ok(!existsSync(join(x.archivio, '.komahwa')), 'al riavvio non si crea un archivio vuoto'); assert.equal((await x.chiedi('GET', '/api/coda')).j.archivio, false)
})
test('eliminare una serie chiede cosa fare dei file', async (t) => {
  const x = await nuova(t); let id = await x.aggiungi({ scarica: 'tutto' }); await x.pronta(id, 2); assert.equal((await x.chiedi('DELETE', `/api/serie/${id}`)).stato, 400); assert.equal((await x.chiedi('DELETE', `/api/serie/${id}?file=tutto`)).stato, 400)
  assert.equal((await x.chiedi('DELETE', `/api/serie/${id}?file=tieni`)).stato, 200); assert.ok(existsSync(join(x.archivio, 'Prova')))
  id = await x.aggiungi({ scarica: 'tutto' }); await x.pronta(id, 2); const nome = (await x.chiedi('GET', `/api/serie/${id}`)).j.cartella; assert.equal((await x.chiedi('DELETE', `/api/serie/${id}?file=cestina`)).stato, 200)
  assert.ok(!existsSync(join(x.archivio, nome))); assert.ok(readdirSync(join(x.archivio, '.cestino')).length); const via = await x.chiedi('GET', `/api/serie/${id}`); assert.equal(via.stato, 404); assert.equal(via.j.errore, 'Non è più nella libreria')
})
test('seconda sorgente: collegare confronta la qualità, il menu sceglie, le lingue si cambiano', async (t) => {
  const x = await nuova(t), id = await x.aggiungi(); assert.equal((await x.chiedi('POST', `/api/serie/${id}/collegamenti`, { sito: 'due', ref: 'x' })).stato, 200)
  let d: any; for (let i = 0; i < 200; i++) { d = (await x.chiedi('GET', `/api/serie/${id}`)).j; if (d.qualita.length) break; await attendi(5) } assert.deepEqual(d.qualita.map((q: any) => q.sito).sort(), ['due', 'uno'])
  assert.equal(d.fonte, null); assert.deepEqual(d.piattaforme.map((p: any) => `${p.sito} ${p.lingua} ${p.liberi}/${p.totale}`), ['due en 1/1', 'due it 1/1', 'uno en 2/3'])
  assert.equal((await x.chiedi('PUT', `/api/serie/${id}/sorgente`, { sito: 'due' })).stato, 200); assert.equal((await x.chiedi('PUT', `/api/serie/${id}/sorgente`, { sito: 'mano' })).stato, 400); assert.equal((await x.chiedi('PUT', `/api/serie/${id}/lingue`, { lingue: ['it', 'en'] })).stato, 200)
  d = (await x.chiedi('GET', `/api/serie/${id}`)).j; assert.equal(d.fonte, 'due'); assert.deepEqual(d.lingue, ['it', 'en']); assert.equal((await x.chiedi('PUT', `/api/serie/${id}/lingue`, { lingue: ['fr'] })).stato, 400)
})
test('scaricare i capitoli scelti: solo i gratuiti, una copia per lingua', async (t) => {
  const x = await nuova(t), id = await x.aggiungi(), d = (await x.chiedi('GET', `/api/serie/${id}`)).j; assert.deepEqual((await x.chiedi('POST', '/api/capitoli/scarica', { capitoli: d.capitoli.map((c: any) => c.id) })).j, { aggiunti: 2, saltati: 1 }); await x.pronta(id, 2)
})
test('segnare letti restituisce i capitoli cambiati', async (t) => { const x = await nuova(t), id = await x.aggiungi(), [a, b] = (await x.chiedi('GET', `/api/serie/${id}`)).j.capitoli.map((c: any) => c.id); await x.chiedi('POST', '/api/capitoli/letti', { capitoli: [a], letto: true }); assert.deepEqual((await x.chiedi('POST', '/api/capitoli/letti', { capitoli: [a, b], letto: true })).j, { cambiati: [b] }) })
test('aggiornamento a richiesta: novità, errori per sito e sito bloccato in pausa finché non si riprende', async (t) => {
  const x = await nuova(t), id = await x.aggiungi(); x.m.capitoli.uno!.push(cap('4')); assert.deepEqual((await x.chiedi('POST', `/api/serie/${id}/aggiorna`)).j, { nuovi: 1, errori: [] })
  x.m.giu.add('uno'); const r = (await x.chiedi('POST', `/api/serie/${id}/aggiorna`)).j; assert.equal(r.nuovi, 0); assert.equal(r.errori[0].sito, 'uno'); assert.equal((await x.chiedi('GET', '/api/coda')).j.pause[0].sito, 'uno')
  x.m.giu.clear(); await x.chiedi('POST', '/api/fonti/uno/riprendi'); assert.deepEqual((await x.chiedi('GET', '/api/coda')).j.pause, [])
})
test('scheda della serie: stato, voto e modalità; valori sbagliati rifiutati', async (t) => {
  const x = await nuova(t), id = await x.aggiungi(); assert.equal((await x.chiedi('PATCH', `/api/serie/${id}`, { stato: 'pausa', voto: 8, etichette: ['Azione'], scarica: 'tutto' })).stato, 200); const d = (await x.chiedi('GET', `/api/serie/${id}`)).j; assert.deepEqual([d.stato, d.voto, d.etichette, d.scarica], ['pausa', 8, ['Azione'], 'tutto'])
  assert.equal((await x.chiedi('PATCH', `/api/serie/${id}`, { voto: null })).stato, 200); for (const y of [{ voto: 11 }, { stato: 'x' }, { id: 5 }, { voto: '8; DROP' }]) assert.equal((await x.chiedi('PATCH', `/api/serie/${id}`, y)).stato, 400, JSON.stringify(y))
})
test('fonti: elenco e pacchetto rifiutato con un messaggio chiaro', async (t) => {
  const x = await nuova(t), f = (await x.chiedi('GET', '/api/fonti')).j; assert.deepEqual(f.fonti.map((y: any) => [y.id, y.modo]), [['uno', 'auto'], ['due', 'auto'], ['mano', 'mano']]); assert.equal(f.versione, '2026.1.1')
  const r = await x.chiedi('POST', '/api/fonti', Buffer.from('ciao'), { 'content-type': 'application/octet-stream' }); assert.equal(r.stato, 400); assert.match(r.j.errore, /non è un pacchetto/)
})
test('copertina: si scarica una volta sola e poi si legge dal disco', async (t) => {
  const x = await nuova(t), id = await x.aggiungi(), n = () => x.r.richieste.filter((u) => u.endsWith('/cop')).length; for (let i = 0; i < 2; i++) assert.equal((await x.chiedi('GET', `/api/serie/${id}/copertina`)).x.headers['content-type'], 'image/jpeg'); assert.equal(n(), 1)
  await x.riavvia(); await x.chiedi('GET', `/api/serie/${id}/copertina`); assert.equal(n(), 1)
})
test('impostazioni: valori predefiniti, modifica, chiavi sconosciute rifiutate', async (t) => {
  const x = await nuova(t); assert.deepEqual((await x.chiedi('GET', '/api/impostazioni')).j.scarica, 'nuovi'); await x.chiedi('PATCH', '/api/impostazioni', { scarica: 'tutto' }); await x.riavvia(); assert.equal((await x.chiedi('GET', '/api/impostazioni')).j.scarica, 'tutto'); assert.equal((await x.chiedi('PATCH', '/api/impostazioni', { 'pausa:uno': 'x' })).stato, 400)
})
test('database nuovo con un archivio già pieno: la libreria si ricostruisce', async (t) => {
  const x = await nuova(t), id = await x.aggiungi({ scarica: 'tutto' }); await x.pronta(id, 2); await x.chiedi('DELETE', `/api/serie/${id}?file=tieni`); await x.riavvia(); assert.deepEqual((await x.chiedi('GET', '/api/serie')).j, [], 'una serie tolta di proposito non ritorna')
})
test('più capitoli scelti insieme si scaricano in ordine di lettura, comunque siano stati scelti', async (t) => {
  const x = await nuova(t); x.m.capitoli.uno = Array.from({ length: 12 }, (_, i) => cap(String(i + 1))); const id = await x.aggiungi(), d = (await x.chiedi('GET', `/api/serie/${id}`)).j
  await x.chiedi('PUT', '/api/coda', { sospesa: true }); await x.chiedi('POST', '/api/capitoli/scarica', { capitoli: d.capitoli.map((c: any) => c.id) })
  assert.deepEqual((await x.chiedi('GET', '/api/coda')).j.righe.map((r: any) => +r.numero), Array.from({ length: 12 }, (_, i) => i + 1))
  await x.chiedi('PUT', '/api/coda', { sospesa: false }); await x.pronta(id, 12); assert.deepEqual([...new Set(x.r.richieste.filter((u) => /\/\d+\/\d$/.test(u)).map((u) => +u.split('/')[3]!))], Array.from({ length: 12 }, (_, i) => i + 1))
})
test('l’elenco dei download è nell’ordine in cui verranno presi, e cambia con la lettura', async (t) => {
  const x = await nuova(t); x.m.capitoli.uno = [cap('1'), cap('2'), cap('3')]; await x.chiedi('PUT', '/api/coda', { sospesa: true }); const id = await x.aggiungi({ scarica: 'tutto' }), righe = async () => (await x.chiedi('GET', '/api/coda')).j.righe.map((r: any) => [r.numero, r.precedenza])
  assert.deepEqual(await righe(), [['1', 2], ['2', 2], ['3', 2]], 'non è ancora in lettura')
  const c = (await x.chiedi('GET', `/api/serie/${id}`)).j.capitoli.find((y: any) => y.numero === '1').id; await x.chiedi('PATCH', `/api/serie/${id}`, { stato: 'lettura' }); await x.chiedi('POST', '/api/capitoli/letti', { capitoli: [c], letto: true })
  x.m.capitoli.uno.push(cap('4')); await x.chiedi('POST', `/api/serie/${id}/aggiorna`); assert.deepEqual(await righe(), [['4', 0], ['2', 1], ['3', 1], ['1', 3]])
  await x.chiedi('PUT', '/api/coda', { sospesa: false }); await x.pronta(id, 4); assert.deepEqual([...new Set(x.r.richieste.filter((u) => /\/\d+\/\d$/.test(u)).map((u) => u.split('/')[3]))], ['4', '2', '3', '1'])
})

const DUE = [{ sito: 'uno', ref: 'x' }, { sito: 'due', ref: 'x' }]
test('più sorgenti insieme: anteprima unita, una serie sola, qualità confrontata', async (t) => {
  const x = await nuova(t), a = (await x.chiedi('POST', '/api/anteprima', { sorgenti: DUE })).j; assert.deepEqual(a.lingue.en, { totale: 3, liberi: 2, aPagamento: 1, registrazione: 0 }); assert.equal(a.lingue.it.totale, 1)
  assert.deepEqual(a.sorgenti.map((s: any) => [s.serie.sito, s.lingue.en.totale]), [['uno', 3], ['due', 1]])
  const id = await x.aggiungi({ sorgenti: DUE }), d = (await x.chiedi('GET', `/api/serie/${id}`)).j; assert.deepEqual(d.collegamenti.map((c: any) => c.sito), ['uno', 'due']); assert.equal((await x.chiedi('GET', '/api/serie')).j.length, 1)
  for (let i = 0; i < 200; i++) { if ((await x.chiedi('GET', `/api/serie/${id}`)).j.qualita.length === 2) return; await attendi(5) } assert.fail('qualità non confrontata')
})
test('più sorgenti: se una non risponde non si aggiunge nulla', async (t) => { const x = await nuova(t); x.m.giu.add('due'); const r = await x.chiedi('POST', '/api/serie', { sorgenti: DUE, scarica: 'avvisa', lingue: ['en'] }); assert.equal(r.stato, 400); assert.match(r.j.errore, /due/); assert.deepEqual((await x.chiedi('GET', '/api/serie')).j, []) })
test('più sorgenti: una già di un’altra serie, non resta una serie a metà', async (t) => {
  const x = await nuova(t); await x.aggiungi({ sorgenti: [DUE[1]] }); const r = await x.chiedi('POST', '/api/serie', { sorgenti: DUE, scarica: 'avvisa', lingue: ['en'] }); assert.equal(r.stato, 400); assert.match(r.j.errore, /già/); assert.equal((await x.chiedi('GET', '/api/serie')).j.length, 1)
})
test('copertine della ricerca: solo quelle trovate, scaricate una volta', async (t) => {
  const x = await nuova(t); assert.equal((await x.chiedi('GET', '/api/copertina?sito=uno&ref=x')).stato, 404); await x.cerca('prova')
  for (let i = 0; i < 2; i++) assert.equal((await x.chiedi('GET', '/api/copertina?sito=uno&ref=x')).x.headers['content-type'], 'image/jpeg'); assert.equal(x.r.richieste.filter((u) => u.endsWith('/cop')).length, 1)
})
test('scelta la sorgente, i capitoli in attesa passano a quella', async (t) => {
  const x = await nuova(t); x.m.capitoli.due = [cap('1'), cap('2')]; await x.chiedi('PUT', '/api/coda', { sospesa: true }); const id = await x.aggiungi({ sorgenti: [DUE[0]], scarica: 'tutto' })
  await x.chiedi('POST', `/api/serie/${id}/collegamenti`, DUE[1]); await x.chiedi('PUT', `/api/serie/${id}/sorgente`, { sito: 'due' })
  assert.deepEqual((await x.chiedi('GET', '/api/coda')).j.righe.map((r: any) => [r.numero, r.sito]), [['1', 'due'], ['2', 'due']])
  await x.chiedi('PUT', '/api/coda', { sospesa: false }); const d = await x.pronta(id, 2); assert.deepEqual(d.capitoli.flatMap((c: any) => c.copie.filter((k: any) => k.stato === 'archiviata').map((k: any) => k.sito)), ['due', 'due'])
})
test('confronto visivo: due immagini per sorgente in una cartella temporanea, che sparisce alla chiusura', async (t) => {
  const x = await nuova(t), id = await x.aggiungi({ sorgenti: DUE }), r = await x.chiedi('POST', `/api/serie/${id}/campioni`, { lingua: 'en' }); assert.equal(r.stato, 200, r.j.errore)
  assert.equal(r.j.capitolo, '1'); assert.deepEqual(r.j.fonti.map((f: any) => [f.sito, f.immagini.length]).sort(), [['due', 2], ['uno', 2]]); assert.equal(r.j.proposta, r.j.fonti[0].sito); assert.ok(r.j.fonti[0].punteggio >= r.j.fonti[1].punteggio)
  const u = `/api/campioni/${r.j.id}`, i = r.j.fonti[0].immagini[0]; assert.ok(i.frazione >= 0 && i.frazione <= 1); assert.equal(i.larghezza, 37); assert.match(String((await x.chiedi('GET', `${u}/${i.n}`)).x.headers['content-type']), /^image\//)
  assert.equal((await x.chiedi('GET', `${u}/99`)).stato, 404); assert.equal((await x.chiedi('GET', '/api/campioni/..%2f..%2fx/0')).stato, 400); const tmp = join(x.c, 'dati', 'temporanei'); assert.equal(readdirSync(tmp).length, 1)
  assert.equal((await x.chiedi('DELETE', u)).stato, 200); assert.ok(!existsSync(tmp)); assert.equal((await x.chiedi('GET', `${u}/${i.n}`)).stato, 404)
})
test('lettore: capitoli in ordine, copia da leggere, punto salvato; il salvataggio vale anche con POST', async (t) => {
  const x = await nuova(t), id = await x.aggiungi({ scarica: 'tutto' }); await x.pronta(id, 2); const l = (await x.chiedi('GET', `/api/serie/${id}/lettore`)).j
  assert.deepEqual(l.capitoli.map((c: any) => [c.numero, c.copia !== null, c.letto]), [['1', true, false], ['2', true, false], ['3', false, false]]); assert.equal(l.titolo, 'Prova'); const c = l.capitoli[0]
  assert.equal((await x.chiedi('POST', '/api/posizione', { capitolo: c.id, copia: c.copia, pagina: 1, frazione: 0.25, quando: 9 })).stato, 200); assert.deepEqual((await x.chiedi('GET', `/api/serie/${id}/lettore`)).j.capitoli[0].punto, { pagina: 1, frazione: 0.25 })
})

// ---- Ritaglio: due capitoli da due pagine, 100×1000 la prima e 100×500 la seconda
async function conCapitoli(t: TestContext) {
  const x = await nuova(t); x.m.immagine = (u) => jpegFinto(100, u.endsWith('/0') ? 1000 : 500, u.endsWith('/0') ? u.includes('/1/') ? 1 : 2 : 9); const id = await x.aggiungi({ scarica: 'tutto' }), d = await x.pronta(id, 2), c = d.capitoli.at(-1), copia = c.copie[0].id as number
  const pagine = async (k = copia) => (await x.chiedi('GET', `/api/copie/${k}/pagine`)).j as any[], qui = join(x.archivio, 'Prova', '0001 [uno]'), json = () => JSON.parse(readFileSync(join(qui, 'capitolo.json'), 'utf8')), cestino = () => existsSync(join(x.archivio, '.cestino')) ? readdirSync(join(x.archivio, '.cestino'), { recursive: true }).map(String).filter((f) => /\.\w+$/.test(f) && !f.endsWith('.cestino')) : []
  return { ...x, id, d, cap: c.id as number, copia, copia2: d.capitoli.at(-2).copie[0].id as number, pagine, qui, json, cestino }
}
test('nascondere: il file resta identico, i tagli stanno in capitolo.json e tornano ricostruendo la libreria', async (t) => {
  const x = await conCapitoli(t), [a, b] = await x.pagine(), prima = readFileSync(join(x.qui, '001.jpg')); const r = await x.chiedi('POST', '/api/tagli', { tagli: [{ pagina: a.id, da: 900, a: 1000 }, { pagina: b.id, da: 0, a: 50 }] }); assert.equal(r.stato, 200); assert.equal(r.j.ids.length, 2)
  assert.deepEqual(readFileSync(join(x.qui, '001.jpg')), prima); assert.deepEqual(x.json().tagli, [{ pagina: 0, da: 900, a: 1000 }, { pagina: 1, da: 0, a: 50 }]); assert.deepEqual((await x.pagine()).map((p) => p.tagli.map((y: any) => [y.da, y.a])), [[[900, 1000]], [[0, 50]]])
  await x.chiedi('DELETE', `/api/tagli/${r.j.ids[0]}`); assert.deepEqual(x.json().tagli, [{ pagina: 1, da: 0, a: 50 }]); assert.equal((await x.chiedi('DELETE', '/api/tagli/9999')).stato, 404)
  for (const no of [{ pagina: a.id, da: 5, a: 5 }, { pagina: a.id, da: 0, a: 1001 }, { pagina: 999, da: 0, a: 5 }]) assert.ok([400, 404].includes((await x.chiedi('POST', '/api/tagli', { tagli: [no] })).stato)); assert.equal((await x.pagine())[0].tagli.length, 0)
  await x.ricomincia(); const s = (await x.chiedi('GET', '/api/serie')).j[0].id, k = (await x.chiedi('GET', `/api/serie/${s}`)).j.capitoli.at(-1).copie[0].id; assert.deepEqual((await x.pagine(k)).map((p) => p.tagli.length), [0, 1])
})
test('immagine ripetuta: nascosta in tutti i capitoli della serie e ricordata nell’archivio', async (t) => {
  const x = await conCapitoli(t), impronta = (await x.pagine())[1].impronta, u = `/api/serie/${x.id}/immagini-nascoste`; assert.equal((await x.chiedi('POST', u, { impronta })).stato, 200)
  assert.deepEqual((await x.pagine()).map((p) => p.nascosta), [false, true]); assert.deepEqual((await x.pagine(x.copia2)).map((p) => p.nascosta), [false, true]); assert.equal((await x.chiedi('POST', u, { impronta: 'x' })).stato, 400)
  await x.ricomincia(); const s = (await x.chiedi('GET', '/api/serie')).j[0].id, k = (await x.chiedi('GET', `/api/serie/${s}`)).j.capitoli.at(-1).copie[0].id; assert.deepEqual((await x.pagine(k)).map((p) => p.nascosta), [false, true])
  assert.equal((await x.chiedi('DELETE', `/api/serie/${s}/immagini-nascoste/${impronta}`)).stato, 200); assert.deepEqual((await x.pagine(k)).map((p) => p.nascosta), [false, false])
})
const metti = (x: Awaited<ReturnType<typeof conCapitoli>>, p: any, b: Uint8Array, tolti: string, impronta = p.impronta) => x.chiedi('PUT', `/api/pagine/${p.id}/file`, Buffer.from(b), { 'content-type': 'application/octet-stream', 'x-komahwa-impronta': impronta, 'x-komahwa-tolti': tolti })
test('eliminare dal file: controlli prima di toccare qualcosa', async (t) => {
  const x = await conCapitoli(t), [a] = await x.pagine(), prima = readFileSync(join(x.qui, '001.jpg')), buona = jpegFinto(100, 900)
  assert.equal((await metti(x, a, buona, '100-200', '0'.repeat(64))).stato, 409)
  for (const [b, tolti] of [[jpegFinto(99, 900), '100-200'], [jpegFinto(100, 901), '100-200'], [PNG, '100-200'], [new Uint8Array(8), '100-200'], [buona, '200-100'], [buona, '950-1050'], [buona, 'x'], [jpegFinto(100, 1000), '']] as [Uint8Array, string][]) assert.equal((await metti(x, a, b, tolti)).stato, 400, tolti)
  assert.deepEqual(readFileSync(join(x.qui, '001.jpg')), prima); assert.deepEqual(x.cestino(), []); assert.deepEqual(readdirSync(x.qui).sort(), ['001.jpg', '002.jpg', 'capitolo.json'])
})
test('eliminare dal file: originale nel Cestino, misure e impronta nuove, punto e tagli rimasti spostati', async (t) => {
  const x = await conCapitoli(t), [a] = await x.pagine(), prima = readFileSync(join(x.qui, '001.jpg')); await x.chiedi('PUT', '/api/posizione', { capitolo: x.cap, copia: x.copia, pagina: 0, frazione: 0.5, quando: 5 }); await x.chiedi('POST', '/api/tagli', { tagli: [{ pagina: a.id, da: 600, a: 700 }] })
  const nuovo = jpegFinto(100, 900, 7), r = await metti(x, a, nuovo, '100-200'); assert.equal(r.stato, 200, r.j?.errore); const [n] = await x.pagine(); assert.deepEqual([n.altezza, n.tagli.map((y: any) => [y.da, y.a])], [900, [[500, 600]]]); assert.notEqual(n.impronta, a.impronta)
  assert.deepEqual(readFileSync(join(x.qui, '001.jpg')), Buffer.from(nuovo)); const c = x.cestino(); assert.equal(c.length, 1); assert.deepEqual(readFileSync(join(x.archivio, '.cestino', c[0]!)), prima); assert.deepEqual([x.json().pagine[0].altezza, x.json().pagine[0].impronta, x.json().tagli], [900, n.impronta, [{ pagina: 0, da: 500, a: 600 }]])
  assert.ok(Math.abs((await x.chiedi('GET', `/api/serie/${x.id}/riprendi`)).j.frazione - 400 / 900) < 1e-9); assert.equal((await metti(x, a, jpegFinto(100, 800), '0-100')).stato, 409)
})
test('eliminare dal file: se il Cestino non funziona il file resta com’era', async (t) => {
  const x = await conCapitoli(t), [a] = await x.pagine(), prima = readFileSync(join(x.qui, '001.jpg')); writeFileSync(join(x.archivio, '.cestino'), 'occupato'); assert.ok((await metti(x, a, jpegFinto(100, 900), '100-200')).stato >= 500)
  assert.deepEqual(readFileSync(join(x.qui, '001.jpg')), prima); assert.equal((await x.pagine())[0].altezza, 1000); assert.deepEqual(readdirSync(x.qui).sort(), ['001.jpg', '002.jpg', 'capitolo.json'])
})
test('togliere una pagina intera: esce dal capitolo, le altre tengono il nome, l’ultima non si può togliere', async (t) => {
  const x = await conCapitoli(t), [a, b] = await x.pagine(), via = (p: any, i = p.impronta) => x.chiedi('DELETE', `/api/pagine/${p.id}`, undefined, { 'x-komahwa-impronta': i }); await x.chiedi('PUT', '/api/posizione', { capitolo: x.cap, copia: x.copia, pagina: 1, frazione: 0.4, quando: 5 })
  assert.equal((await via(a, 'f'.repeat(64))).stato, 409); assert.equal((await via(a)).stato, 200); assert.deepEqual((await x.pagine()).map((p) => p.id), [b.id]); assert.deepEqual(readdirSync(x.qui).sort(), ['002.jpg', 'capitolo.json']); assert.deepEqual(x.json().pagine.map((p: any) => p.file), ['002.jpg']); assert.equal(x.cestino().length, 1)
  const p = (await x.chiedi('GET', `/api/serie/${x.id}/riprendi`)).j; assert.deepEqual([p.pagina, p.frazione], [0, 0.4]); assert.equal((await via(b)).stato, 400); await x.ricomincia(); assert.equal((await x.chiedi('GET', '/api/serie')).j[0].archiviati, 2)
})
test('eliminare da una pagina WebP: il file nuovo è JPEG, il vecchio sparisce e l’originale è nel Cestino', async (t) => {
  const x = await nuova(t), W = campione('perdita.webp'); x.m.immagine = () => W; const id = await x.aggiungi({ scarica: 'tutto' }), d = await x.pronta(id, 2), k = d.capitoli.at(-1).copie[0].id, qui = join(x.archivio, 'Prova', '0001 [uno]'), pagine = async () => (await x.chiedi('GET', `/api/copie/${k}/pagine`)).j as any[], [a] = await pagine()
  assert.equal((await metti(x as any, a, jpegFinto(a.larghezza, a.altezza - 1), '0-1')).stato, 200); assert.deepEqual(readdirSync(qui).sort(), ['001.jpg', '002.webp', 'capitolo.json']); assert.equal((await x.chiedi('GET', `/api/pagine/${a.id}/file`)).x.headers['content-type'], 'image/jpeg')
  assert.deepEqual(readFileSync(join(x.archivio, '.cestino', new Date().toLocaleDateString('sv'), 'Prova', '0001 [uno]', '001 (originale).webp')), Buffer.from(W)); assert.equal((await pagine())[0].altezza, a.altezza - 1)
})
test('la forbice: tagli reversibili, definitivi e pagine eliminate; resta dopo la ricostruzione', async (t) => {
  const x = await conCapitoli(t), segni = async () => (await x.chiedi('GET', `/api/serie/${x.id}`)).j.capitoli.flatMap((c: any) => c.copie).filter((k: any) => k.stato === 'archiviata').map((k: any) => [k.id, k.ritagliata]), di = async (id = x.copia) => (await segni()).find((s: any) => s[0] === id)[1]
  assert.ok((await segni()).every((s: any) => s[1] === false)); const [a] = await x.pagine(), [t1] = (await x.chiedi('POST', '/api/tagli', { tagli: [{ pagina: a.id, da: 600, a: 700 }] }), (await x.pagine())[0].tagli)
  assert.equal(await di(), true); assert.equal((await x.chiedi('DELETE', `/api/tagli/${t1.id}`)).stato, 200); assert.equal(await di(), false)
  assert.equal((await metti(x, a, jpegFinto(100, 900), '100-200')).stato, 200); assert.equal(await di(), true); assert.equal(x.json().ritagliato, true); assert.equal(await di(x.copia2), false)
  const [p] = await x.pagine(x.copia2); assert.equal((await x.chiedi('DELETE', `/api/pagine/${p.id}`, undefined, { 'x-komahwa-impronta': p.impronta })).stato, 200); assert.equal(await di(x.copia2), true)
  await x.ricomincia(); const s = (await x.chiedi('GET', '/api/serie')).j[0].id; assert.deepEqual((await x.chiedi('GET', `/api/serie/${s}`)).j.capitoli.flatMap((c: any) => c.copie).filter((k: any) => k.stato === 'archiviata').map((k: any) => k.ritagliata), [true, true])
})
test('i ritagli fatti prima si riconoscono dagli originali nel Cestino, non i capitoli riscaricati', async (t) => {
  const x = await conCapitoli(t), [a] = await x.pagine(), prima = readFileSync(join(x.qui, '001.jpg')); await metti(x, a, jpegFinto(100, 900), '100-200')
  const arch = creaArchivio(x.archivio), file = join(x.qui, 'capitolo.json'), senza = () => { const { ritagliato: _, ...d } = x.json(); writeFileSync(file, JSON.stringify(d)) }
  const segna = async () => { const d = apriDb(':memory:'); try { await arch.ricostruisci(d); const n = await arch.riconosciRitagli(d); return [n, Number(d.prepare('SELECT sum(ritagliata) n FROM copia').get()!.n)] } finally { d.close() } }
  senza(); assert.deepEqual(await segna(), [1, 1]); assert.equal(x.json().ritagliato, true)
  // Riscaricato: la pagina è di nuovo intera, anche se nel Cestino c'è ancora l'originale di prima.
  senza(); const d = x.json(); writeFileSync(join(x.qui, '001.jpg'), prima); d.pagine[0] = { ...d.pagine[0], altezza: 1000, impronta: a.impronta, byte: prima.length }; writeFileSync(file, JSON.stringify(d)); assert.deepEqual(await segna(), [0, 0])
  const [, b] = await x.pagine(); assert.equal((await x.chiedi('DELETE', `/api/pagine/${b.id}`, undefined, { 'x-komahwa-impronta': b.impronta })).stato, 200); senza(); assert.deepEqual(await segna(), [1, 1])
})
test('con il gettone ogni richiesta senza, o con uno sbagliato, è rifiutata', async (t) => {
  let k: Awaited<ReturnType<typeof creaMotore>> | undefined; t.after(() => k?.chiudi()); const c = cartella(t)
  k = await creaMotore({ ambiente: { dati: join(c, 'dati'), archivio: join(c, 'A'), porta: 4778, host: '127.0.0.1', password: false }, rete: reteFinta(() => JPG).rete, gettone: 'segreto', web: c })
  const stato = async (url: string, g?: string) => (await k!.app.inject({ url, headers: { host: '127.0.0.1:4778', ...(g && { 'x-komahwa-gettone': g }) } })).statusCode
  for (const u of ['/', '/api/serie', '/api/eventi', '/api/pagine/1/file']) { assert.equal(await stato(u), 401); assert.equal(await stato(u, 'altro'), 401) }
  assert.equal(await stato('/api/serie', 'segreto'), 200)
})
test('due voci dello stesso sito non finiscono nella stessa serie', async (t) => {
  const x = await nuova(t), r = await x.chiedi('POST', '/api/serie', { sorgenti: [DUE[0], { sito: 'uno', ref: 'y' }], scarica: 'avvisa', lingue: ['en'] }); assert.equal(r.stato, 400); assert.match(r.j.errore, /una sola voce/); assert.deepEqual((await x.chiedi('GET', '/api/serie')).j, [])
})
test('scartare un capitolo: esce da download, lettore e novità, i file solo se richiesto', async (t) => {
  const x = await nuova(t), id = await x.aggiungi({ scarica: 'tutto' }), d = await x.pronta(id, 2), uno = d.capitoli.at(-1).id, due = d.capitoli.at(-2).id, qui = join(x.archivio, 'Prova', '0001 [uno]'); assert.ok(existsSync(qui))
  assert.equal((await x.chiedi('POST', '/api/capitoli/scarta', { capitoli: [uno] })).stato, 400, 'va detto che cosa fare dei file')
  assert.equal((await x.chiedi('POST', '/api/capitoli/scarta', { capitoli: [due], file: 'tieni' })).j.tolte, 0); assert.deepEqual((await x.chiedi('GET', `/api/serie/${id}/lettore`)).j.capitoli.map((c: any) => c.numero), ['1', '3'])
  assert.equal((await x.chiedi('POST', '/api/capitoli/scarta', { capitoli: [uno], file: 'cestina' })).j.tolte, 1); assert.ok(!existsSync(qui))
  const e = (await x.chiedi('GET', `/api/serie/${id}`)).j; assert.deepEqual(e.capitoli.map((c: any) => c.scartato), [false, true, true]); assert.deepEqual((await x.chiedi('POST', '/api/capitoli/scarica', { capitoli: [uno] })).j, { aggiunti: 0, saltati: 1 })
  assert.deepEqual((await x.chiedi('POST', '/api/capitoli/ripristina', { capitoli: [uno] })).j, { cambiati: [uno] }); assert.deepEqual((await x.chiedi('POST', '/api/capitoli/scarica', { capitoli: [uno] })).j, { aggiunti: 1, saltati: 0 })
})
test('i download dicono il capitolo e se ne esiste già una copia salvata', async (t) => {
  const x = await nuova(t); await x.chiedi('PUT', '/api/coda', { sospesa: true }); const id = await x.aggiungi({ scarica: 'tutto' }), r = (await x.chiedi('GET', '/api/coda')).j.righe
  assert.deepEqual(r.map((y: any) => [y.numero, y.salvato]), [['1', false], ['2', false]]); await x.chiedi('POST', '/api/capitoli/scarta', { capitoli: [r[0].capitolo], file: 'tieni' }); assert.deepEqual((await x.chiedi('GET', '/api/coda')).j.righe.map((y: any) => y.numero), ['2']); assert.ok(id)
})
test('ricerca: un sito in pausa risulta subito con il suo motivo', async (t) => {
  const x = await nuova(t); x.m.giu.add('due'); await x.cerca('prova'); const p = (await x.cerca('prova')).passi; assert.equal(p[0].sito, 'due'); assert.equal(p[0].stato, 'errore'); assert.match(p[0].messaggio, /403/); assert.equal(p.filter((y: any) => y.sito === 'due').length, 1)
  assert.equal((await x.chiedi('GET', '/api/cerca')).stato, 400)
})
test('nomi e titolo della serie: si sceglie fra quelli che ha', async (t) => {
  const x = await nuova(t), id = await x.aggiungi(), s = (await x.chiedi('GET', `/api/serie/${id}`)).j; assert.deepEqual([s.nomi, s.info], [[], null])
  assert.deepEqual((await x.chiedi('GET', `/api/serie/${id}/nomi`)).j, [{ nome: 'Prova', siti: ['uno'] }, { nome: 'Altro uno', siti: [] }])
  assert.equal((await x.chiedi('PUT', `/api/serie/${id}/titolo`, { titolo: 'Inventato' })).stato, 400); assert.equal((await x.chiedi('PUT', `/api/serie/${id}/titolo`, { titolo: 'Altro uno' })).stato, 200)
  const d = (await x.chiedi('GET', `/api/serie/${id}`)).j; assert.deepEqual([d.titolo, d.nomi, d.titoliAlt], ['Altro uno', ['Prova'], ['Prova']]); assert.equal((await x.chiedi('GET', '/api/serie/999/nomi')).stato, 404)
})
test('copertine delle fonti: si leggono, si scelgono, si torna indietro e si ricaricano', async (t) => {
  const x = await nuova(t), id = await x.aggiungi({ sorgenti: [{ sito: 'uno', ref: 'x' }, { sito: 'due', ref: 'x' }] }), q = `/api/serie/${id}/copertin`, n = (s: string) => x.r.richieste.filter((u) => u === `https://${s}.test/cop`).length
  const usata = async () => (await x.chiedi('GET', q + 'e')).j.fonti.filter((f: any) => f.inUso).map((f: any) => f.sito), leggi = (sito: string, ricarica = false) => x.chiedi('POST', q + 'e/leggi', { sito, ricarica })
  assert.deepEqual(await usata(), ['uno']); assert.equal((await x.chiedi('GET', q + 'e/due')).stato, 404)
  const d = await leggi('due'); assert.equal(d.stato, 200); assert.ok(d.j.larghezza > 0 && d.j.altezza > 0); await leggi('due'); assert.equal(n('due'), 1)
  assert.equal((await x.chiedi('GET', q + 'e/due')).x.headers['content-type'], 'image/png')
  assert.equal((await x.chiedi('PUT', q + 'a', { sito: 'due' })).stato, 200); assert.deepEqual(await usata(), ['due']); assert.equal((await x.chiedi('GET', q + 'a')).x.headers['content-type'], 'image/png')
  assert.equal((await x.chiedi('PUT', q + 'a', { sito: null })).stato, 200); assert.deepEqual(await usata(), ['uno'])
  await leggi('due', true); assert.equal(n('due'), 2)
  // Un ricaricamento fallito non butta la copertina che c'è già, e senza immagine non si può scegliere.
  x.m.giu.add('due'); const no = await leggi('due', true); assert.equal(no.stato, 400); assert.match(no.j.errore, /non accetta/); assert.equal((await x.chiedi('GET', q + 'e/due')).stato, 200)
  assert.equal((await leggi('mano')).stato, 404); assert.equal((await x.chiedi('PUT', q + 'a', { sito: 'mano' })).stato, 404); assert.equal((await x.chiedi('GET', '/api/serie/999/copertine')).stato, 404)
  await x.chiedi('DELETE', `/api/serie/${id}?file=tieni`); assert.deepEqual(readdirSync(join(x.c, 'dati', 'copertine')), [])
})
test('la stessa immagine spostata a un altro indirizzo resta quella in uso', async (t) => {
  const x = await nuova(t), id = await x.aggiungi(), u = `/api/serie/${id}/copertine`; await x.chiedi('GET', `/api/serie/${id}/copertina`)
  x.m.sposta = '-2'; await x.chiedi('POST', u + '/leggi', { sito: 'uno', ricarica: true }); assert.equal((await x.chiedi('GET', u)).j.fonti[0].inUso, true)
  x.m.sposta = '-3'; x.m.immagine = () => PNG; await x.chiedi('POST', u + '/leggi', { sito: 'uno', ricarica: true }); const d = (await x.chiedi('GET', u)).j; assert.equal(d.fonti[0].inUso, false); assert.ok(d.attuale)
})
