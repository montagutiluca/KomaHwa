process.env.TZ = 'Europe/Rome'
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as giro } from 'node:timers/promises'
import { ErroreSorgente } from '../comune/errore.ts'
import type { CapitoloTrovato, Sito } from '../comune/tipi.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import { creaAggiornamento } from '../motore/aggiornamento.ts'
import type { Coda } from '../motore/coda.ts'
import { apriDb } from '../motore/db.ts'
import { creaLibreria, type ModoScarica, type StatoLettura } from '../motore/libreria.ts'
import { creaUscite } from '../motore/uscite.ts'

const cap = (n: number, x: Partial<CapitoloTrovato> = {}): CapitoloTrovato => ({ ref: 'r' + n, numero: String(n), indirizzo: 'https://a.test/' + n, ...x })
function banco(t: TestContext) {
  const db = apriDb(':memory:'), m = { ora: +new Date('2026-12-24T14:10:00'), capitoli: {} as Record<string, CapitoloTrovato[]>, guasti: new Map<Sito, ErroreSorgente>(), letti: [] as string[], attesa: null as Promise<void> | null, uscite: undefined as Sorgente['uscite'] }, accodate: number[] = [], pause = new Map<Sito, string>()
  const coda = { stato: () => ({ sospesa: false, ferma: null, pause: [...pause].map(([sito, motivo]) => ({ sito, motivo })) }), pausa: (s: Sito, x: string) => { pause.set(s, x) }, aggiungi: (k: number) => { accodate.push(k); db.prepare("UPDATE copia SET stato = 'in coda' WHERE id = ?").run(k) } } as unknown as Coda
  const S = (sito: Sito): Sorgente => ({ sito, domini: [], riconosci: () => null, cerca: async () => [], serie: async () => { throw new Error() }, pagine: async () => [], capitoli: async (ref) => { m.letti.push(`${sito}/${ref}`); await m.attesa; const g = m.guasti.get(sito); if (g) throw g; return m.capitoli[`${sito}/${ref}`] ?? [] }, ...(sito === 'a' && m.uscite && { uscite: m.uscite }) })
  const sorgenti = new Map<Sito, Sorgente>(); const monta = () => { for (const s of ['a', 'b']) sorgenti.set(s, S(s)) }; monta()
  const libreria = creaLibreria({ db, ora: () => m.ora, manuale: () => false, accoda: (k) => coda.aggiungi(k) }), aggiorna = creaAggiornamento({ db, libreria, sorgenti, coda })
  let u = creaUscite({ db, ora: () => m.ora, sorgenti, coda, aggiorna, cambiata: () => {} }); t.after(async () => { await u.ferma(); db.close() })
  const serie = (nome: string, scarica: ModoScarica = 'nuovi', stato: StatoLettura = 'lettura', siti = ['a']) => {
    const id = libreria.aggiungi({ sito: siti[0]!, ref: nome, titolo: nome, titoliAlt: [], indirizzo: 'x' }, scarica); for (const s of siti.slice(1)) libreria.collega(id, { sito: s, ref: nome, titolo: nome, titoliAlt: [], indirizzo: 'x' })
    for (const s of siti) m.capitoli[`${s}/${nome}`] = [cap(1)]; libreria.aggiorna(id, siti.map((sito) => ({ sito, capitoli: m.capitoli[`${sito}/${nome}`]! }))); db.prepare('UPDATE serie SET stato = ? WHERE id = ?').run(stato, id); return id
  }
  return { db, m, monta, coda, pause, accodate, serie, get u() { return u }, riavvia: async () => { await u.ferma(); u = creaUscite({ db, ora: () => m.ora, sorgenti, coda, aggiorna, cambiata: () => {} }) } }
}
const calma = async () => { for (let i = 0; i < 20; i++) await giro() }

test('all’avvio si controlla solo se si è saltato un orario', async (t) => {
  const x = banco(t); x.serie('uno'); x.u.avvia(); await calma(); assert.deepEqual(x.m.letti, ['a/uno']); assert.equal(x.u.stato().prossimo, +new Date('2026-12-24T15:00:00')); assert.equal(x.u.stato().ultimo, x.m.ora)
  await x.riavvia(); x.m.ora += 40 * 60_000; x.u.avvia(); await calma(); assert.equal(x.m.letti.length, 1); await x.riavvia(); x.m.ora += 15 * 60_000; x.u.avvia(); await calma(); assert.equal(x.m.letti.length, 2)
})
test('col programma aperto scatta all’ora giusta, anche dopo una sospensione del PC', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const x = banco(t); x.serie('uno'); x.u.avvia(); await calma(); assert.equal(x.m.letti.length, 1)
  x.m.ora += 49 * 60_000; t.mock.timers.tick(60_000); await calma(); assert.equal(x.m.letti.length, 1); x.m.ora += 60_000; t.mock.timers.tick(60_000); await calma(); assert.equal(x.m.letti.length, 2)
  x.m.ora += 7 * 3600_000; t.mock.timers.tick(60_000); await calma(); assert.equal(x.m.letti.length, 3) // sospeso per ore: un solo recupero
})
test('nuovi capitoli: scaricati con "nuovi", solo segnalati con "avvisa"; tutti in Novità', async (t) => {
  const x = banco(t); x.serie('uno'); x.serie('due', 'avvisa'); for (const s of ['uno', 'due']) x.m.capitoli['a/' + s] = [cap(1), cap(2), cap(3, { accesso: 'pagamento' })]
  const r = await x.u.controlla(); assert.deepEqual(r, { nuovi: 2, errori: [] }); assert.equal(x.accodate.length, 1); const n = x.u.novita(); assert.deepEqual(n.map((y) => [y.titolo, y.numero, y.stato]).sort(), [['due', '2', 'disponibile'], ['uno', '2', 'in coda']])
  assert.equal(x.u.stato().daVedere, 2); x.u.viste(); assert.equal(x.u.stato().daVedere, 0); assert.equal(x.u.novita().length, 2); assert.deepEqual(await x.u.controlla(), { nuovi: 0, errori: [] })
  x.m.capitoli['a/uno'] = [cap(1), cap(2), cap(3)]; x.m.ora += 1000; assert.equal((await x.u.controlla()).nuovi, 1); assert.equal(x.u.novita()[0]!.numero, '3') // era a pagamento, ora è gratis
})
test('abbandonate e completate non si controllano', async (t) => { const x = banco(t); for (const s of ['lettura', 'daLeggere', 'pausa', 'completata', 'abbandonata'] as const) x.serie(s, 'nuovi', s); await x.u.controlla(); assert.deepEqual(x.m.letti.toSorted(), ['a/daLeggere', 'a/lettura', 'a/pausa']) })
test('due controlli insieme diventano uno', async (t) => {
  const x = banco(t); x.serie('uno'); let via!: () => void; x.m.attesa = new Promise((r) => { via = r }); const a = x.u.controlla(), b = x.u.controlla(); assert.equal(x.u.stato().inCorso, true); via(); assert.deepEqual(await a, await b); assert.equal(x.m.letti.length, 1); assert.equal(x.u.stato().inCorso, false)
})
test('un sito che non risponde non ferma gli altri; un blocco mette in pausa e non si insiste', async (t) => {
  const x = banco(t); for (let i = 0; i < 12; i++) x.serie('s' + i, 'nuovi', 'lettura', ['a', 'b']); x.m.guasti.set('a', new ErroreSorgente('bloccata', 'a.test non accetta richieste (403)')); for (let i = 0; i < 12; i++) x.m.capitoli['b/s' + i] = [cap(1), cap(2)]
  const r = await x.u.controlla(); assert.equal(r.nuovi, 12); assert.deepEqual(r.errori, [{ sito: 'a', messaggio: 'a.test non accetta richieste (403)' }]); assert.ok(x.pause.has('a')); assert.ok(x.m.letti.filter((l) => l.startsWith('a/')).length <= 4, 'solo le richieste già partite'); assert.deepEqual(x.u.stato().errori, r.errori)
})
test('se non risponde nessuno (rete assente) si riprova dopo dieci minuti, non a ogni minuto', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const x = banco(t); x.serie('uno'); x.m.guasti.set('a', new ErroreSorgente('rete', 'a.test non risponde')); x.u.avvia(); await calma(); assert.equal(x.m.letti.length, 1)
  x.m.ora += 60_000; t.mock.timers.tick(60_000); await calma(); assert.equal(x.m.letti.length, 1); x.m.guasti.clear(); x.m.ora += 9 * 60_000; t.mock.timers.tick(60_000); await calma(); assert.equal(x.m.letti.length, 2); assert.deepEqual(x.u.stato().errori, [])
  x.m.ora += 11 * 60_000; t.mock.timers.tick(60_000); await calma(); assert.equal(x.m.letti.length, 2)
})
test('elenco delle ultime uscite: si aprono solo le serie con novità, e tutte almeno una volta al giorno', async (t) => {
  const x = banco(t), t0 = x.m.ora; for (const s of ['uno', 'due']) x.serie(s); let dal = t0 - 3600_000; x.m.uscite = async () => ({ dal, serie: new Map([['due', t0 + 60_000]]) }); x.monta(); x.m.ora += 3600_000
  await x.u.controlla(); assert.deepEqual(x.m.letti, ['a/due']); x.m.letti.length = 0; dal = t0 + 1; await x.u.controlla(); assert.deepEqual(x.m.letti, ['a/uno'], 'l’elenco non arriva fino all’ultima lettura'); x.m.letti.length = 0
  dal = 0; x.m.ora += 25 * 3600_000; await x.u.controlla(); assert.deepEqual(x.m.letti.toSorted(), ['a/due', 'a/uno'])
})
test('ferme, da leggere e in pausa: una volta al giorno; in lettura attive o senza data: sempre; "Controlla ora": tutte', async (t) => {
  const x = banco(t), GIORNO = 86_400_000, data = (id: number, giorni: number | null) => x.db.prepare('UPDATE capitolo SET uscitoIl = ? WHERE serie = ?').run(giorni === null ? null : x.m.ora - giorni * GIORNO, id)
  data(x.serie('attiva'), 5); data(x.serie('ferma'), 30); data(x.serie('senzaData'), null); data(x.serie('nuova', 'nuovi', 'daLeggere'), 1); data(x.serie('sospesa', 'nuovi', 'pausa'), 1)
  const appena = x.serie('ripresa'); data(appena, 30); x.db.prepare('UPDATE capitolo SET trovatoIl = ? WHERE serie = ?').run(x.m.ora - GIORNO, appena)
  const giro = async (tutte: boolean) => { x.m.letti.length = 0; await x.u.controlla(tutte); return x.m.letti.map((l) => l.slice(2)).toSorted() }
  x.m.ora += 3 * 3600_000; assert.deepEqual(await giro(false), ['attiva', 'ripresa', 'senzaData'])
  assert.deepEqual(await giro(true), ['attiva', 'ferma', 'nuova', 'ripresa', 'senzaData', 'sospesa'])
  x.m.ora += 21 * 3600_000; assert.equal((await giro(false)).length, 3); x.m.ora += 3 * 3600_000; assert.equal((await giro(false)).length, 6)
})
test('una serie ferma si apre lo stesso se il sito dice che è uscito qualcosa, e si riprova se il sito non ha risposto', async (t) => {
  const x = banco(t), t0 = x.m.ora; for (const s of ['uno', 'due']) x.serie(s, 'nuovi', 'daLeggere'); x.m.uscite = async () => ({ dal: 0, serie: new Map([['due', t0 + 60_000]]) }); x.monta(); x.m.ora += 3 * 3600_000
  await x.u.controlla(false); assert.deepEqual(x.m.letti, ['a/due'])
  const y = banco(t); y.serie('tre', 'nuovi', 'daLeggere'); y.m.ora += 24 * 3600_000; y.m.guasti.set('a', new ErroreSorgente('rete', 'a.test non risponde')); await y.u.controlla(false); y.m.guasti.clear(); y.m.ora += 3 * 3600_000; await y.u.controlla(false); assert.equal(y.m.letti.length, 2)
})
test('il controllo da solo guarda soltanto le serie che toccano', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const x = banco(t); x.serie('uno'); x.serie('due', 'nuovi', 'daLeggere'); x.u.avvia(); await calma(); assert.deepEqual(x.m.letti, ['a/uno'])
})
