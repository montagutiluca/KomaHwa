import { randomBytes } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { erroreSorgente, ErroreUtente } from '../comune/errore.ts'
import type { Lingua, Sito } from '../comune/tipi.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import { misura } from './immagini.ts'
import { paginaDi, type Qualita } from './qualita.ts'
import type { Rete } from './rete.ts'

/** `frazione`: punto della pagina da mostrare, lo stesso momento del capitolo in ogni sorgente. */
export type Immagine = { n: number; larghezza: number; altezza: number; byte: number; frazione: number }
export type Campioni = { id: string; capitolo: string; lingua: Lingua; proposta: Sito; fonti: { sito: Sito; punteggio: number; incompleta: boolean; immagini: Immagine[] }[]; errori: { sito: Sito; messaggio: string }[] }
const PUNTI = [0.35, 0.65]

function trova(altezze: number[], parte: number): { i: number; frazione: number } {
  let resta = parte * altezze.reduce((a, b) => a + b, 0)
  for (const [i, h] of altezze.entries()) { if (resta < h) return { i, frazione: resta / h }; resta -= h }
  return { i: altezze.length - 1, frazione: 1 }
}

/** Poche pagine per sorgente in una cartella temporanea, da guardare fianco a fianco. Una prova alla volta. */
export function creaCampioni({ qualita, rete, sorgenti, cartella, bloccata }: { qualita: Qualita; rete: Rete; sorgenti: Map<Sito, Sorgente>; cartella: string; bloccata(sito: Sito, motivo: string): void }) {
  let attuale: { id: string; file: string[] } | null = null
  const svuota = async () => { attuale = null; await rm(cartella, { recursive: true, force: true, maxRetries: 3 }) }

  async function prepara(serie: number, lingua: Lingua): Promise<Campioni> {
    await svuota()
    let k = qualita.comune(serie, lingua), stima = qualita.esiti(serie).filter((e) => e.lingua === lingua)
    if (!k.every((x) => stima.some((e) => e.sito === x.sito))) { stima = await qualita.confronta(serie, lingua); k = k.filter((x) => stima.some((e) => e.sito === x.sito)) }
    const mia = { id: randomBytes(12).toString('hex'), file: [] as string[] }, dir = join(cartella, mia.id), errori: Campioni['errori'] = []
    attuale = mia; await mkdir(dir, { recursive: true })
    const fonti = (await Promise.all(k.map(async (x) => {
      const e = stima.find((y) => y.sito === x.sito)!, s = sorgenti.get(x.sito)!
      try {
        const pagine = await s.pagine(x.ref), scelte = new Map<number, Promise<Omit<Immagine, 'frazione'>>>(), immagini: Immagine[] = []
        if (!pagine.length) throw new Error('nessuna pagina')
        const altezze = e.capitolo === x.numero && e.altezze?.length === pagine.length ? e.altezze : pagine.map(() => 1)
        for (const q of PUNTI) {
          const { i, frazione } = trova(altezze, q)
          if (!scelte.has(i)) scelte.set(i, (async () => {
            const b = await paginaDi(rete, s, x.ref, i, pagine[i]!), m = misura(b), n = mia.file.length
            if (!m) throw new Error(`la pagina ${i + 1} non è un'immagine valida`)
            const f = join(dir, String(n)); mia.file.push(f); await writeFile(f, b)
            return { n, larghezza: m.larghezza, altezza: m.altezza, byte: b.length }
          })())
          immagini.push({ ...await scelte.get(i)!, frazione })
        }
        return { sito: x.sito, punteggio: e.punteggio, incompleta: e.incompleta, immagini }
      } catch (err) {
        const y = erroreSorgente(err); if (y?.motivo === 'bloccata') bloccata(x.sito, y.message)
        errori.push({ sito: x.sito, messaggio: err instanceof Error ? err.message : String(err) }); return null
      }
    }))).filter((x) => x !== null)
    if (attuale !== mia) { await rm(dir, { recursive: true, force: true }); throw new ErroreUtente('Confronto annullato') }
    if (fonti.length < 2) { await svuota(); throw new ErroreUtente(`Servono le immagini di almeno due sorgenti. ${errori.map((x) => `${x.sito}: ${x.messaggio}`).join('; ')}`) }
    fonti.sort((a, b) => Number(a.incompleta) - Number(b.incompleta) || b.punteggio - a.punteggio)
    return { id: mia.id, capitolo: k[0]!.numero, lingua, proposta: fonti[0]!.sito, fonti, errori }
  }
  return {
    prepara, svuota,
    file: (id: string, n: number): string | null => attuale?.id === id ? attuale.file[n] ?? null : null,
    async chiudi(id: string) { if (attuale?.id === id) await svuota() },
  }
}
export type ProveVisive = ReturnType<typeof creaCampioni>
