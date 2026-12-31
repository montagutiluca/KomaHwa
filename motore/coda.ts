import type { DatabaseSync } from 'node:sqlite'
import type { DatiCapitolo, Lingua, PaginaSalvata, SerieArchivio, Sito } from '../comune/tipi.ts'
import { registraPagine, type Archivio } from './archivio.ts'
import { transazione } from './db.ts'
import { misura } from './immagini.ts'
import { ErroreSorgente, erroreSorgente } from '../comune/errore.ts'
import type { Rete } from './rete.ts'
import type { Sorgente } from '../fonti/tipi.ts'

export type StatoCoda = { /** pausa generale scelta dalla persona */ sospesa: boolean; ferma: 'spazio' | 'archivio' | null; pause: { sito: Sito; motivo: string }[] }
export interface Coda {
  aggiungi(copia: number): void
  /** Molti capitoli insieme, nell'ordine dato. Restituisce quanti sono entrati. */
  aggiungiMolte(copie: number[]): number
  riprova(copia: number): void
  pausa(sito: Sito, motivo: string): void
  riprendi(sito: Sito): void
  /** Pausa generale: il capitolo in corso finisce, gli altri aspettano. */
  sospendi(si: boolean): void
  avvia(): void
  ferma(): Promise<void>
  stato(): StatoCoda
  /** Toglie dalla coda; se il capitolo si sta scaricando, si ferma alla pagina successiva. */
  togli(copia: number): void
  /** I capitoli di una serie ancora in attesa passano alla copia preferita adesso, restando al loro posto. */
  riscegli(serie: number, scegli: (capitolo: number, lingua: Lingua) => number | undefined): number
  /** Pagine già salvate dei capitoli in corso. */
  avanzamento(): Map<number, { fatte: number; totale: number }>
  /** Dopo un aggiornamento delle fonti: le copie di quelle tolte o diventate manuali escono dalla coda. */
  fontiCambiate(manuale: (sito: Sito) => boolean): void
}

type Lavoro = { copia: number; ref: string; indirizzo: string; gruppo: string; lingua: Lingua; numero: string; titoloCap: string | null; uscitoIl: number | null; serie: number; tentativi: number }
const MINUTO = 60_000, GIORNO = 24 * 60 * MINUTO, SPAZIO_MINIMO = 5 * 1024 ** 3, TENTATIVI = 3
class Interrotta extends Error {}

/** Per ogni serie l'ultimo capitolo letto: da lì in poi si conta "da leggere", come nel resto dell'app. */
export const LETTI = 'letti AS (SELECT serie, max(ordine) fino FROM capitolo WHERE lettoIl IS NOT NULL AND scartatoIl IS NULL GROUP BY serie)'
/** Chi passa prima: 0 nuovi delle serie in lettura, 1 da leggere delle serie in lettura, 2 da leggere delle altre, 3 già letti. Si calcola a ogni scelta, così segue subito letture e cambi di stato. */
export const PRECEDENZA = `CASE WHEN c.lettoIl IS NOT NULL OR c.ordine <= coalesce(letti.fino, -1) THEN 3 WHEN s.stato <> 'lettura' THEN 2 WHEN c.trovatoIl IS NULL THEN 1 ELSE 0 END`

export function creaCoda(o: { db: DatabaseSync; archivio: Archivio; rete: Rete; sorgenti: Map<Sito, Sorgente>; ora(): number; attese?: number[]; cambiata?(copia?: number): void; /** un capitolo è arrivato intero nell'archivio */ archiviato?(serie: number, lingua: Lingua): void }): Coda {
  const { db, archivio } = o, attese = o.attese ?? [MINUTO, 5 * MINUTO, 30 * MINUTO]
  const avanti = new Map<number, { fatte: number; totale: number }>(), attivi = new Map<Sito, Promise<void>>(), fino = new Map<Sito, number>() // attesa chiesta da un sito
  let accesa = false, avvio: Promise<void> | null = null, ferma: StatoCoda['ferma'] = null, sveglia: NodeJS.Timeout | undefined

  const stato = (copia: number, s: string) => { db.prepare('UPDATE copia SET stato = ? WHERE id = ?').run(s, copia); o.cambiata?.(copia) }
  const inPausa = (sito: Sito) => db.prepare('SELECT valore FROM impostazione WHERE chiave = ?').get('pausa:' + sito)?.valore as string | undefined
  const sospesa = () => db.prepare("SELECT 1 FROM impostazione WHERE chiave = 'coda:sospesa'").get() !== undefined
  const rinvia = (copia: number, tra: number, errore: string, conta: number) => {
    db.prepare('UPDATE coda SET prossimo = ?, errore = ?, tentativi = tentativi + ? WHERE copia = ?').run(o.ora() + tra, errore, conta, copia); stato(copia, 'in coda')
  }

  function prossimo(sito: Sito): Lavoro | undefined {
    if ((fino.get(sito) ?? 0) > o.ora()) return undefined
    return db.prepare(`WITH ${LETTI} SELECT k.id copia, k.ref, k.indirizzo, k.gruppo, k.lingua, c.numero, c.titolo titoloCap, c.uscitoIl, c.serie, q.tentativi
      FROM coda q JOIN copia k ON k.id = q.copia JOIN capitolo c ON c.id = k.capitolo JOIN serie s ON s.id = c.serie LEFT JOIN letti ON letti.serie = c.serie
      WHERE k.sito = ? AND k.stato = 'in coda' AND q.prossimo <= ? ORDER BY ${PRECEDENZA}, q.aggiuntaIl, c.serie, c.ordine LIMIT 1`).get(sito, o.ora()) as Lavoro | undefined
  }

  function accoda(copia: number): boolean {
    if (!db.prepare("UPDATE copia SET stato = 'in coda' WHERE id = ? AND accesso = 'libero' AND stato IN ('disponibile', 'errore')").run(copia).changes) return false
    db.prepare('INSERT OR REPLACE INTO coda (copia, aggiuntaIl) VALUES (?, ?)').run(copia, o.ora()); return true
  }

  function giro() {
    clearTimeout(sveglia)
    if (!accesa || sospesa()) return
    for (const sito of o.sorgenti.keys()) if (!attivi.has(sito) && inPausa(sito) === undefined && prossimo(sito)) {
      const p = lavora(sito).catch((e) => { console.error(`Coda ${sito}:`, e); ferma ??= 'archivio' }).finally(() => { attivi.delete(sito); if (!ferma) giro(); else programma(MINUTO) })
      attivi.set(sito, p)
    }
    const n = db.prepare("SELECT min(q.prossimo) n FROM coda q JOIN copia k ON k.id = q.copia WHERE k.stato = 'in coda' AND q.prossimo > ?").get(o.ora())?.n as number | null
    const attese = [...fino.values(), ...(n ? [n] : [])].filter((x) => x > o.ora())
    if (attese.length) programma(Math.min(...attese) - o.ora())
  }
  function programma(ms: number) { clearTimeout(sveglia); if (accesa) sveglia = setTimeout(giro, Math.min(Math.max(ms, 0), 30 * MINUTO)) }

  async function lavora(sito: Sito) {
    for (let l, s; accesa && !sospesa() && (s = o.sorgenti.get(sito)) && inPausa(sito) === undefined && (l = prossimo(sito));) {
      ferma = !await archivio.pronto() ? 'archivio' : await archivio.spazioLibero() < SPAZIO_MINIMO ? 'spazio' : null
      if (ferma) return
      stato(l.copia, 'in corso')
      try { await scarica(sito, s, l) } catch (e) { esito(sito, l, e) } finally { avanti.delete(l.copia); o.cambiata?.(l.copia) }
    }
  }

  async function scarica(sito: Sito, s: Sorgente, l: Lavoro) {
    const continua = () => { if (!accesa || !inCorso(l.copia)) throw new Interrotta() }
    const remote = await s.pagine(l.ref); continua()
    if (!remote.length) throw new ErroreSorgente('formato', 'Il sito non elenca nessuna pagina')
    const k = await archivio.prepara(datiSerie(db, l.serie), l.numero, sito, l.lingua)
    let cartella: string, dati: DatiCapitolo
    try {
      db.prepare('UPDATE serie SET cartella = ? WHERE id = ?').run(k.cartellaSerie, l.serie)
      const pagine: PaginaSalvata[] = []
      for (const [i, p] of remote.entries()) {
        continua()
        const b = s.scaricaPagina ? await s.scaricaPagina(l.ref, i) : (await o.rete.chiedi(sito, p.url, { domini: s.domini, pausa: s.pausa })).corpo
        const m = misura(b)
        if (!m) throw new ErroreSorgente('formato', `La pagina ${i + 1} non è un'immagine valida`)
        if ((p.larghezza && p.larghezza !== m.larghezza) || (p.altezza && p.altezza !== m.altezza)) throw new ErroreSorgente('formato', `La pagina ${i + 1} è ${m.larghezza}×${m.altezza} invece di ${p.larghezza}×${p.altezza}`)
        pagine.push(await k.scrivi(i, b))
        avanti.set(l.copia, { fatte: i + 1, totale: remote.length }); o.cambiata?.(l.copia)
      }
      continua()
      dati = { numero: l.numero, sito, lingua: l.lingua, ref: l.ref, indirizzo: l.indirizzo, pagine, ...(l.gruppo && { gruppo: l.gruppo }), ...(l.titoloCap && { titolo: l.titoloCap }), ...(l.uscitoIl && { uscitoIl: l.uscitoIl }) }
      cartella = await k.concludi(dati)
    } catch (e) { await k.annulla(); throw e }
    if (inCorso(l.copia)) { registraPagine(db, l.copia, cartella, dati); o.archiviato?.(l.serie, l.lingua) }
    else await archivio.cestina(cartella) // tolta dai download o serie eliminata nel frattempo
  }
  const inCorso = (copia: number) => db.prepare('SELECT stato FROM copia WHERE id = ?').get(copia)?.stato === 'in corso'

  function esito(sito: Sito, l: Lavoro, e: unknown) {
    if (e instanceof Interrotta) { if (inCorso(l.copia)) stato(l.copia, 'in coda'); return }
    const m = e instanceof Error ? e.message : String(e), x = erroreSorgente(e), motivo = x?.motivo ?? 'formato'
    const attesa = attese[Math.min(l.tentativi, attese.length - 1)]!
    if (motivo === 'bloccata') { rinvia(l.copia, 0, m, 0); coda.pausa(sito, m) }
    else if (motivo === 'limite') { fino.set(sito, o.ora() + (x!.riprovaTra ?? MINUTO)); rinvia(l.copia, x!.rimanda ? GIORNO : 0, m, 0) }
    else if (motivo === 'rete') rinvia(l.copia, attesa, m, l.tentativi < attese.length ? 1 : 0)
    else if (l.tentativi + 1 < TENTATIVI) rinvia(l.copia, attesa, m, 1)
    else { rinvia(l.copia, 0, m, 1); stato(l.copia, 'errore') }
  }

  const coda: Coda = {
    aggiungi(copia) { if (accoda(copia)) { o.cambiata?.(copia); giro() } },
    aggiungiMolte(copie) {
      const n = transazione(db, () => copie.filter(accoda).length)
      if (n) { o.cambiata?.(); giro() }
      return n
    },
    togli(copia) {
      db.prepare("UPDATE copia SET stato = 'disponibile' WHERE id = ? AND stato IN ('in coda', 'in corso', 'errore')").run(copia)
      db.prepare('DELETE FROM coda WHERE copia = ?').run(copia); o.cambiata?.(copia)
    },
    riscegli(serie, scegli) {
      const attesa = db.prepare("SELECT k.id, k.capitolo, k.lingua FROM copia k JOIN capitolo c ON c.id = k.capitolo WHERE c.serie = ? AND k.stato = 'in coda'").all(serie) as { id: number; capitolo: number; lingua: Lingua }[]
      const n = transazione(db, () => attesa.filter((x) => {
        db.prepare("UPDATE copia SET stato = 'disponibile' WHERE id = ?").run(x.id)
        const a = scegli(x.capitolo, x.lingua) ?? x.id
        db.prepare("UPDATE copia SET stato = 'in coda' WHERE id = ?").run(a)
        if (a !== x.id) db.prepare('UPDATE coda SET copia = ?, tentativi = 0, errore = NULL, prossimo = 0 WHERE copia = ?').run(a, x.id)
        return a !== x.id
      }).length)
      if (n) { o.cambiata?.(); giro() }
      return n
    },
    avanzamento: () => avanti,
    riprova(copia) { coda.aggiungi(copia) },
    pausa(sito, motivo) { db.prepare('INSERT OR REPLACE INTO impostazione VALUES (?, ?)').run('pausa:' + sito, motivo); o.cambiata?.() },
    riprendi(sito) { db.prepare('DELETE FROM impostazione WHERE chiave = ?').run('pausa:' + sito); o.cambiata?.(); giro() },
    sospendi(si) { db.prepare(si ? "INSERT OR REPLACE INTO impostazione VALUES ('coda:sospesa', '1')" : "DELETE FROM impostazione WHERE chiave = 'coda:sospesa'").run(); o.cambiata?.(); giro() },
    avvia() {
      if (accesa) { giro(); return }
      avvio ??= (async () => {
        db.exec("UPDATE copia SET stato = 'in coda' WHERE stato = 'in corso'")
        if (await archivio.pronto()) await archivio.pulisci()
      })().catch((e) => console.error('Pulizia dell’archivio:', e)).then(() => { if (avvio) { avvio = null; accesa = true; giro() } })
    },
    async ferma() {
      const a = avvio
      avvio = null; accesa = false; clearTimeout(sveglia)
      await a; await Promise.all(attivi.values()); clearTimeout(sveglia)
    },
    fontiCambiate(manuale) {
      transazione(db, () => {
        for (const { sito } of db.prepare('SELECT DISTINCT sito FROM copia').all() as { sito: Sito }[]) {
          if (!o.sorgenti.has(sito)) db.prepare("UPDATE copia SET stato = 'disponibile' WHERE sito = ? AND stato IN ('in coda', 'errore')").run(sito)
          const [da, a] = manuale(sito) ? ['disponibile', 'da salvare a mano'] : ['da salvare a mano', 'disponibile']
          db.prepare('UPDATE copia SET stato = ? WHERE sito = ? AND stato = ?').run(a, sito, da)
        }
        db.exec("DELETE FROM coda WHERE copia IN (SELECT id FROM copia WHERE stato IN ('disponibile', 'da salvare a mano'))")
      })
      giro()
    },
    stato: () => ({ sospesa: sospesa(), ferma, pause: db.prepare("SELECT chiave, valore FROM impostazione WHERE chiave LIKE 'pausa:%'").all().map((r) => ({ sito: String(r.chiave).slice(6) as Sito, motivo: String(r.valore) })) }),
  }
  return coda
}

export function datiSerie(db: DatabaseSync, id: number): SerieArchivio {
  const s = db.prepare('SELECT titolo, titoliAlt, cartella FROM serie WHERE id = ?').get(id)
  if (!s) throw new Interrotta('Serie eliminata')
  const c = db.prepare('SELECT sito, ref FROM collegamento WHERE serie = ? ORDER BY ordine').all(id) as { sito: Sito; ref: string }[]
  const n = db.prepare('SELECT impronta FROM immagine_nascosta WHERE serie = ? ORDER BY impronta').all(id).map((x) => String(x.impronta))
  return { titolo: String(s.titolo), titoliAlt: JSON.parse(String(s.titoliAlt)), collegamenti: c.map((x) => ({ ...x })), ...(s.cartella ? { cartella: String(s.cartella) } : {}), ...(n.length && { nascoste: n }) }
}
