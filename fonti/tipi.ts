import type { Rete } from '../motore/rete.ts'
import type { CapitoloTrovato, PaginaRemota, SerieTrovata, Sito } from '../comune/tipi.ts'

export interface Sorgente {
  sito: Sito
  /** Domini da cui può arrivare qualunque risposta; '*.x' vale per i sottodomini. */
  domini: string[]
  /** Millisecondi fra un'immagine e l'altra, per i siti che vogliono più calma. */
  /** siti di cui può scaricare i capitoli in attesa, quando non ha lavoro suo e la qualità è pari */ aiuta?: Sito[]; pausa?: number
  /** Da un indirizzo incollato al riferimento della serie. */
  riconosci(indirizzo: string): string | null
  cerca(testo: string): Promise<SerieTrovata[]>
  serie(ref: string): Promise<SerieTrovata>
  capitoli(ref: string): Promise<CapitoloTrovato[]>
  pagine(refCapitolo: string): Promise<PaginaRemota[]>
  /** Dove il sito pubblica le ultime uscite: quando è uscito l'ultimo capitolo di ogni serie elencata. `dal`: la più vecchia dell'elenco. Evita di aprire le serie senza novità. */
  uscite?(): Promise<{ dal: number; serie: Map<string, number> }>
  /** Solo per i siti in cui gli indirizzi delle immagini scadono; altrimenti si scarica `url`. */
  scaricaPagina?(refCapitolo: string, indice: number): Promise<Uint8Array>
}

/** Cosa mostra la pagina aperta dalla persona in un sito da salvare a mano. */
export type PaginaVista =
  | { tipo: 'serie'; serie: SerieTrovata; capitoli: CapitoloTrovato[] }
  | { tipo: 'capitolo'; serie: SerieTrovata; capitolo: CapitoloTrovato; pagine: PaginaRemota[] }
  | { tipo: 'altro'; /** perché non si può salvare, se la persona potrebbe aspettarselo */ motivo?: string; /** selettore dei riquadri da portare in vista, uno alla volta, per far comparire le pagine che mancano */ scorri?: string }
/** Lettura di un sito da salvare a mano. Riceve l'HTML già mostrato e non fa richieste. */
export type Cattura = { /** pagina da cui si parte */ inizio: string; /** domini in cui si può navigare e da cui arrivano le immagini */ domini: string[]; leggi(html: string, indirizzo: string): PaginaVista; /** da un indirizzo della serie al suo riferimento, senza aprire il sito */ riconosci?(indirizzo: string): string | null; /** le immagini rispondono solo alla pagina aperta: l'estensione le chiede da lì */ nellaPagina?: boolean }

export type Contesto = { rete: Rete; ora(): number; attendi(ms: number): Promise<void> }
/** Nei siti manuali i capitoli li salva la persona. Se c'è anche `crea`, serie e uscite si seguono da sole. */
export type Fonte = { id: Sito; nome: string; modo: 'auto' | 'mano'; /** icona del sito, come `data:image/…` */ logo?: string; crea?(c: Contesto): Sorgente; /** solo nei siti manuali */ cattura?(c: Contesto): Cattura }
/** `contratto`: versione di questi tipi. Cresce solo quando un'app già consegnata non potrebbe usare il pacchetto. */
export type Pacchetto = { versione: string; contratto: number; fonti: Fonte[] }
