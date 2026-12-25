import type { Sito } from '../comune/tipi.ts'
import type { Guardata } from '../motore/consegna.ts'

export type Preferenze = { avvio: boolean; notifiche: boolean }
export type ComandoSito = 'salva' | 'scorri' | 'interrompi' | 'serie' | 'libreria' | 'indietro' | 'avanti' | 'ricarica'
export type StatoSito = {
  nome: string; carica: boolean; indietro: boolean; avanti: boolean; pagina: Guardata | null
  lavoro?: { fatte: number; totale: number; /** fa comparire le pagine, prima di salvarle */ scorre?: true }; esito?: { errore?: boolean; testo: string }
}
/** Ciò che l'interfaccia può chiedere all'app Windows. Nel browser e sul NAS non c'è. */
export interface Ponte {
  preferenze(): Promise<Preferenze>
  cambia(p: Partial<Preferenze>): Promise<Preferenze>
  apriCartella(): Promise<void>
  /** Il messaggio d'errore, o null se è andata bene o la persona ha rinunciato. */
  cambiaCartella(): Promise<string | null>
  apriSito(sito: Sito, indirizzo?: string): Promise<void>
  statoSito(f: (s: StatoSito) => void): () => void
  comandoSito(c: ComandoSito): void
}
export type Avviso = { cartella: string; sincronizza: string | null }
export interface PontePrimo { proposta(): Promise<Avviso>; scegli(): Promise<Avviso | null>; conferma(): Promise<string | null> }
