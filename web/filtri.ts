import { perRicerca } from '../comune/numero.ts'
import { ordinaFonti, type Automatica } from '../comune/scelta-fonte.ts'
import type { Accesso, Lingua, Sito } from '../comune/tipi.ts'
import type { RigaLibreria, StatoLettura } from '../motore/libreria.ts'

export const STATI: Record<StatoLettura, string> = { lettura: 'In lettura', daLeggere: 'Da leggere', pausa: 'In pausa', completata: 'Completate', abbandonata: 'Abbandonate' }
/** Dal più alto, a mezzi punti. */
export const VOTI = Array.from({ length: 19 }, (_, i) => 10 - i / 2)
export const votoScritto = (v: number) => String(v).replace('.', ',')
/** Al posto del sito nei filtri: le serie da collegare. */
export const SENZA_SORGENTE = '-'
export const ORDINI = { uscita: 'Ultima uscita', leggere: 'Più da leggere', lettura: 'Ultima lettura', titolo: 'Titolo', voto: 'Voto' }
export type Filtro = { stato: StatoLettura | 'tutte'; testo: string; sito: Sito; etichetta: string; ordine: keyof typeof ORDINI; pronte: boolean; /** manca almeno un capitolo da scaricare */ mancano: boolean; griglia: boolean; /** la ricerca resta dentro lo stato scelto */ soloStato?: boolean }
export const VUOTO: Filtro = { stato: 'lettura', testo: '', sito: '', etichetta: '', ordine: 'uscita', pronte: false, mancano: false, griglia: false }

/** Le fissate prima, dall’ultima fissata; le altre nell’ordine scelto. */
export function filtra(righe: RigaLibreria[], f: Filtro, /** capitoli da scaricare di ogni serie, per `mancano` */ quanti: Record<number, number> = {}): RigaLibreria[] {
  const q = perRicerca(f.testo), nomi = new Intl.Collator('it', { numeric: true, sensitivity: 'base' })
  const per: Record<Filtro['ordine'], (r: RigaLibreria) => number> = { titolo: () => 0, uscita: (r) => r.uscitoIl ?? 0, lettura: (r) => r.lettoIl ?? 0, voto: (r) => r.voto ?? 0, leggere: (r) => r.daLeggere }
  return righe.filter((r) => (f.stato === 'tutte' || r.stato === f.stato || (q !== '' && !f.soloStato)) && (!f.sito || (f.sito === SENZA_SORGENTE ? r.siti.length === 0 : r.siti.includes(f.sito))) && (!f.etichetta || r.etichette.includes(f.etichetta))
    && (!f.pronte || r.pronti > 0) && (!f.mancano || (quanti[r.id] ?? 0) > 0) && (!q || [r.titolo, ...r.titoliAlt].some((t) => perRicerca(t).includes(q)))).sort((a, b) => (b.fissataIl ?? 0) - (a.fissataIl ?? 0) || per[f.ordine](b) - per[f.ordine](a) || nomi.compare(a.titolo, b.titolo))
}

export function inIndirizzo(f: Filtro): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(f)) if (v !== VUOTO[k as keyof Filtro] && v !== undefined) p.set(k, v === true ? '1' : String(v))
  return p.size ? '?' + p : ''
}
export function daIndirizzo(s: string): Filtro {
  const p = new URLSearchParams(s), stato = p.get('stato') ?? '', ordine = p.get('ordine') ?? ''
  return {
    stato: stato === 'tutte' || Object.hasOwn(STATI, stato) ? stato as Filtro['stato'] : VUOTO.stato, ordine: Object.hasOwn(ORDINI, ordine) ? ordine as Filtro['ordine'] : VUOTO.ordine,
    testo: p.get('testo') ?? '', sito: p.get('sito') ?? '', etichetta: p.get('etichetta') ?? '', pronte: p.has('pronte'), mancano: p.has('mancano'), griglia: p.has('griglia'),
  }
}

export type Copia = { id: number; sito: Sito; gruppo: string; lingua: Lingua; accesso: Accesso; stato: string; indirizzo: string | null; errore: string | null; /** tagliata con KomaHwa */ ritagliata?: boolean }
export type TipoStato = 'archiviata' | 'in corso' | 'in coda' | 'errore' | 'disponibile' | 'da salvare a mano' | 'registrazione' | 'pagamento' | 'assente'
const UTILE: TipoStato[] = ['archiviata', 'in corso', 'in coda', 'errore', 'disponibile', 'da salvare a mano', 'registrazione', 'pagamento']
const tipo = (k: Copia): TipoStato => k.stato === 'archiviata' || k.accesso === 'libero' ? k.stato as TipoStato : k.accesso

type ConFonti = { fonte: Sito | null; automatica: Automatica; lingue: Lingua[]; collegamenti: { sito: Sito; modo: 'auto' | 'mano' | 'tolta' }[]; piattaforme: { sito: Sito; lingua: Lingua; liberi: number }[]; qualita: { sito: Sito; lingua: Lingua; punteggio: number; incompleta: boolean }[] }
/** Lo stesso ordine con cui il motore sceglie da dove scaricare, con le lingue seguite insieme. */
export function fontiInOrdine(s: ConFonti, automatica = s.automatica, fonte = s.fonte): Sito[] {
  return ordinaFonti(s.collegamenti.map((c) => ({
    sito: c.sito, mano: c.modo === 'mano', tolta: c.modo === 'tolta', liberi: s.piattaforme.filter((p) => p.sito === c.sito && s.lingue.includes(p.lingua)).reduce((n, p) => n + p.liberi, 0),
    voto: s.qualita.filter((q) => q.sito === c.sito && s.lingue.includes(q.lingua)).toSorted((a, b) => Number(a.incompleta) - Number(b.incompleta) || b.punteggio - a.punteggio)[0] ?? null,
  })), fonte, automatica).map((v) => v.sito)
}

/** La copia più utile fra quelle nelle lingue scelte; a pari stato vale l'ordine delle fonti. `mancano`: lingue gratuite e scaricabili non ancora prese. */
export function statoCapitolo(copie: Copia[], lingue: Lingua[], fonti: Sito[] = []): { tipo: TipoStato; copia?: Copia; mancano: Lingua[] } {
  const mie = copie.filter((k) => lingue.includes(k.lingua)).sort((a, b) => UTILE.indexOf(tipo(a)) - UTILE.indexOf(tipo(b)) || fonti.indexOf(a.sito) - fonti.indexOf(b.sito))
  const mancano = lingue.filter((l) => { const q = mie.filter((k) => k.lingua === l); return q.length > 0 && ['disponibile', 'errore'].includes(tipo(q[0]!)) })
  return mie[0] ? { tipo: tipo(mie[0]), copia: mie[0], mancano } : { tipo: 'assente', mancano }
}

/** Il numero scritto nella ricerca, anche con la virgola o "cap." davanti. */
const cercato = (q: string) => /\d+(?:\.\d*)?/.exec(q.replace(',', '.'))?.[0].replace(/^0+(?=\d)/, '')
/** Prima il capitolo esatto, poi i suoi decimali, poi gli altri che cominciano così. */
export function cercaCapitolo<T>(righe: T[], q: string, numero: (r: T) => string): T[] {
  if (!q.trim()) return righe
  const n = cercato(q); if (n === undefined) return []
  const posto = (x: string) => x === n ? 0 : x.startsWith(n + '.') ? 1 : 2
  return righe.filter((r) => numero(r).startsWith(n)).sort((a, b) => posto(numero(a)) - posto(numero(b)))
}
export function capitoloVicino(numeri: string[], q: string): string | undefined {
  const n = Number(cercato(q) ?? NaN); if (Number.isNaN(n)) return undefined
  return numeri.toSorted((a, b) => Math.abs(Number(a) - n) - Math.abs(Number(b) - n))[0]
}
