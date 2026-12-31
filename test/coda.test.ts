import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as attendi } from 'node:timers/promises'
import { creaArchivio, type Archivio } from '../motore/archivio.ts'
import { creaCoda } from '../motore/coda.ts'
import { apriDb } from '../motore/db.ts'
import { ErroreSorgente, type Rete } from '../motore/rete.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import type { Sito } from '../comune/tipi.ts'
import { campione, cartella } from './aiuti.ts'

const JPG = campione('a.jpg'), HTML = new TextEncoder().encode('<html>errore</html>')
type Opz = { immagine?: (url: string, n: number) => Uint8Array | Promise<Uint8Array>; spazio?: () => number; larghezza?: number; attese?: number[] }

async function banco(t: TestContext, o: Opz = {}) {
  const c = join(cartella(t), 'Archivio'), vero = creaArchivio(c); await vero.inizializza()
  const archivio: Archivio = { ...vero, spazioLibero: async () => o.spazio?.() ?? 1e12 }
  const db = apriDb(':memory:'), richieste: string[] = []
  db.exec("INSERT INTO serie (id, titolo) VALUES (1, 'Prova'); INSERT INTO collegamento (serie, sito, ref) VALUES (1, 'flame', 'p'), (1, 'drake', 'p')")
  const rete: Rete = { async chiedi(_, url) { richieste.push(url); return { corpo: await (o.immagine?.(url, richieste.length) ?? JPG), tipo: 'image/jpeg', daCache: false } }, async invia() {} }
  const finta = (sito: Sito): Sorgente => ({ sito, domini: ['a.test'], riconosci: () => null, cerca: async () => [], serie: async () => { throw new Error() }, capitoli: async () => [], pagine: async (r) => [0, 1, 2].map((i) => ({ url: `https://a.test/${sito}/${r}/${i}`, larghezza: o.larghezza ?? 37, altezza: 53 })) })
  const sorgenti = new Map([['flame', finta('flame')], ['drake', finta('drake')]]), crea = () => creaCoda({ db, archivio, rete, sorgenti, ora: Date.now, attese: o.attese ?? [0, 0, 0] })
  let coda = crea(); t.after(async () => { await coda.ferma(); db.close() })
  let n = 0
  const copia = (sito: Sito = 'flame', accesso = 'libero') => { n++; db.exec(`INSERT INTO capitolo (id, serie, numero, ordine) VALUES (${n}, 1, '${n}', ${n}); INSERT INTO copia (id, capitolo, sito, ref, indirizzo, accesso) VALUES (${n}, ${n}, '${sito}', 'c${n}', 'https://a.test/c${n}', '${accesso}')`); return n }
  const stato = (id: number) => db.prepare('SELECT stato FROM copia WHERE id = ?').get(id)?.stato
  const riga = (id: number) => db.prepare('SELECT * FROM coda WHERE copia = ?').get(id)
  const parziali = () => existsSync(join(c, 'Prova')) ? readdirSync(join(c, 'Prova')).filter((x) => x.startsWith('.parziale')) : []
  const capitoli = () => existsSync(join(c, 'Prova')) ? readdirSync(join(c, 'Prova')).filter((x) => /^\d/.test(x)) : []
  return { db, c, sorgenti, finta, richieste, copia, stato, riga, parziali, capitoli, get coda() { return coda }, riavvia() { coda = crea(); return coda } }
}
async function finche(f: () => unknown, cosa = '') { for (let i = 0; i < 400; i++) { if (f()) return; await attendi(5) } assert.fail('Attesa scaduta ' + cosa + f) }

test('un capitolo di tre pagine viene archiviato', async (t) => {
  const b = await banco(t), k = b.copia()
  b.coda.avvia(); b.coda.aggiungi(k); await finche(() => b.stato(k) === 'archiviata')
  assert.equal(b.db.prepare('SELECT count(*) n FROM pagina WHERE copia = ?').get(k)?.n, 3)
  assert.deepEqual(b.capitoli(), ['0001 [flame]']); assert.equal(b.riga(k), undefined)
  assert.equal(b.db.prepare('SELECT cartella FROM serie').get()?.cartella, 'Prova')
  assert.equal(b.db.prepare('SELECT cartella FROM copia').get()?.cartella, 'Prova/0001 [flame]')
})

test('una pagina che è HTML: errore dopo tre tentativi e archivio vuoto', async (t) => {
  const b = await banco(t, { immagine: (u) => u.endsWith('/1') ? HTML : JPG }), k = b.copia()
  b.coda.avvia(); b.coda.aggiungi(k); await finche(() => b.stato(k) === 'errore')
  assert.equal(b.richieste.filter((u) => u.endsWith('/1')).length, 3)
  assert.match(String(b.riga(k)?.errore), /pagina 2/); assert.deepEqual([b.capitoli(), b.parziali()], [[], []])
})

test('misure diverse da quelle dichiarate: errore, e riprova ricomincia da capo', async (t) => {
  const o: Opz = { larghezza: 900 }, b = await banco(t, o), k = b.copia()
  b.coda.avvia(); b.coda.aggiungi(k); await finche(() => b.stato(k) === 'errore'); assert.deepEqual(b.capitoli(), [])
  o.larghezza = 37; b.coda.riprova(k); await finche(() => b.stato(k) === 'archiviata')
})

test('fermata a metà e riavviata, si completa senza resti', async (t) => {
  let sblocca = () => {}
  const b = await banco(t, { immagine: (_, n) => n === 2 ? new Promise((r) => { sblocca = () => r(JPG) }) : JPG }), k = b.copia()
  b.coda.avvia(); b.coda.aggiungi(k); await finche(() => b.richieste.length === 2); assert.equal(b.stato(k), 'in corso')
  const f = b.coda.ferma(); sblocca(); await f
  assert.equal(b.stato(k), 'in coda'); assert.equal(b.richieste.length, 2); assert.deepEqual([b.parziali(), b.capitoli()], [[], []])
  b.riavvia().avvia(); await finche(() => b.stato(k) === 'archiviata')
})

test('dopo una chiusura improvvisa il capitolo riparte e i resti spariscono', async (t) => {
  const b = await banco(t), k = b.copia()
  b.coda.aggiungi(k); b.db.exec("UPDATE copia SET stato = 'in corso'"); mkdirSync(join(b.c, 'Prova', '.parziale-vecchia'), { recursive: true })
  b.coda.avvia(); await finche(() => b.stato(k) === 'archiviata'); assert.deepEqual(b.parziali(), [])
})

test('un sito bloccato va in pausa, gli altri continuano, e la pausa resta dopo il riavvio', async (t) => {
  let chiuso = true
  const b = await banco(t, { immagine: (u) => { if (chiuso && u.includes('/flame/')) throw new ErroreSorgente('bloccata', 'a.test non accetta richieste'); return JPG } })
  const f1 = b.copia(), f2 = b.copia(), d = b.copia('drake')
  b.coda.avvia(); for (const k of [f1, f2, d]) b.coda.aggiungi(k)
  await finche(() => b.stato(d) === 'archiviata' && b.coda.stato().pause.length)
  assert.deepEqual(b.coda.stato().pause, [{ sito: 'flame', motivo: 'a.test non accetta richieste' }])
  assert.equal(b.richieste.filter((u) => u.includes('/flame/')).length, 1); assert.equal(b.stato(f1), 'in coda')
  await b.coda.ferma(); b.riavvia().avvia(); await attendi(30)
  assert.equal(b.richieste.filter((u) => u.includes('/flame/')).length, 1)
  chiuso = false; b.coda.riprendi('flame'); await finche(() => b.stato(f1) === 'archiviata' && b.stato(f2) === 'archiviata')
})

test('con poco spazio la coda si ferma e riparte quando torna', async (t) => {
  let libero = 4e9
  const b = await banco(t, { spazio: () => libero }), k = b.copia()
  b.coda.avvia(); b.coda.aggiungi(k); await finche(() => b.coda.stato().ferma === 'spazio')
  assert.equal(b.richieste.length, 0); assert.equal(b.stato(k), 'in coda')
  libero = 1e12; b.coda.avvia(); await finche(() => b.stato(k) === 'archiviata'); assert.equal(b.coda.stato().ferma, null)
})

test('un capitolo a pagamento o già archiviato non entra in coda', async (t) => {
  const b = await banco(t), p = b.copia('flame', 'pagamento'), a = b.copia()
  b.db.exec(`UPDATE copia SET stato = 'archiviata' WHERE id = ${a}`)
  b.coda.avvia(); b.coda.aggiungi(p); b.coda.aggiungi(a); b.coda.riprova(p); await attendi(20)
  assert.equal(b.richieste.length, 0); assert.equal(b.stato(p), 'disponibile'); assert.equal(b.stato(a), 'archiviata')
})

test('senza rete i capitoli restano in coda, non finiscono in errore', async (t) => {
  let giu = true
  const b = await banco(t, { immagine: () => { if (giu) throw new ErroreSorgente('rete', 'non risponde'); return JPG } }), k = b.copia()
  b.coda.avvia(); b.coda.aggiungi(k); await finche(() => b.richieste.length > 6); assert.notEqual(b.stato(k), 'errore')
  giu = false; await finche(() => b.stato(k) === 'archiviata')
})

test('un limite fa aspettare il tempo chiesto senza contare come tentativo', async (t) => {
  const b = await banco(t, { immagine: (_, n) => { if (n <= 4) throw new ErroreSorgente('limite', 'aspetta', n === 4 ? 80 : 0); return JPG } }), k = b.copia()
  b.coda.avvia(); b.coda.aggiungi(k); await finche(() => b.richieste.length === 4); const t0 = Date.now()
  await finche(() => b.stato(k) === 'archiviata'); assert.ok(Date.now() - t0 >= 70)
})

test('eliminare la serie durante il download non lascia capitoli orfani', async (t) => {
  let sblocca = () => {}
  const b = await banco(t, { immagine: (_, n) => n === 3 ? new Promise((r) => { sblocca = () => r(JPG) }) : JPG }), k = b.copia()
  b.coda.avvia(); b.coda.aggiungi(k); await finche(() => b.richieste.length === 3)
  b.db.exec('DELETE FROM serie'); sblocca(); await finche(() => !b.parziali().length); await b.coda.ferma(); assert.deepEqual([b.parziali(), b.capitoli()], [[], []])
})

test('un limite ferma tutto il sito, non solo il capitolo che lo ha ricevuto', async (t) => {
  const b = await banco(t, { immagine: (_, n) => { if (n === 1) throw new ErroreSorgente('limite', 'aspetta', 100); return JPG } }), k1 = b.copia(), k2 = b.copia()
  b.coda.aggiungi(k1); b.coda.aggiungi(k2); b.coda.avvia(); await finche(() => b.richieste.length === 1)
  await attendi(50); assert.equal(b.richieste.length, 1, 'nessuna richiesta durante l’attesa')
  await finche(() => b.stato(k1) === 'archiviata' && b.stato(k2) === 'archiviata')
})

test('un capitolo con le pagine in disordine lascia il posto agli altri dopo l’attesa', async (t) => {
  let guasto = 0
  const b = await banco(t, { immagine: () => { if (!guasto++) throw Object.assign(new ErroreSorgente('limite', 'ordine', 60), { rimanda: true }); return JPG } }), k1 = b.copia(), k2 = b.copia(), k3 = b.copia()
  for (const k of [k1, k2, k3]) b.coda.aggiungi(k)
  b.coda.avvia(); await finche(() => guasto === 1); await attendi(30); assert.equal(guasto, 1, 'il sito aspetta lo stesso')
  await finche(() => b.stato(k2) === 'archiviata' && b.stato(k3) === 'archiviata')
  assert.equal(b.stato(k1), 'in coda'); const r = b.riga(k1) as { prossimo: number; tentativi: number }
  assert.ok(r.prossimo - Date.now() > 23 * 3600_000); assert.equal(r.tentativi, 0)
})

test('fonte tolta: i download in attesa tornano disponibili, l’archivio non cambia', async (t) => {
  const b = await banco(t), a = b.copia(), d = b.copia('drake'), h = b.copia('drake')
  b.coda.avvia(); b.coda.aggiungi(a); await finche(() => b.stato(a) === 'archiviata')
  await b.coda.ferma(); b.coda.aggiungi(d); assert.equal(b.stato(d), 'in coda')
  b.sorgenti.delete('drake'); b.sorgenti.delete('flame'); b.coda.fontiCambiate((s) => s === 'drake')
  assert.deepEqual([b.stato(a), b.stato(d), b.stato(h), b.riga(d)], ['archiviata', 'da salvare a mano', 'da salvare a mano', undefined])
  b.sorgenti.set('drake', b.finta('drake')); b.coda.fontiCambiate(() => false); assert.deepEqual([b.stato(a), b.stato(d)], ['archiviata', 'disponibile'])
})
test('l’errore di una fonte in pacchetto, con una propria copia della classe, mette in pausa il sito', async (t) => {
  const b = await banco(t, { immagine: () => { throw Object.assign(new Error('no'), { name: 'ErroreSorgente', motivo: 'bloccata' }) } }), k = b.copia()
  b.coda.avvia(); b.coda.aggiungi(k); await finche(() => b.coda.stato().pause.length); assert.equal(b.stato(k), 'in coda')
})
test('togliere dalla coda un capitolo in corso lo ferma e non lascia nulla nell’archivio', async (t) => {
  let k = 0; const b = await banco(t, { immagine: (_, n) => { if (n === 2) { assert.deepEqual(b.coda.avanzamento().get(k), { fatte: 1, totale: 3 }); b.coda.togli(k) } return JPG } }); k = b.copia(); const dopo = b.copia()
  b.coda.avvia(); b.coda.aggiungi(k); b.coda.aggiungi(dopo); await finche(() => b.stato(dopo) === 'archiviata')
  assert.equal(b.stato(k), 'disponibile'); assert.equal(b.riga(k), undefined); assert.deepEqual(b.capitoli(), ['0002 [flame]']); assert.deepEqual(b.parziali(), []); assert.equal(b.coda.avanzamento().size, 0)
})
test('pausa generale: nessun nuovo capitolo parte, resta anche dopo il riavvio, poi riprende', async (t) => {
  const b = await banco(t), k = b.copia(); b.coda.sospendi(true); b.coda.avvia(); b.coda.aggiungi(k); await attendi(40)
  assert.equal(b.stato(k), 'in coda'); assert.equal(b.richieste.length, 0); await b.coda.ferma(); b.riavvia().avvia(); await attendi(40)
  assert.equal(b.coda.stato().sospesa, true); assert.equal(b.stato(k), 'in coda'); b.coda.sospendi(false); await finche(() => b.stato(k) === 'archiviata')
})

test('le pagine si scaricano con la pausa chiesta dalla fonte', async (t) => {
  const pause: (number | undefined)[] = [], c = creaArchivio(join(cartella(t), 'A')); await c.inizializza()
  const b = await banco(t), rete: Rete = { async chiedi(_, _u, l) { pause.push(l.pausa); return { corpo: JPG, tipo: 'image/jpeg', daCache: false } }, async invia() {} }
  const coda = creaCoda({ db: b.db, archivio: c, rete, sorgenti: new Map([['flame', { ...b.finta('flame'), pausa: 2000 }]]), ora: Date.now }), k = b.copia()
  coda.avvia(); coda.aggiungi(k); await finche(() => b.stato(k) === 'archiviata'); await coda.ferma()
  assert.deepEqual(pause, [2000, 2000, 2000])
})

/** Capitoli di più serie. `nuovo`: trovato dal controllo delle uscite. */
function serie(b: Awaited<ReturnType<typeof banco>>, id: number, stato: string) {
  b.db.prepare("INSERT OR IGNORE INTO serie (id, titolo) VALUES (?, 'Prova ' || ?)").run(id, id); b.db.prepare('UPDATE serie SET stato = ? WHERE id = ?').run(stato, id)
  return (ordine: number, o: { letto?: boolean; nuovo?: boolean } = {}) => { const k = id * 100 + ordine; b.db.prepare('INSERT INTO capitolo (id, serie, numero, ordine, lettoIl, trovatoIl) VALUES (?, ?, ?, ?, ?, ?)').run(k, id, String(ordine), ordine, o.letto ? 1 : null, o.nuovo ? 1 : null); b.db.prepare("INSERT INTO copia (id, capitolo, sito, ref, indirizzo) VALUES (?, ?, 'flame', 'c' || ?, 'https://a.test/c')").run(k, k, k); return k }
}
const partiti = (b: Awaited<ReturnType<typeof banco>>) => [...new Set(b.richieste.map((u) => Number(u.split('/').at(-2)!.slice(1))))]

test('precedenza: nuovi e da leggere delle serie in lettura, poi le altre serie, poi i già letti', async (t) => {
  const b = await banco(t), a = serie(b, 2, 'lettura'), p = serie(b, 3, 'pausa')
  const letto = a(1, { letto: true }), indietro = a(2), ultimo = a(3, { letto: true }), pausa = p(1, { nuovo: true }), leggere = a(4), nuovo = a(5, { nuovo: true })
  for (const k of [letto, indietro, ultimo, pausa, leggere, nuovo]) b.coda.aggiungi(k)
  b.coda.avvia(); await finche(() => !b.db.prepare('SELECT 1 FROM coda').get())
  assert.deepEqual(partiti(b), [nuovo, leggere, pausa, letto, indietro, ultimo])
})

test('precedenza: chi arriva durante un download passa avanti senza interromperlo', async (t) => {
  let sblocca = () => {}
  const b = await banco(t, { immagine: (_, n) => n === 2 ? new Promise((r) => { sblocca = () => r(JPG) }) : JPG }), a = serie(b, 2, 'lettura'), uno = a(1, { letto: true }), due = a(2, { letto: true }), nuovo = a(3, { nuovo: true })
  b.coda.aggiungiMolte([uno, due]); b.coda.avvia(); await finche(() => b.richieste.length === 2)
  b.coda.aggiungi(nuovo); assert.equal(b.stato(uno), 'in corso'); sblocca(); await finche(() => !b.db.prepare('SELECT 1 FROM coda').get())
  assert.deepEqual(partiti(b), [uno, nuovo, due])
})

test('precedenza: segue lo stato della serie, e un capitolo rinviato non blocca gli altri', async (t) => {
  const b = await banco(t), a = serie(b, 2, 'lettura'), c = serie(b, 3, 'lettura'), prima = a(1), dopo = c(1), rinviato = c(2, { nuovo: true })
  b.coda.sospendi(true); b.coda.avvia(); b.coda.aggiungiMolte([prima, dopo, rinviato])
  b.db.prepare('UPDATE coda SET prossimo = ? WHERE copia = ?').run(Date.now() + 60_000, rinviato); b.db.exec("UPDATE serie SET stato = 'pausa' WHERE id = 2")
  b.coda.sospendi(false); await finche(() => b.stato(prima) === 'archiviata' && b.stato(dopo) === 'archiviata')
  assert.deepEqual(partiti(b), [dopo, prima]); assert.equal(b.stato(rinviato), 'in coda')
})
