import type { Lingua } from './tipi.ts'

// CBZ: un archivio ZIP senza compressione, perché le immagini sono già compresse. Funziona nel browser e nelle prove.
const TABELLA = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? n >>> 1 ^ 0xedb88320 : n >>> 1; return n >>> 0 })
export function crc32(b: Uint8Array, prima = 0): number {
  let c = ~prima
  for (let i = 0; i < b.length; i++) c = TABELLA[(c ^ b[i]!) & 255]! ^ c >>> 8
  return ~c >>> 0
}

const MASSIMO = 0xffffffff, NOMI_UTF8 = 0x800, GIORNO = 0x21 // 1 gennaio 1980, la prima data possibile
const testata = (n: number, f: (v: DataView) => void) => { const b = new Uint8Array(n); f(new DataView(b.buffer)); return b }
/** Con un Blob serve il suo crc, e quello dell'archivio intero non si calcola. */
export function creaZip() {
  const parti: (Uint8Array<ArrayBuffer> | Blob)[] = [], voci: { nome: Uint8Array<ArrayBuffer>; crc: number; byte: number; dove: number }[] = []
  let dove = 0, crc: number | undefined = 0
  const metti = (b: Uint8Array<ArrayBuffer> | Blob) => { parti.push(b); if (b instanceof Uint8Array) { if (crc !== undefined) crc = crc32(b, crc); dove += b.length } else { crc = undefined; dove += b.size } }
  const comuni = (v: DataView, da: number, x: { nome: Uint8Array; crc: number; byte: number }) => { v.setUint16(da, NOMI_UTF8, true); v.setUint16(da + 6, GIORNO, true); v.setUint32(da + 8, x.crc, true); v.setUint32(da + 12, x.byte, true); v.setUint32(da + 16, x.byte, true); v.setUint16(da + 20, x.nome.length, true) }
  return {
    aggiungi(nome: string, dati: Uint8Array<ArrayBuffer> | Blob, suoCrc?: number) {
      const byte = dati instanceof Uint8Array ? dati.length : dati.size, x = { nome: new TextEncoder().encode(nome), crc: suoCrc ?? crc32(dati as Uint8Array), byte, dove }
      if (dove + byte > MASSIMO - 64 * 1024 ** 2) throw new Error('Il file supera i 4 GB: esporta meno capitoli per volta')
      metti(testata(30, (v) => { v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); comuni(v, 6, x) })); metti(x.nome); metti(dati); voci.push(x)
    },
    chiudi() {
      const inizio = dove
      for (const x of voci) { metti(testata(46, (v) => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); comuni(v, 8, x); v.setUint32(42, x.dove, true) })); metti(x.nome) }
      const lungo = dove - inizio
      metti(testata(22, (v) => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, voci.length, true); v.setUint16(10, voci.length, true); v.setUint32(12, lungo, true); v.setUint32(16, inizio, true) }))
      return { blob: new Blob(parti), crc }
    },
  }
}

/** Un nome valido per file e cartelle su Windows e Linux. */
export function nomeSicuro(titolo: string): string {
  let s = titolo.normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ')
  while (new TextEncoder().encode(s).length > 170) s = [...s].slice(0, -1).join('')
  s = s.replace(/^[. ]+|[. ]+$/g, '') || 'Senza titolo'
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? '_' + s : s
}
export const numeroLungo = (n: string) => { const m = /^(\d+)(\.\d+)?$/.exec(n); return m ? m[1]!.padStart(4, '0') + (m[2] ?? '') : nomeSicuro(n) }
export const nomeCbz = (serie: string, numero: string) => `${nomeSicuro(serie)} - ${numeroLungo(numero)}.cbz`

export type DatiFumetto = { serie: string; numero: string; titolo: string | null; lingua: Lingua; pagine: number; uscitoIl: number | null; indirizzo: string | null; gruppo?: string }
const pulito = (s: string) => s.replace(/[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** Titolo e numero per gli altri lettori. L'ordine dei campi è quello dello schema. */
export function comicInfo(d: DatiFumetto): string {
  const g = d.uscitoIl === null ? null : new Date(d.uscitoIl)
  const campi: [string, string | number | null | undefined][] = [['Title', d.titolo], ['Series', d.serie], ['Number', d.numero], ['Year', g?.getFullYear()], ['Month', g && g.getMonth() + 1], ['Day', g?.getDate()], ['Web', d.indirizzo], ['PageCount', d.pagine], ['LanguageISO', d.lingua], ['ScanInformation', d.gruppo]]
  return `<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">\n${campi.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `  <${k}>${pulito(String(v))}</${k}>\n`).join('')}</ComicInfo>\n`
}
