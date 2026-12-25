import { comicInfo, creaZip, nomeCbz, nomeSicuro } from '../comune/cbz.ts'
import { segmenti } from '../comune/tagli.ts'
import type { Lingua } from '../comune/tipi.ts'
import { chiama } from './api.ts'
import { riscrivi } from './lettore/riscrivi.ts'

export type DaEsportare = { copia: number; numero: string; titolo: string | null; lingua: Lingua; uscitoIl: number | null; indirizzo: string | null; gruppo: string }
type Pagina = { id: number; larghezza: number; altezza: number; nascosta: boolean; tagli: { da: number; a: number }[] }
const INSIEME = 4, FINALI: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }

async function immagine(id: number, segnale: AbortSignal): Promise<Blob> {
  const r = await fetch(`/api/pagine/${id}/file`, { signal: segnale })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.errore ?? 'Una pagina non si legge')
  return r.blob()
}
/** Il capitolo come CBZ. Con `ritagliate` mancano le parti nascoste nel lettore; le pagine senza ritagli restano identiche ai file. */
async function capitolo(serie: string, c: DaEsportare, ritagliate: boolean, segnale: AbortSignal) {
  const p = await chiama<Pagina[]>('GET', `/api/copie/${c.copia}/pagine`), tutte = segmenti(ritagliate ? p : p.map(({ altezza }) => ({ altezza })), ritagliate ? p.flatMap((x, pagina) => x.tagli.map(({ da, a }) => ({ pagina, da, a }))) : [])
  const resta = p.flatMap((x, i) => { const s = tutte.filter((y) => y.pagina === i); return s.length ? [{ ...x, s }] : [] })
  if (!resta.length) throw new Error(`Il capitolo ${c.numero} è tutto ritagliato: esportalo con le pagine intere`)
  const pronte: Blob[] = []; let i = 0
  await Promise.all(Array.from({ length: INSIEME }, async () => {
    while (i < resta.length) { segnale.throwIfAborted(); const n = i++, x = resta[n]!, b = await immagine(x.id, segnale); pronte[n] = x.s.length === 1 && x.s[0]!.da === 0 && x.s[0]!.a === x.altezza ? b : await riscrivi(b, x.s) }
  }))
  const z = creaZip()
  for (const [n, b] of pronte.entries()) z.aggiungi(`${String(n + 1).padStart(3, '0')}.${FINALI[b.type] ?? 'jpg'}`, new Uint8Array(await b.arrayBuffer()))
  z.aggiungi('ComicInfo.xml', new TextEncoder().encode(comicInfo({ serie, numero: c.numero, titolo: c.titolo, lingua: c.lingua, pagine: pronte.length, uscitoIl: c.uscitoIl, indirizzo: c.indirizzo, gruppo: c.gruppo })))
  return z.chiudi()
}

/** Un capitolo: un file .cbz. Di più: uno .zip con un .cbz per capitolo. */
export async function esporta(serie: string, capitoli: DaEsportare[], ritagliate: boolean, segnale: AbortSignal, fatti: (n: number) => void): Promise<{ nome: string; file: Blob }> {
  if (capitoli.length === 1) return { nome: nomeCbz(serie, capitoli[0]!.numero), file: (await capitolo(serie, capitoli[0]!, ritagliate, segnale)).blob }
  const z = creaZip()
  for (const [n, c] of capitoli.entries()) { const x = await capitolo(serie, c, ritagliate, segnale); z.aggiungi(nomeCbz(serie, c.numero), x.blob, x.crc); fatti(n + 1) }
  return { nome: `${nomeSicuro(serie)} - ${capitoli.length} capitoli.zip`, file: z.chiudi().blob }
}
export function salva(nome: string, file: Blob) {
  const url = URL.createObjectURL(file), a = document.createElement('a')
  a.href = url; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000) // il salvataggio può aspettare la scelta della cartella
}
