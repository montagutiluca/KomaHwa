import type { DatabaseSync } from 'node:sqlite'
import { erroreSorgente, ErroreUtente } from '../comune/errore.ts'
import type { Lingua, PaginaRemota, Sito } from '../comune/tipi.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import type { Parita } from './coda.ts'
import { transazione } from './db.ts'
import { misura, qualitaJpeg, type Misura } from './immagini.ts'
import type { Rete } from './rete.ts'

/** `larghezza` tipica in pixel; `rapporto`: altezza totale in larghezze di pagina; `resa`: byte per larghezza di pagina, riportati al JPEG. */
export type Misure = { pagine: number; larghezza: number; rapporto: number; resa: number; jpeg?: number; /** di ogni pagina, in larghezze: per ritrovare lo stesso punto in un'altra sorgente */ altezze?: number[]
  /** misurata su un capitolo già in archivio, senza chiederlo al sito */ daArchivio?: true
  /** quanta parte del capitolo di riferimento contiene, se misurata su quello */ intero?: number
  /** larghezza e resa riportate al capitolo delle altre sorgenti, per il punteggio */ pari?: Pari
  /** nessun capitolo in comune con le altre: il confronto è fra capitoli diversi */ approssimata?: true }
type Pari = { larghezza: number; resa: number }
export type Esito = Misure & { sito: Sito; lingua: Lingua; capitolo: string; punteggio: number; incompleta: boolean; il: number }
export interface Qualita { confronta(serie: number, lingua: Lingua): Promise<Esito[]>; esiti(serie: number): Esito[]
  /** Misura dai capitoli in archivio le sorgenti che `confronta` non ha misurato, come quelle a mano. true se la stima è cambiata. */
  valuta(serie: number, lingua: Lingua): boolean
  /** Se `valuta` ha potuto solo stimare, misura lo stesso capitolo da una sorgente automatica. true se la stima è cambiata. */
  accosta(serie: number, lingua: Lingua): Promise<boolean>
  /** Il capitolo gratuito presente in più sorgenti, una copia per ciascuna. */
  comune(serie: number, lingua: Lingua): CopiaComune[]
  /** Se `a` rende quasi come `da`, abbastanza da scaricare al suo posto. */
  pari(serie: number, lingua: Lingua, da: Sito, a: Sito): Parita
  /** Misura `a` su un capitolo di `da` già in archivio: al sito `da` non si chiede nulla. */
  prova(serie: number, lingua: Lingua, da: Sito, a: Sito): Promise<void> }
export type CopiaComune = { id: number; numero: string; ordine: number; sito: Sito; ref: string }

export const paginaDi = async (rete: Rete, s: Sorgente, ref: string, i: number, p: PaginaRemota) => s.scaricaPagina ? s.scaricaPagina(ref, i) : (await rete.chiedi(s.sito, p.url, { domini: s.domini, pausa: s.pausa })).corpo

// Quanto rende un byte rispetto al JPEG, a parità di immagine: valori indicativi.
export const RESA = { jpeg: 1, webp: 1.35, avif: 2, png: 0.4, gif: 0.4 }, COMPLETA = 0.7
// Quasi pari: la larghezza si vede, la resa è una stima fra formati diversi e basta che non crolli.
const PARI = { larghezza: 0.95, resa: 0.6, intero: 0.85 }
const mediana = (v: number[]) => v.toSorted((a, b) => a - b)[v.length >> 1]!

export function riassumi(p: { misura: Misura; byte: number; jpeg: number | null }[]): Misure {
  const rapporto = p.reduce((s, x) => s + x.misura.altezza / x.misura.larghezza, 0), jpeg = p.flatMap((x) => x.jpeg ?? [])
  return { pagine: p.length, larghezza: mediana(p.map((x) => x.misura.larghezza)), rapporto, resa: Math.round(p.reduce((s, x) => s + x.byte * RESA[x.misura.tipo], 0) / rapporto), ...(jpeg.length && { jpeg: mediana(jpeg) }) }
}

/** Le misure di una copia in archivio. L'estensione dice il formato: la scrive l'archivio dal contenuto. */
export function misureDi(db: DatabaseSync, copia: number): Misure | null {
  const p = db.prepare('SELECT file, larghezza, altezza, byte, resa FROM pagina WHERE copia = ? ORDER BY ordine').all(copia) as { file: string; larghezza: number; altezza: number; byte: number; resa: number | null }[]
  if (!p.length) return null
  const tipo = (f: string) => { const e = f.slice(f.lastIndexOf('.') + 1); return (e === 'jpg' ? 'jpeg' : e) as Misura['tipo'] }
  return { ...riassumi(p.map((x) => ({ misura: { tipo: x.resa === null ? tipo(x.file) : 'jpeg', larghezza: x.larghezza, altezza: x.altezza }, byte: x.resa ?? x.byte, jpeg: null }))), altezze: p.map((x) => Math.round(x.altezza / x.larghezza * 1000) / 1000) }
}

/** Metà larghezza e metà resa, rispetto alla migliore fra le complete. Vale solo fra copie dello stesso capitolo. */
export function punteggi(m: Misure[]): { punteggio: number; incompleta: boolean }[] {
  const intero = Math.max(...m.map((x) => x.rapporto)), incompleta = m.map((x) => x.rapporto < COMPLETA * intero)
  return voti(m, incompleta).map((punteggio, i) => ({ punteggio, incompleta: incompleta[i]! }))
}
function voti(m: Pari[], incompleta: boolean[]): number[] {
  const piene = m.filter((_, i) => !incompleta[i]), complete = piene.length ? piene : m
  const l = Math.max(...complete.map((x) => x.larghezza)), r = Math.max(...complete.map((x) => x.resa))
  return m.map((x) => Math.round(50 * Math.min(1, x.larghezza / l) + 50 * Math.min(1, x.resa / r)))
}

export function creaQualita({ db, rete, sorgenti, ora, inPausa, bloccata }: { db: DatabaseSync; rete: Rete; sorgenti: Map<Sito, Sorgente>; ora(): number; inPausa(sito: Sito): boolean; bloccata(sito: Sito, motivo: string): void }): Qualita {
  const inCorso = new Map<string, Promise<Esito[]>>()

  // Le pagine si misurano e si lasciano andare una alla volta: il NAS ha poca memoria.
  async function misuraCopia(sito: Sito, ref: string): Promise<Misure> {
    const s = sorgenti.get(sito)!, pagine = await s.pagine(ref), lette: Parameters<typeof riassumi>[0] = []
    if (!pagine.length) throw new Error('nessuna pagina')
    for (const [i, p] of pagine.entries()) {
      const b = await paginaDi(rete, s, ref, i, p), m = misura(b)
      if (!m) throw new Error(`la pagina ${i + 1} non è un'immagine valida`)
      lette.push({ misura: m, byte: b.length, jpeg: qualitaJpeg(b) })
    }
    return { ...riassumi(lette), altezze: lette.map((x) => Math.round(x.misura.altezza / x.misura.larghezza * 1000) / 1000) }
  }

  function comune(serie: number, lingua: Lingua): CopiaComune[] {
    const copie = db.prepare(`SELECT c.id, c.numero, c.ordine, k.sito, k.ref FROM copia k JOIN capitolo c ON c.id = k.capitolo JOIN collegamento l ON l.serie = c.serie AND l.sito = k.sito
      WHERE c.serie = ? AND k.lingua = ? AND k.accesso = 'libero' AND c.scartatoIl IS NULL ORDER BY l.ordine, k.gruppo = coalesce(l.gruppo, '') DESC, k.id`).all(serie, lingua) as CopiaComune[]
    const per = new Map<number, Map<Sito, CopiaComune>>()
    for (const k of copie) if (sorgenti.has(k.sito) && !inPausa(k.sito)) { const m = per.get(k.id) ?? new Map(); per.set(k.id, m); if (!m.has(k.sito)) m.set(k.sito, k) }
    // Il capitolo presente in più sorgenti; a parità, uno già salvato dai siti a mano, così si confrontano anche quelli; poi il più recente.
    const aMano = new Set((db.prepare("SELECT k.capitolo, k.sito FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE c.serie = ? AND k.lingua = ? AND k.stato = 'archiviata'").all(serie, lingua) as { capitolo: number; sito: Sito }[]).filter((x) => !sorgenti.has(x.sito)).map((x) => x.capitolo))
    const scelto = [...per.values()].map((m) => [...m.values()]).sort((a, b) => b.length - a.length || Number(aMano.has(b[0]!.id)) - Number(aMano.has(a[0]!.id)) || b[0]!.ordine - a[0]!.ordine)[0] ?? []
    if (scelto.length < 2) throw new ErroreUtente('Servono almeno due sorgenti automatiche con lo stesso capitolo gratuito in questa lingua')
    return scelto
  }
  type Voce = { sito: Sito; capitolo: string; m: Misure; incompleta: boolean; punteggio?: number }
  type Ponte = { sito: Sito; numero: string; m: Misure }
  function valuta(serie: number, lingua: Lingua, ponte?: Ponte): boolean {
    const prima = (db.prepare('SELECT sito, capitolo, punteggio, incompleta, misure FROM qualita WHERE serie = ? AND lingua = ?').all(serie, lingua) as { sito: Sito; capitolo: string; punteggio: number; incompleta: number; misure: string }[]).map((r): Voce => ({ sito: r.sito, capitolo: r.capitolo, punteggio: r.punteggio, incompleta: r.incompleta === 1, m: JSON.parse(r.misure) }))
    const copie = new Map<Sito, Map<string, number>>() // sito, numero, copia: dal capitolo più recente
    for (const k of db.prepare(`SELECT k.id, k.sito, c.numero FROM copia k JOIN capitolo c ON c.id = k.capitolo JOIN collegamento l ON l.serie = c.serie AND l.sito = k.sito
      WHERE c.serie = ? AND k.lingua = ? AND k.stato = 'archiviata' AND c.scartatoIl IS NULL ORDER BY c.ordine DESC, k.id`).all(serie, lingua) as { id: number; sito: Sito; numero: string }[]) { const m = copie.get(k.sito) ?? new Map<string, number>(); copie.set(k.sito, m); if (!m.has(k.numero)) m.set(k.numero, k.id) }
    const lette = new Map<number, Misure | null>(), locale = (sito: Sito, numero: string) => { if (ponte?.sito === sito && ponte.numero === numero) return ponte.m; const id = copie.get(sito)?.get(numero); if (id === undefined) return null; if (!lette.has(id)) lette.set(id, misureDi(db, id)); return lette.get(id)! }
    const fatte = new Map<Sito, Voce>(prima.filter((v) => !v.m.daArchivio).map((v) => [v.sito, v])), restano = new Set([...copie.keys()].filter((s) => !fatte.has(s)))
    if (!restano.size && prima.every((v) => !v.m.daArchivio)) return false
    const pari = (v: Voce): Pari => v.m.pari ?? v.m, metti = (sito: Sito, capitolo: string, m: Misure, incompleta: boolean, altro: Partial<Misure> = {}) => { fatte.set(sito, { sito, capitolo, incompleta, m: { ...m, daArchivio: true, ...altro } }); restano.delete(sito) }

    if (!fatte.size) { // nessun confronto fatto sui siti: si parte dal capitolo salvato da più sorgenti
      const quanti = new Map<string, number>(); for (const m of copie.values()) for (const n of m.keys()) quanti.set(n, (quanti.get(n) ?? 0) + 1)
      const numero = [...quanti].sort((a, b) => b[1] - a[1])[0]?.[0], qui = numero === undefined ? [] : [...copie.keys()].flatMap((sito) => { const m = locale(sito, numero); return m ? [{ sito, m }] : [] })
      if (qui.length) punteggi(qui.map((x) => x.m)).forEach((p, i) => metti(qui[i]!.sito, numero!, qui[i]!.m, p.incompleta))
    }
    // Ogni capitolo pesa in modo diverso: si passa da uno salvato anche da una sorgente già valutata, che fa da ponte.
    for (let ancora = true; ancora;) {
      ancora = false
      cerca: for (const sito of restano) for (const numero of copie.get(sito)!.keys()) for (const v of fatte.values()) {
        const suo = v.incompleta ? null : v.capitolo === numero ? v.m : locale(v.sito, numero), m = suo && locale(sito, numero)
        if (!suo || !m) continue
        metti(sito, numero, m, m.rapporto < COMPLETA * suo.rapporto, { pari: { larghezza: m.larghezza * pari(v).larghezza / suo.larghezza, resa: m.resa * pari(v).resa / suo.resa } }); ancora = true; continue cerca
      }
    }
    // Le misure già buone restano anche se le copie sono state tolte dall'archivio.
    for (const v of prima) if (!fatte.has(v.sito) && !(v.m.approssimata && restano.has(v.sito))) { fatte.set(v.sito, v); restano.delete(v.sito) }
    for (const sito of restano) { const [numero] = copie.get(sito)!.keys(), m = locale(sito, numero!); if (m) metti(sito, numero!, m, false, { approssimata: true }) }

    const ora_ = ora(), v = [...fatte.values()], nuovi = voti(v.map(pari), v.map((x) => x.incompleta)); let cambiata = false
    transazione(db, () => v.forEach((x, i) => {
      const y = prima.find((p) => p.sito === x.sito)
      if (y && y.punteggio === nuovi[i] && y.incompleta === x.incompleta && y.capitolo === x.capitolo && !!y.m.approssimata === !!x.m.approssimata) return
      cambiata = true
      db.prepare(`INSERT INTO qualita (serie, sito, lingua, capitolo, punteggio, incompleta, misure, il) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (serie, sito, lingua) DO UPDATE SET capitolo = excluded.capitolo, punteggio = excluded.punteggio, incompleta = excluded.incompleta, misure = excluded.misure, il = excluded.il`).run(serie, x.sito, lingua, x.capitolo, nuovi[i]!, x.incompleta ? 1 : 0, JSON.stringify(x.m), ora_)
    }))
    return cambiata
  }
  async function cercaPonte(serie: number, lingua: Lingua): Promise<boolean> {
    let cambiata = false
    for (const v of esiti(serie).filter((e) => e.lingua === lingua && e.approssimata)) {
      const k = (db.prepare(`SELECT k.sito, k.ref, c.numero FROM copia k JOIN capitolo c ON c.id = k.capitolo JOIN collegamento l ON l.serie = c.serie AND l.sito = k.sito JOIN qualita q ON q.serie = c.serie AND q.sito = k.sito AND q.lingua = k.lingua AND q.incompleta = 0
        WHERE c.serie = ?1 AND k.lingua = ?2 AND k.accesso = 'libero' AND c.scartatoIl IS NULL AND k.sito <> ?3 AND EXISTS (SELECT 1 FROM copia x WHERE x.capitolo = c.id AND x.sito = ?3 AND x.lingua = ?2 AND x.stato = 'archiviata')
        ORDER BY c.ordine DESC, l.ordine, k.gruppo = coalesce(l.gruppo, '') DESC, k.id`).all(serie, lingua, v.sito) as { sito: Sito; ref: string; numero: string }[]).find((x) => sorgenti.has(x.sito) && !inPausa(x.sito))
      if (!k) continue
      try { cambiata = valuta(serie, lingua, { sito: k.sito, numero: k.numero, m: await misuraCopia(k.sito, k.ref) }) || cambiata } catch (e) { const x = erroreSorgente(e); if (x?.motivo === 'bloccata') bloccata(k.sito, x.message) } // resta la stima
    }
    return cambiata
  }
  const ponti = new Map<string, Promise<boolean>>()
  function accosta(serie: number, lingua: Lingua) { const k = `${serie}/${lingua}`, p = ponti.get(k) ?? cercaPonte(serie, lingua).finally(() => { ponti.delete(k) }); ponti.set(k, p); return p }
  async function esegui(serie: number, lingua: Lingua): Promise<Esito[]> {
    let scelto: CopiaComune[]
    try { scelto = comune(serie, lingua) } catch (e) { // meno di due sorgenti da interrogare: bastano i capitoli in archivio
      valuta(serie, lingua); await accosta(serie, lingua); const x = esiti(serie).filter((y) => y.lingua === lingua); if (x.length) return x
      throw e
    }
    const falliti: string[] = [], buoni: { k: CopiaComune; m: Misure }[] = []
    const misure = await Promise.all(scelto.map(async (k) => {
      try { return { k, m: await misuraCopia(k.sito, k.ref) } } catch (e) {
        const x = erroreSorgente(e); if (x?.motivo === 'bloccata') bloccata(k.sito, x.message)
        falliti.push(`${k.sito}: ${e instanceof Error ? e.message : e}`); return null
      }
    }))
    for (const x of misure) if (x) buoni.push(x)
    if (buoni.length < 2) throw new ErroreUtente(`Confronto non riuscito. ${falliti.join('; ')}`)
    const p = punteggi(buoni.map((x) => x.m)), il = ora()
    const nuovi = buoni.map(({ k, m }, i): Esito => ({ ...m, ...p[i]!, sito: k.sito, lingua, capitolo: k.numero, il }))
    transazione(db, () => {
      db.prepare("DELETE FROM qualita WHERE serie = ? AND lingua = ? AND (misure NOT LIKE '%\"daArchivio\":true%' OR sito IN (SELECT value FROM json_each(?)))").run(serie, lingua, JSON.stringify(nuovi.map((e) => e.sito)))
      if (db.prepare('SELECT 1 FROM serie WHERE id = ?').get(serie)) for (const e of nuovi) db.prepare('INSERT INTO qualita (serie, sito, lingua, capitolo, punteggio, incompleta, misure, il) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(serie, e.sito, lingua, e.capitolo, e.punteggio, e.incompleta ? 1 : 0, JSON.stringify(buoni.find((x) => x.k.sito === e.sito)!.m), il)
    })
    valuta(serie, lingua); await accosta(serie, lingua)
    return esiti(serie).filter((e) => e.lingua === lingua)
  }
  /** Il capitolo di `da` in archivio che anche `a` ha: meglio quello già misurato, e non ritagliato. */
  const riferimento = (serie: number, lingua: Lingua, da: Sito, a: Sito) => db.prepare(`SELECT k.id, c.numero, n.ref FROM copia k JOIN capitolo c ON c.id = k.capitolo JOIN copia n ON n.capitolo = c.id AND n.sito = ?4 AND n.lingua = k.lingua AND n.accesso = 'libero'
    LEFT JOIN qualita q ON q.serie = c.serie AND q.sito = k.sito AND q.lingua = k.lingua WHERE c.serie = ?1 AND k.lingua = ?2 AND k.sito = ?3 AND k.stato = 'archiviata' AND k.ritagliata = 0 AND n.ref IS NOT NULL ORDER BY c.numero = q.capitolo DESC, c.ordine DESC LIMIT 1`).get(serie, lingua, da, a) as { id: number; numero: string; ref: string } | undefined
  function pari(serie: number, lingua: Lingua, da: Sito, a: Sito): Parita {
    const e = esiti(serie).filter((x) => x.lingua === lingua && !x.approssimata), x = e.find((y) => y.sito === a), y = e.find((z) => z.sito === da)
    if (!x || !y) return riferimento(serie, lingua, da, a) ? 'prova' : 'no'
    const p = x.pari ?? x, q = y.pari ?? y, intero = x.intero ?? (x.capitolo === y.capitolo ? x.rapporto / y.rapporto : 1)
    return !x.incompleta && intero >= PARI.intero && p.larghezza >= PARI.larghezza * q.larghezza && p.resa >= PARI.resa * q.resa ? 'si' : 'no'
  }
  async function prova(serie: number, lingua: Lingua, da: Sito, a: Sito): Promise<void> {
    const r = riferimento(serie, lingua, da, a), suo = r && misureDi(db, r.id); if (!r || !suo) return
    const m = await misuraCopia(a, r.ref); if (!db.isOpen || !db.prepare('SELECT 1 FROM collegamento WHERE serie = ? AND sito = ?').get(serie, a)) return
    const metti = (sito: Sito, x: Misure, incompleta: boolean) => db.prepare('INSERT OR REPLACE INTO qualita (serie, sito, lingua, capitolo, punteggio, incompleta, misure, il) VALUES (?, ?, ?, ?, 0, ?, ?, ?)').run(serie, sito, lingua, r.numero, incompleta ? 1 : 0, JSON.stringify(x), ora())
    transazione(db, () => {
      let base = esiti(serie).find((x) => x.lingua === lingua && x.sito === da && !x.approssimata) as Misure | undefined
      if (!base) { metti(da, { ...suo, daArchivio: true }, false); base = suo }
      const b = base.pari ?? base, intero = m.rapporto / suo.rapporto
      metti(a, { ...m, intero, pari: { larghezza: m.larghezza * b.larghezza / suo.larghezza, resa: m.resa * b.resa / suo.resa } }, intero < COMPLETA)
      const v = esiti(serie).filter((x) => x.lingua === lingua), nuovi = voti(v.map((x) => x.pari ?? x), v.map((x) => x.incompleta))
      v.forEach((x, i) => db.prepare('UPDATE qualita SET punteggio = ? WHERE serie = ? AND sito = ? AND lingua = ?').run(nuovi[i]!, serie, x.sito, lingua))
    })
  }
  const ordina = (e: Esito[]) => e.sort((a, b) => a.lingua.localeCompare(b.lingua) || Number(a.incompleta) - Number(b.incompleta) || b.punteggio - a.punteggio || a.sito.localeCompare(b.sito))
  const esiti = (serie: number) => ordina(db.prepare('SELECT * FROM qualita WHERE serie = ?').all(serie).map((r) => ({ ...JSON.parse(String(r.misure)), punteggio: r.punteggio, incompleta: r.incompleta === 1, sito: r.sito, lingua: r.lingua, capitolo: r.capitolo, il: r.il }) as Esito))

  return {
    comune, valuta, accosta, esiti, pari, prova,
    confronta(serie, lingua) {
      const k = `${serie}/${lingua}`, p = inCorso.get(k) ?? esegui(serie, lingua).finally(() => { inCorso.delete(k) })
      inCorso.set(k, p); return p
    },
  }
}
