/*
 * Copia KomaHwa sul NAS. Dalla cartella del progetto:
 *   npm run nas              aggiorna il programma; dati e archivio non si toccano
 *   npm run nas -- --prova   prepara tutto in dist/nas, senza toccare il NAS
 * In .env: KH_CONDIVISA (cartella condivisa Container del NAS) e KH_NAS (indirizzo con cui lo apri).
 * Con KH_ARCHIVIO_NAS i capitoli vanno in quella cartella del NAS, invece che accanto al programma.
 * Con KH_HOST_HTTPS (dominio) il compose si collega anche al contenitore che fa https: vedi docs/ACCESSO.md.
 */
import { exec, execSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const radice = join(import.meta.dirname, '..'), prova = process.argv.includes('--prova'), app = join(radice, 'dist', 'nas')
if (existsSync(join(radice, '.env'))) process.loadEnvFile(join(radice, '.env'))
const { KH_CONDIVISA: condivisa, KH_NAS: nas, KH_HOST_HTTPS: fuori, KH_ARCHIVIO_NAS: capitoli } = process.env
if (!prova && (!condivisa || !nas)) throw new Error('Scrivi in .env KH_CONDIVISA e KH_NAS (vedi .env.example)')
if (!prova && !existsSync(condivisa)) throw new Error('La cartella condivisa del NAS non è raggiungibile')

// Verifiche e interfaccia insieme: non dipendono l'una dall'altra.
const insieme = (...c) => Promise.all(c.map((x) => new Promise((si, no) => exec(x, { cwd: radice }, (e, o, r) => e ? no(new Error(`${x}\n${o}${r}`)) : si()))))
await insieme(...['', ' -p web', ' -p windows', ' -p estensione'].map((x) => 'npx tsc --noEmit' + x), 'npm run build')
// Solo le librerie che servono al motore, dalle stesse già provate qui.
const librerie = execSync('npm ls --omit=dev --all --parseable', { cwd: radice, encoding: 'utf8' }).split(/\r?\n/).filter((p) => p.includes('node_modules'))
rmSync(app, { recursive: true, force: true }); mkdirSync(app, { recursive: true })
for (const f of ['package.json', 'package-lock.json', 'motore', 'comune', 'fonti', 'dist/web']) cpSync(join(radice, f), join(app, f), { recursive: true })
for (const p of librerie) cpSync(p, join(app, relative(radice, p)), { recursive: true })
// Il NAS è ARM: un modulo compilato qui non partirebbe.
const nativi = readdirSync(join(app, 'node_modules'), { recursive: true }).filter((f) => /\.node$|binding\.gyp$/.test(f))
if (nativi.length) throw new Error('Dipendenze native, non adatte al NAS: ' + nativi.join(', '))
if (nas) {
  let c = readFileSync(join(radice, 'nas', 'compose.yml'), 'utf8').replace(/KH_NOMI: .*/, `KH_NOMI: ${nas}`)
  if (fuori) c = c.replaceAll('#fuori ', '').replace(/KH_HOST_HTTPS: .*/, `KH_HOST_HTTPS: ${fuori}`)
  if (capitoli) c = c.replace(/- .*:\/archivio$/m, `- ${capitoli}:/archivio`)
  writeFileSync(join(radice, 'nas', 'compose.mio.yml'), c)
}
if (prova) { console.log(`Pronto in ${app}. Il NAS non è stato toccato.`); process.exit() }

const meta = join(condivisa, 'komahwa')
mkdirSync(join(meta, 'dati'), { recursive: true })
// Rende identica la sola cartella del programma. Sotto 8 robocopy è riuscito.
const copia = (da, a, ...altro) => { const r = spawnSync('robocopy', [da, a, '/MIR', '/MT:8', '/R:2', '/W:2', '/NFL', '/NDL', '/NJH', '/NP', ...altro], { stdio: 'inherit' }); if (r.status === null || r.status >= 8) throw new Error('Copia sul NAS non riuscita') }
// Le librerie sono migliaia di file piccoli e cambiano di rado: si copiano solo se è diverso l'elenco, scritto a copia finita.
const elenco = readFileSync(join(app, 'package-lock.json'), 'utf8'), segno = join(meta, 'app', 'librerie.txt'), uguali = existsSync(segno) && readFileSync(segno, 'utf8') === elenco
if (!uguali) { rmSync(segno, { force: true }); copia(join(app, 'node_modules'), join(meta, 'app', 'node_modules')) }
copia(app, join(meta, 'app'), '/XD', 'node_modules', '/XF', 'librerie.txt')
if (!uguali) writeFileSync(segno, elenco)
console.log('Fatto. La prima volta incolla nas/compose.mio.yml in Container Station; poi basta riavviare il contenitore.')
