import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { access, mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, win32 } from 'node:path'

export type Config = { /** manca finché la persona non l'ha scelta */ archivio?: string; notifiche: boolean; /** la stessa a ogni avvio: tema e preferenze di lettura sono legati all'indirizzo */ porta?: number; finestra?: { x: number; y: number; width: number; height: number; massima: boolean }; /** già spiegato che l'app resta accesa */ spiegata?: boolean }

export function leggiConfig(file: string): Config {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8')) as Partial<Config>, f = j.finestra
    return {
      notifiche: j.notifiche !== false, ...(typeof j.archivio === 'string' && win32.isAbsolute(j.archivio) && { archivio: j.archivio }), ...(Number.isInteger(j.porta) && j.porta! > 1023 && j.porta! < 65536 && { porta: j.porta! }), ...(j.spiegata === true && { spiegata: true }),
      ...(f && [f.x, f.y, f.width, f.height].every(Number.isInteger) && { finestra: { x: f.x, y: f.y, width: f.width, height: f.height, massima: f.massima === true } }),
    }
  } catch { return { notifiche: true } }
}
export function salvaConfig(file: string, c: Config) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file + '.tmp', JSON.stringify(c, null, 2)); renameSync(file + '.tmp', file) }

const pulito = (p: string) => win32.resolve(p).toLowerCase(), dentro = (p: string, di: string) => pulito(p) === pulito(di) || pulito(p).startsWith(pulito(di).replace(/\\$/, '') + '\\')
/** Il servizio che sincronizza la cartella: con migliaia di immagini riempirebbe lo spazio online. */
export function sincronizzata(p: string, env: NodeJS.ProcessEnv): string | null {
  if ([env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].some((x) => x && dentro(p, x))) return 'OneDrive'
  for (const x of pulito(p).split('\\')) {
    if (x === 'onedrive' || x.startsWith('onedrive - ')) return 'OneDrive'
    if (x === 'dropbox' || x.startsWith('dropbox (')) return 'Dropbox'
    if (['google drive', 'my drive', 'il mio drive'].includes(x)) return 'Google Drive'
    if (x === 'iclouddrive') return 'iCloud'
  }
  return null
}
export const proposta = (documenti: string, casa: string, env: NodeJS.ProcessEnv) => win32.join(sincronizzata(documenti, env) ? casa : documenti, 'KomaHwa')

/** null se va bene, altrimenti cosa non va. `vietate`: cartelle che la disinstallazione può eliminare. */
export async function controllaCartella(p: string, vietate: string[], piena: boolean): Promise<string | null> {
  if (!win32.isAbsolute(p)) return 'Scrivi il percorso completo della cartella.'
  if (vietate.some((v) => dentro(p, v) || dentro(v, p))) return 'Questa cartella contiene il programma o i suoi dati: disinstallando KomaHwa perderesti i capitoli. Scegline un’altra.'
  try { const prova = win32.join(p, '.prova-komahwa'); await mkdir(p, { recursive: true }); await writeFile(prova, ''); await rm(prova, { force: true }) } catch { return 'KomaHwa non riesce a scrivere in questa cartella. Scegline un’altra.' }
  if (piena && !await access(win32.join(p, '.komahwa')).then(() => true, () => false)) return 'Qui non c’è un archivio di KomaHwa. Sposta prima tutta la cartella dell’archivio, poi scegli la nuova posizione.'
  return null
}
