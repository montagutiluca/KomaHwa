// Avvio del motore da solo, senza l'app: `npm start`, e nel container del NAS.
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pacco from '../package.json' with { type: 'json' }
import { leggiAmbiente } from './ambiente.ts'
import { creaMotore } from './index.ts'

const ambiente = leggiAmbiente(process.env)
if (process.env.KH_AZZERA_PASSWORD === 'si') rmSync(join(ambiente.dati, 'accesso.json'), { force: true })
const web = fileURLToPath(new URL('../dist/web', import.meta.url))
async function avvia() {
  const m = await creaMotore({ ambiente, riavvia, ...(existsSync(join(web, 'index.html')) && { web }) })
  await m.app.listen({ port: ambiente.porta, host: ambiente.host }); return m
}
let m = await avvia()
/** Dopo il ripristino di una copia. Se non riesce si esce: il contenitore riparte da solo. */
function riavvia() { void m.chiudi().then(async () => { m = await avvia(); console.log('Riavviato') }).catch((e) => { console.error(e); process.exit(1) }) }
console.log(`KomaHwa ${pacco.version} su http://${ambiente.host}:${ambiente.porta}`)
let fermo = false
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { if (!fermo) { fermo = true; void m.chiudi().then(() => process.exit(0)) } })
