import { altezzeParti, CONVIENE } from '../../comune/compressione.ts'
import type { AVIFModule, EncodeOptions } from '@jsquash/avif/codec/enc/avif_enc.js'
import crea from '@jsquash/avif/codec/enc/avif_enc.js'
import wasm from '@jsquash/avif/codec/enc/avif_enc.wasm?url'

export type Richiesta = { img: Blob }
/** `guasto`: il convertitore non parte su questo computer. `no`: la pagina va lasciata com'è. */
export type Risposta = { pronto: true } | { parti: Blob[] } | { no: true } | { errore: string } | { guasto: string }

// Qualità misurata sulle pagine vere: a occhio uguale all'originale, senza perdita sui colori dei testi.
const OPZIONI = { quality: 80, qualityAlpha: -1, denoiseLevel: 0, tileColsLog2: 0, tileRowsLog2: 0, speed: 8, subsample: 3, chromaDeltaQ: false, sharpness: 0, tune: 0, enableSharpYUV: false, bitDepth: 8, lossless: false } as EncodeOptions
const CAMPIONI = 24, SCARTO = 12
const rispondi = (r: Risposta) => postMessage(r)
const testo = (e: unknown) => e instanceof Error ? e.message : String(e)
let M: AVIFModule
const codifica = (d: ImageData) => { const x = M.encode(new Uint8Array(d.data.buffer), d.width, d.height, OPZIONI); if (!x) throw new Error('conversione non riuscita'); return new Blob([new Uint8Array(x)], { type: 'image/avif' }) }

/** Quanto varia una riga: zero su un fondo unito, il posto migliore dove dividere. */
function rango(d: ImageData, y: number): number {
  let min = 255, max = 0
  for (let i = y * d.width * 4, fine = i + d.width * 4; i < fine; i += 12) { const v = (d.data[i]! + 2 * d.data[i + 1]! + d.data[i + 2]!) >> 2; if (v < min) min = v; if (v > max) max = v }
  return max - min
}
/** Si riapre la parte appena scritta e la si confronta con la pagina: solo così può prenderne il posto. */
async function uguale(b: Blob, d: ImageData): Promise<boolean> {
  const a = await createImageBitmap(b); try {
    if (a.width !== d.width || a.height !== d.height) return false
    const n = Math.min(CAMPIONI, d.height), c = new OffscreenCanvas(d.width, 1).getContext('2d', { willReadFrequently: true })!; let s = 0
    for (let i = 0; i < n; i++) { const y = Math.floor((i + .5) * d.height / n); c.drawImage(a, 0, -y); const r = c.getImageData(0, 0, d.width, 1).data, da = y * d.width * 4; for (let k = 0; k < r.length; k++) s += Math.abs(r[k]! - d.data[da + k]!) }
    return s / (n * d.width * 4) < SCARTO
  } finally { a.close() }
}

const pronto = (async () => { M = await crea({ locateFile: () => wasm } as never); await codifica(new ImageData(16, 16)) })()
pronto.then(() => rispondi({ pronto: true }), (e) => rispondi({ guasto: testo(e) }))

onmessage = async ({ data: { img } }: MessageEvent<Richiesta>) => {
  try {
    await pronto
    const b = await createImageBitmap(img), { width: l, height: h } = b, tela = new OffscreenCanvas(l, h), c = tela.getContext('2d', { willReadFrequently: true })!
    c.fillStyle = '#fff'; c.fillRect(0, 0, l, h); c.drawImage(b, 0, 0); b.close()
    let provini: ImageData | null = h > 16_383 ? c.getImageData(0, 0, l, h) : null
    const alte = altezzeParti(l, h, (y) => rango(provini!, y)), parti: Blob[] = []; provini = null
    let y = 0, byte = 0
    for (const a of alte) {
      const d = c.getImageData(0, y, l, a), x = codifica(d); y += a; byte += x.size
      if (byte >= img.size * CONVIENE) return rispondi({ no: true })
      if (!await uguale(x, d)) throw new Error('la pagina convertita è diversa')
      parti.push(x)
    }
    rispondi({ parti })
  } catch (e) { rispondi({ errore: testo(e) }) }
}
