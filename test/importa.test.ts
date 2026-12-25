import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as attendi } from 'node:timers/promises'
import { leggiKenmei } from '../motore/importa.ts'
import { creaMotore } from '../motore/index.ts'
import { creaAsura } from '../fonti/asura.ts'
import type { CapitoloTrovato, SerieTrovata } from '../comune/tipi.ts'
import type { Fonte, Sorgente } from '../fonti/tipi.ts'
import { campione, cartella, reteFinta } from './aiuti.ts'

const TESTA = 'title,status,score,last_volume_read,last_chapter_read,last_chapter_title_read,last_read_at,migratable,source_to_be_removed_at,notes,tracked_site,series_url,tags'
const riga = (x: { t: string; s?: string; v?: string; c?: string; nome?: string; il?: string; note?: string; sito?: string; u?: string; tag?: string }) => [x.t, x.s ?? 'reading', x.v ?? '', '', x.c ?? '', x.nome ?? '', x.il ?? '', '', '', x.note ?? '', x.sito ?? '', x.u ?? '', x.tag ?? ''].map((y) => /[",\n]/.test(y) ? `"${y.replaceAll('"', '""')}"` : y).join(',')
const csv = (...r: Parameters<typeof riga>[0][]) => [TESTA, ...r.map(riga)].join('\n') + '\n'

test('CSV di Kenmei: titoli con virgole e virgolette, capitoli con decimali, mezzi voti, a capo dentro un campo', () => {
  const r = leggiKenmei('\ufeff' + csv(
    { t: 'Lanterns, Tides "and" Rain', v: '7.5', c: '54.2', il: '2026-09-12 16:56:07 UTC', sito: 'Uno', u: 'https://uno.test/a', tag: 'mare,sera' },
    { t: 'Kite Mail', s: 'plan_to_read' }, { t: 'Paper Fox', s: 'on_hold', c: '183.0', nome: 'Chapter\n183' }, { t: 'Old Bell', s: 'completed', c: '81.0' }, { t: 'Dry Well', s: 'dropped' }).replaceAll('\n', '\r\n'))
  assert.deepEqual(r[0], { riga: 1, titolo: 'Lanterns, Tides "and" Rain', stato: 'lettura', voto: 7.5, letto: '54.2', lettoIl: Date.UTC(2026, 8, 12, 16, 56, 7), etichette: ['mare', 'sera'], sito: 'Uno', indirizzo: 'https://uno.test/a', problemi: [] })
  assert.deepEqual(r.map((x) => [x.riga, x.titolo, x.stato, x.letto]).slice(1), [[2, 'Kite Mail', 'daLeggere', undefined], [3, 'Paper Fox', 'pausa', '183'], [4, 'Old Bell', 'completata', '81'], [5, 'Dry Well', 'abbandonata', undefined]])
})
test('CSV di Kenmei: ciò che non si capisce resta in elenco con il motivo', () => {
  const r = leggiKenmei(csv({ t: '' }, { t: 'A', s: 'boh' }, { t: 'B', v: '70' }, { t: 'C', c: 'extra' }, { t: 'D', il: 'ieri', c: '3.0' }, { t: 'E', u: 'javascript:alert(1)' }))
  assert.equal(r.length, 6); assert.ok(r.every((x) => x.problemi.length === 1), JSON.stringify(r))
  assert.match(r[0]!.problemi[0]!, /titolo/); assert.match(r[1]!.problemi[0]!, /boh/); assert.equal(r[1]!.stato, 'daLeggere'); assert.equal(r[2]!.voto, undefined); assert.equal(r[3]!.letto, undefined); assert.equal(r[4]!.letto, '3'); assert.equal(r[5]!.indirizzo, undefined)
})
test('un file che non viene da Kenmei viene rifiutato con una frase chiara', () => {
  for (const x of ['', 'ciao', 'nome,prezzo\nA,3', TESTA, '{"a":1}', TESTA + '\n"mai chiuso']) assert.throws(() => leggiKenmei(x), /Kenmei/, x)
})

const cap = (numero: string): CapitoloTrovato => ({ ref: numero, numero, indirizzo: 'https://uno.test/c/' + numero })
async function nuova(t: TestContext) {
  const giu = new Set<string>(), lette: string[] = [], orologio = { avanti: 0 }, trova: Record<string, (q: string) => { ref: string; titolo: string; titoliAlt?: string[] }[] | Promise<{ ref: string; titolo: string }[]>> = {}
  const S = (sito: string, ref: string): SerieTrovata => ({ sito, ref, titolo: 'Sito ' + ref, titoliAlt: ['Alt ' + ref], indirizzo: `https://${sito}.test/${ref}`, copertina: `https://${sito}.test/cop/${ref}` })
  const fonte = (id: string): Fonte => ({ id, nome: id.toUpperCase(), modo: 'auto', crea: () => { const su = () => { if (giu.has(id)) throw new Error('giù') }; return {
    sito: id, domini: [`${id}.test`], riconosci: (u) => new RegExp(`^https://${id}\\.test/([a-z]+)$`).exec(u)?.[1] ?? null, cerca: async (q) => { su(); return ((await trova[id]?.(q)) ?? []).map((y) => ({ ...S(id, y.ref), titoliAlt: [], ...y })) }, pagine: async () => [],
    serie: async (r) => { su(); lette.push(`${id}/${r}`); return S(id, r) }, capitoli: async () => { su(); return ['1', '2', '3', '4', '5'].map(cap) } } as Sorgente } })
  let k: Awaited<ReturnType<typeof creaMotore>> | undefined; t.after(() => k?.chiudi())
  const c = cartella(t), dati = join(c, 'dati')
  const crea = () => creaMotore({ ora: () => Date.now() + orologio.avanti, ambiente: { dati, archivio: join(c, 'Archivio'), porta: 4778, host: '127.0.0.1', password: false }, rete: reteFinta(() => campione('a.jpg')).rete, chiave: null,
    base: { versione: '2026.1.1', contratto: 1, fonti: [fonte('uno'), fonte('due'), { ...fonte('tre'), modo: 'mano', cattura: () => ({ inizio: 'https://tre.test/', domini: ['tre.test'], leggi: () => ({ tipo: 'altro' }) }) }, { id: 'asura', nome: 'Asura', modo: 'mano', cattura: (x) => creaAsura(x.ora) }] } })
  k = await crea()
  const chiedi = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) => { const x = await k!.app.inject({ method, url, headers: { host: '127.0.0.1:4778' }, ...(payload && { payload }) }); return { stato: x.statusCode, j: (String(x.headers['content-type']).includes('/json') ? x.json() : null) as any, x } }
  const guarda = async (testo: string) => JSON.parse(JSON.stringify(k!.importazione.anteprima(testo))) as any[]
  /** Come fa la schermata: rimanda le righe scelte. */
  const voce = ({ titolo, stato, voto, letto, lettoIl, note, etichette, indirizzo, sito }: any, x: object = {}) => JSON.parse(JSON.stringify({ titolo, stato, voto, letto, lettoIl, note, etichette, indirizzo, sito, ...x }))
  const finita = async () => { for (let i = 0; i < 400; i++) { if (!(await chiedi('GET', '/api/importa')).j.inCorso) return; await attendi(5) } assert.fail('non finisce') }
  const importa = async (testo: string, x: object = {}) => { const r = await chiedi('POST', '/api/importa', { voci: (await guarda(testo)).map((v) => voce(v, x)), scarica: 'nuovi' }); assert.equal(r.stato, 200, JSON.stringify(r.j)); await finita(); return r.j }
  const elenco = async () => (await chiedi('GET', '/api/serie')).j as any[], scheda = async (titolo: string) => { const s = (await elenco()).find((x) => x.titolo === titolo); assert.ok(s, titolo); return (await chiedi('GET', `/api/serie/${s.id}`)).j }
  const cercaTutto = async (righe: object[]) => { k!.importazione.cerca(righe.map((r: any) => ({ ...r, salta: [...r.salta, 'tre'] }))); for (let i = 0; i < 400; i++) { const r = (await chiedi('GET', '/api/importa/cerca?da=0')).j; if (!r.inCorso) return r; await attendi(5) } assert.fail('non finisce') }
  const apri = async (testo: string, nome = 'mio.csv') => { const r = await chiedi('POST', '/api/importa/lavoro', { nome, testo }); assert.equal(r.stato, 200, JSON.stringify(r.j)); return r.j }, stato = async () => (await chiedi('GET', '/api/importa/cerca?da=0')).j, lavoro = async () => (await chiedi('GET', '/api/importa/lavoro')).j.lavoro
  const ferma = async () => { for (let i = 0; i < 400; i++) { const r = await stato(); if (!r.inCorso) return r; await attendi(5) } assert.fail('non finisce') }
  return { apri, stato, lavoro, ricercaFinita: ferma, orologio, trova, cercaTutto, cerca: (righe: any[]) => k!.importazione.cerca(righe), giu, lette, dati, chiedi, guarda, voce, importa, finita, elenco, scheda, riavvia: async () => { await k!.chiudi(); k = await crea() } }
}
const A = 'https://uno.test/a', ASURA = 'https://asurascans.com/comics/paper-tiger'

test('importare: avanzamento, voto, stato e sorgente; copertina e capitoli arrivano dopo, senza scaricare nulla', async (t) => {
  const x = await nuova(t), r = await x.importa(csv({ t: 'Kite Mail', v: '7.5', c: '3.0', il: '2026-09-12 16:56:07 UTC', u: A, note: 'bella' }))
  assert.equal(r.nuove, 1); const s = await x.scheda('Kite Mail')
  assert.equal(s.voto, 7.5); assert.equal(s.note, 'bella'); assert.equal(s.copertina, 'https://uno.test/cop/a'); assert.deepEqual(s.titoliAlt, ['Sito a', 'Alt a']); assert.deepEqual(s.collegamenti.map((c: any) => c.sito), ['uno'])
  assert.deepEqual(s.capitoli.map((c: any) => [c.numero, c.lettoIl]), [['5', null], ['4', null], ...['3', '2', '1'].map((n) => [n, Date.UTC(2026, 8, 12, 16, 56, 7)])])
  const e = (await x.elenco())[0]; assert.equal(e.letto, '3'); assert.equal(e.daLeggere, 2); assert.equal((await x.chiedi('GET', '/api/coda')).j.righe.length, 0); assert.equal((await x.chiedi('GET', '/api/novita')).j.righe.length, 0)
})
test('importare due volte non crea doppioni e non riporta indietro l’avanzamento', async (t) => {
  const x = await nuova(t), file = csv({ t: 'Kite Mail', v: '7', c: '2.0', u: A }, { t: 'Senza Sito', c: '9.0', sito: 'Lontano', u: 'https://lontano.test/z' })
  await x.importa(file); const id = (await x.scheda('Kite Mail')).id, quarto = (await x.scheda('Kite Mail')).capitoli.find((c: any) => c.numero === '4').id
  await x.chiedi('POST', '/api/capitoli/letti', { capitoli: [quarto], letto: true }); await x.chiedi('PATCH', `/api/serie/${id}`, { voto: 9.5, stato: 'pausa' })
  const g = await x.guarda(file); assert.deepEqual(g.map((v) => v.gia?.letto), ['4', '9'])
  const r = await x.importa(file); assert.equal(r.nuove, 0); assert.equal(r.avanzate, 0); assert.equal((await x.elenco()).length, 2); assert.equal((await x.chiedi('GET', '/api/importa')).j.totale, 0) // i siti non si rileggono
  const s = await x.scheda('Kite Mail'); assert.equal(s.voto, 9.5); assert.equal(s.stato, 'pausa'); assert.equal((await x.elenco()).find((y) => y.id === id).letto, '4')
  assert.equal((await x.importa(csv({ t: 'Kite Mail', c: '5.0', u: A }))).avanzate, 1); assert.equal((await x.elenco()).find((y) => y.id === id).letto, '5')
})
test('un sito a mano si collega dal solo indirizzo, senza chiedergli nulla', async (t) => {
  const x = await nuova(t); await x.importa(csv({ t: 'Paper Tiger', c: '201.0', sito: 'Asura Scans', u: ASURA }))
  const s = await x.scheda('Paper Tiger'); assert.deepEqual(s.collegamenti.map((c: any) => [c.sito, c.modo, c.indirizzo]), [['asura', 'mano', ASURA]]); assert.equal((await x.elenco())[0].letto, '201'); assert.deepEqual(x.lette, [])
})
test('un sito che KomaHwa non segue: la serie entra lo stesso e l’indirizzo resta nelle note', async (t) => {
  const x = await nuova(t), r = await x.importa(csv({ t: 'Senza Sito', c: '9.0', note: 'mia', sito: 'Lontano', u: 'https://lontano.test/z' })); assert.equal(r.senzaSorgente, 1)
  const s = await x.scheda('Senza Sito'); assert.deepEqual(s.collegamenti, []); assert.equal(s.note, 'mia\nDa Kenmei: Lontano, https://lontano.test/z')
  // Poi si collega una sorgente: i capitoli fino al 9 risultano letti.
  assert.equal((await x.chiedi('POST', `/api/serie/${s.id}/collegamenti`, { sito: 'uno', ref: 'a' })).stato, 200); const d = await x.scheda('Senza Sito'); assert.equal(d.copertina, 'https://uno.test/cop/a'); assert.ok(d.capitoli.every((c: any) => c.lettoIl !== null))
})
test('stesso titolo già in libreria: si propone di unire, e si può tenere a parte', async (t) => {
  const x = await nuova(t); await x.importa(csv({ t: 'Kite Mail', u: A })); const file = csv({ t: 'kite  mail', c: '2.0', u: 'https://due.test/b' })
  assert.equal((await x.guarda(file))[0].gia.certa, false); await x.importa(file); assert.equal((await x.elenco()).length, 1); assert.deepEqual((await x.elenco())[0].siti, ['uno', 'due'])
  await x.importa(csv({ t: 'Kite Mail', sito: 'Lontano' }), { aParte: true }); assert.equal((await x.elenco()).length, 2)
})
test('stessa serie due volte nel file: una sola in libreria, con il capitolo più avanti', async (t) => {
  const x = await nuova(t); await x.importa(csv({ t: 'Kite Mail', c: '4.0', u: A }, { t: 'Altro Nome', c: '2.0', u: A }, { t: 'Kite Mail', c: '3.0', u: 'https://due.test/b' }))
  assert.equal((await x.elenco()).length, 1); assert.equal((await x.elenco())[0].letto, '4'); assert.deepEqual((await x.elenco())[0].siti, ['uno', 'due'])
})
test('sito che non risponde: la serie resta e si completa al riavvio', async (t) => {
  const x = await nuova(t); x.giu.add('uno'); await x.importa(csv({ t: 'Kite Mail', c: '3.0', u: A })); assert.equal((await x.scheda('Kite Mail')).copertina, null)
  x.giu.clear(); await x.riavvia(); await x.finita(); const s = await x.scheda('Kite Mail'); assert.equal(s.copertina, 'https://uno.test/cop/a'); assert.equal(s.capitoli.length, 5)
})
test('prima di importare in una libreria già piena se ne salva una copia', async (t) => {
  const x = await nuova(t), copie = () => { try { return readdirSync(join(x.dati, 'copie')) } catch { return [] } }
  await x.importa(csv({ t: 'Kite Mail', u: A })); assert.equal(copie().length, 0); await x.importa(csv({ t: 'Paper Fox' })); assert.equal(copie().length, 1); assert.match(copie()[0]!, /^prima-dell-importazione-.*\.db$/)
})
test('righe non valide rifiutate senza importare le altre', async (t) => {
  const x = await nuova(t), buona = { titolo: 'A', stato: 'lettura', etichette: [] }
  for (const no of [{ ...buona, titolo: '' }, { ...buona, stato: 'boh' }, { ...buona, voto: 7.3 }, { ...buona, letto: 'x' }, { ...buona, altro: 1 }]) assert.equal((await x.chiedi('POST', '/api/importa', { voci: [buona, no], scarica: 'nuovi' })).stato, 400, JSON.stringify(no))
  assert.equal((await x.chiedi('POST', '/api/importa', { voci: [buona], scarica: 'tutto' })).stato, 400); assert.deepEqual(await x.elenco(), [])
})

// ---- Ricerca su tutte le fonti
test('ricerca: nome identico proposto, nomi simili a parte, siti già collegati saltati', async (t) => {
  const x = await nuova(t); x.trova.uno = (q) => q === 'Kite Mail' ? [{ ref: 'a', titolo: 'Kite  mail!' }, { ref: 'b', titolo: 'Kite Mail Returns' }] : []; x.trova.due = (q) => q === 'Kite Mail' ? [{ ref: 'k', titolo: 'Altro', titoliAlt: ['KITE MAIL'] }] : [{ ref: 'z', titolo: 'Zeppelin' }]
  const r = await x.cercaTutto([{ riga: 1, titolo: 'Kite Mail', salta: [] }, { riga: 2, titolo: 'Senza Sito', salta: ['uno'] }])
  const di = (riga: number, sito: string) => r.trovate.find((y: any) => y.riga === riga && y.sito === sito)
  assert.deepEqual([di(1, 'uno').esatte.map((s: any) => s.ref), di(1, 'uno').simili.map((s: any) => s.ref)], [['a'], ['b']]); assert.deepEqual(di(1, 'due').esatte.map((s: any) => s.ref), ['k']); assert.equal(di(1, 'uno').alternativo, undefined); assert.equal(di(1, 'due').alternativo, true)
  assert.equal(di(2, 'uno'), undefined); assert.deepEqual(di(2, 'due').simili.map((s: any) => s.ref), ['z']); assert.equal(r.totale, 2); assert.equal(r.fatte, 2); assert.deepEqual(r.finite.toSorted(), [1, 2])
})
test('ricerca: fra più voci con lo stesso nome si propone solo quella che ha proprio quel titolo', async (t) => {
  const x = await nuova(t); x.trova.uno = () => [{ ref: 'b', titolo: 'Kite Mail (Volume)', titoliAlt: ['Kite Mail'] }, { ref: 'a', titolo: 'Kite Mail' }]; x.trova.due = () => ['k', 'z'].map((ref) => ({ ref, titolo: 'Kite Mail' }))
  const r = await x.cercaTutto([{ riga: 1, titolo: 'Kite Mail', salta: [] }]), di = (s: string) => r.trovate.find((y: any) => y.sito === s); assert.deepEqual([di('uno').esatte.map((s: any) => s.ref), di('uno').simili.map((s: any) => s.ref)], [['a'], ['b']]); assert.equal(di('due').esatte.length, 2)
})
test('ricerca: un sito che risponde troppo lentamente si lascia in pace e lo si dice', async (t) => {
  const x = await nuova(t); let n = 0; x.trova.uno = () => { n++; x.orologio.avanti += 10_000; return [] }
  const r = await x.cercaTutto([1, 2, 3, 4, 5, 6, 7].map((riga) => ({ riga, titolo: 'Serie ' + riga, salta: ['due'] }))); assert.equal(n, 4); assert.match(r.errori[0].messaggio, /lentamente/); assert.equal(r.fatte, r.totale)
})
test('ricerca: un sito che non risponde si salta e lo si dice; una ricerca nuova ferma la vecchia', async (t) => {
  const x = await nuova(t); x.giu.add('due'); x.trova.uno = () => [{ ref: 'a', titolo: 'Kite Mail' }]
  const r = await x.cercaTutto([1, 2, 3, 4, 5].map((riga) => ({ riga, titolo: 'Kite Mail', salta: [] }))); assert.deepEqual(r.errori.map((e: any) => e.sito), ['due']); assert.equal(r.trovate.length, 5); assert.equal(r.fatte, r.totale)
  assert.equal((await x.chiedi('DELETE', '/api/importa/cerca')).stato, 200); assert.deepEqual((await x.chiedi('GET', '/api/importa/cerca?da=0')).j.trovate, [])
})
test('importare con più fonti: si collegano tutte, una per sito, e una già di un’altra serie si salta', async (t) => {
  const x = await nuova(t), D = 'https://due.test/k'
  await x.importa(csv({ t: 'Kite Mail', c: '2.0', u: A }), { altre: [D, 'https://uno.test/b'] }); let s = await x.scheda('Kite Mail')
  assert.deepEqual(s.collegamenti.map((c: any) => c.sito), ['uno', 'due']); assert.equal((await x.elenco())[0].letto, '2')
  await x.importa(csv({ t: 'Senza Sito', c: '3.0', sito: 'Lontano', u: 'https://lontano.test/z' }), { altre: ['https://uno.test/b', D] }); s = await x.scheda('Senza Sito')
  assert.deepEqual(s.collegamenti.map((c: any) => c.sito), ['uno']); assert.equal(s.note, null); assert.equal(s.copertina, 'https://uno.test/cop/b')
  assert.equal((await x.chiedi('POST', '/api/importa', { voci: [{ titolo: 'x', stato: 'lettura', etichette: [], altre: ['https://boh.test/1'] }], scarica: 'nuovi' })).stato, 400)
})
test('reimportando si aggiungono le fonti nuove alla serie che c’è già', async (t) => {
  const x = await nuova(t), file = csv({ t: 'Kite Mail', c: '2.0', u: A }); await x.importa(file); assert.deepEqual((await x.guarda(file))[0].gia.siti, ['uno'])
  const r = await x.importa(file, { altre: ['https://due.test/k'] }); assert.equal(r.nuove, 0); assert.equal(r.collegate, 1); assert.equal((await x.elenco()).length, 1); assert.deepEqual((await x.scheda('Kite Mail')).collegamenti.map((c: any) => c.sito), ['uno', 'due'])
})
test('sito a mano seguito da solo: i capitoli arrivano, si salvano a mano e non si mettono in coda', async (t) => {
  const x = await nuova(t); await x.importa(csv({ t: 'Lantern', c: '4.0', u: 'https://tre.test/l' })); const s = await x.scheda('Lantern')
  assert.equal(s.collegamenti[0].modo, 'mano'); assert.equal(s.capitoli.length, 5); assert.equal(s.capitoli[0].copie[0].stato, 'da salvare a mano'); assert.equal((await x.elenco())[0].daLeggere, 1); assert.equal((await x.chiedi('GET', '/api/coda')).j.righe.length, 0)
  assert.deepEqual((await x.chiedi('GET', '/api/fonti')).j.fonti.filter((f: any) => f.segue).map((f: any) => f.id), ['tre']); assert.ok((await x.chiedi('GET', '/api/cerca?q=x')).x.body.trim().split('\n').flatMap((y: string) => JSON.parse(y).trovate ?? []))
})
test('ricerca: chi non ha il titolo si riprova con gli altri nomi della serie, e quello che esce va confermato', async (t) => {
  const x = await nuova(t), chiesti: string[] = []; x.trova.uno = (q) => q === 'Kite Mail' ? [{ ref: 'a', titolo: 'Carta Volante', titoliAlt: ['Kite Mail', 'Posta Aquilone'] }] : []
  x.trova.due = (q) => { chiesti.push(q); return q === 'Posta Aquilone' ? [{ ref: 'k', titolo: 'Posta Aquilone' }, { ref: 'z', titolo: 'Posta Aquilone Due' }] : [] }
  const r = await x.cercaTutto([{ riga: 1, titolo: 'Kite Mail', salta: [] }, { riga: 2, titolo: 'Ignota', salta: ['uno'] }]), due = r.trovate.filter((y: any) => y.sito === 'due')
  assert.deepEqual(chiesti.toSorted(), ['Carta Volante', 'Ignota', 'Kite Mail', 'Posta Aquilone']); assert.equal(due.length, 1); assert.deepEqual([due[0].riga, due[0].alternativo, due[0].esatte.map((s: any) => s.ref)], [1, true, ['k']])
})
test('ricerca: una voce simile che ha un altro nome della serie diventa una proposta, senza richiederla', async (t) => {
  const x = await nuova(t); let n = 0; x.trova.uno = () => [{ ref: 'a', titolo: 'Carta Volante', titoliAlt: ['Kite Mail'] }]; x.trova.due = () => { n++; return [{ ref: 'k', titolo: 'Carta Volante' }] }
  const r = await x.cercaTutto([{ riga: 1, titolo: 'Kite Mail', salta: [] }]), due = r.trovate.filter((y: any) => y.sito === 'due'); assert.equal(n, 1); assert.deepEqual(due.at(-1).esatte.map((s: any) => s.ref), ['k']); assert.equal(due.at(-1).alternativo, true)
})
test('ricerca: si vede quali titoli sono finiti e quali in corso, pochi alla volta', async (t) => {
  const x = await nuova(t); let libera = () => {}; const attesa = new Promise<void>((ok) => { libera = ok }); x.trova.due = async (q) => { if (q === 'Serie 2') await attesa; return [] }
  const righe = [...Array(12)].map((_, i) => ({ riga: i + 1, titolo: `Serie ${i + 1}`, salta: ['tre'] })), _ = x.cerca(righe); await attendi(60)
  const r = (await x.chiedi('GET', '/api/importa/cerca?da=0')).j; assert.equal(r.inCorso, true); assert.deepEqual(r.finite, [1]); assert.equal(r.fatte, 1); assert.deepEqual(r.attive.map((y: any) => y.riga), [2, 3, 4, 5, 6, 7]); assert.deepEqual(r.attive[0], { riga: 2, siti: ['due'], altriNomi: false })
  libera(); for (let i = 0; i < 200 && (await x.chiedi('GET', '/api/importa/cerca?da=0')).j.inCorso; i++) await attendi(5); const f = (await x.chiedi('GET', '/api/importa/cerca?da=0')).j; assert.equal(f.fatte, 12); assert.deepEqual(f.attive, [])
})
test('confermando una serie alla volta si salva una copia sola della libreria', async (t) => {
  const x = await nuova(t); await x.importa(csv({ t: 'Kite Mail', u: A })); await x.apri(csv({ t: 'Paper Fox' }))
  for (const n of ['Paper Fox', 'Old Bell', 'Dry Well']) await x.importa(csv({ t: n })); assert.equal((await x.elenco()).length, 4); assert.equal(readdirSync(join(x.dati, 'copie')).length, 1)
  await x.apri(csv({ t: 'Altra' })); await x.importa(csv({ t: 'Altra' })); assert.equal(readdirSync(join(x.dati, 'copie')).length, 2)
})
test('ricerca: un sito lento non trattiene i titoli, e i suoi risultati si aggiungono dopo', async (t) => {
  const x = await nuova(t); let n = 0, libera = () => {}; const attesa = new Promise<void>((ok) => { libera = ok }); x.trova.uno = (q) => [{ ref: 'a', titolo: q }]; x.trova.due = async (q) => { if (n++) await attesa; return [{ ref: 'k', titolo: q }] }
  x.cerca([1, 2, 3].map((riga) => ({ riga, titolo: `Serie ${riga}`, salta: ['tre'] }))); const stato = async () => (await x.chiedi('GET', '/api/importa/cerca?da=0')).j
  await attendi(100); assert.deepEqual((await stato()).finite, [1]); await attendi(4100); let r = await stato(); assert.deepEqual(r.finite.toSorted(), [1, 2, 3]); assert.deepEqual(r.lenti, ['due']); assert.equal(r.inCorso, true); assert.equal(r.trovate.filter((y: any) => y.sito === 'due').length, 1)
  libera(); for (let i = 0; i < 200 && (r = await stato()).inCorso; i++) await attendi(5); assert.equal(r.inCorso, false); assert.equal(r.trovate.filter((y: any) => y.sito === 'due').length, 3)
})
test('ricerca: un sito finisce un titolo, altri nomi compresi, prima di passare ai successivi', async (t) => {
  const x = await nuova(t), chiesti: string[] = []; x.trova.uno = (q) => [{ ref: 'a', titolo: 'Vero ' + q, titoliAlt: [q, 'Terzo ' + q] }]; x.trova.due = async (q) => { chiesti.push(q); await attendi(5); return [] }
  await x.cercaTutto([1, 2, 3, 4].map((riga) => ({ riga, titolo: `S${riga}`, salta: [] }))); assert.equal(chiesti.length, 12); assert.ok(chiesti.indexOf('Terzo S1') < chiesti.indexOf('S3'), chiesti.join()); assert.ok(chiesti.indexOf('Terzo S2') < chiesti.indexOf('Vero S3'), chiesti.join())
})

// ---- Il lavoro resta nel motore: si può chiudere la pagina
test('lavoro: file, scelte e serie confermate si ritrovano, anche dopo un riavvio', async (t) => {
  const x = await nuova(t); x.trova.due = (q) => [{ ref: 'k', titolo: q }]; const l = await x.apri(csv({ t: 'Kite Mail', c: '3.0', u: A }, { t: 'Paper Fox', c: '2.0' }), 'elenco.csv'); assert.equal(l.lavoro.nome, 'elenco.csv'); assert.deepEqual(l.lavoro.righe.map((r: any) => [r.riga, r.titolo]), [[1, 'Kite Mail'], [2, 'Paper Fox']])
  await x.ricercaFinita(); assert.equal((await x.chiedi('PATCH', '/api/importa/lavoro', { scarica: 'avvisa', scelte: [{ riga: 2, dati: { scelta: false, letto: '7' } }] })).stato, 200)
  const [prima] = await x.guarda(csv({ t: 'Kite Mail', c: '3.0', u: A })); assert.equal((await x.chiedi('POST', '/api/importa', { voci: [x.voce(prima)], scarica: 'avvisa', righe: [1] })).stato, 200); await x.finita()
  const guarda = async () => { const y = await x.lavoro(), s = await x.stato(); assert.equal(y.id, l.lavoro.id); assert.equal(y.scarica, 'avvisa'); assert.deepEqual(y.scelte, { 2: { scelta: false, letto: '7' } }); assert.deepEqual(s.importate, [1]); assert.equal(s.somma.nuove, 1); assert.equal(s.lavoro, y.id); assert.deepEqual(s.finite.toSorted(), [1, 2]); assert.equal(s.inCorso, false); assert.deepEqual(s.trovate.map((z: any) => [z.riga, z.sito]).toSorted(), [[1, 'due'], [2, 'due']]) }
  await guarda(); await x.riavvia(); await guarda()
  assert.equal((await x.chiedi('DELETE', '/api/importa/lavoro')).stato, 200); assert.equal(await x.lavoro(), null); await x.riavvia(); assert.equal(await x.lavoro(), null)
})
test('lavoro: riavviando a metà la ricerca riparte dai titoli che mancano; se era ferma resta ferma', async (t) => {
  const x = await nuova(t); let chiesti: string[] = [], libera = () => {}, blocca = true; const attesa = new Promise<void>((ok) => { libera = ok }); x.trova.uno = async (q) => { chiesti.push(q); if (blocca && q === 'Serie 2') await attesa; return [{ ref: 'a', titolo: q }] }
  const righe = Array.from({ length: 9 }, (_, i) => ({ t: `Serie ${i + 1}` })); await x.apri(csv(...righe)); for (let i = 0; i < 100 && (await x.stato()).fatte < 1; i++) await attendi(5); setTimeout(() => { blocca = false; libera() }, 20); await x.riavvia(); const s = await x.ricercaFinita()
  assert.equal(s.fatte, 9); assert.equal(s.totale, 9); assert.equal(chiesti.filter((q) => q === 'Serie 1').length, 1); assert.equal(s.trovate.filter((y: any) => y.sito === 'uno').length, 9)
  x.trova.uno = async (q) => { chiesti.push(q); await attendi(40); return [{ ref: 'a', titolo: q }] }
  await x.apri(csv(...righe)); assert.equal((await x.chiedi('DELETE', '/api/importa/cerca')).stato, 200); await x.riavvia(); await attendi(30); const f = await x.stato(); assert.equal(f.inCorso, false); assert.ok(f.fatte < 9); chiesti = []
  assert.equal((await x.chiedi('POST', '/api/importa/riprendi')).stato, 200); assert.equal((await x.ricercaFinita()).fatte, 9); assert.equal(chiesti.length, 9 - f.fatte)
})
test('lavoro: file sbagliato rifiutato senza perdere quello aperto; la libreria sa a che punto è', async (t) => {
  const x = await nuova(t); assert.equal((await x.chiedi('GET', '/api/importa')).j.lavoro, undefined); await x.apri(csv({ t: 'Kite Mail' }, { t: 'Paper Fox' })); await x.ricercaFinita(); const id = (await x.lavoro()).id
  assert.equal((await x.chiedi('POST', '/api/importa/lavoro', { nome: 'x', testo: 'ciao' })).stato, 400); assert.equal((await x.lavoro()).id, id); assert.deepEqual((await x.chiedi('GET', '/api/importa')).j.lavoro, { inCorso: false, fatte: 2, totale: 2, restano: 2 })
  writeFileSync(join(x.dati, 'importazione.json'), 'rotto{'); assert.equal((await x.chiedi('PATCH', '/api/importa/lavoro', { scelte: [{ riga: 1 }] })).stato, 400)
})
