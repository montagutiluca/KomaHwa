import { existsSync, renameSync, rmSync } from 'node:fs'
import { copyFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { ErroreUtente } from '../comune/errore.ts'
import { apriDb, VERSIONE } from './db.ts'

export type TipoCopia = 'giorno' | 'ripristino' | 'importazione'
export type CopiaLibreria = { nome: string; tipo: TipoCopia; quando: number; byte: number }
export interface Copie {
  /** Fa la copia di oggi, se manca, e toglie le più vecchie. */
  oggi(): Promise<void>
  elenco(): Promise<CopiaLibreria[]>
  /** Mette da parte la libreria di adesso e prepara quella scelta: prende il suo posto alla prossima partenza del motore. */
  prepara(nome: string): Promise<void>
}

const GIORNI = 14, RIPRISTINI = 5
const TIPI: [TipoCopia, RegExp][] = [['giorno', /^libreria-\d{4}-\d{2}-\d{2}\.db$/], ['ripristino', /^prima-del-ripristino-[\dTZ-]+\.db$/], ['importazione', /^prima-dell-importazione-[\dTZ-]+\.db$/]]
const tipoDi = (nome: string) => TIPI.find(([, r]) => r.test(nome))?.[0]
/** Nella libreria ripristinata: i capitoli vanno ancora confrontati con i file dell'archivio. */
export const DA_ALLINEARE = 'ripristino:allinea'
const CODE = ['', '-wal', '-shm', '-journal']

export function creaCopie({ db, dati, ora }: { db: DatabaseSync; dati: string; ora(): number }): Copie {
  const cartella = join(dati, 'copie')
  // Una alla volta: la copia del giorno e un ripristino non si pestano i piedi.
  let turno: Promise<unknown> = Promise.resolve()
  const inFila = <T>(f: () => Promise<T>): Promise<T> => { const p = turno.then(f); turno = p.catch(() => {}); return p }
  const nomi = async (t: TipoCopia) => (await readdir(cartella).catch(() => [] as string[])).filter((n) => tipoDi(n) === t).sort()
  async function scrivi(nome: string) {
    await mkdir(cartella, { recursive: true })
    const p = join(cartella, `${nome}.tmp`)
    try { await rm(p, { force: true }); await backup(db, p); await rename(p, join(cartella, nome)) } catch (e) { await rm(p, { force: true }).catch(() => {}); throw e }
  }
  const sfoltisci = async (t: TipoCopia, quante: number) => { for (const n of (await nomi(t)).slice(0, -quante)) await rm(join(cartella, n), { force: true }) }

  return {
    oggi: () => inFila(async () => {
      const nome = `libreria-${new Date(ora()).toLocaleDateString('sv')}.db`
      // Una libreria vuota non deve prendere il posto delle copie buone.
      if (existsSync(join(cartella, nome)) || !db.prepare('SELECT 1 FROM serie LIMIT 1').get()) return
      await scrivi(nome); await sfoltisci('giorno', GIORNI)
    }),
    elenco: () => inFila(async () => {
      const r: CopiaLibreria[] = []
      for (const nome of await readdir(cartella).catch(() => [] as string[])) {
        const tipo = tipoDi(nome), s = tipo && await stat(join(cartella, nome)).catch(() => null)
        if (tipo && s) r.push({ nome, tipo, quando: s.mtimeMs, byte: s.size })
      }
      return r.sort((a, b) => b.quando - a.quando || b.nome.localeCompare(a.nome))
    }),
    prepara: (nome) => inFila(async () => {
      if (!tipoDi(nome) || !existsSync(join(cartella, nome))) throw new ErroreUtente('Questa copia non c’è più')
      const p = join(dati, 'ripristino.tmp.db'), pulisci = async () => { for (const c of CODE) await rm(p + c, { force: true, maxRetries: 5 }) }
      await pulisci()
      try {
        await copyFile(join(cartella, nome), p)
        controlla(p)
        const n = apriDb(p) // porta le copie vecchie alla struttura di oggi
        try {
          const dove = db.prepare("SELECT valore FROM impostazione WHERE chiave = 'archivio'").get()?.valore
          if (dove) n.prepare("INSERT OR REPLACE INTO impostazione VALUES ('archivio', ?)").run(dove)
          n.prepare('INSERT OR REPLACE INTO impostazione VALUES (?, ?)').run(DA_ALLINEARE, '1')
        } finally { n.close() }
        await scrivi(`prima-del-ripristino-${new Date(ora()).toISOString().replace(/[:.]/g, '-')}.db`); await sfoltisci('ripristino', RIPRISTINI)
        await rename(p, join(dati, 'ripristino.db'))
      } catch (e) { await pulisci(); throw e }
    }),
  }
}

function controlla(file: string) {
  let versione = 0, buona = false
  try {
    const d = new DatabaseSync(file)
    try {
      versione = Number(d.prepare('PRAGMA user_version').get()!.user_version)
      buona = d.prepare('PRAGMA quick_check(1)').get()!.quick_check === 'ok' && (versione > VERSIONE || d.prepare('SELECT 1 FROM serie LIMIT 1').get() !== undefined)
    } finally { d.close() }
  } catch { /* non è un database, o non è di KomaHwa */ }
  if (!buona) throw new ErroreUtente('Questa copia è vuota o rovinata: scegline un’altra')
  if (versione > VERSIONE) throw new ErroreUtente('Questa copia è di una versione più recente di KomaHwa: prima aggiorna l’app')
}

/** Da chiamare prima di aprire il database. Se si interrompe, la volta dopo ricomincia da capo. */
export function applicaRipristino(dati: string): void {
  const nuova = join(dati, 'ripristino.db'), file = join(dati, 'komahwa.db')
  if (!existsSync(nuova)) return
  for (const c of CODE) rmSync(file + c, { force: true, maxRetries: 5 })
  renameSync(nuova, file)
}
