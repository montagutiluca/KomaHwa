export type Misura = { tipo: 'jpeg' | 'png' | 'webp' | 'gif' | 'avif'; larghezza: number; altezza: number }

const testo = (b: Uint8Array, da: number, n: number) => String.fromCharCode(...b.subarray(da, da + n))

// Tipo e misure dai byte del file. null se non è un'immagine riconosciuta o se il file è incompleto.
export function misura(b: Uint8Array): Misura | null {
  try {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
    const m = jpeg(b, v) ?? png(b, v) ?? gif(b, v) ?? webp(b, v) ?? avif(b, v)
    return m && m.larghezza > 0 && m.altezza > 0 ? m : null
  } catch (e) {
    if (e instanceof RangeError) return null // lettura oltre la fine: file troncato
    throw e
  }
}

function jpeg(b: Uint8Array, v: DataView): Misura | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  let m: Misura | null = null
  for (let i = 2; ;) {
    if (v.getUint8(i) !== 0xff) return null
    const s = v.getUint8(i + 1)
    if (s === 0xff) { i++; continue } // riempimento
    if (s === 0xda) return m && finita(b, i) ? m : null
    if (s >= 0xc0 && s <= 0xcf && s !== 0xc4 && s !== 0xc8 && s !== 0xcc) m = { tipo: 'jpeg', altezza: v.getUint16(i + 5), larghezza: v.getUint16(i + 7) }
    i += 2 + v.getUint16(i + 2)
  }
}
// Nei dati compressi FF D9 compare solo come fine immagine.
function finita(b: Uint8Array, da: number) {
  for (let i = b.length - 2; i > da; i--) if (b[i] === 0xff && b[i + 1] === 0xd9) return true
  return false
}

function png(b: Uint8Array, v: DataView): Misura | null {
  if (testo(b, 1, 3) !== 'PNG' || b[0] !== 0x89) return null
  for (let i = 8; ;) {
    const fine = i + 12 + v.getUint32(i)
    if (testo(b, i + 4, 4) === 'IEND') return fine <= b.length ? { tipo: 'png', larghezza: v.getUint32(16), altezza: v.getUint32(20) } : null
    i = fine
  }
}

function gif(b: Uint8Array, v: DataView): Misura | null {
  if (!/^GIF8[79]a$/.test(testo(b, 0, 6))) return null
  const palette = (c: number) => c & 0x80 ? 3 * 2 ** ((c & 7) + 1) : 0
  const blocchi = (i: number) => { for (let n; (n = v.getUint8(i)) > 0;) i += n + 1; return i + 1 }
  for (let i = 13 + palette(v.getUint8(10)); ;) {
    const t = v.getUint8(i)
    if (t === 0x3b) return { tipo: 'gif', larghezza: v.getUint16(6, true), altezza: v.getUint16(8, true) }
    if (t === 0x21) i = blocchi(i + 2)
    else if (t === 0x2c) i = blocchi(i + 11 + palette(v.getUint8(i + 9)))
    else return null
  }
}

function webp(b: Uint8Array, v: DataView): Misura | null {
  if (testo(b, 0, 4) !== 'RIFF' || testo(b, 8, 4) !== 'WEBP' || v.getUint32(4, true) + 8 > b.length) return null
  switch (testo(b, 12, 4)) {
    case 'VP8 ': return { tipo: 'webp', larghezza: v.getUint16(26, true) & 0x3fff, altezza: v.getUint16(28, true) & 0x3fff }
    case 'VP8L': { const n = v.getUint32(21, true); return { tipo: 'webp', larghezza: (n & 0x3fff) + 1, altezza: ((n >>> 14) & 0x3fff) + 1 } }
    case 'VP8X': return { tipo: 'webp', larghezza: (v.getUint32(24, true) & 0xffffff) + 1, altezza: (v.getUint32(26, true) >>> 8) + 1 }
    default: return null
  }
}

function avif(b: Uint8Array, v: DataView): Misura | null {
  if (testo(b, 4, 4) !== 'ftyp' || !/avif|avis/.test(testo(b, 8, Math.min(v.getUint32(0), 64) - 8))) return null
  let m: Misura | null = null, dati = false
  for (let i = 0; i < b.length;) {
    let n = v.getUint32(i)
    const t = testo(b, i + 4, 4)
    if (n === 1) n = Number(v.getBigUint64(i + 8))
    if (n === 0) n = b.length - i
    if (n < 8 || i + n > b.length) return null
    if (t === 'mdat') dati = true
    // Più "ispe": immagine, trasparenza e miniature. La più grande è l'immagine.
    if (t === 'meta') for (let k = i + 8; k < i + n - 16; k++) if (testo(b, k, 4) === 'ispe') {
      const l = v.getUint32(k + 8), a = v.getUint32(k + 12)
      if (!m || l * a > m.larghezza * m.altezza) m = { tipo: 'avif', larghezza: l, altezza: a }
    }
    i += n
  }
  return dati ? m : null
}

const SOMMA_IJG = 3688 // somma della tabella di luminanza standard, a qualità 50
/** Qualità 1..100 ricavata dalla tabella di quantizzazione. null se non è un JPEG o se la tabella manca. */
export function qualitaJpeg(b: Uint8Array): number | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  try {
    for (let i = 2; v.getUint8(i) === 0xff;) {
      const s = v.getUint8(i + 1)
      if (s === 0xff) { i++; continue }
      if (s === 0xda) return null
      const fine = i + 2 + v.getUint16(i + 2)
      if (s === 0xdb) for (let k = i + 4; k < fine;) {
        const t = v.getUint8(k++), larga = t >> 4 ? 2 : 1
        let somma = 0
        for (let n = 0; n < 64; n++, k += larga) somma += larga === 2 ? v.getUint16(k) : v.getUint8(k)
        if ((t & 15) === 0) { const x = 100 * somma / SOMMA_IJG; return Math.min(100, Math.max(1, Math.round(x <= 100 ? (200 - x) / 2 : 5000 / x))) }
      }
      i = fine
    }
  } catch (e) { if (!(e instanceof RangeError)) throw e }
  return null
}
