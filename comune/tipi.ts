/** Identificativo di una fonte: l'elenco sta nel pacchetto delle fonti e può cambiare senza aggiornare l'app. */
export type Sito = string
export const sitoValido = (s: unknown): s is Sito => typeof s === 'string' && /^[a-z][a-z0-9]{1,19}$/.test(s)
export const LINGUE = ['it', 'en'] as const
export type Lingua = typeof LINGUE[number]
/** Come il sito dichiara il capitolo: solo i liberi si scaricano. */
export type Accesso = 'libero' | 'pagamento' | 'registrazione'

export type SerieArchivio = { titolo: string; titoliAlt: string[]; cartella?: string; collegamenti: { sito: Sito; ref: string }[]; /** impronte delle immagini nascoste in tutta la serie */ nascoste?: string[] }
export type PaginaSalvata = { file: string; larghezza: number; altezza: number; impronta: string; byte?: number; /** dopo una compressione: i byte di JPEG che valeva la pagina scaricata */ resa?: number }
export type DatiCapitolo = { numero: string; titolo?: string; gruppo?: string; sito: Sito; lingua?: Lingua; ref?: string; indirizzo: string; uscitoIl?: number; pagine: PaginaSalvata[]; tagli?: TaglioSalvato[]; /** delle parti sono state eliminate dai file */ ritagliato?: true }
/** Una parte di pagina, in pixel originali. */
export type Segmento = { pagina: number; da: number; a: number }
/** Una parte tolta: `pagina` è la posizione in `pagine`, `da` e `a` sono pixel originali. */
export type TaglioSalvato = { pagina: number; da: number; a: number }

/** Cosa dice una fonte della serie, oltre ai capitoli. I testi sono nella lingua del sito, quasi sempre inglese. */
export type InfoSerie = { pubblicazione?: 'corso' | 'completa' | 'pausa' | 'interrotta'; sinossi?: string; tag?: string[]; /** Manga, Manhwa, Manhua… */ tipo?: string; anno?: number; autori?: string[] }
export type SerieTrovata = { sito: Sito; ref: string; titolo: string; titoliAlt: string[]; copertina?: string; /** la copertina in piccolo, per gli elenchi */ miniatura?: string; indirizzo: string; info?: InfoSerie }
export type CapitoloTrovato = { ref: string; numero: string; titolo?: string; gruppo?: string; uscitoIl?: number; indirizzo: string; lingua?: Lingua; accesso?: Accesso }
export type PaginaRemota = { url: string; larghezza?: number; altezza?: number }
/** Punto di lettura: `pagina` parte da 0, `frazione` è 0..1 sull'altezza originale della pagina. */
export type Punto = { pagina: number; frazione: number }
export type Posizione = Punto & { capitolo: number; copia: number; quando: number }
