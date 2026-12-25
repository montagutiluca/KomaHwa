// L'elenco del pannello laterale. Qui non si tocca il browser: lo fa `sfondo.ts`.
export type Stato = 'legge' | 'scorre' | 'nascosta' | 'fila' | 'salva' | 'fatto' | 'errore' | 'annullato' | 'interrotto'
export type Voce = { id: number; indirizzo: string; titolo: string; sito: string; scheda: number; numero?: string; stato: Stato; fatte: number; totale: number; testo?: string }
export type Messaggio = { annulla: number } | { togli: number } | { vai: number } | { pulisci: true } | { sveglia: true }
const MASSIMO = 50
export const finita = (v: Pick<Voce, 'stato'>) => ['fatto', 'errore', 'annullato', 'interrotto'].includes(v.stato)

export function creaCoda(prima: Voce[], scrivi: (v: Voce[]) => void) {
  let voci = prima.map((v): Voce => finita(v) ? v : { ...v, stato: 'interrotto' }), id = Math.max(0, ...voci.map((v) => v.id))
  const metti = (v: Voce[]) => { voci = v; scrivi(voci) }
  return {
    voci: () => voci,
    aggiungi(n: Pick<Voce, 'indirizzo' | 'titolo' | 'sito' | 'scheda'>): number {
      const altre = voci.filter((v) => !(finita(v) && v.indirizzo === n.indirizzo)), vecchie = altre.filter(finita).slice(0, -MASSIMO)
      metti([...altre.filter((v) => !vecchie.includes(v)), { ...n, id: ++id, stato: 'legge', fatte: 0, totale: 0 }]); return id
    },
    cambia(quale: number, x: Partial<Omit<Voce, 'id'>>) {
      const n = voci.map((v) => v.id === quale ? { ...v, ...x } : v), vecchie = n.filter(finita).slice(0, -MASSIMO); metti(n.filter((v) => !vecchie.includes(v)))
    },
    togli(quale: number) { metti(voci.filter((v) => v.id !== quale || !finita(v))) },
    togliFinite() { metti(voci.filter((v) => !finita(v))) },
  }
}

export function riassunto(voci: Voce[]): string {
  const n = (...s: Stato[]) => voci.filter((v) => s.includes(v.stato)).length, corso = n('legge', 'scorre', 'nascosta', 'salva'), fila = n('fila'), fatti = n('fatto'), rifare = n('errore', 'interrotto')
  if (corso || fila) return [corso && `${corso} in corso`, fila && `${fila} in fila`].filter(Boolean).join(', ')
  const f = [fatti && `${fatti} ${fatti === 1 ? 'salvato' : 'salvati'}`, rifare && `${rifare} da rifare`].filter(Boolean)
  return f.length ? 'Finito: ' + f.join(', ') : 'Nessun capitolo in lista'
}
