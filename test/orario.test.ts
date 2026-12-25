process.env.TZ = 'Europe/Rome'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prossimoOrario, ultimoOrario } from '../motore/orario.ts'

const L = (s: string) => new Date(s), ore = (d: Date) => `${d.toLocaleDateString('sv')} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
test('ultimo e prossimo orario, ora di Roma', () => {
  assert.equal(L('2026-12-24T12:00:00').getTimezoneOffset(), -60)
  assert.equal(ore(prossimoOrario(L('2026-12-24T14:59:59'))), '2026-12-24 15:00'); assert.equal(ore(ultimoOrario(L('2026-12-24T14:59:59'))), '2026-12-24 12:00')
  assert.equal(ore(prossimoOrario(L('2026-12-24T15:00:00'))), '2026-12-24 18:00'); assert.equal(ore(ultimoOrario(L('2026-12-24T15:00:00'))), '2026-12-24 15:00'); assert.equal(ore(prossimoOrario(L('2026-12-31T22:10:00'))), '2027-01-01 0:00')
})
test('ora legale e solare: 0, 3, 6 senza salti né ripetizioni', () => {
  for (const g of ['2027-03-28', '2027-10-31']) {
    const visti = new Set<string>(); let ultimo = 0
    for (let t = +L(g + 'T00:00:00'); t < +L(g + 'T09:00:00'); t += 10 * 60_000) { const u = ultimoOrario(new Date(t)); assert.ok(+u <= t && +u >= ultimo && +prossimoOrario(new Date(t)) > t); ultimo = +u; visti.add(ore(u).slice(11)) }
    assert.deepEqual([...visti], ['0:00', '3:00', '6:00'], g); let x = L(g + 'T00:00:00'); assert.deepEqual([1, 2, 3].map(() => ore(x = prossimoOrario(x)).slice(11)), ['3:00', '6:00', '9:00'])
  }
})
