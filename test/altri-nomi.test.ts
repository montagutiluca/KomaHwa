import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as attendi } from 'node:timers/promises'
import { altriNomi, conNome, provaNomi } from '../motore/altri-nomi.ts'
import type { SerieTrovata } from '../comune/tipi.ts'

const S = (sito: string, titolo: string, titoliAlt: string[] = []): SerieTrovata => ({ sito, ref: titolo, titolo, titoliAlt, indirizzo: 'https://x.test/' })
const siti = ['uno', 'due', 'tre', 'quattro']
test('gli altri nomi vengono solo dalla serie con quel nome e servono alle fonti che non l’hanno trovata', () => {
  const t = [S('uno', 'Paper Kite Academy', ['종이연', 'Kite School', 'The Flying Kite']), S('due', 'Paper Kite Academy', ['paper kite academy', 'papérkiteacademy', 'Kite School']), S('tre', 'Kite Runner', ['Un altro'])]
  assert.deepEqual(altriNomi('kite school', t, siti), { nomi: ['Paper Kite Academy', 'The Flying Kite'], siti: ['tre', 'quattro'] })
})
test('prima i titoli principali, poi i nomi noti a più fonti, sei al massimo', () => {
  const t = [S('uno', 'A1', ['Q', 'B1', 'C1', 'D1', 'E1', 'F1', 'G1']), S('due', 'Q', ['G1', 'A1'])]; assert.deepEqual(altriNomi('q', t, siti)!.nomi, ['A1', 'G1', 'B1', 'C1', 'D1', 'E1'])
})
test('niente secondo giro se nessuno conosce altri nomi o se tutti l’hanno già', () => {
  assert.equal(altriNomi('Kite', [S('uno', 'Kite', ['연', 'KITE!'])], siti), undefined); assert.equal(altriNomi('Kite', [S('uno', 'Altro', ['Diverso'])], siti), undefined); assert.equal(altriNomi('Kite', [S('uno', 'Kite', ['Aquilone'])], ['uno']), undefined); assert.equal(altriNomi('연', [], siti), undefined)
})
test('del secondo giro si tengono solo i titoli uguali a uno dei nomi', () => {
  assert.deepEqual(conNome([S('tre', 'Kite School'), S('tre', 'Kite School Returns'), S('tre', 'Boh', ['kite  school!'])], ['Kite School']).map((t) => t.titolo), ['Kite School', 'Boh'])
})
test('si prova un nome alla volta e ci si ferma al primo giusto, a un errore o quando il sito è lento', async () => {
  const chiesti: string[] = [], prova = (f: (n: string) => Promise<SerieTrovata[] | null>, entro?: number) => { chiesti.length = 0; return provaNomi(['A1', 'B1', 'C1'], (n) => { chiesti.push(n); return f(n) }, entro) }
  assert.equal((await prova(async (n) => [S('uno', n === 'B1' ? 'B1' : 'Boh')])).length, 1); assert.deepEqual(chiesti, ['A1', 'B1'])
  assert.deepEqual(await prova(async () => null), []); assert.deepEqual(chiesti, ['A1'])
  assert.deepEqual(await prova(() => attendi(60, []), 20), []); await attendi(80); assert.deepEqual(chiesti, ['A1'], 'dopo il limite non chiede più nulla')
})
