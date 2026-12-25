// Prepara l'app Windows in dist/app; con --installatore crea anche l'installatore in dist/.
//   npm run app   poi   npx electron dist/app --user-data-dir=<cartella di prova>
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const RADICE = fileURLToPath(new URL('..', import.meta.url)), APP = join(RADICE, 'dist/app'), qui = (...p: string[]) => join(RADICE, ...p)
const { version } = JSON.parse(readFileSync(qui('package.json'), 'utf8')) as { version: string }

/** Un file solo, dipendenze comprese: nell'app non c'è node_modules. */
const modulo = (entrata: string, formato: 'es' | 'cjs', file: string) => build({
  configFile: false, logLevel: 'warn', root: RADICE, publicDir: false, ssr: { noExternal: true, external: ['electron'], target: 'node' },
  build: { ssr: qui(entrata), outDir: APP, emptyOutDir: false, target: 'node24', minify: false, rollupOptions: { external: ['electron'], output: { format: formato, entryFileNames: file, codeSplitting: false } } },
})
rmSync(APP, { recursive: true, force: true }); mkdirSync(APP, { recursive: true })
await Promise.all([
  modulo('windows/main.ts', 'es', 'main.js'), modulo('windows/motore.ts', 'es', 'motore.js'), modulo('windows/preload.ts', 'cjs', 'preload.cjs'),
  build({ configFile: qui('vite.config.ts'), logLevel: 'warn', root: qui('web'), build: { outDir: join(APP, 'web') } }),
])
for (const f of ['primo-avvio.html', 'primo-avvio.css', 'primo-avvio.js']) cpSync(qui('windows', f), join(APP, f))
for (const f of ['colori.css', 'stile.css', 'inter.woff2', 'inter-LICENSE.txt']) cpSync(qui('web/stile', f), join(APP, 'stile', f))
cpSync(qui('logo/icona.ico'), join(APP, 'icona.ico'))
writeFileSync(join(APP, 'package.json'), JSON.stringify({ name: 'komahwa', productName: 'KomaHwa', version, description: 'Segui, leggi e archivia manga e manhwa', author: 'KomaHwa', type: 'module', main: 'main.js' }, null, 2))

if (process.argv.includes('--installatore')) {
  const { build: impacchetta } = await import('electron-builder')
  console.log((await impacchetta({ projectDir: RADICE, config: qui('windows/installatore.yml'), publish: 'never' })).join('\n'))
}
