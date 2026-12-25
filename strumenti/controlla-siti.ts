// Verifica dal vivo, da lanciare a mano: una richiesta per tipo di pagina.
//   node strumenti/controlla-siti.ts <sito> <indirizzo della serie> <testo da cercare> [numero cartella]
// Con numero e cartella scarica anche quel capitolo, passando da libreria, coda e archivio veri.
import { setTimeout as attendi } from 'node:timers/promises'
import { join, resolve } from 'node:path'
import { creaArchivio } from '../motore/archivio.ts'
import { creaCoda, type Coda } from '../motore/coda.ts'
import { apriDb } from '../motore/db.ts'
import { creaLibreria } from '../motore/libreria.ts'
import { creaRete } from '../motore/rete.ts'
import { sorgentiDi } from '../motore/fonti.ts'
import fonti from '../fonti/indice.ts'

const [sito, indirizzo, testo, numero, cartella] = process.argv.slice(2)
const tempo = { ora: Date.now, attendi: async (ms: number) => { await attendi(ms) } }
const rete = creaRete({ ...tempo, fetch, versione: '0.1.0' }), sorgenti = sorgentiDi(fonti, { rete, ...tempo })
const s = sorgenti.get(sito ?? ''), ref = s?.riconosci(indirizzo ?? '')
if (!s || !ref || !testo) { console.error(`Uso: controlla-siti.ts <${[...sorgenti.keys()].join('|')}> <indirizzo della serie> <testo> [numero cartella]`); process.exit(2) }

const trovate = await s.cerca(testo), serie = await s.serie(ref), capitoli = await s.capitoli(ref)
console.log(`cerca "${testo}": ${trovate.length} serie${trovate.some((t) => t.ref === ref) ? ', compresa questa' : ', QUESTA MANCA'}`)
console.log(`serie: ${serie.titolo} (${serie.titoliAlt.length} titoli alternativi)\ncapitoli: ${capitoli.length}, da ${capitoli.at(-1)?.numero} a ${capitoli[0]?.numero}`)
const scelto = numero ? capitoli.find((c) => c.numero === numero) : capitoli[0]
if (!scelto) { console.error('Capitolo non trovato'); process.exit(1) }
const pagine = await s.pagine(scelto.ref)
console.log(`capitolo ${scelto.numero}: ${pagine.length} pagine${scelto.gruppo ? `, gruppo ${scelto.gruppo}` : ''}`)

if (cartella) {
  const db = apriDb(join(resolve(cartella), 'prova.db')), archivio = creaArchivio(join(resolve(cartella), 'Archivio'))
  await archivio.inizializza()
  const coda: Coda = creaCoda({ db, archivio, rete, sorgenti, ora: Date.now }), libreria = creaLibreria({ db, ora: Date.now, manuale: () => false, accoda: (c) => coda.aggiungi(c) })
  const id = libreria.aggiungi(serie, 'avvisa'); libreria.aggiornaCapitoli(id, s.sito, capitoli)
  const copia = db.prepare('SELECT id FROM copia WHERE ref = ?').get(scelto.ref)!.id as number, inizio = Date.now()
  coda.avvia(); coda.aggiungi(copia)
  const riga = () => db.prepare('SELECT k.stato, k.cartella, q.errore FROM copia k LEFT JOIN coda q ON q.copia = k.id WHERE k.id = ?').get(copia)!
  while (!['archiviata', 'errore'].includes(String(riga().stato)) && !riga().errore) await attendi(500)
  const salvate = db.prepare('SELECT larghezza, altezza FROM pagina WHERE copia = ? ORDER BY ordine').all(copia)
  const uguali = salvate.length === pagine.length && pagine.every((p, i) => !p.larghezza || (p.larghezza === salvate[i]!.larghezza && p.altezza === salvate[i]!.altezza))
  console.log({ ...riga(), salvate: salvate.length, uguali, secondi: Math.round((Date.now() - inizio) / 1000) })
  await coda.ferma(); db.close()
  if (!uguali) process.exitCode = 1
}
