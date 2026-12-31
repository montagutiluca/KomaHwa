import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { setTimeout as attendi } from 'node:timers/promises'
import { ErroreSorgente } from '../comune/errore.ts'
import type { Sito } from '../comune/tipi.ts'
import { creaAqua } from '../fonti/aqua.ts'
import { creaAtsumaru } from '../fonti/atsumaru.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import { creaArchivio } from '../motore/archivio.ts'
import { creaCoda, type Parita } from '../motore/coda.ts'
import { apriDb } from '../motore/db.ts'
import { creaLibreria } from '../motore/libreria.ts'
import { creaQualita } from '../motore/qualita.ts'
import type { Rete } from '../motore/rete.ts'
import { campione, cartella, jpegFinto, reteFinta } from './aiuti.ts'

const JPG = campione('a.jpg')
async function finche(f: () => unknown) { for (let i = 0; i < 600; i++) { if (f()) return; await attendi(5) } assert.fail('Attesa scaduta ' + f) }
/** Il sito `alfa` è lento, `beta` svelto e può aiutarlo. Ogni capitolo c'è su entrambi, salvo `solo`. */
async function banco(t: TestContext, o: { pari?: (serie: number) => Parita; prova?: (serie: number) => Promise<void>; guasto?: (ref: string) => Error | null } = {}) {
  const archivio = creaArchivio(join(cartella(t), 'A')); await archivio.inizializza(); const db = apriDb(':memory:'), presi: string[] = []
  let libera = () => {}; const fermo = new Promise<void>((r) => { libera = r })
  const rete: Rete = { async chiedi(sito, url) { if (sito === 'alfa') await fermo; const e = sito === 'beta' ? o.guasto?.(url.split('/').at(-2)!) : null; if (e) throw e; return { corpo: JPG, tipo: '', daCache: false } }, async invia() {} }
  const S = (sito: Sito, aiuta: Sito[]): Sorgente => ({ sito, aiuta, domini: ['a.test'], riconosci: () => null, cerca: async () => [], serie: async () => { throw new Error() }, capitoli: async () => [], pagine: async (r) => { presi.push(`${sito} ${r}`); return [{ url: `https://a.test/${r}/0` }] } })
  const coda = creaCoda({ db, archivio, rete, sorgenti: new Map([['alfa', S('alfa', [])], ['beta', S('beta', ['alfa'])]]), ora: Date.now, attese: [60_000], pari: (s) => o.pari?.(s) ?? 'si', ...(o.prova && { prova: o.prova }) })
  t.after(async () => { libera(); await coda.ferma(); db.close() })
  const serie = (id: number, stato = 'lettura') => { db.prepare('INSERT INTO serie (id, titolo, stato) VALUES (?, ?, ?)').run(id, 'S' + id, stato); for (const s of ['alfa', 'beta']) db.prepare('INSERT INTO collegamento (serie, sito, ref) VALUES (?, ?, ?)').run(id, s, 's' + id) }
  /** Copia su alfa = 10 × capitolo, su beta = 10 × capitolo + 1. */
  const cap = (id: number, s: number, x: { nuovo?: boolean; solo?: boolean; accesso?: string } = {}) => {
    db.prepare('INSERT INTO capitolo (id, serie, numero, ordine, trovatoIl) VALUES (?, ?, ?, ?, ?)').run(id, s, String(id), id, x.nuovo ? 1 : null)
    const k = db.prepare('INSERT INTO copia (id, capitolo, sito, ref, indirizzo, accesso) VALUES (?, ?, ?, ?, ?, ?)'); k.run(id * 10, id, 'alfa', 'c' + id, 'https://a.test/', 'libero'); if (!x.solo) k.run(id * 10 + 1, id, 'beta', 'c' + id, 'https://a.test/', x.accesso ?? 'libero'); return id * 10
  }
  const stato = (k: number) => db.prepare('SELECT stato FROM copia WHERE id = ?').get(k)?.stato, inCoda = () => db.prepare('SELECT copia FROM coda ORDER BY copia').all().map((r) => r.copia)
  /** Alfa comincia dal primo capitolo; solo dopo arrivano gli altri. */
  const parte = async (primo: number, altri: number[]) => { coda.aggiungi(primo); coda.avvia(); await finche(() => presi.length === 1); coda.aggiungiMolte(altri) }
  return { db, coda, presi, serie, cap, stato, inCoda, parte, libera: () => libera() }
}

test('prestito: il sito libero prende i capitoli in attesa dell’altro, ognuno una volta sola', async (t) => {
  const b = await banco(t); b.serie(1); const k = [1, 2, 3, 4].map((n) => b.cap(n, 1, n === 1 ? { nuovo: true } : {})); await b.parte(k[0]!, k.slice(1))
  await finche(() => b.inCoda().length === 1); assert.deepEqual(b.presi.toSorted(), ['alfa c1', 'beta c2', 'beta c3', 'beta c4'])
  assert.deepEqual([21, 31, 41].map(b.stato), ['archiviata', 'archiviata', 'archiviata']); assert.equal(b.stato(20), 'disponibile'); b.libera(); await finche(() => b.stato(10) === 'archiviata'); assert.equal(b.presi.length, 4)
})
test('prestito: restano dove sono i capitoli nuovi, quelli che l’altro non ha o non dà gratis e le serie con una sorgente scelta', async (t) => {
  const b = await banco(t); b.serie(1); b.serie(2); b.db.exec("UPDATE serie SET fonte = 'alfa' WHERE id = 2")
  b.coda.aggiungiMolte([b.cap(1, 1, { nuovo: true }), b.cap(2, 1, { nuovo: true }), b.cap(3, 1, { solo: true }), b.cap(4, 1, { accesso: 'pagamento' }), b.cap(5, 2)]); b.coda.avvia(); await finche(() => b.presi.length); await attendi(40)
  assert.deepEqual(b.presi, ['alfa c1']); assert.equal(b.inCoda().length, 5)
})
test('prestito: la qualità diversa non passa, quella ignota si prova una volta', async (t) => {
  const note = new Map<number, Parita>([[1, 'no'], [2, 'prova'], [3, 'prova']]), provate: number[] = []
  const b = await banco(t, { pari: (s) => note.get(s)!, prova: async (s) => { provate.push(s); if (s === 2) note.set(2, 'si') } }); for (const s of [1, 2, 3]) b.serie(s)
  await b.parte(b.cap(1, 1, { nuovo: true }), [b.cap(2, 1), b.cap(3, 2), b.cap(4, 3)]); await finche(() => b.stato(31) === 'archiviata' && provate.includes(3)); await attendi(40)
  assert.deepEqual(provate, [2, 3]); assert.deepEqual(b.presi.toSorted(), ['alfa c1', 'beta c3'])
})
test('prestito: segue la stessa precedenza della coda', async (t) => {
  const b = await banco(t); b.serie(1, 'pausa'); b.serie(2); b.serie(3); await b.parte(b.cap(2, 3, { nuovo: true }), [b.cap(1, 1), b.cap(3, 2)]); await finche(() => b.stato(11) === 'archiviata')
  assert.deepEqual(b.presi, ['alfa c2', 'beta c3', 'beta c1'])
})
test('prestito: se chi aiuta non riesce, il capitolo torna al suo posto e non si richiede', async (t) => {
  const b = await banco(t, { guasto: (r) => r === 'c2' ? new ErroreSorgente('formato', 'pagina cambiata') : null }); b.serie(1); await b.parte(b.cap(1, 1, { nuovo: true }), [b.cap(2, 1), b.cap(3, 1)])
  await finche(() => b.stato(31) === 'archiviata'); await attendi(40); assert.equal(b.stato(20), 'in coda'); assert.equal(b.stato(21), 'disponibile'); assert.deepEqual(b.inCoda(), [10, 20]); assert.equal(b.presi.filter((x) => x === 'beta c2').length, 1)
  b.libera(); await finche(() => b.stato(20) === 'archiviata')
})
test('prestito: chi aiuta e viene bloccato va in pausa, chi non risponde aspetta; nulla si perde', async (t) => {
  for (const [motivo, pausa] of [['bloccata', 1], ['rete', 0]] as const) {
    const b = await banco(t, { guasto: () => new ErroreSorgente(motivo, 'no') }); b.serie(1); await b.parte(b.cap(1, 1, { nuovo: true }), [b.cap(2, 1), b.cap(3, 1)]); await finche(() => b.presi.length === 2 && b.stato(20) === 'in coda'); await attendi(40)
    assert.deepEqual(b.inCoda(), [10, 20, 30], motivo); assert.equal(b.coda.stato().pause.length, pausa); assert.equal(b.presi.length, 2)
  }
})
test('prestito: chiudendo l’app a metà il capitolo torna alla sua copia', async (t) => {
  const b = await banco(t, { guasto: () => null, prova: async () => {} }); b.serie(1)
  const vero = b.presi; await b.parte(b.cap(1, 1, { nuovo: true }), [b.cap(2, 1)]); await finche(() => vero.includes('beta c2')); const f = b.coda.ferma(); b.libera(); await f
  assert.ok(b.stato(21) === 'archiviata' || (b.stato(21) === 'disponibile' && b.stato(20) === 'in coda'))
})
test('Atsumaru e Aqua Manga si aiutano, Aqua con due secondi fra le pagine', () => {
  const r = reteFinta(() => JPG).rete, q = creaAqua(r, Date.now), a = creaAtsumaru(r); assert.deepEqual([q.aiuta, a.aiuta, q.pausa], [['atsumaru'], ['aqua'], 2000])
})

/** Una serie su due siti, con un capitolo di `alfa` già in archivio. */
function misure(beta: { larghezza: number; altezza: number; byte: number }, x: { archiviato?: boolean } = {}) {
  const db = apriDb(':memory:'), l = creaLibreria({ db, ora: () => 1, manuale: () => false, accoda() {} }), T = (sito: string) => ({ sito, ref: 'x', titolo: 'A', titoliAlt: [], indirizzo: '' }), s = l.aggiungi(T('alfa'), 'avvisa'); l.collega(s, T('beta'))
  for (const k of ['alfa', 'beta']) l.aggiornaCapitoli(s, k, ['1', '2'].map((n) => ({ ref: n, numero: n, indirizzo: '' })))
  if (x.archiviato !== false) { const k = db.prepare("SELECT k.id FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE k.sito = 'alfa' AND c.numero = '1'").get()!.id as number; db.prepare("UPDATE copia SET stato = 'archiviata' WHERE id = ?").run(k); db.prepare("INSERT INTO pagina (copia, ordine, file, larghezza, altezza, impronta, byte) VALUES (?, 0, '001.jpg', 800, 8000, 'x', 1000000)").run(k) }
  const f = jpegFinto(beta.larghezza, beta.altezza), jpg = new Uint8Array(beta.byte); jpg.set(f.subarray(0, -2)); jpg.set([0xff, 0xd9], beta.byte - 2)
  const r = reteFinta(() => jpg), sorgenti = new Map(['alfa', 'beta'].map((sito) => [sito, { sito, domini: [], pagine: async (ref: string) => [{ url: `https://${sito}.test/${ref}` }] } as unknown as Sorgente]))
  return { db, l, s, r, q: creaQualita({ db, rete: r.rete, sorgenti, ora: () => 5, inPausa: () => false, bloccata() {} }) }
}
test('parità: si misura solo chi aiuta, sul capitolo già in archivio', async () => {
  const m = misure({ larghezza: 800, altezza: 8000, byte: 900_000 }); assert.equal(m.q.pari(m.s, 'en', 'alfa', 'beta'), 'prova'); await m.q.prova(m.s, 'en', 'alfa', 'beta')
  assert.deepEqual(m.r.richieste, ['https://beta.test/1']); assert.equal(m.q.pari(m.s, 'en', 'alfa', 'beta'), 'si'); assert.deepEqual(m.q.esiti(m.s).map((e) => [e.sito, e.punteggio]), [['alfa', 100], ['beta', 95]]); assert.equal(m.l.ordineFonti(m.s, 'en')[0], 'alfa')
})
test('parità: più stretta, molto più compressa o incompleta non è pari', async () => {
  for (const b of [{ larghezza: 720, altezza: 7200, byte: 900_000 }, { larghezza: 800, altezza: 8000, byte: 400_000 }, { larghezza: 800, altezza: 4000, byte: 500_000 }]) { const m = misure(b); await m.q.prova(m.s, 'en', 'alfa', 'beta'); assert.equal(m.q.pari(m.s, 'en', 'alfa', 'beta'), 'no', JSON.stringify(b)) }
})
test('parità: senza capitoli in archivio in comune si aspetta', () => { const m = misure({ larghezza: 800, altezza: 8000, byte: 100 }, { archiviato: false }); assert.equal(m.q.pari(m.s, 'en', 'alfa', 'beta'), 'no') })
