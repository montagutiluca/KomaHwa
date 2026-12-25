// Prepara l'estensione in dist/estensione, da caricare nel browser con "Carica estensione non pacchettizzata".
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import pacchetto from '../fonti/indice.ts'
import type { Contesto } from '../fonti/tipi.ts'

const RADICE = fileURLToPath(new URL('..', import.meta.url)), QUI = join(RADICE, 'dist/estensione'), da = (...p: string[]) => join(RADICE, ...p)
const { version } = JSON.parse(readFileSync(da('package.json'), 'utf8')) as { version: string }
rmSync(QUI, { recursive: true, force: true }); mkdirSync(QUI, { recursive: true })
for (const f of ['sfondo', 'opzioni', 'pannello']) await build({ configFile: false, logLevel: 'warn', root: RADICE, publicDir: false, build: { outDir: QUI, emptyOutDir: false, target: 'chrome120', minify: false, modulePreload: false, rollupOptions: { input: da('estensione', f + '.ts'), output: { format: 'es', entryFileNames: f + '.js', codeSplitting: false } } } })
for (const f of ['opzioni.html', 'pannello.html', 'pannello.css']) cpSync(da('estensione', f), join(QUI, f)); cpSync(da('web/public/tema.js'), join(QUI, 'tema.js'))
for (const f of ['colori.css', 'stile.css', 'inter.woff2', 'inter-LICENSE.txt']) cpSync(da('web/stile', f), join(QUI, 'stile', f))
for (const n of [16, 32, 48, 128]) cpSync(da(`estensione/icone/icona-${n}.png`), join(QUI, `icona-${n}.png`))
// I siti vengono dal pacchetto delle fonti. Se ne arriva uno nuovo, l'estensione va rifatta.
const siti = pacchetto.fonti.flatMap((f) => f.modo === 'mano' && f.cattura ? f.cattura({ ora: Date.now } as Contesto).domini : []), icone = Object.fromEntries([16, 32, 48, 128].map((n) => [n, `icona-${n}.png`]))
writeFileSync(join(QUI, 'manifest.json'), JSON.stringify({
  manifest_version: 3, name: 'KomaHwa', version, description: 'Salva sul tuo NAS il capitolo che stai leggendo.', minimum_chrome_version: '120',
  permissions: ['scripting', 'storage', 'activeTab', 'sidePanel'], host_permissions: [...new Set(siti)].map((d) => `https://${d}/*`), optional_host_permissions: ['http://*/*', 'https://*/*'],
  background: { service_worker: 'sfondo.js', type: 'module' }, action: { default_title: 'Salva con KomaHwa', default_icon: icone }, icons: icone, options_page: 'opzioni.html', side_panel: { default_path: 'pannello.html' },
}, null, 2))
console.log(QUI)
