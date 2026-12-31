import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creaSveglia, FERMO } from '../web/lettore/sveglia.ts'

const calma = async () => { for (let i = 0; i < 5; i++) await null }
function banco(rifiuta = false) {
  const m = { presi: 0, lasciati: 0, ora: 0 }
  return { m, s: creaSveglia({ ora: () => m.ora, chiedi: async () => { if (rifiuta) throw new Error('batteria'); m.presi++; return { release: async () => { m.lasciati++ } } } }) }
}
test('lo schermo resta acceso mentre si legge e si lascia uscendo', async () => {
  const { m, s } = banco(); s.mossa(); await calma(); m.ora += 1000; s.mossa(); await calma(); assert.equal(m.presi, 1); s.chiudi(); await calma(); assert.equal(m.lasciati, 1); s.mossa(); await calma(); assert.equal(m.presi, 1)
})
test('dopo dieci minuti senza toccare nulla lo schermo può spegnersi; al primo tocco si riaccende il blocco', async () => {
  const { m, s } = banco(); s.mossa(); await calma(); m.ora += FERMO - 1; s.guarda(); assert.equal(m.lasciati, 0); m.ora += 1; s.guarda(); assert.equal(m.lasciati, 1); s.mossa(); await calma(); assert.equal(m.presi, 2); s.chiudi()
})
test('quando la pagina torna visibile si richiede: il browser l’aveva tolto', async () => { const { m, s } = banco(); s.mossa(); await calma(); s.persa(); s.mossa(); await calma(); assert.equal(m.presi, 2); s.chiudi() })
test('se il browser rifiuta non succede nulla, e uscendo durante la richiesta si lascia subito', async () => {
  const a = banco(true); a.s.mossa(); await calma(); a.s.chiudi(); const b = banco(); b.s.mossa(); b.s.chiudi(); await calma(); assert.deepEqual([b.m.presi, b.m.lasciati], [1, 1])
})
