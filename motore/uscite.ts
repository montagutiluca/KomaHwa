import type { DatabaseSync } from 'node:sqlite'
import type { Sito } from '../comune/tipi.ts'
import type { Sorgente } from '../fonti/tipi.ts'
import { conPausa, fallito, type creaAggiornamento, type ErroreSito } from './aggiornamento.ts'
import type { Coda } from './coda.ts'
import { prossimoOrario, ultimoOrario } from './orario.ts'
import { FERMA } from './statistiche.ts'

export type Novita = { capitolo: number; serie: number; titolo: string; copertina: string | null; numero: string; nome: string | null; trovatoIl: number; letto: boolean; /** la copia più avanti fra quelle nelle lingue scelte */ stato: string; sito: Sito; indirizzo: string | null }
export type StatoUscite = { ultimo: number | null; prossimo: number; inCorso: boolean; fatte: number; totale: number; errori: ErroreSito[]; daVedere: number }
export interface Uscite {
  /** `tutte`: anche le serie che si guardano una volta al giorno. */
  controlla(tutte?: boolean): Promise<{ nuovi: number; errori: ErroreSito[] }>
  avvia(): void
  ferma(): Promise<void>
  stato(): StatoUscite
  novita(): Novita[]
  viste(): void
}
type Fatto = { il: number; errori: ErroreSito[]; /** falliti di fila, senza nessuna risposta */ vuoti: number }
const MINUTO = 60_000, GIORNO = 24 * 60 * MINUTO, INSIEME = 4, RIPROVE = 3
/** Fra due letture di una serie lenta passa quasi un giorno: quasi, perché cada sempre in un controllo. */
const LENTA = GIORNO - 60 * MINUTO

export function creaUscite({ db, ora, sorgenti, coda, aggiorna, cambiata, trovate }: { db: DatabaseSync; ora(): number; sorgenti: Map<Sito, Sorgente>; coda: Coda; aggiorna: ReturnType<typeof creaAggiornamento>; /** `serie`: sono arrivati capitoli */ cambiata(serie?: boolean): void; /** i capitoli appena trovati, alla fine del controllo */ trovate?(n: Novita[]): void }): Uscite {
  let corso: Promise<{ nuovi: number; errori: ErroreSito[] }> | null = null, sveglia: NodeJS.Timeout | undefined, accesa = false, chiusa = false, avanti = { fatte: 0, totale: 0 }
  const leggi = <T>(k: string): T | null => { const v = db.prepare('SELECT valore FROM impostazione WHERE chiave = ?').get('uscite:' + k)?.valore; return v === undefined ? null : JSON.parse(String(v)) as T }
  const scrivi = (k: string, v: unknown) => db.prepare('INSERT OR REPLACE INTO impostazione VALUES (?, ?)').run('uscite:' + k, JSON.stringify(v))

  const novita = () => db.prepare(`SELECT c.id capitolo, c.serie, s.titolo, s.copertina, c.numero, c.titolo nome, c.trovatoIl, c.lettoIl IS NOT NULL letto, k.stato, k.sito, k.indirizzo
    FROM capitolo c JOIN serie s ON s.id = c.serie JOIN copia k ON k.id = (SELECT id FROM copia WHERE capitolo = c.id AND accesso = 'libero' AND instr(s.lingue, lingua)
      ORDER BY CASE stato WHEN 'archiviata' THEN 0 WHEN 'in corso' THEN 1 WHEN 'in coda' THEN 2 WHEN 'errore' THEN 3 WHEN 'disponibile' THEN 4 ELSE 5 END, id LIMIT 1)
    WHERE c.trovatoIl > ? AND c.scartatoIl IS NULL ORDER BY c.trovatoIl DESC, s.titolo, c.ordine DESC LIMIT 300`).all(ora() - 30 * GIORNO).map((r) => ({ ...r, letto: r.letto === 1 }) as Novita)

  /** Le serie da guardare una volta al giorno: non iniziate, in pausa o senza uscite da tre settimane. Senza una data non si sa: si guardano sempre. */
  const lente = () => new Set(db.prepare(`SELECT s.id FROM serie s LEFT JOIN capitolo c ON c.serie = s.id AND c.scartatoIl IS NULL WHERE s.stato IN ('lettura', 'daLeggere', 'pausa')
    GROUP BY s.id HAVING s.stato <> 'lettura' OR (max(c.uscitoIl) < ?1 AND coalesce(max(c.trovatoIl), 0) < ?1)`).all(ora() - FERMA).map((s) => Number(s.id)))

  async function esegui(tutte: boolean) {
    const il = ora(), piano = tutte ? new Set<number>() : lente(), serie = db.prepare("SELECT id FROM serie WHERE stato IN ('lettura', 'daLeggere', 'pausa') ORDER BY id").all().map((s) => Number(s.id)), errori = new Map<Sito, string>()
    let nuovi = 0, lette = 0; avanti = { fatte: 0, totale: serie.length }
    // Dove il sito pubblica le ultime uscite basta quella pagina per sapere quali serie aprire.
    const seguiti = new Set(db.prepare("SELECT DISTINCT l.sito FROM collegamento l JOIN serie s ON s.id = l.serie WHERE s.stato IN ('lettura', 'daLeggere', 'pausa')").all().map((x) => String(x.sito))), pause = new Set(coda.stato().pause.map((p) => p.sito)), elenchi = new Map<Sito, { dal: number; serie: Map<string, number> }>()
    await Promise.all([...sorgenti].map(async ([sito, s]) => { if (!s.uscite || !seguiti.has(sito) || pause.has(sito)) return; const x = await conPausa(coda, sito, () => s.uscite!()); if (fallito(x)) errori.set(sito, x.messaggio); else { elenchi.set(sito, x); lette++ } }))
    const ferma = (l: { sito: Sito; ref: string; aggiornatoIl: number | null }) => { // niente di nuovo dall'ultima lettura
      const e = elenchi.get(l.sito); return !!e && l.aggiornatoIl !== null && il - l.aggiornatoIl < GIORNO && e.dal <= l.aggiornatoIl && (e.serie.get(l.ref) ?? 0) <= l.aggiornatoIl
    }
    const rimanda = (l: Parameters<typeof ferma>[0]) => l.aggiornatoIl !== null && il - l.aggiornatoIl < LENTA && (elenchi.get(l.sito)?.serie.get(l.ref) ?? 0) <= l.aggiornatoIl
    const fila = serie.values()
    await Promise.all(Array.from({ length: INSIEME }, async () => {
      for (const id of fila) {
        if (chiusa) return
        let trovati = false
        try { const r = await aggiorna(id, piano.has(id) ? (l) => ferma(l) || rimanda(l) : ferma); nuovi += r.nuovi.length; trovati = r.nuovi.length > 0; lette += r.lette; for (const e of r.errori) errori.set(e.sito, e.messaggio) } catch (e) { console.error(`Controllo della serie ${id}:`, e) }
        avanti.fatte++; cambiata(trovati)
      }
    }))
    const lista = [...errori].map(([sito, messaggio]) => ({ sito, messaggio }))
    if (!chiusa) scrivi('ultimo', { il, errori: lista, vuoti: lista.length && !lette ? (leggi<Fatto>('ultimo')?.vuoti ?? 0) + 1 : 0 } satisfies Fatto)
    if (nuovi && !chiusa) trovate?.(novita().filter((n) => n.trovatoIl >= il))
    return { nuovi, errori: lista }
  }
  const controlla = (tutte = true) => corso ??= esegui(tutte).finally(() => { corso = null; if (!chiusa) cambiata() })

  // Si guarda l'orologio ogni minuto: così regge la sospensione del PC e il cambio dell'ora.
  function guarda() {
    if (!accesa) return
    const u = leggi<Fatto>('ultimo'), adesso = ora(), rete = !!u && u.vuoti > 0 && u.vuoti <= RIPROVE && adesso - u.il >= 10 * MINUTO
    if (!corso && (!u || u.il < +ultimoOrario(new Date(adesso)) || u.il > adesso || rete)) void controlla(false).catch((e) => console.error('Controllo delle uscite:', e))
    sveglia = setTimeout(guarda, Math.min(MINUTO, Math.max(1, +prossimoOrario(new Date(adesso)) - adesso)))
  }

  return {
    controlla,
    avvia() { if (!accesa) { accesa = true; guarda() } },
    async ferma() { accesa = false; chiusa = true; clearTimeout(sveglia); await corso?.catch(() => {}) },
    stato() {
      const u = leggi<Fatto>('ultimo')
      return { ultimo: u?.il ?? null, prossimo: +prossimoOrario(new Date(ora())), inCorso: corso !== null, ...avanti, errori: u?.errori ?? [], daVedere: Number(db.prepare('SELECT count(*) n FROM capitolo WHERE trovatoIl > ? AND lettoIl IS NULL AND scartatoIl IS NULL').get(leggi<number>('viste') ?? 0)!.n) }
    },
    novita,
    viste() { scrivi('viste', ora()) },
  }
}
