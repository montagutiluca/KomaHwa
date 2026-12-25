import type { DatabaseSync } from 'node:sqlite'
import { altezzaDi, disponi, fine, puntoA } from '../comune/striscia.ts'
import { segmenti } from '../comune/tagli.ts'
import type { Posizione, Punto, TaglioSalvato } from '../comune/tipi.ts'
import { ErroreUtente } from '../comune/errore.ts'
import { classifica } from './copie-doppie.ts'
import { transazione } from './db.ts'

export interface Lettura {
  /** `visto`: il punto più basso arrivato sullo schermo; con quello si decide se il capitolo è letto. */
  salva(p: Posizione & { visto?: Punto }): { letto: boolean; /** la serie è appena passata da "Da leggere" a "In lettura" */ iniziata?: true }
  riprendi(serie: number): Posizione | null
  /** La copia archiviata da leggere, nelle lingue scelte se c'è. */
  copiaDi(capitolo: number): number | undefined
  /** Sposta il punto di lettura da una copia a un'altra dello stesso capitolo. */
  passa(capitolo: number, da: number, a: number): void
  /** Restituisce i capitoli che hanno davvero cambiato stato, per l'annullamento. */
  segna(capitoli: number[], letto: boolean): number[]
}
const LETTO = 0.95, INIZIATA = 0.5

export function creaLettura({ db, ora }: { db: DatabaseSync; ora(): number }): Lettura {
  // La striscia come si vede, larga 1: così copie di misure diverse si confrontano e le parti nascoste non contano.
  function striscia(copia: number) {
    const p = db.prepare(`SELECT p.larghezza l, p.altezza h, EXISTS (SELECT 1 FROM immagine_nascosta n JOIN capitolo c ON c.serie = n.serie JOIN copia k ON k.capitolo = c.id WHERE k.id = p.copia AND n.impronta = p.impronta) nascosta
      FROM pagina p WHERE p.copia = ? ORDER BY p.ordine`).all(copia) as { l: number; h: number; nascosta: number }[]
    const t = db.prepare('SELECT p.ordine pagina, t.da, t.a FROM taglio t JOIN pagina p ON p.id = t.pagina WHERE p.copia = ?').all(copia) as TaglioSalvato[]
    return disponi(segmenti(p.map((x) => ({ altezza: x.h, nascosta: x.nascosta === 1 })), t), new Map(p.map((x, i) => [i, x])), 1)
  }
  const avanzato = (copia: number, p: Punto) => { const r = striscia(copia), t = fine(r); return t ? altezzaDi(r, p) / t : 0 }
  const punto = (copia: number, parte: number): Punto => { const r = striscia(copia); return puntoA(r, parte * fine(r)) }
  /** Un punto finito in una parte nascosta va al primo che si vede. */
  function visibile(copia: number, p: Punto): Punto {
    const r = striscia(copia), y = (h: number) => p.frazione * h
    return !r.length || r.some((x) => x.pagina === p.pagina && y(x.h) >= x.da && y(x.h) <= x.a) ? { pagina: p.pagina, frazione: p.frazione } : puntoA(r, altezzaDi(r, p))
  }
  // Prima la copia già iniziata, poi la lingua, la sorgente scelta a mano e infine la qualità.
  function copiaDi(capitolo: number, preferita = 0): number | undefined {
    const k = db.prepare(`SELECT k.id, k.lingua, k.sito IS s.fonte scelta FROM copia k JOIN capitolo c ON c.id = k.capitolo JOIN serie s ON s.id = c.serie WHERE k.capitolo = ? AND k.stato = 'archiviata'
    ORDER BY k.id = ? DESC, instr(s.lingue, k.lingua) = 0, instr(s.lingue, k.lingua), scelta DESC, k.id`).all(capitolo, preferita) as { id: number; lingua: string; scelta: number }[]
    const uguali = k[0]?.id === preferita ? [] : k.filter((x) => x.lingua === k[0]!.lingua && x.scelta === k[0]!.scelta)
    return (uguali.length > 1 ? classifica(db, uguali.map((x) => x.id))[0]?.id : undefined) ?? k[0]?.id
  }
  const iniziata = (capitolo: number) => db.prepare('SELECT copia FROM posizione WHERE capitolo = ?').get(capitolo)?.copia as number | undefined

  return {
    copiaDi: (capitolo) => copiaDi(capitolo, iniziata(capitolo)),
    passa(capitolo, da, a) {
      const p = db.prepare('SELECT pagina, frazione FROM posizione WHERE capitolo = ? AND copia = ?').get(capitolo, da) as Punto | undefined
      if (p) { const q = punto(a, avanzato(da, p)); db.prepare('UPDATE posizione SET copia = ?, pagina = ?, frazione = ? WHERE capitolo = ?').run(a, q.pagina, q.frazione, capitolo) }
    },
    salva(p) {
      const k = db.prepare("SELECT c.lettoIl, c.serie, s.stato FROM copia k JOIN capitolo c ON c.id = k.capitolo JOIN serie s ON s.id = c.serie WHERE k.id = ? AND c.id = ?").get(p.copia, p.capitolo)
      if (!k) throw new ErroreUtente('Il capitolo non esiste più')
      db.prepare(`INSERT INTO posizione (capitolo, copia, pagina, frazione, quando) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (capitolo) DO UPDATE SET copia = excluded.copia, pagina = excluded.pagina, frazione = excluded.frazione, quando = excluded.quando WHERE excluded.quando >= quando`).run(p.capitolo, p.copia, p.pagina, p.frazione, p.quando)
      if (k.lettoIl !== null && k.stato !== 'daLeggere') return { letto: false }
      const visto = avanzato(p.copia, p.visto ?? p) + 1e-9, iniziata = k.stato === 'daLeggere' && visto >= INIZIATA, letto = k.lettoIl === null && visto >= LETTO
      if (iniziata) db.prepare("UPDATE serie SET stato = 'lettura' WHERE id = ?").run(k.serie!)
      if (letto) db.prepare('UPDATE capitolo SET lettoIl = ? WHERE id = ?').run(ora(), p.capitolo)
      return { letto, ...(iniziata && { iniziata }) }
    },

    riprendi(serie) {
      const ultima = db.prepare('SELECT p.*, c.ordine, c.lettoIl FROM posizione p JOIN capitolo c ON c.id = p.capitolo WHERE c.serie = ? AND c.scartatoIl IS NULL ORDER BY p.quando DESC LIMIT 1').get(serie) as (Posizione & { ordine: number; lettoIl: number | null }) | undefined
      const qui = (): Posizione | null => {
        const copia = ultima && copiaDi(ultima.capitolo, ultima.copia)
        if (!ultima || copia === undefined) return null
        const p = copia === ultima.copia ? visibile(copia, ultima) : punto(copia, avanzato(ultima.copia, ultima))
        return { capitolo: ultima.capitolo, copia, ...p, quando: ultima.quando }
      }
      if (ultima && ultima.lettoIl === null) { const p = qui(); if (p) return p }
      const fino = db.prepare('SELECT max(ordine) n FROM capitolo WHERE serie = ? AND lettoIl IS NOT NULL').get(serie)?.n as number | null
      const dopo = db.prepare("SELECT c.id FROM capitolo c WHERE c.serie = ? AND c.lettoIl IS NULL AND c.scartatoIl IS NULL AND c.ordine > ? AND EXISTS (SELECT 1 FROM copia WHERE capitolo = c.id AND stato = 'archiviata') ORDER BY c.ordine LIMIT 1").get(serie, fino ?? -1)?.id as number | undefined
      return dopo === undefined ? qui() : { capitolo: dopo, copia: copiaDi(dopo)!, ...visibile(copiaDi(dopo)!, { pagina: 0, frazione: 0 }), quando: 0 }
    },

    segna: (capitoli, letto) => transazione(db, () => capitoli.filter((id) => db.prepare(`UPDATE capitolo SET lettoIl = ? WHERE id = ? AND lettoIl IS ${letto ? '' : 'NOT '}NULL`).run(letto ? ora() : null, id).changes > 0)),
  }
}
