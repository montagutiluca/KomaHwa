import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { Sito } from '../comune/tipi.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import { misura } from './immagini.ts'
import type { Rete } from './rete.ts'

const ORA = 3600_000, MEMORIA = 24 * 1024 ** 2, MASSIMO = 10 * 1024 ** 2

/** Le copertine si scaricano una volta e restano nella cartella dati: la libreria si vede anche senza rete. */
export function creaCopertine({ db, rete, sorgenti, cartella, ora }: { db: DatabaseSync; rete: Rete; sorgenti: Map<Sito, Sorgente>; cartella: string; ora(): number }) {
  const inCorso = new Map<string, Promise<Uint8Array | null>>(), falliti = new Map<string, number>()
  const piccole = new Map<string, Promise<Uint8Array | null>>()
  let peso = 0
  const di = (url: string) => { const host = new URL(url).hostname, s = [...sorgenti.values()].find((x) => x.domini.some((d) => d.startsWith('*.') ? host.endsWith(d.slice(1)) : d === host)); return s }
  const conserva = async (file: string, b: Uint8Array) => { await mkdir(cartella, { recursive: true }); await writeFile(file + '.tmp', b); await rename(file + '.tmp', file) }
  function percorso(serie: number) {
    const url = db.prepare('SELECT copertina FROM serie WHERE id = ?').get(serie)?.copertina as string | null | undefined
    return url && URL.canParse(url) ? { url, file: join(cartella, `${serie}-${createHash('sha256').update(url).digest('hex').slice(0, 12)}`) } : null
  }
  async function scarica(url: string, file: string): Promise<Uint8Array | null> {
    const s = di(url)
    if (!s) return null
    try {
      const { corpo } = await rete.chiedi(s.sito, url, { domini: s.domini, massimo: MASSIMO, prima: true })
      if (!misura(corpo)) throw new Error('non è un’immagine')
      await conserva(file, corpo)
      return corpo
    } catch { falliti.set(url, ora()); return null }
  }
  return {
    async leggi(serie: number): Promise<Uint8Array | null> {
      const x = percorso(serie)
      if (!x) return null
      const { url, file } = x
      const su = await readFile(file).catch(() => null)
      if (su) return su
      if (ora() - (falliti.get(url) ?? -Infinity) < ORA) return null
      const p = inCorso.get(file) ?? scarica(url, file).finally(() => inCorso.delete(file))
      inCorso.set(file, p); return p
    },
    /** Per i risultati della ricerca: restano in memoria, le più vecchie escono. */
    miniatura(url: string): Promise<Uint8Array | null> {
      const gia = piccole.get(url), s = URL.canParse(url) ? di(url) : undefined
      if (gia || !s) return gia ?? Promise.resolve(null)
      const p = rete.chiedi(s.sito, url, { domini: s.domini, massimo: MASSIMO, miniatura: true }).then(async ({ corpo }) => {
        if (!misura(corpo)) return null
        peso += corpo.length
        for (const [u, v] of piccole) { if (peso <= MEMORIA || u === url) break; piccole.delete(u); peso -= (await v)?.length ?? 0 }
        return corpo
      }).catch(() => { piccole.delete(url); return null })
      piccole.set(url, p); return p
    },
    /** L'indirizzo della copertina, se il file non c'è ancora. */
    async manca(serie: number): Promise<string | null> { const x = percorso(serie); return x && !await readFile(x.file).catch(() => null) ? x.url : null },
    /** Copertina arrivata da una finestra: il motore non può chiederla da solo. */
    async scrivi(serie: number, b: Uint8Array) { const x = percorso(serie); if (x) await conserva(x.file, b) },
    async togli(serie: number, url: string | null) { if (url) await rm(join(cartella, `${serie}-${createHash('sha256').update(url).digest('hex').slice(0, 12)}`), { force: true }) },
  }
}
export type Copertine = ReturnType<typeof creaCopertine>
