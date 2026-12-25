// Genera il pacchetto delle fonti da passare a chi usa l'app:
//   node strumenti/crea-fonti.ts [cartella di destinazione]
// KH_CHIAVE_FONTI: file PEM con la chiave privata Ed25519, tenuto fuori da git.
import { createPrivateKey, type KeyObject } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type Rollup } from 'vite'
import pacchetto from '../fonti/indice.ts'
import { firmaPacchetto } from '../motore/fonti.ts'

export async function impacchetta(privata: KeyObject): Promise<Uint8Array> {
  const r = await build({
    configFile: false, logLevel: 'error', root: fileURLToPath(new URL('..', import.meta.url)),
    build: { write: false, minify: false, target: 'esnext', lib: { entry: fileURLToPath(new URL('../fonti/indice.ts', import.meta.url)), formats: ['es'], fileName: 'fonti' } },
  }) as Rollup.RollupOutput[]
  const usciti = r.flatMap((x) => x.output)
  if (usciti.length !== 1 || usciti[0]!.type !== 'chunk' || usciti[0]!.imports.length) throw new Error('Le fonti devono stare in un solo modulo, senza dipendenze esterne')
  return firmaPacchetto({ versione: pacchetto.versione, contratto: pacchetto.contratto, codice: usciti[0]!.code }, privata)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const chiave = process.env.KH_CHIAVE_FONTI
  if (!chiave) { console.error('Manca KH_CHIAVE_FONTI: il file con la chiave privata per firmare le fonti'); process.exit(2) }
  const dove = resolve(process.argv[2] ?? 'dist'), b = await impacchetta(createPrivateKey(readFileSync(chiave)))
  mkdirSync(dove, { recursive: true })
  const f = join(dove, `KomaHwa-fonti-${pacchetto.versione}.khfonti`); writeFileSync(f, b)
  console.log(`${f}: ${Math.ceil(b.length / 1024)} KB, ${pacchetto.fonti.length} fonti`)
}
