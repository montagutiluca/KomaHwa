export type Motivo = 'bloccata' | 'limite' | 'rete' | 'formato'
export class ErroreSorgente extends Error {
  motivo: Motivo
  riprovaTra?: number
  /** Il guaio può essere solo di questo capitolo: la prossima volta se ne prova un altro. */
  rimanda?: boolean
  constructor(motivo: Motivo, messaggio: string, riprovaTra?: number) {
    super(messaggio); this.name = 'ErroreSorgente'; this.motivo = motivo
    if (riprovaTra !== undefined) this.riprovaTra = riprovaTra
  }
}

/** Le fonti installate da pacchetto hanno una propria copia della classe: `instanceof` non basta. */
export const erroreSorgente = (e: unknown): ErroreSorgente | null => e instanceof Error && e.name === 'ErroreSorgente' && 'motivo' in e ? e as ErroreSorgente : null

/** Messaggio da mostrare così com'è alla persona. */
export class ErroreUtente extends Error { override name = 'ErroreUtente' }
