import { useSyncExternalStore } from 'react'
import type { PaginaDaFare, StatoCompressione } from '../../motore/comprimi.ts'
import { app } from '../app.ts'
import { ascolta, chiama } from '../api.ts'
import type { Richiesta, Risposta } from './lavoro.ts'

/** Convertire è pesante: lo fanno i computer, non i telefoni e i tablet. */
export const COMPUTER = !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && !(/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const NUCLEI = navigator.hardwareConcurrency || 4
/** Quante pagine insieme: tante se la compressione è stata chiesta, poche man mano o mentre qui si legge. */
export const INSIEME = Math.min(6, Math.max(1, NUCLEI >> 1)), PIANO = NUCLEI > 4 ? 2 : 1
/** Il convertitore non restituisce la memoria: dopo una pagina grande si riparte da uno nuovo. */
const GRANDE = 12e6, ATTESA = 15_000

// Il motivo per cui questo computer non può convertire, da mostrare nella pagina Spazio.
let guasto = ''; const attenti = new Set<() => void>()
const segnala = (t: string) => { if (t !== guasto) { guasto = t; attenti.forEach((f) => f()) } }
export const useGuasto = () => useSyncExternalStore((f) => { attenti.add(f); return () => attenti.delete(f) }, () => guasto)

class Convertitore {
  #w: Worker | null = null
  /** null: la pagina resta com'è. */
  async converti(img: Blob, pixel: number): Promise<Blob[] | null> {
    for (let volta = 0; ; volta++) {
      const r = await this.#prova(img)
      if (pixel > GRANDE || 'errore' in r) this.ferma()
      if ('parti' in r) return r.parti
      if ('no' in r || volta) return null // due tentativi andati male: non è un caso
    }
  }
  async #prova(img: Blob): Promise<Extract<Risposta, { parti: unknown } | { no: unknown } | { errore: unknown }>> {
    const w = this.#w ??= await this.#parti()
    return new Promise((ok) => { w.onmessage = ({ data }: MessageEvent<Risposta>) => { if (!('pronto' in data || 'guasto' in data)) ok(data) }; w.onerror = (e) => { e.preventDefault(); ok({ errore: e.message }) }; w.postMessage({ img } satisfies Richiesta) })
  }
  #parti(): Promise<Worker> {
    const w = new Worker(new URL('./lavoro.ts', import.meta.url), { type: 'module' })
    return new Promise((ok, no) => { const male = (m: string) => { w.terminate(); no(new Guasto(m)) }; w.onmessage = ({ data }: MessageEvent<Risposta>) => { if ('pronto' in data) ok(w); else if ('guasto' in data) male(data.guasto) }; w.onerror = (e) => { e.preventDefault(); male(e.message || 'il convertitore non si apre') } })
  }
  ferma() { this.#w?.terminate(); this.#w = null }
}
class Guasto extends Error {}

let acceso = false
/** Parte una volta sola e resta in ascolto finché KomaHwa è aperto. */
export function avviaCompressore(): void {
  if (acceso || !COMPUTER) return
  acceso = true
  const chi = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`, soloScelte = location.protocol === 'https:' && !app // da fuori casa le pagine farebbero avanti e indietro su internet
  let scorta: PaginaDaFare[] = [], svelto = false, vuotoFino = 0, chiede: Promise<void> | null = null, svegli: (() => void)[] = []
  const sveglia = () => { const s = svegli; svegli = []; s.forEach((f) => f()) }, dormi = (ms: number) => new Promise<void>((ok) => { const t = setTimeout(ok, ms); svegli.push(() => { clearTimeout(t); ok() }) })
  const quanti = () => !svelto || location.pathname.startsWith('/leggi/') ? Math.min(PIANO, INSIEME) : INSIEME
  const chiedi = () => chiede ??= chiama<{ pagine: PaginaDaFare[]; svelto: boolean; tra?: number }>('POST', '/api/compressione/lavoro', { chi, posti: quanti(), soloScelte })
    .then((r) => { scorta = r.pagine; if (r.pagine.length) svelto = r.svelto; vuotoFino = r.pagine.length ? 0 : Date.now() + (r.tra ?? 30 * 60_000) }, () => { vuotoFino = Date.now() + 60_000 }).finally(() => { chiede = null })

  async function pagina(c: Convertitore, p: PaginaDaFare) {
    const testate = { 'x-komahwa-impronta': p.impronta }, r = await fetch(`/api/pagine/${p.id}/file?v=${p.impronta}`, { cache: 'no-store' })
    if (r.status === 404) return // il capitolo non c'è più
    if (!r.ok) throw new Error('pagina')
    const img = await r.blob(), parti = await c.converti(img, p.larghezza * p.altezza), lascia = () => fetch(`/api/pagine/${p.id}/lasciata`, { method: 'POST', headers: testate })
    if (!parti) { await lascia(); return }
    const x = await fetch(`/api/pagine/${p.id}/avif`, { method: 'PUT', headers: { ...testate, 'content-type': 'application/octet-stream', 'x-komahwa-parti': parti.map((b) => b.size).join() }, body: new Blob(parti) })
    if (x.status === 400) await lascia(); else if (!x.ok && x.status !== 404 && x.status !== 409) throw new Error('consegna')
  }
  async function lavora(posto: number) {
    const c = new Convertitore()
    for (;;) {
      if (posto >= quanti()) { c.ferma(); await dormi(ATTESA); continue }
      if (!scorta.length) {
        if (Date.now() < vuotoFino) { c.ferma(); await dormi(vuotoFino - Date.now()); continue }
        await chiedi(); if (scorta.length) sveglia(); continue
      }
      const p = scorta.shift()!
      try { await pagina(c, p); segnala('') } catch (e) {
        c.ferma()
        if (e instanceof Guasto) { segnala(e.message); scorta = []; vuotoFino = Date.now() + 10 * 60_000 } else await dormi(ATTESA) // rete o archivio: il motore ridarà la pagina
      }
    }
  }
  let prima = ''
  ascolta((e) => { if (e === 'compressione' || e === 'tutto') void chiama<StatoCompressione>('GET', '/api/compressione').then((s) => {
    const ora = JSON.stringify([s.pausa, s.auto, s.giro?.pagine, s.giro?.finito === undefined, s.altre > 0, s.attesa === 'computer']); if (ora === prima) return
    prima = ora; if (s.pausa || !(s.altre || (s.giro && !s.giro.finito))) scorta = []; vuotoFino = 0; sveglia()
  }, () => {}) })
  for (let i = 0; i < INSIEME; i++) void lavora(i)
}
