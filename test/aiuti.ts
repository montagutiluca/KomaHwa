import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import type { Rete } from '../motore/rete.ts'

export const campione = (n: string) => new Uint8Array(readFileSync(new URL(`./campioni/${n}`, import.meta.url)))
export function cartella(t: TestContext): string {
  const c = mkdtempSync(join(tmpdir(), 'kh-'))
  t.after(() => rmSync(c, { recursive: true, force: true, maxRetries: 5 }))
  return c
}

/** Rete finta: risponde dai campioni e annota richieste e invii. */
export function reteFinta(rispondi: (url: string) => Uint8Array) {
  const richieste: string[] = [], metodi: string[] = [], inviati: { url: string; json: Record<string, unknown> }[] = []
  const rete: Rete = {
    async chiedi(_, url, l) { richieste.push(url); metodi.push(l.metodo ?? 'GET'); return { corpo: rispondi(url), tipo: '', daCache: false } },
    async invia(url, json) { inviati.push({ url, json: json as Record<string, unknown> }) },
  }
  return { rete, richieste, metodi, inviati }
}

/** Solo la struttura di un JPEG: basta a chi legge tipo e misure. `segno` rende diversa l'impronta. */
export const jpegFinto = (l: number, h: number, segno = 0) => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, l >> 8, l & 255, 1, 1, 0x11, 0, 0xff, 0xda, 0, 2, segno, 0xff, 0xd9])

/** Solo le scatole di un AVIF che servono a leggere tipo e misure, portate alla lunghezza voluta. */
export function avifFinto(l: number, h: number, byte = 200, segno = 0): Uint8Array {
  const b = Buffer.alloc(byte), scatola = (da: number, n: number, t: string) => { b.writeUInt32BE(n, da); b.write(t, da + 4, 'latin1') }
  scatola(0, 16, 'ftyp'); b.write('avif', 8, 'latin1'); scatola(16, 40, 'meta'); scatola(28, 20, 'ispe'); b.writeUInt32BE(l, 40); b.writeUInt32BE(h, 44); scatola(56, byte - 56, 'mdat'); b[64] = segno
  return new Uint8Array(b)
}
