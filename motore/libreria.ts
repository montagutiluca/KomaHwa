import type { DatabaseSync } from 'node:sqlite'
import { LINGUE, type CapitoloTrovato, type Lingua, type SerieTrovata, type Sito } from '../comune/tipi.ts'
import { ErroreUtente } from '../comune/errore.ts'
import { numeroPulito, perRicerca } from '../comune/numero.ts'
import { ordinaFonti, type Automatica } from '../comune/scelta-fonte.ts'
import { transazione } from './db.ts'

export type StatoLettura = 'lettura' | 'daLeggere' | 'pausa' | 'completata' | 'abbandonata'
export type ModoScarica = 'tutto' | 'nuovi' | 'avvisa'
export type FiltroLibreria = { stato?: StatoLettura; etichette?: string[]; sito?: Sito; testo?: string; soloDaLeggere?: boolean; ordine: 'uscita' | 'lettura' | 'titolo' | 'voto' }
export type RigaLibreria = { id: number; titolo: string; titoliAlt: string[]; /** come la chiamano le fonti in uso, se in modo diverso dal titolo */ nomi: string[]; stato: StatoLettura; voto?: number; /** in cima alla libreria, da quando */ fissataIl?: number; etichette: string[]; siti: Sito[]; lingue: Lingua[]; copertina?: string; letto?: string; ultimo?: string; daLeggere: number; /** da leggere e già nell'archivio */ pronti: number; archiviati: number; /** l'ultimo capitolo aperto non è finito */ aMeta?: 1; scarica: ModoScarica; /** la pagina della serie su ogni sito */ indirizzi: Record<Sito, string>; lettoIl?: number; uscitoIl?: number }
export type Piattaforma = { sito: Sito; lingua: Lingua; totale: number; liberi: number; aPagamento: number; registrazione: number; archiviati: number; ultimo?: string; ultimoLibero?: string }
export interface Libreria {
  aggiungi(t: SerieTrovata, scarica: ModoScarica, lingue?: Lingua[]): number
  collega(serie: number, t: SerieTrovata): void
  /** Ciò che dice la fonte: il suo titolo, le informazioni, i titoli alternativi e, se manca, la copertina. */
  completa(serie: number, t: SerieTrovata): void
  /** Il titolo mostrato, fra quelli che la serie ha già. */
  scegliTitolo(serie: number, titolo: string): void
  /** In cima alla libreria. `dal` la rimette al posto di prima, per annullare. */
  fissa(serie: number, si: boolean, dal?: number): void
  /** Ha capitoli da leggere ed è in lettura o da leggere. */
  fissabile(serie: number): boolean
  /** Letti tutti i capitoli fino a `numero`, anche quelli che si conosceranno dopo. Non torna mai indietro: false se si era già lì. */
  lettoFino(serie: number, numero: string, quando: number): boolean
  /** Una serie della libreria con uno dei titoli di `t` e non ancora collegata a quel sito. */
  simile(t: SerieTrovata, titoli?: ReturnType<typeof titoliDi>): { id: number; titolo: string } | undefined
  /** Un solo capitolo, salvato a mano: non conta come uscita e non dice nulla sugli altri. */
  registra(serie: number, sito: Sito, c: CapitoloTrovato): { capitolo: number; copia: number }
  /** Smette di seguire la serie da quel sito: ciò che è già nell'archivio resta. Dà il riferimento, per poterla ricollegare. */
  scollega(serie: number, sito: Sito, /** il sito non è più una fonte, ma i nomi che dava sono giusti */ tieniNomi?: boolean): string
  /** Toglie un sito deprecato da ogni serie che ne ha un altro. Restituisce quante. */
  togliSito(sito: Sito): number
  /** `nuovi`: capitoli diventati gratuiti in una lingua scelta, dopo il primo aggiornamento della sorgente. Tutte le sorgenti in una volta: così si accoda la copia migliore. */
  aggiorna(serie: number, trovati: { sito: Sito; capitoli: CapitoloTrovato[] }[]): { nuovi: number[] }
  aggiornaCapitoli(serie: number, sito: Sito, c: CapitoloTrovato[]): { nuovi: number[] }
  /** La copia da scaricare, se il capitolo non è già preso in quella lingua. */
  sceglieCopia(capitolo: number, lingua: Lingua, /** per molti capitoli insieme: si calcola una volta */ ordine?: Sito[]): number | undefined
  /** `sceglieCopia` per molti capitoli della stessa serie. */
  scelta(serie: number): (capitolo: number, lingua: Lingua) => number | undefined
  /** Le copie da scaricare per avere tutti i capitoli liberi di una serie, dal primo. Quelle non riuscite si riprovano. */
  mancanti(serie: number): { copia: number; capitolo: number; daLeggere: boolean }[]
  /** Per ogni serie a cui ne manca almeno uno, quanti capitoli prenderebbe `mancanti`. */
  quantiMancano(): Record<number, number>
  /** I siti collegati, dal preferito all'ultimo. */
  ordineFonti(serie: number, lingua: Lingua): Sito[]
  scegliLingue(serie: number, lingue: Lingua[]): void
  /** null: sceglie l'app, nel modo indicato o in quello che la serie ha già. */
  scegliSorgente(serie: number, sito: Sito | null, automatica?: Automatica): void
  piattaforme(serie: number): Piattaforma[]
  elenco(f: FiltroLibreria): RigaLibreria[]
  doppioni(): [number, number][]
}

export const chiaveTitolo = (t: string) => perRicerca(t).replace(/[^\p{L}\p{N}]/gu, '')
/** I nomi che non sono il titolo, uno per volta anche se cambiano solo maiuscole o segni. */
export const nomiDiversi = (titolo: string, nomi: string[]) => { const m = new Map(nomi.map((n) => [chiaveTitolo(n), n])); m.delete(chiaveTitolo(titolo)); return [...m.values()] }
/** Ogni titolo della libreria, anche alternativo, con la sua serie. */
export function titoliDi(db: DatabaseSync): Map<string, { id: number; titolo: string }> {
  const m = new Map<string, { id: number; titolo: string }>()
  for (const s of db.prepare('SELECT id, titolo, titoliAlt FROM serie').all()) for (const t of [String(s.titolo), ...JSON.parse(String(s.titoliAlt)) as string[]]) if (chiaveTitolo(t)) m.set(chiaveTitolo(t), { id: Number(s.id), titolo: String(s.titolo) })
  return m
}

const FISSABILI: StatoLettura[] = ['lettura', 'daLeggere']
/** Fino all'avanzamento importato il capitolo nasce già letto. */
const NUOVO = 'INSERT OR IGNORE INTO capitolo (serie, numero, ordine, titolo, uscitoIl, lettoIl) SELECT id, ?2, ?3, ?4, ?5, iif(?3 <= lettoFino, lettoFinoIl, NULL) FROM serie WHERE id = ?1'

export function creaLibreria({ db, ora, accoda, manuale, presente = () => true }: { db: DatabaseSync; ora(): number; manuale(sito: Sito): boolean; /** è ancora fra le fonti dell'app */ presente?(sito: Sito): boolean; accoda(copia: number): void }): Libreria {
  const proprietaria = (t: SerieTrovata) => db.prepare('SELECT serie FROM collegamento WHERE sito = ? AND ref = ?').get(t.sito, t.ref)?.serie as number | undefined
  const conSito = (serie: number, sito: Sito) => !!db.prepare('SELECT 1 FROM collegamento WHERE serie = ? AND sito = ?').get(serie, sito)

  function collega(serie: number, t: SerieTrovata) {
    const di = proprietaria(t)
    if (di === serie) return
    if (di !== undefined) throw new ErroreUtente('Questa sorgente è già collegata a un’altra serie')
    if (conSito(serie, t.sito)) throw new ErroreUtente('La serie è già collegata a un’altra voce dello stesso sito')
    if (!db.prepare('SELECT 1 FROM serie WHERE id = ?').get(serie)) throw new ErroreUtente('La serie non esiste')
    transazione(db, () => {
      db.prepare('INSERT INTO collegamento (serie, sito, ref, indirizzo, ordine) VALUES (?, ?, ?, ?, (SELECT coalesce(max(ordine) + 1, 0) FROM collegamento WHERE serie = ?))').run(serie, t.sito, t.ref, t.indirizzo, serie)
      unisci(serie, t) // senza segnarlo come nome della fonte: da un'importazione arriva quello del file
    })
  }
  function completa(serie: number, t: SerieTrovata) {
    db.prepare('UPDATE collegamento SET titolo = ?1, info = coalesce(?2, info), infoIl = iif(?2 IS NULL, infoIl, ?3), copertina = coalesce(?7, copertina), nomi = ?8 WHERE serie = ?4 AND sito = ?5 AND ref = ?6').run(t.titolo, t.info ? JSON.stringify(t.info) : null, ora(), serie, t.sito, t.ref, t.copertina ?? null, JSON.stringify([t.titolo, ...t.titoliAlt]))
    unisci(serie, t)
  }
  function unisci(serie: number, t: SerieTrovata) {
    const s = db.prepare('SELECT titolo, titoliAlt FROM serie WHERE id = ?').get(serie)
    if (!s) return
    const alt = new Set([...JSON.parse(String(s.titoliAlt)) as string[], t.titolo, ...t.titoliAlt]); alt.delete(String(s.titolo))
    db.prepare('UPDATE serie SET titoliAlt = ?, copertina = coalesce(copertina, ?) WHERE id = ?').run(JSON.stringify([...alt]), t.copertina ?? null, serie)
  }

  const libreria: Libreria = {
    collega, completa,
    scegliTitolo(serie, titolo) {
      const s = db.prepare('SELECT titolo, titoliAlt FROM serie WHERE id = ?').get(serie)
      if (!s) throw new ErroreUtente('La serie non esiste')
      const prima = String(s.titolo), alt = JSON.parse(String(s.titoliAlt)) as string[]
      if (titolo === prima) return
      if (!alt.includes(titolo)) throw new ErroreUtente('Scegli uno dei nomi della serie')
      db.prepare('UPDATE serie SET titolo = ?, titoliAlt = ? WHERE id = ?').run(titolo, JSON.stringify([prima, ...alt.filter((x) => x !== titolo)]), serie)
    },
    fissabile(serie) {
      return !!db.prepare(`SELECT 1 FROM serie s JOIN capitolo c ON c.serie = s.id JOIN copia k ON k.capitolo = c.id WHERE s.id = ?1 AND s.stato IN ('lettura', 'daLeggere') AND c.scartatoIl IS NULL AND instr(s.lingue, k.lingua)
        AND c.ordine > coalesce((SELECT max(ordine) FROM capitolo WHERE serie = ?1 AND lettoIl IS NOT NULL AND scartatoIl IS NULL), -1) LIMIT 1`).get(serie)
    },
    fissa(serie, si, dal) {
      const s = db.prepare('SELECT stato FROM serie WHERE id = ?').get(serie)
      if (!s) throw new ErroreUtente('La serie non esiste')
      if (si && !FISSABILI.includes(s.stato as StatoLettura)) throw new ErroreUtente('Si fissano solo le serie in lettura o da leggere')
      if (si && !libreria.fissabile(serie)) throw new ErroreUtente('Questa serie non ha nulla da leggere')
      db.prepare('UPDATE serie SET fissataIl = ? WHERE id = ?').run(si ? dal ?? ora() : null, serie)
    },
    lettoFino: (serie, numero, quando) => transazione(db, () => {
      const n = numeroPulito(numero), ordine = Number.parseFloat(n) || 0
      if (ordine <= (db.prepare('SELECT max(ordine) n FROM capitolo WHERE serie = ? AND lettoIl IS NOT NULL').get(serie)!.n as number ?? -1)) return false
      db.prepare('UPDATE serie SET lettoFino = ?, lettoFinoIl = ? WHERE id = ?').run(ordine, quando, serie)
      db.prepare(NUOVO).run(serie, n, ordine, null, null)
      db.prepare('UPDATE capitolo SET lettoIl = ? WHERE serie = ? AND ordine <= ? AND lettoIl IS NULL').run(quando, serie, ordine)
      return true
    }),
    simile: (t, m = titoliDi(db)) => [t.titolo, ...t.titoliAlt].map((x) => m.get(chiaveTitolo(x))).find((x) => x && !conSito(x.id, t.sito)),
    registra: (serie, sito, c) => transazione(db, () => {
      const numero = numeroPulito(c.numero), lingua = c.lingua ?? 'en', chiave = [sito, c.gruppo ?? '', lingua] as const
      db.prepare(NUOVO).run(serie, numero, Number.parseFloat(numero) || 0, c.titolo ?? null, c.uscitoIl ?? null)
      const capitolo = db.prepare('SELECT id FROM capitolo WHERE serie = ? AND numero = ?').get(serie, numero)!.id as number
      db.prepare('UPDATE capitolo SET scartatoIl = NULL WHERE id = ?').run(capitolo) // se lo salva, lo vuole
      db.prepare(`INSERT INTO copia (capitolo, sito, gruppo, lingua, ref, indirizzo, stato) VALUES (?, ?, ?, ?, ?, ?, 'da salvare a mano')
        ON CONFLICT (capitolo, sito, gruppo, lingua) DO UPDATE SET ref = excluded.ref, indirizzo = excluded.indirizzo, accesso = 'libero'`).run(capitolo, ...chiave, c.ref, c.indirizzo)
      return { capitolo, copia: db.prepare('SELECT id FROM copia WHERE capitolo = ? AND sito = ? AND gruppo = ? AND lingua = ?').get(capitolo, ...chiave)!.id as number }
    }),
    togliSito(sito) {
      const serie = db.prepare('SELECT serie FROM collegamento a WHERE sito = ?1 AND EXISTS (SELECT 1 FROM collegamento b WHERE b.serie = a.serie AND b.sito <> ?1)').all(sito)
      for (const s of serie) libreria.scollega(Number(s.serie), sito, true)
      return serie.length
    },
    scollega(serie, sito, tieniNomi = false) {
      const aspettavano = db.prepare("SELECT k.capitolo, k.lingua FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE c.serie = ? AND k.sito = ? AND k.stato IN ('in coda', 'errore')").all(serie, sito) as { capitolo: number; lingua: Lingua }[]
      const ref = transazione(db, () => {
        const l = db.prepare('SELECT ref, titolo, nomi FROM collegamento WHERE serie = ? AND sito = ?').get(serie, sito), miei = 'capitolo IN (SELECT id FROM capitolo WHERE serie = ?)'
        if (!l) throw new ErroreUtente('Questa sorgente non è collegata alla serie')
        if (!db.prepare('SELECT 1 FROM collegamento WHERE serie = ? AND sito <> ?').get(serie, sito)) throw new ErroreUtente('È l’unica sorgente della serie: prima collegane un’altra')
        if (db.prepare(`SELECT 1 FROM copia WHERE ${miei} AND sito = ? AND stato = 'in corso'`).get(serie, sito)) throw new ErroreUtente('Un capitolo di questa sorgente è in corso di download: aspetta che finisca')
        db.prepare(`DELETE FROM copia WHERE ${miei} AND sito = ? AND stato <> 'archiviata'`).run(serie, sito)
        db.prepare('DELETE FROM capitolo WHERE serie = ? AND lettoIl IS NULL AND scartatoIl IS NULL AND NOT EXISTS (SELECT 1 FROM copia WHERE capitolo = capitolo.id)').run(serie)
        db.prepare('DELETE FROM collegamento WHERE serie = ? AND sito = ?').run(serie, sito); db.prepare('DELETE FROM qualita WHERE serie = ? AND sito = ?').run(serie, sito)
        db.prepare('UPDATE serie SET fonte = NULL WHERE id = ? AND fonte = ?').run(serie, sito)
        if (!tieniNomi) {
          const nomiDi = (x: Record<string, unknown>) => [...(x.titolo ? [String(x.titolo)] : []), ...(x.nomi ? JSON.parse(String(x.nomi)) as string[] : [])]
          const restano = new Set(db.prepare('SELECT titolo, nomi FROM collegamento WHERE serie = ?').all(serie).flatMap(nomiDi)), via = new Set(nomiDi(l).filter((n) => !restano.has(n)))
          const alt = JSON.parse(String(db.prepare('SELECT titoliAlt FROM serie WHERE id = ?').get(serie)!.titoliAlt)) as string[]
          if (via.size) db.prepare('UPDATE serie SET titoliAlt = ? WHERE id = ?').run(JSON.stringify(alt.filter((n) => !via.has(n))), serie)
        }
        return String(l.ref)
      })
      for (const a of aspettavano) { const k = libreria.sceglieCopia(a.capitolo, a.lingua); if (k !== undefined) accoda(k) }
      return ref
    },
    aggiungi: (t, scarica, lingue = ['en']) => proprietaria(t) ?? transazione(db, () => {
      const id = Number(db.prepare('INSERT INTO serie (titolo, titoliAlt, copertina, scarica, aggiuntaIl, stato) VALUES (?, ?, ?, ?, ?, ?)').run(t.titolo, JSON.stringify(t.titoliAlt), t.copertina ?? null, scarica, ora(), 'daLeggere').lastInsertRowid)
      collega(id, t); libreria.scegliLingue(id, lingue)
      return id
    }),

    aggiornaCapitoli: (serie, sito, capitoli) => libreria.aggiorna(serie, [{ sito, capitoli }]),

    aggiorna(serie, trovati) {
      const s = db.prepare('SELECT scarica, lingue FROM serie WHERE id = ?').get(serie) as { scarica: ModoScarica; lingue: string } | undefined
      if (!s) throw new ErroreUtente('La serie non esiste')
      const lingue = JSON.parse(s.lingue) as Lingua[], visti = new Set<number>(), nuovi = new Map<number, Set<Lingua>>()
      const libera = db.prepare("SELECT 1 FROM copia WHERE capitolo = ? AND lingua = ? AND accesso = 'libero' LIMIT 1")
      const nota = db.prepare('SELECT 1 FROM copia WHERE capitolo = ? AND sito = ? LIMIT 1')
      const capNuovo = db.prepare(NUOVO), capDi = db.prepare('SELECT id, scartatoIl FROM capitolo WHERE serie = ? AND numero = ?')
      const copia = db.prepare(`INSERT INTO copia (capitolo, sito, gruppo, lingua, ref, indirizzo, accesso, stato) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (capitolo, sito, gruppo, lingua) DO UPDATE SET ref = excluded.ref, indirizzo = excluded.indirizzo, accesso = excluded.accesso`)
      transazione(db, () => {
        for (const { sito, capitoli } of trovati) {
          const l = db.prepare('SELECT id, aggiornatoIl FROM collegamento WHERE serie = ? AND sito = ? ORDER BY ordine LIMIT 1').get(serie, sito) as { id: number; aggiornatoIl: number | null } | undefined
          if (!l) throw new ErroreUtente('La serie non è collegata a questa sorgente')
          // Alcuni siti a mano mostrano l'elenco a pezzi: i capitoli più vecchi, visti scorrendo, non sono nuovi.
          const massimo = manuale(sito) ? db.prepare('SELECT max(c.ordine) m FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE c.serie = ? AND k.sito = ?').get(serie, sito)!.m as number | null : null
          for (const x of capitoli) {
            const numero = numeroPulito(x.numero), lingua = x.lingua ?? 'en', accesso = x.accesso ?? 'libero'
            capNuovo.run(serie, numero, Number.parseFloat(numero) || 0, x.titolo ?? null, x.uscitoIl ?? null)
            const { id: cap, scartatoIl } = capDi.get(serie, numero) as { id: number; scartatoIl: number | null }
            visti.add(cap)
            const vecchio = massimo !== null && (Number.parseFloat(numero) || 0) < massimo && !nota.get(cap, sito)
            if (!vecchio && scartatoIl === null && l.aggiornatoIl !== null && accesso === 'libero' && lingue.includes(lingua) && !libera.get(cap, lingua)) nuovi.set(cap, (nuovi.get(cap) ?? new Set()).add(lingua))
            copia.run(cap, sito, x.gruppo ?? '', lingua, x.ref, x.indirizzo, accesso, manuale(sito) ? 'da salvare a mano' : 'disponibile')
          }
          db.prepare('UPDATE collegamento SET aggiornatoIl = ? WHERE id = ?').run(ora(), l.id)
        }
      })
      const trovato = db.prepare('UPDATE capitolo SET trovatoIl = ? WHERE id = ?'); transazione(db, () => { for (const id of nuovi.keys()) trovato.run(ora(), id) })
      const daPrendere = s.scarica === 'tutto' ? [...visti] : s.scarica === 'nuovi' ? [...nuovi.keys()] : []
      const ordinati = daPrendere.map((id) => ({ id, ordine: db.prepare('SELECT ordine FROM capitolo WHERE id = ?').get(id)!.ordine as number })).sort((a, b) => a.ordine - b.ordine)
      const scegli = libreria.scelta(serie)
      for (const { id } of ordinati) for (const lingua of lingue) {
        if (s.scarica === 'nuovi' && !nuovi.get(id)!.has(lingua)) continue
        const k = scegli(id, lingua)
        if (k !== undefined) accoda(k)
      }
      return { nuovi: [...nuovi.keys()] }
    },

    ordineFonti(serie, lingua) {
      const s = db.prepare('SELECT fonte, automatica FROM serie WHERE id = ?').get(serie) as { fonte: Sito | null; automatica: Automatica } | undefined
      if (!s) return []
      const voci = db.prepare(`SELECT l.sito, q.punteggio, q.incompleta, (SELECT count(DISTINCT k.capitolo) FROM capitolo c JOIN copia k ON k.capitolo = c.id WHERE c.serie = l.serie AND k.sito = l.sito AND k.lingua = ?2 AND k.accesso = 'libero') liberi
        FROM collegamento l LEFT JOIN qualita q ON q.serie = l.serie AND q.sito = l.sito AND q.lingua = ?2 WHERE l.serie = ?1 ORDER BY l.ordine`).all(serie, lingua) as { sito: Sito; punteggio: number | null; incompleta: number; liberi: number }[]
      return ordinaFonti(voci.map((v) => ({ sito: v.sito, liberi: v.liberi, mano: manuale(v.sito), tolta: !presente(v.sito), voto: v.punteggio === null ? null : { punteggio: v.punteggio, incompleta: v.incompleta === 1 } })), s.fonte, s.automatica).map((v) => v.sito)
    },
    scelta(serie) {
      const ordini = new Map<Lingua, Sito[]>()
      return (capitolo, lingua) => { const o = ordini.get(lingua) ?? libreria.ordineFonti(serie, lingua); ordini.set(lingua, o); return libreria.sceglieCopia(capitolo, lingua, o) }
    },
    mancanti(serie) {
      const l = db.prepare('SELECT lingue FROM serie WHERE id = ?').get(serie)?.lingue, scegli = libreria.scelta(serie)
      const errore = db.prepare("SELECT id FROM copia WHERE capitolo = ? AND lingua = ? AND stato = 'errore' AND accesso = 'libero'")
      return (l ? JSON.parse(String(l)) as Lingua[] : []).flatMap((lingua) => db.prepare(`SELECT id, ordine > coalesce((SELECT max(ordine) FROM capitolo WHERE serie = ?1 AND lettoIl IS NOT NULL AND scartatoIl IS NULL), -1) nuovo
        FROM capitolo WHERE serie = ?1 AND scartatoIl IS NULL ORDER BY ordine, id`).all(serie).flatMap((c) => {
        const capitolo = Number(c.id), copia = errore.get(capitolo, lingua)?.id as number | undefined ?? scegli(capitolo, lingua)
        return copia === undefined ? [] : [{ copia, capitolo, daLeggere: c.nuovo === 1 }]
      }))
    },
    quantiMancano: () => Object.fromEntries(db.prepare(`SELECT c.serie, count(DISTINCT c.id) n FROM capitolo c JOIN serie s ON s.id = c.serie JOIN copia k ON k.capitolo = c.id AND k.accesso = 'libero' AND k.stato IN ('disponibile', 'errore') AND instr(s.lingue, k.lingua)
      WHERE c.scartatoIl IS NULL AND (k.stato = 'errore' OR NOT EXISTS (SELECT 1 FROM copia x WHERE x.capitolo = c.id AND x.lingua = k.lingua AND x.stato IN ('in coda', 'in corso', 'archiviata'))) GROUP BY c.serie`).all().map((x) => [x.serie, Number(x.n)])),
    // Prima l'ordine delle sorgenti, poi il gruppo preferito.
    sceglieCopia(capitolo, lingua, ordine) {
      const k = db.prepare(`SELECT k.id, k.sito, c.serie FROM copia k JOIN capitolo c ON c.id = k.capitolo LEFT JOIN collegamento l ON l.serie = c.serie AND l.sito = k.sito
        WHERE k.capitolo = ?1 AND k.lingua = ?2 AND k.accesso = 'libero' AND k.stato = 'disponibile' AND c.scartatoIl IS NULL
          AND NOT EXISTS (SELECT 1 FROM copia WHERE capitolo = ?1 AND lingua = ?2 AND stato IN ('in coda', 'in corso', 'archiviata', 'errore'))
        ORDER BY k.gruppo = coalesce(l.gruppo, '') DESC, k.id`).all(capitolo, lingua) as { id: number; sito: Sito; serie: number }[]
      if (k.length < 2) return k[0]?.id
      const o = ordine ?? libreria.ordineFonti(k[0]!.serie, lingua), posto = (s: Sito) => { const i = o.indexOf(s); return i < 0 ? o.length : i }
      return k.toSorted((a, b) => posto(a.sito) - posto(b.sito))[0]!.id
    },

    scegliLingue(serie, lingue) {
      const l = LINGUE.filter((x) => lingue.includes(x))
      if (!l.length) throw new ErroreUtente('Scegli almeno una lingua')
      if (!db.prepare('UPDATE serie SET lingue = ? WHERE id = ?').run(JSON.stringify(l), serie).changes) throw new ErroreUtente('La serie non esiste')
    },
    scegliSorgente(serie, sito, automatica) {
      if (sito !== null && !db.prepare('SELECT 1 FROM collegamento WHERE serie = ? AND sito = ?').get(serie, sito)) throw new ErroreUtente('Questa sorgente non è collegata alla serie')
      if (!db.prepare('UPDATE serie SET fonte = ?, automatica = coalesce(?, automatica) WHERE id = ?').run(sito, automatica ?? null, serie).changes) throw new ErroreUtente('La serie non esiste')
    },
    piattaforme: (serie) => db.prepare(`
      WITH k AS (SELECT k.sito, k.lingua, c.id, c.numero, c.ordine, max(k.accesso = 'libero') libero, max(k.accesso = 'pagamento') pag, max(k.stato = 'archiviata') arch
        FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE c.serie = ? AND c.scartatoIl IS NULL GROUP BY k.sito, k.lingua, c.id)
      SELECT sito, lingua, count(*) totale, sum(libero) liberi, sum(NOT libero AND pag) aPagamento, sum(NOT libero AND NOT pag) registrazione, sum(arch) archiviati,
        (SELECT numero FROM k x WHERE x.sito = k.sito AND x.lingua = k.lingua ORDER BY ordine DESC LIMIT 1) ultimo,
        (SELECT numero FROM k x WHERE x.sito = k.sito AND x.lingua = k.lingua AND libero ORDER BY ordine DESC LIMIT 1) ultimoLibero
      FROM k GROUP BY sito, lingua ORDER BY sito, lingua`).all(serie).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null)) as Piattaforma),

    elenco(f) {
      const righe = db.prepare(`
        WITH letti AS (SELECT serie, max(ordine) fino, max(lettoIl) lettoIl FROM capitolo WHERE lettoIl IS NOT NULL AND scartatoIl IS NULL GROUP BY serie),
        capitoli AS (SELECT c.serie, max(c.ordine) ultimo, max(c.uscitoIl) uscitoIl, sum(c.ordine > coalesce(l.fino, -1)) daLeggere FROM capitolo c JOIN serie s ON s.id = c.serie LEFT JOIN letti l ON l.serie = c.serie
          WHERE c.scartatoIl IS NULL AND EXISTS (SELECT 1 FROM copia k WHERE k.capitolo = c.id AND instr(s.lingue, k.lingua)) GROUP BY c.serie),
        archivio AS (SELECT c.serie, count(DISTINCT c.id) n, count(DISTINCT iif(c.ordine > coalesce(l.fino, -1), c.id, NULL)) pronti FROM capitolo c JOIN copia k ON k.capitolo = c.id AND k.stato = 'archiviata' LEFT JOIN letti l ON l.serie = c.serie WHERE c.scartatoIl IS NULL GROUP BY c.serie)
        SELECT s.id, s.titolo, s.titoliAlt, s.stato, s.scarica, s.voto, s.fissataIl, s.etichette, s.lingue, s.copertina, l.lettoIl, c.uscitoIl, coalesce(c.daLeggere, 0) daLeggere, coalesce(a.pronti, 0) pronti, coalesce(a.n, 0) archiviati,
          (SELECT json_group_array(sito ORDER BY ordine) FROM collegamento WHERE serie = s.id) siti, (SELECT json_group_array(titolo ORDER BY ordine) FROM collegamento WHERE serie = s.id AND titolo IS NOT NULL) nomi,
          (SELECT json_group_object(sito, indirizzo) FROM collegamento WHERE serie = s.id AND indirizzo LIKE 'https://%') indirizzi,
          (SELECT numero FROM capitolo WHERE serie = s.id AND ordine = l.fino AND scartatoIl IS NULL LIMIT 1) letto, (SELECT numero FROM capitolo WHERE serie = s.id AND ordine = c.ultimo AND scartatoIl IS NULL LIMIT 1) ultimo,
          (SELECT iif(c.lettoIl IS NULL, 1, NULL) FROM posizione p JOIN capitolo c ON c.id = p.capitolo WHERE c.serie = s.id AND c.scartatoIl IS NULL ORDER BY p.quando DESC LIMIT 1) aMeta
        FROM serie s LEFT JOIN letti l ON l.serie = s.id LEFT JOIN capitoli c ON c.serie = s.id LEFT JOIN archivio a ON a.serie = s.id`).all()
        .map((r) => ({ ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null)), titoliAlt: JSON.parse(String(r.titoliAlt)), nomi: nomiDiversi(String(r.titolo), JSON.parse(String(r.nomi))), etichette: JSON.parse(String(r.etichette)), lingue: JSON.parse(String(r.lingue)), indirizzi: JSON.parse(String(r.indirizzi)), siti: [...new Set(JSON.parse(String(r.siti)))] }) as RigaLibreria)
      const q = perRicerca(f.testo ?? ''), titolo = (a: RigaLibreria, b: RigaLibreria) => a.titolo.localeCompare(b.titolo, 'it', { numeric: true })
      const per = { titolo: () => 0, uscita: (r: RigaLibreria) => r.uscitoIl ?? 0, lettura: (r: RigaLibreria) => r.lettoIl ?? 0, voto: (r: RigaLibreria) => r.voto ?? 0 }[f.ordine]
      return righe.filter((r) => (!f.stato || r.stato === f.stato) && (!f.sito || r.siti.includes(f.sito)) && (!f.soloDaLeggere || r.daLeggere > 0)
        && (f.etichette ?? []).every((e) => r.etichette.includes(e)) && (!q || [r.titolo, ...r.titoliAlt].some((t) => perRicerca(t).includes(q)))).sort((a, b) => per(b) - per(a) || titolo(a, b))
    },

    doppioni() {
      const di = new Map<string, Set<number>>()
      for (const s of db.prepare('SELECT id, titolo, titoliAlt FROM serie ORDER BY id').all()) for (const t of [String(s.titolo), ...JSON.parse(String(s.titoliAlt)) as string[]]) {
        const k = perRicerca(t).replace(/[^\p{L}\p{N}]/gu, '')
        if (k) di.set(k, (di.get(k) ?? new Set()).add(Number(s.id)))
      }
      const coppie = new Map<string, [number, number]>()
      for (const x of di.values()) { const v = [...x]; for (const [i, a] of v.entries()) for (const b of v.slice(i + 1)) coppie.set(`${a}-${b}`, [a, b]) }
      return [...coppie.values()]
    },
  }
  return libreria
}
