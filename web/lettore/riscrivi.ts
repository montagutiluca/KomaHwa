import type { Richiesta, Risposta } from './riscrivi.lavoro.ts'

/** Una nuova immagine con le sole parti indicate, una sotto l'altra. Il JPEG viene compresso di nuovo, a qualità 95.
 *  Lavora fuori dalla pagina: lì il browser comprime solo quando è libero, e su pagine lunghe passano secondi. */
export function riscrivi(img: Blob, s: Richiesta['s']): Promise<Blob> {
  const w = new Worker(new URL('./riscrivi.lavoro.ts', import.meta.url), { type: 'module' })
  return new Promise<Blob>((ok, no) => {
    w.onmessage = ({ data }: MessageEvent<Risposta>) => 'fatto' in data ? ok(data.fatto) : no(new Error(data.errore))
    w.onerror = () => no(new Error('Il browser non riesce a preparare l’immagine'))
    w.postMessage({ img, s } satisfies Richiesta)
  }).finally(() => w.terminate())
}
