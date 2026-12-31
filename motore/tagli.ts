import type { DatabaseSync } from 'node:sqlite'
import { CONVIENE } from '../comune/compressione.ts'
import { ErroreUtente } from '../comune/errore.ts'
import { dopoEliminazione, spostaTagli, unisci } from '../comune/tagli.ts'
import type { PaginaSalvata, TaglioSalvato } from '../comune/tipi.ts'
import type { Archivio } from './archivio.ts'
import { datiSerie } from './coda.ts'
import { transazione } from './db.ts'
import { RESA } from './qualita.ts'
import { misura } from './immagini.ts'

type Taglio = { id?: number; pagina: number; da: number; a: number }
export interface Tagli {
  /** `pagina` è l'identificativo della pagina. Restituisce gli identificativi dei tagli, per annullare. */
  aggiungi(t: Taglio[]): Promise<number[]>
  togli(id: number): Promise<void>
  /** Nasconde o mostra la stessa immagine in tutti i capitoli della serie, anche futuri. */
  nascondi(serie: number, impronta: string, si: boolean): Promise<void>
  /** Sostituisce il file della pagina, dopo aver messo l'originale nel Cestino. `tolti`: le parti che mancano in `b`. */
  riscrivi(pagina: number, impronta: string, b: Uint8Array, tolti: { da: number; a: number }[]): Promise<void>
  /** Toglie dal capitolo una pagina intera. */
  elimina(pagina: number, impronta: string): Promise<void>
  /** Mette la versione AVIF, anche divisa in parti, al posto della pagina. Restituisce i byte nuovi. */
  comprimi(pagina: number, impronta: string, parti: Uint8Array[], originali: 'cestino' | 'elimina'): Promise<number>
}
type Riga = Omit<PaginaSalvata, 'resa'> & { resa: number | null; id: number; copia: number; ordine: number; cartella: string }
const errore = (statusCode: number, m: string) => Object.assign(new Error(m), { statusCode })

export function creaTagli({ db, archivio, ritagliata }: { db: DatabaseSync; archivio: Archivio; /** i file di una copia sono cambiati per un ritaglio */ ritagliata?(copia: number): void }): Tagli {
  // Una modifica alla volta: file, capitolo.json e database devono restare d'accordo.
  let turno: Promise<unknown> = Promise.resolve()
  const inFila = <T>(f: () => Promise<T>): Promise<T> => { const p = turno.then(f); turno = p.catch(() => {}); return p }

  const riga = (id: number): Riga => {
    const p = db.prepare("SELECT p.*, k.cartella FROM pagina p JOIN copia k ON k.id = p.copia WHERE p.id = ? AND k.stato = 'archiviata'").get(id) as Riga | undefined
    if (!p) throw errore(404, 'pagina')
    return p
  }
  const intatta = (id: number, impronta: string) => { const p = riga(id); if (p.impronta !== impronta) throw errore(409, 'La pagina è cambiata nel frattempo. Riapri il capitolo e riprova.'); return p }
  const tagliDi = (copia: number) => db.prepare('SELECT t.id, t.pagina, t.da, t.a FROM taglio t JOIN pagina p ON p.id = t.pagina WHERE p.copia = ? ORDER BY p.ordine, t.da').all(copia) as Required<Taglio>[]
  /** Scrive in capitolo.json i tagli come saranno. */
  async function annota(copia: number, cartella: string, tagli: Taglio[]) {
    const posto = new Map(db.prepare('SELECT id, ordine FROM pagina WHERE copia = ?').all(copia).map((p) => [p.id as number, p.ordine as number]))
    await archivio.cambiaCapitolo(cartella, (d) => conTagli(d, unisci(tagli.map((t) => ({ pagina: posto.get(t.pagina)!, da: t.da, a: t.a })))))
  }
  const conTagli = <D extends { tagli?: TaglioSalvato[] }>({ tagli: _, ...d }: D, tagli: TaglioSalvato[]) => ({ ...d, ...(tagli.length && { tagli }) }) as D

  async function nascondi(serie: number, impronte: string[], si: boolean) {
    const s = datiSerie(db, serie), nascoste = [...new Set([...(s.nascoste ?? []).filter((x) => !impronte.includes(x)), ...(si ? impronte : [])])]
    if (s.cartella) await archivio.salvaSerie({ ...s, nascoste })
    for (const i of impronte) db.prepare(si ? 'INSERT OR IGNORE INTO immagine_nascosta (serie, impronta) VALUES (?, ?)' : 'DELETE FROM immagine_nascosta WHERE serie = ? AND impronta = ?').run(serie, i)
  }

  return {
    aggiungi: (t) => inFila(async () => {
      const copie = new Map<number, string>()
      for (const x of t) { const p = riga(x.pagina); if (!(x.da >= 0 && x.da < x.a && x.a <= p.altezza)) throw new ErroreUtente('La parte scelta esce dalla pagina'); copie.set(p.copia, p.cartella) }
      const di = new Map(t.map((x) => [x, riga(x.pagina).copia]))
      for (const [k, cartella] of copie) await annota(k, cartella, [...tagliDi(k), ...t.filter((x) => di.get(x) === k)])
      return transazione(db, () => t.map((x) => Number(db.prepare('INSERT INTO taglio (pagina, da, a) VALUES (?, ?, ?)').run(x.pagina, x.da, x.a).lastInsertRowid)))
    }),
    togli: (id) => inFila(async () => {
      const t = db.prepare('SELECT pagina FROM taglio WHERE id = ?').get(id)
      if (!t) throw errore(404, 'taglio')
      const p = riga(Number(t.pagina)); await annota(p.copia, p.cartella, tagliDi(p.copia).filter((x) => x.id !== id))
      db.prepare('DELETE FROM taglio WHERE id = ?').run(id)
    }),
    nascondi: (serie, impronta, si) => inFila(() => nascondi(serie, [impronta], si)),
    comprimi: (id, impronta, parti, originali) => inFila(async () => {
      const p = intatta(id, impronta), m = parti.map(misura), byte = parti.reduce((n, b) => n + b.length, 0)
      if (!parti.length || m.some((x) => x?.tipo !== 'avif')) throw new ErroreUtente('L’immagine ricevuta non è un AVIF valido')
      if (m.some((x) => x!.larghezza !== p.larghezza) || m.reduce((n, x) => n + x!.altezza, 0) !== p.altezza) throw new ErroreUtente('L’immagine ricevuta non corrisponde alla pagina')
      if (byte >= p.byte! * CONVIENE) throw new ErroreUtente('La pagina convertita non è più leggera')
      const n = parti.length, da = m.map((_, i) => m.slice(0, i).reduce((s, x) => s + x!.altezza, 0)), tipo = p.file.endsWith('.png') ? 'png' : 'jpeg', valeva = p.resa ?? Math.round(p.byte! * RESA[tipo])
      const nuove = (await archivio.affianca(`${p.cartella}/${p.file}`, parti)).map((x) => ({ ...x, resa: Math.round(valeva * x.altezza / p.altezza) }))
      const serie = Number(db.prepare('SELECT c.serie FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE k.id = ?').get(p.copia)!.serie)
      if (db.prepare('SELECT 1 FROM immagine_nascosta WHERE serie = ? AND impronta = ?').get(serie, impronta)) await nascondi(serie, nuove.map((x) => x.impronta), true)
      /** Dove finisce un taglio della pagina: una parte per ogni pezzo che tocca. */
      const divisi = (t: { da: number; a: number }) => nuove.flatMap((x, i) => { const a = Math.max(0, t.da - da[i]!), z = Math.min(x.altezza, t.a - da[i]!); return z > a ? [{ pezzo: i, da: a, a: z }] : [] })
      await archivio.cambiaCapitolo(p.cartella, (d) => conTagli({ ...d, pagine: d.pagine.flatMap((x, i) => i === p.ordine ? nuove : [x]) }, (d.tagli ?? []).flatMap((t) => t.pagina < p.ordine ? [t] : t.pagina > p.ordine ? [{ ...t, pagina: t.pagina + n - 1 }] : divisi(t).map((x) => ({ pagina: p.ordine + x.pezzo, da: x.da, a: x.a })))))
      transazione(db, () => {
        const cambia = (x: typeof nuove[number], riga: number) => db.prepare('UPDATE pagina SET file = ?, altezza = ?, impronta = ?, byte = ?, resa = ? WHERE id = ?').run(x.file, x.altezza, x.impronta, x.byte!, x.resa, riga)
        if (n === 1) return void cambia(nuove[0]!, id)
        // Divisa: righe tutte nuove, così un lettore rimasto aperto se ne accorge invece di mostrare una parte al posto dell'intera.
        const suoi = db.prepare('SELECT da, a FROM taglio WHERE pagina = ?').all(id) as { da: number; a: number }[]
        db.prepare('DELETE FROM pagina WHERE id = ?').run(id)
        for (const x of db.prepare('SELECT id FROM pagina WHERE copia = ? AND ordine > ? ORDER BY ordine DESC').all(p.copia, p.ordine)) db.prepare('UPDATE pagina SET ordine = ordine + ? WHERE id = ?').run(n - 1, x.id!)
        const righe = nuove.map((x, i) => db.prepare('INSERT INTO pagina (copia, ordine, file, larghezza, altezza, impronta, byte, resa) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(p.copia, p.ordine + i, x.file, x.larghezza, x.altezza, x.impronta, x.byte!, x.resa).lastInsertRowid)
        for (const t of suoi) for (const x of divisi(t)) db.prepare('INSERT INTO taglio (pagina, da, a) VALUES (?, ?, ?)').run(righe[x.pezzo]!, x.da, x.a)
        db.prepare('UPDATE posizione SET pagina = pagina + ? WHERE copia = ? AND pagina > ?').run(n - 1, p.copia, p.ordine)
        for (const x of db.prepare('SELECT capitolo, frazione FROM posizione WHERE copia = ? AND pagina = ?').all(p.copia, p.ordine)) {
          const y = Number(x.frazione) * p.altezza, i = Math.max(0, da.findLastIndex((d) => d <= y)); db.prepare('UPDATE posizione SET pagina = ?, frazione = ? WHERE capitolo = ?').run(p.ordine + i, Math.min(1, (y - da[i]!) / nuove[i]!.altezza), x.capitolo!)
        }
      })
      // Tutto è già al suo posto: se il Cestino non risponde resta solo un file in più.
      // Una pagina ritagliata non è l'originale: quello è già nel Cestino da quando è stata tagliata.
      const ritaglio = p.resa !== null, originale = `${p.cartella}/${p.file}`
      try { await (originali === 'cestino' && !ritaglio ? archivio.cestina(originale) : archivio.scarta(originale)) } catch (e) { console.error('Originale non tolto:', originale, e) }
      return byte
    }),
    riscrivi: (id, impronta, b, parti) => inFila(async () => {
      const p = intatta(id, impronta), tolti = unisci(parti.map((t) => ({ pagina: 0, ...t }))), m = misura(b)
      if (!tolti.length || tolti.some((t) => !(t.da >= 0 && t.da < t.a && t.a <= p.altezza))) throw new ErroreUtente('Le parti da eliminare non sono valide')
      if (!m || m.larghezza !== p.larghezza || m.altezza !== dopoEliminazione(p.altezza, tolti)) throw new ErroreUtente('L’immagine ricevuta non corrisponde alla pagina ritagliata')
      const miei = spostaTagli(tagliDi(p.copia).filter((t) => t.pagina === id), tolti), tutti = [...tagliDi(p.copia).filter((t) => t.pagina !== id), ...miei], n = await archivio.sostituisci(`${p.cartella}/${p.file}`, b, p.ordine)
      n.resa = Math.round((p.resa ?? p.byte! * RESA[p.file.endsWith('.jpg') ? 'jpeg' : p.file.slice(p.file.lastIndexOf('.') + 1) as keyof typeof RESA]) * n.altezza / p.altezza) // il voto resta quello della pagina scaricata
      await archivio.cambiaCapitolo(p.cartella, (d) => ({ ...d, ritagliato: true, pagine: d.pagine.map((x, i) => i === p.ordine ? n : x) })); await annota(p.copia, p.cartella, tutti)
      transazione(db, () => {
        db.prepare('UPDATE pagina SET file = ?, altezza = ?, impronta = ?, byte = ?, resa = ?, lasciata = 0 WHERE id = ?').run(n.file, n.altezza, n.impronta, n.byte!, n.resa ?? null, id)
        db.prepare('UPDATE copia SET ritagliata = 1 WHERE id = ?').run(p.copia)
        db.prepare('DELETE FROM taglio WHERE pagina = ?').run(id); for (const t of miei) db.prepare('INSERT INTO taglio (id, pagina, da, a) VALUES (?, ?, ?, ?)').run(t.id, id, t.da, t.a)
        for (const x of db.prepare('SELECT capitolo, frazione FROM posizione WHERE copia = ? AND pagina = ?').all(p.copia, p.ordine)) db.prepare('UPDATE posizione SET frazione = ? WHERE capitolo = ?').run(Math.min(1, dopoEliminazione(Number(x.frazione) * p.altezza, tolti) / n.altezza), x.capitolo!)
      })
      if (n.file !== p.file) await archivio.scarta(`${p.cartella}/${p.file}`)
      ritagliata?.(p.copia)
    }),
    elimina: (id, impronta) => inFila(async () => {
      const p = intatta(id, impronta), tutte = Number(db.prepare('SELECT count(*) n FROM pagina WHERE copia = ?').get(p.copia)!.n)
      if (tutte < 2) throw new ErroreUtente('È l’unica pagina del capitolo: non si può eliminare')
      const prima = await archivio.cambiaCapitolo(p.cartella, (d) => conTagli({ ...d, ritagliato: true, pagine: d.pagine.filter((_, i) => i !== p.ordine) }, (d.tagli ?? []).filter((t) => t.pagina !== p.ordine).map((t) => ({ ...t, pagina: t.pagina - Number(t.pagina > p.ordine) }))))
      try { await archivio.cestina(`${p.cartella}/${p.file}`) } catch (e) { await archivio.cambiaCapitolo(p.cartella, () => prima); throw e }
      transazione(db, () => {
        db.prepare('DELETE FROM pagina WHERE id = ?').run(id); db.prepare('UPDATE copia SET ritagliata = 1 WHERE id = ?').run(p.copia)
        for (const x of db.prepare('SELECT id FROM pagina WHERE copia = ? AND ordine > ? ORDER BY ordine').all(p.copia, p.ordine)) db.prepare('UPDATE pagina SET ordine = ordine - 1 WHERE id = ?').run(x.id!)
        const ultima = p.ordine === tutte - 1
        db.prepare('UPDATE posizione SET pagina = ?, frazione = ? WHERE copia = ? AND pagina = ?').run(ultima ? p.ordine - 1 : p.ordine, ultima ? 1 : 0, p.copia, p.ordine)
        if (!ultima) db.prepare('UPDATE posizione SET pagina = pagina - 1 WHERE copia = ? AND pagina > ?').run(p.copia, p.ordine)
      })
      ritagliata?.(p.copia)
    }),
  }
}
