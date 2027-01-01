import { useCallback, useEffect, useRef, useState } from 'react'
import type { Automatica } from '../comune/scelta-fonte.ts'
import type { InfoSerie, Lingua, Posizione, Sito } from '../comune/tipi.ts'
import type { Evento } from '../motore/api.ts'
import type { Esito } from '../motore/qualita.ts'
import type { ModoScarica, Piattaforma, StatoLettura } from '../motore/libreria.ts'
import type { Copia } from './filtri.ts'
import type { RigaDownload } from './gruppi.ts'

export type Collegamento = { sito: Sito; nome: string; modo: 'auto' | 'mano' | 'tolta'; indirizzo: string | null; aggiornatoIl: number | null; pausa?: string }
export type Capitolo = { id: number; numero: string; titolo: string | null; uscitoIl: number | null; lettoIl: number | null; /** escluso da chi legge, per esempio un avviso */ scartato: boolean; copie: Copia[] }
export type Scheda = {
  id: number; titolo: string; titoliAlt: string[]; /** come la chiamano le fonti, se in modo diverso */ nomi: string[]; info: (InfoSerie & { da: string[] }) | null; copertina: string | null; stato: StatoLettura; voto: number | null; fissataIl: number | null; /** si può fissare in cima alla libreria */ fissabile: boolean; note: string | null; etichette: string[]; lingue: Lingua[]; fonte: Sito | null; automatica: Automatica; scarica: ModoScarica; byte: number
  collegamenti: Collegamento[]; piattaforme: Piattaforma[]; qualita: Esito[]; capitoli: Capitolo[]; riprendi: Posizione | null
}
export type { Trovata } from './scelte.ts'
export type Conteggi = { totale: number; liberi: number; aPagamento: number; registrazione: number }
/** Ciò che serve al menu, senza l'elenco. */
export type ContoDownload = { attivi: number; errori: number; archivio: boolean }
export type StatoDownload = {
  sospesa: boolean
  ferma: 'spazio' | 'archivio' | null; pause: { sito: Sito; motivo: string }[]; archivio: boolean; libero: number | null; usato: number
  righe: RigaDownload[]
}
export type StatoFonti = { versione: string; origine: 'app' | 'pacchetto'; precedente?: string; fonti: { id: Sito; nome: string; modo: 'auto' | 'mano'; inizio?: string; domini?: string[]; logo?: string; pausa?: string; segue?: true }[] }
export type StatoAccesso = { attivo: boolean; impostata: boolean; dentro: boolean }
export type Impostazioni = { scarica: ModoScarica; versione: string; archivio: string; /** cambia a ogni partenza del motore */ avvio: number }

export async function chiama<T = unknown>(metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, corpo?: unknown, testate: Record<string, string> = {}): Promise<T> {
  const file = corpo instanceof Blob
  let r: Response
  try { r = await fetch(url, { method: metodo, headers: { ...testate, ...(corpo !== undefined && { 'content-type': file ? 'application/octet-stream' : 'application/json' }) }, ...(corpo !== undefined && { body: file ? corpo : JSON.stringify(corpo) }) }) }
  catch { throw new Error('KomaHwa non risponde. Controlla che l’app sia aperta.') }
  const j = await r.json().catch(() => null)
  if (r.status === 401) dispatchEvent(new Event('kh:fuori')) // sessione finita: si torna alla password
  if (!r.ok) throw new Error(j?.errore ?? 'Qualcosa non ha funzionato')
  return j as T
}
/** Risposta a righe: ognuna si consegna appena arriva. */
export async function passi<T>(url: string, signal: AbortSignal, arriva: (x: T) => void): Promise<void> {
  let r: Response
  try { r = await fetch(url, { signal }) } catch { throw new Error('KomaHwa non risponde. Controlla che l’app sia aperta.') }
  if (r.status === 401) dispatchEvent(new Event('kh:fuori'))
  if (!r.ok || !r.body) throw new Error((await r.json().catch(() => null))?.errore ?? 'Qualcosa non ha funzionato')
  const l = r.body.pipeThrough(new TextDecoderStream()).getReader(); let resto = ''
  for (;;) {
    const x = await l.read().catch(() => { throw new Error('La ricerca si è interrotta. Riprova.') }); if (x.done) return
    const righe = (resto + x.value).split('\n'); resto = righe.pop()!; for (const riga of righe) if (riga) arriva(JSON.parse(riga) as T)
  }
}
export const testoErrore = (e: unknown) => e instanceof Error ? e.message : String(e)

// Il motore dice cosa è cambiato; chi mostra quei dati li rilegge.
const ascolti = new Set<(e: Evento | 'tutto') => void>()
let flusso: EventSource | undefined
export function ascolta(f: (e: Evento | 'tutto') => void) {
  ascolti.add(f)
  if (!flusso) {
    let caduto = false
    flusso = new EventSource('/api/eventi')
    flusso.onmessage = (m) => ascolti.forEach((g) => g(m.data as Evento))
    flusso.onerror = () => { caduto = true }
    flusso.onopen = () => { if (caduto) { caduto = false; ascolti.forEach((g) => g('tutto')) } }
  }
  return () => { ascolti.delete(f) }
}

const memoria = new Map<string, unknown>()
export function useDati<T>(/** null: per ora non serve, non si chiede nulla */ url: string | null, eventi: Evento[], /** niente dati della visita precedente */ fresco = false): { dati?: T; errore?: string; rileggi(): Promise<void> } {
  const [s, setS] = useState<{ url: string | null; dati?: T; errore?: string }>(() => ({ url, ...(!fresco && url !== null && { dati: memoria.get(url) as T }) })), ultimo = useRef(0), chiave = eventi.join()
  const rileggi = useCallback(async () => {
    if (url === null) return
    const n = ++ultimo.current
    try { const dati = await chiama<T>('GET', url); memoria.set(url, dati); if (n === ultimo.current) setS({ url, dati }) }
    catch (e) { if (n === ultimo.current) setS((x) => ({ url, ...(x.url === url && x.dati !== undefined && { dati: x.dati }), errore: testoErrore(e) })) }
  }, [url])
  useEffect(() => { void rileggi(); return ascolta((e) => { if (e === 'tutto' || chiave.split(',').includes(e)) void rileggi() }) }, [rileggi, chiave])
  const qui = s.url === url ? s : { dati: fresco || url === null ? undefined : memoria.get(url) as T }
  return { ...(qui.dati !== undefined && { dati: qui.dati }), ...(s.url === url && s.errore && { errore: s.errore }), rileggi }
}
