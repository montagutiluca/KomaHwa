import { useState } from 'react'
import { chiama } from './api.ts'
import { capitoli as conta, Finestra, Ic, peso, useAvviso, useAzione } from './base.tsx'

export type DaScartare = { id: number; numero: string; /** ha dei file nell'archivio */ salvato: boolean }
type Esito = { cambiati: number[]; tolte: number; byte: number; errori: string[] }

/** Scarta subito, con Annulla; se qualche capitolo è già salvato chiede prima che cosa fare dei file. */
export function useScarta(rileggi: () => Promise<unknown>) {
  const [chiesti, setChiesti] = useState<DaScartare[] | null>(null), [file, setFile] = useState<'cestina' | 'tieni'>('cestina'), avviso = useAvviso(), { attesa, fai } = useAzione()
  const nome = (l: DaScartare[]) => l.length === 1 ? `il capitolo ${l[0]!.numero}` : conta(l.length)
  const ripristina = (capitoli: number[]) => fai(async () => { const { cambiati } = await chiama<{ cambiati: number[] }>('POST', '/api/capitoli/ripristina', { capitoli }); await rileggi(); avviso(cambiati.length === 1 ? 'Capitolo ripristinato.' : `${conta(cambiati.length)} ripristinati.`) })
  const esegui = (l: DaScartare[], come: 'cestina' | 'tieni') => fai(async () => {
    const r = await chiama<Esito>('POST', '/api/capitoli/scarta', { capitoli: l.map((c) => c.id), file: come }); setChiesti(null); await rileggi()
    const n = r.cambiati.length, fatto = n === 0 ? '' : n === 1 ? `Capitolo ${l.find((c) => c.id === r.cambiati[0])!.numero} scartato.` : `${conta(n)} scartati.`
    avviso([fatto, r.tolte > 0 && `File nel Cestino, ${peso(r.byte)}.`, r.errori[0]].filter(Boolean).join(' '), r.errori.length ? { errore: true } : r.tolte || !n ? {} : { annulla: () => void ripristina(r.cambiati) })
  })
  const salvati = chiesti?.filter((c) => c.salvato) ?? []
  return {
    attesa, ripristina,
    scarta: (l: DaScartare[]) => { if (l.some((c) => c.salvato)) { setFile('cestina'); setChiesti(l) } else void esegui(l, 'tieni') },
    finestra: chiesti && <Finestra className="conferma" titolo={`Scartare ${nome(chiesti)}?`} chiudi={() => setChiesti(null)}><p style={{ marginBottom: 14 }}>{chiesti.length === 1 ? 'Non si scarica più e non conta fra i capitoli da leggere. Lo ritrovi' : 'Non si scaricano più e non contano fra i capitoli da leggere. Li ritrovi'} in "Scartati", nella scheda della serie.</p>
      <fieldset className="scelte"><legend>{salvati.length === 1 ? `${chiesti.length > 1 ? `Il capitolo ${salvati[0]!.numero}` : 'Il capitolo'} è già nell’archivio` : `${conta(salvati.length)} sono già nell’archivio`}</legend>{([['cestina', 'Cancella anche i file', 'Vanno nel Cestino e si possono recuperare da lì'], ['tieni', 'Conserva i file', 'Restano nella cartella dell’archivio']] as const).map(([k, t, d]) => <label key={k}><input type="radio" name="file-scarto" checked={file === k} onChange={() => setFile(k)} /><span><b style={{ fontWeight: 600 }}>{t}</b><br /><span className="sec">{d}</span></span></label>)}</fieldset>
      <div className="piede"><button className="b" onClick={() => setChiesti(null)}>Annulla</button><button className="b rosso" disabled={attesa} aria-busy={attesa} onClick={() => void esegui(chiesti, file)}><Ic n={file === 'cestina' ? 'cestino' : 'scarta'} />{file === 'cestina' ? 'Scarta e cancella' : 'Scarta'}</button></div></Finestra>,
  }
}
