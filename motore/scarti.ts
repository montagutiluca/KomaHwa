import type { DatabaseSync } from 'node:sqlite'
import type { Sito } from '../comune/tipi.ts'
import type { Archivio } from './archivio.ts'
import type { Coda } from './coda.ts'
import { transazione } from './db.ts'

export interface Scarti {
  /** Non si scaricano più e non contano da nessuna parte. Con `cestina` anche i file già salvati vanno nel Cestino, pure di capitoli già scartati. */
  scarta(capitoli: number[], cestina: boolean): Promise<{ cambiati: number[]; tolte: number; byte: number; errori: string[] }>
  ripristina(capitoli: number[]): number[]
}

export function creaScarti({ db, archivio, coda, ora, manuale }: { db: DatabaseSync; archivio: Pick<Archivio, 'cestina'>; coda: Pick<Coda, 'togli'>; ora(): number; manuale(sito: Sito): boolean }): Scarti {
  const segna = (capitoli: number[], quando: number | null) => transazione(db, () => capitoli.filter((id) => db.prepare(`UPDATE capitolo SET scartatoIl = ? WHERE id = ? AND scartatoIl IS ${quando === null ? 'NOT ' : ''}NULL`).run(quando, id).changes > 0))
  return {
    async scarta(capitoli, cestina) {
      const r = { cambiati: segna(capitoli, ora()), tolte: 0, byte: 0, errori: [] as string[] }
      for (const c of capitoli) for (const k of db.prepare("SELECT id FROM copia WHERE capitolo = ? AND stato IN ('in coda', 'in corso', 'errore')").all(c)) coda.togli(Number(k.id))
      if (cestina) for (const c of capitoli) for (const k of db.prepare("SELECT k.id, k.sito, k.cartella, c.numero FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE k.capitolo = ? AND k.stato = 'archiviata'").all(c) as { id: number; sito: Sito; cartella: string; numero: string }[]) try {
        await archivio.cestina(k.cartella) // prima i file: se non si spostano, la copia resta com'era
        transazione(db, () => {
          r.byte += Number(db.prepare('SELECT coalesce(sum(byte), 0) n FROM pagina WHERE copia = ?').get(k.id)!.n)
          db.prepare('DELETE FROM posizione WHERE copia = ?').run(k.id); db.prepare('DELETE FROM pagina WHERE copia = ?').run(k.id)
          db.prepare('UPDATE copia SET stato = ?, cartella = NULL WHERE id = ?').run(manuale(k.sito) ? 'da salvare a mano' : 'disponibile', k.id)
        })
        r.tolte++
      } catch (e) { r.errori.push(`Capitolo ${k.numero}: ${e instanceof Error ? e.message : e}`) }
      return r
    },
    ripristina: (capitoli) => segna(capitoli, null),
  }
}
