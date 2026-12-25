import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { leggiConfig, controllaCartella, proposta, salvaConfig, sincronizzata } from '../windows/config.ts'
import { testoNotifica } from '../windows/notifica.ts'
import type { Novita } from '../motore/uscite.ts'
import { cartella } from './aiuti.ts'

const ENV = { OneDrive: 'C:\\Users\\a\\OneDrive' }
test('le cartelle sincronizzate si riconoscono, quelle normali no', () => {
  for (const [p, n] of [['C:\\Users\\a\\OneDrive\\Documenti\\KomaHwa', 'OneDrive'], ['c:\\users\\A\\onedrive', 'OneDrive'], ['D:\\OneDrive - Ditta\\x', 'OneDrive'], ['C:\\Users\\a\\Dropbox\\x', 'Dropbox'], ['G:\\Il mio Drive\\x', 'Google Drive'], ['C:\\Users\\a\\iCloudDrive\\x', 'iCloud']] as const) assert.equal(sincronizzata(p, ENV), n, p)
  for (const p of ['C:\\Users\\a\\Documents\\KomaHwa', 'D:\\Manga', 'C:\\Users\\a\\OneDriveVecchio\\x']) assert.equal(sincronizzata(p, ENV), null, p)
})
test('si propone Documenti, o la cartella personale se Documenti è sincronizzata', () => {
  assert.equal(proposta('C:\\Users\\a\\Documents', 'C:\\Users\\a', ENV), 'C:\\Users\\a\\Documents\\KomaHwa'); assert.equal(proposta('C:\\Users\\a\\OneDrive\\Documenti', 'C:\\Users\\a', ENV), 'C:\\Users\\a\\KomaHwa')
})
test('l’archivio non può stare dove l’app viene disinstallata; con la libreria piena serve l’archivio di prima', async (t) => {
  const c = cartella(t), vietate = [join(c, 'App'), join(c, 'Dati')], nuovo = join(c, 'Manga')
  assert.match((await controllaCartella(join(c, 'App', 'x'), vietate, false))!, /programma/); assert.match((await controllaCartella(vietate[1]!, vietate, false))!, /programma/); assert.match((await controllaCartella(c, vietate, false))!, /programma/)
  assert.equal(await controllaCartella(nuovo, vietate, false), null); assert.match((await controllaCartella(nuovo, vietate, true))!, /archivio di KomaHwa/); writeFileSync(join(nuovo, '.komahwa'), ''); assert.equal(await controllaCartella(nuovo, vietate, true), null)
  writeFileSync(join(c, 'file'), ''); assert.match((await controllaCartella(join(c, 'file', 'x'), vietate, false))!, /scrivere/); assert.match((await controllaCartella('relativa', vietate, false))!, /percorso/)
})
test('la configurazione si rilegge; un file rovinato vale come primo avvio', (t) => {
  const c = cartella(t), f = join(c, 'sotto', 'app.json'); assert.deepEqual(leggiConfig(f), { notifiche: true })
  salvaConfig(f, { archivio: 'D:\\Manga', notifiche: false, porta: 5000 }); assert.deepEqual(leggiConfig(f), { archivio: 'D:\\Manga', notifiche: false, porta: 5000 })
  mkdirSync(join(c, 'b')); writeFileSync(join(c, 'b', 'app.json'), '{rotto'); assert.deepEqual(leggiConfig(join(c, 'b', 'app.json')), { notifiche: true })
})
test('la notifica raggruppa i capitoli per serie e porta al posto giusto', () => {
  const N = (serie: number, numero: string, x: Partial<Novita> = {}) => ({ capitolo: serie * 100 + +numero, serie, titolo: 'S' + serie, numero, stato: 'in coda', ...x }) as Novita
  assert.deepEqual(testoNotifica([N(1, '12')]), { titolo: 'S1', testo: 'Capitolo 12', vai: '/serie/1' }); assert.equal(testoNotifica([N(1, '12', { stato: 'archiviata' })])!.vai, '/leggi/1/112')
  assert.deepEqual(testoNotifica([N(1, '13'), N(1, '12')]), { titolo: 'S1', testo: 'Capitoli 12 e 13', vai: '/serie/1' })
  assert.deepEqual(testoNotifica([N(1, '4'), N(1, '3'), N(1, '2'), N(1, '1'), N(2, '7')]), { titolo: '5 nuovi capitoli', testo: 'S1: dal 1 al 4\nS2: 7', vai: '/novita' })
  assert.equal(testoNotifica([1, 2, 3, 4, 5, 6].map((s) => N(s, '1')))!.testo, 'S1: 1\nS2: 1\nS3: 1\ne altre 3 serie'); assert.equal(testoNotifica([]), null)
})
