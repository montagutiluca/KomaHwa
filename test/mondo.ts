import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as attendi } from 'node:timers/promises'
import { creaMotore, type Opzioni } from '../motore/index.ts'
import { ErroreSorgente } from '../comune/errore.ts'
import type { CapitoloTrovato, SerieTrovata } from '../comune/tipi.ts'
import type { Fonte, Sorgente } from '../fonti/tipi.ts'
import { campione, cartella, reteFinta } from './aiuti.ts'

export const JPG = campione('a.jpg'), PNG = campione('a.png')
type Mondo = { capitoli: Record<string, CapitoloTrovato[]>; giu: Set<string>; sposta?: string; immagine: (u: string) => Uint8Array }
export const cap = (numero: string, x: Partial<CapitoloTrovato> = {}): CapitoloTrovato => ({ ref: numero + (x.lingua ?? ''), numero, indirizzo: 'https://uno.test/' + numero, ...x })
/** Un motore intero con due siti finti. */
export async function nuova(t: TestContext, o: Partial<Opzioni> = {}) {
  const m: Mondo = { capitoli: { uno: [cap('1'), cap('2'), cap('3', { accesso: 'pagamento' })], due: [cap('1'), cap('1', { lingua: 'it' })] }, giu: new Set(), immagine: (u) => u.includes('uno') ? JPG : PNG }
  const S = (sito: string): SerieTrovata => ({ sito, ref: 'x', titolo: 'Prova', titoliAlt: ['Altro ' + sito], indirizzo: `https://${sito}.test/x`, copertina: `https://${sito}.test/cop${m.sposta ?? ''}` })
  const fonte = (id: string): Fonte => ({ id, nome: id.toUpperCase(), modo: 'auto', crea: () => { const su = () => { if (m.giu.has(id)) throw new ErroreSorgente('bloccata', `${id}.test non accetta richieste (403)`) }; return {
    sito: id, domini: [`${id}.test`], riconosci: (u) => u === `https://${id}.test/x` ? 'x' : null, cerca: async (q) => { su(); return q === 'niente' ? [] : [S(id)] }, serie: async () => { su(); return S(id) }, capitoli: async () => { su(); return m.capitoli[id]! }, pagine: async (r) => { su(); return [0, 1].map((i) => ({ url: `https://${id}.test/${r}/${i}` })) },
  } as Sorgente } })
  let k: Awaited<ReturnType<typeof creaMotore>> | undefined; t.after(() => k?.chiudi()) // prima della cartella, che va tolta per ultima
  const c = cartella(t), r = reteFinta((u) => m.immagine(u)), dati = join(c, 'dati'), archivio = join(c, 'Archivio')
  const crea = () => creaMotore({ ambiente: { dati, archivio, porta: 4778, host: '127.0.0.1', password: false }, rete: r.rete, base: { versione: '2026.1.1', contratto: 1, fonti: [fonte('uno'), fonte('due'), { id: 'mano', nome: 'Mano', modo: 'mano' }] }, chiave: generateKeyPairSync('ed25519').publicKey, ...o })
  k = await crea()
  const chiedi = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object | Buffer, headers: Record<string, string> = {}) => { const x = await k!.app.inject({ method, url, headers: { host: '127.0.0.1:4778', ...headers }, ...(payload && { payload }) }); return { stato: x.statusCode, j: x.headers['content-type']?.includes('/json') ? x.json() : null, x } }
  const cerca = async (q: string) => { const passi = (await chiedi('GET', '/api/cerca?q=' + encodeURIComponent(q))).x.body.trim().split('\n').map((y) => JSON.parse(y)); return { passi, trovate: passi.flatMap((y) => y.trovate ?? []), errori: passi.filter((y) => y.stato === 'errore').map(({ sito, messaggio }) => ({ sito, messaggio })) } }
  return { m, r, c, archivio, chiedi, cerca, riavvia: async () => { await k!.chiudi(); k = await crea() }, ricomincia: async () => { await k!.chiudi(); rmSync(dati, { recursive: true, force: true, maxRetries: 5 }); k = await crea() }, aggiungi: async (o: object = {}) => (await chiedi('POST', '/api/serie', { sorgenti: [{ sito: 'uno', ref: 'x' }], scarica: 'avvisa', lingue: ['en'], ...o })).j.id as number,
    pronta: async (id: number, n: number) => { for (let i = 0; i < 300; i++) { const d = (await chiedi('GET', `/api/serie/${id}`)).j; if (d.capitoli.flatMap((x: any) => x.copie).filter((x: any) => x.stato === 'archiviata').length >= n) return d; await attendi(10) } assert.fail('non archiviato') } }
}
