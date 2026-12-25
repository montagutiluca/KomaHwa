import type { DatabaseSync } from 'node:sqlite'
import { ErroreUtente } from '../comune/errore.ts'
import { dopoEliminazione, spostaTagli, unisci } from '../comune/tagli.ts'
import type { PaginaSalvata, TaglioSalvato } from '../comune/tipi.ts'
import type { Archivio } from './archivio.ts'
import { datiSerie } from './coda.ts'
import { transazione } from './db.ts'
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
}
type Riga = PaginaSalvata & { id: number; copia: number; ordine: number; cartella: string }
const errore = (statusCode: number, m: string) => Object.assign(new Error(m), { statusCode })

export function creaTagli({ db, archivio }: { db: DatabaseSync; archivio: Archivio }): Tagli {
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
    nascondi: (serie, impronta, si) => inFila(async () => {
      const s = datiSerie(db, serie), nascoste = (s.nascoste ?? []).filter((x) => x !== impronta); if (si) nascoste.push(impronta)
      if (s.cartella) await archivio.salvaSerie({ ...s, nascoste })
      db.prepare(si ? 'INSERT OR IGNORE INTO immagine_nascosta (serie, impronta) VALUES (?, ?)' : 'DELETE FROM immagine_nascosta WHERE serie = ? AND impronta = ?').run(serie, impronta)
    }),
    riscrivi: (id, impronta, b, parti) => inFila(async () => {
      const p = intatta(id, impronta), tolti = unisci(parti.map((t) => ({ pagina: 0, ...t }))), m = misura(b)
      if (!tolti.length || tolti.some((t) => !(t.da >= 0 && t.da < t.a && t.a <= p.altezza))) throw new ErroreUtente('Le parti da eliminare non sono valide')
      if (!m || m.larghezza !== p.larghezza || m.altezza !== dopoEliminazione(p.altezza, tolti)) throw new ErroreUtente('L’immagine ricevuta non corrisponde alla pagina ritagliata')
      const miei = spostaTagli(tagliDi(p.copia).filter((t) => t.pagina === id), tolti), tutti = [...tagliDi(p.copia).filter((t) => t.pagina !== id), ...miei], n = await archivio.sostituisci(`${p.cartella}/${p.file}`, b, p.ordine)
      await archivio.cambiaCapitolo(p.cartella, (d) => ({ ...d, ritagliato: true, pagine: d.pagine.map((x, i) => i === p.ordine ? n : x) })); await annota(p.copia, p.cartella, tutti)
      transazione(db, () => {
        db.prepare('UPDATE pagina SET file = ?, altezza = ?, impronta = ?, byte = ? WHERE id = ?').run(n.file, n.altezza, n.impronta, n.byte!, id)
        db.prepare('UPDATE copia SET ritagliata = 1 WHERE id = ?').run(p.copia)
        db.prepare('DELETE FROM taglio WHERE pagina = ?').run(id); for (const t of miei) db.prepare('INSERT INTO taglio (id, pagina, da, a) VALUES (?, ?, ?, ?)').run(t.id, id, t.da, t.a)
        for (const x of db.prepare('SELECT capitolo, frazione FROM posizione WHERE copia = ? AND pagina = ?').all(p.copia, p.ordine)) db.prepare('UPDATE posizione SET frazione = ? WHERE capitolo = ?').run(Math.min(1, dopoEliminazione(Number(x.frazione) * p.altezza, tolti) / n.altezza), x.capitolo!)
      })
      if (n.file !== p.file) await archivio.scarta(`${p.cartella}/${p.file}`)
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
    }),
  }
}
