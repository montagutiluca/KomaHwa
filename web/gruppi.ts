import type { Lingua, Sito } from '../comune/tipi.ts'

export type RigaDownload = { copia: number; capitolo: number; /** un'altra copia è già nell'archivio */ salvato: boolean; serie: number; titolo: string; numero: string; sito: Sito; lingua: Lingua; stato: string; errore: string | null; prossimo: number; /** 0 nuovo e 1 da leggere, di una serie in lettura; 2 da leggere delle altre; 3 già letto */ precedenza: 0 | 1 | 2 | 3; avanzamento?: { fatte: number; totale: number } }
export type Gruppo = { /** stabile mentre i download avanzano */ chiave: string; serie: number; titolo: string; righe: RigaDownload[] }
export type Sezione = { precedenza: RigaDownload['precedenza']; capitoli: number; gruppi: Gruppo[] }

/** I capitoli in attesa divisi per precedenza e poi per serie, nell'ordine in cui verranno presi. */
export function raggruppa(righe: RigaDownload[]): Sezione[] {
  return [...Map.groupBy(righe, (r) => r.precedenza)].sort(([a], [b]) => a - b).map(([precedenza, r]) => ({
    precedenza, capitoli: r.length,
    gruppi: [...Map.groupBy(r, (x) => x.serie)].map(([serie, x]) => ({ chiave: `${precedenza}:${serie}`, serie, titolo: x[0]!.titolo, righe: x })),
  }))
}

/** "Capitolo 5", "Capitoli 5 e 6", "Capitoli da 5 a 90": le due lingue dello stesso capitolo contano una volta. */
export function tratto(righe: Pick<RigaDownload, 'numero'>[]): string {
  const n = [...new Set(righe.map((r) => r.numero))].sort((a, b) => parseFloat(a) - parseFloat(b))
  return n.length === 1 ? `Capitolo ${n[0]}` : n.length === 2 ? `Capitoli ${n[0]} e ${n[1]}` : `Capitoli da ${n[0]} a ${n.at(-1)}`
}
