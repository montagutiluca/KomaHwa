import type { Segmento } from '../../comune/tipi.ts'

export type Richiesta = { img: Blob; s: Pick<Segmento, 'da' | 'a'>[] }
export type Risposta = { fatto: Blob } | { errore: string }
const rispondi = (r: Risposta) => postMessage(r)

onmessage = async ({ data: { img, s } }: MessageEvent<Richiesta>) => {
  try {
    const b = await createImageBitmap(img), tela = new OffscreenCanvas(b.width, s.reduce((n, x) => n + x.a - x.da, 0)), c = tela.getContext('2d')!
    c.fillStyle = '#fff'; c.fillRect(0, 0, tela.width, tela.height)
    let y = 0
    for (const { da, a } of s) { c.drawImage(b, 0, da, b.width, a - da, 0, y, b.width, a - da); y += a - da }
    b.close(); rispondi({ fatto: await tela.convertToBlob({ type: 'image/jpeg', quality: 0.95 }) })
  } catch (e) { console.error(e); rispondi({ errore: 'Il browser non riesce a preparare questa pagina: forse è troppo grande' }) }
}
