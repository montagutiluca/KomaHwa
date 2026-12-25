import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { backup, type DatabaseSync } from 'node:sqlite'
import { ErroreUtente } from '../comune/errore.ts'
import { numeroPulito } from '../comune/numero.ts'
import { erroreSorgente } from '../comune/errore.ts'
import type { SerieTrovata, Sito } from '../comune/tipi.ts'
import { conPausa, fallito, type creaAggiornamento, type ErroreSito } from './aggiornamento.ts'
import { conNome, nomiNoti } from './altri-nomi.ts'
import type { Coda } from './coda.ts'
import { transazione } from './db.ts'
import type { Fonti } from './fonti.ts'
import { chiaveTitolo, titoliDi, type Libreria, type ModoScarica, type StatoLettura } from './libreria.ts'

type Dati = { titolo: string; stato: StatoLettura; voto?: number; letto?: string; lettoIl?: number; note?: string; etichette: string[]; /** nome del sito secondo Kenmei */ sito?: string; indirizzo?: string }
export type RigaKenmei = Dati & { riga: number; /** cosa non si è capito: il resto della riga vale */ problemi: string[] }
export type RigaAnteprima = RigaKenmei & {
  fonte?: { sito: Sito; ref: string; nome: string; modo: 'auto' | 'mano' }
  /** `certa`: stesso indirizzo. Altrimenti ha solo lo stesso titolo. */
  gia?: { id: number; titolo: string; letto?: string; certa: boolean; /** già collegati */ siti: Sito[] }
}
/** `salta`: siti da non interrogare, perché la serie ce li ha già. */
export type DaCercare = { riga: number; titolo: string; salta: Sito[] }
/** `esatte`: stesso titolo, a parte maiuscole, accenti e punteggiatura; se non c'è, stesso titolo alternativo. */
export type TrovateRiga = { riga: number; sito: Sito; /** è uguale solo un titolo alternativo, o un altro nome della serie: può essere un'opera collegata, decide la persona */ alternativo?: true; esatte: SerieTrovata[]; simili: SerieTrovata[] }
/** Un titolo in corso: quali siti mancano, e se si stanno provando gli altri nomi. */
export type RigaAttiva = { riga: number; siti: Sito[]; altriNomi: boolean }
/** `fatte` e `totale` contano i titoli. */
export type StatoRicerca = { /** lavoro a cui appartiene */ lavoro: number | null; /** righe già confermate, e cosa hanno portato */ importate: number[]; somma: EsitoImportazione; inCorso: boolean; fatte: number; totale: number; /** stima, quando se ne è vista qualcuna */ minuti?: number; finite: number[]; attive: RigaAttiva[]; /** siti che i titoli non aspettano più: i loro risultati si aggiungono dopo */ lenti: Sito[]; errori: ErroreSito[]; trovate: TrovateRiga[] }
export type Voce = Dati & { /** serie nuova anche se ce n'è una con lo stesso titolo */ aParte?: boolean; /** indirizzi della serie su altri siti, scelti nell'anteprima */ altre?: string[] }
export type EsitoImportazione = { nuove: number; unite: number; avanzate: number; /** fonti collegate */ collegate: number; senzaSorgente: number }
/** Un file aperto: resta nel motore finché non si chiude, così la pagina si può chiudere. `scelte`: cosa ha cambiato la persona, per riga; lo interpreta la pagina. */
export type Lavoro = { id: number; nome: string; righe: RigaAnteprima[]; scarica: 'nuovi' | 'avvisa'; scelte: Record<number, object> }
type LavoroSalvato = Lavoro & { importate: number[]; somma: EsitoImportazione; trovate: TrovateRiga[]; finite: number[]; inCorso: boolean; /** la libreria di prima è già al sicuro */ copiata: boolean }
export type StatoImportazione = { inCorso: boolean; fatte: number; totale: number; errori: ErroreSito[]; lavoro?: { inCorso: boolean; fatte: number; totale: number; /** serie non ancora confermate */ restano: number } }
export interface Importazione {
  anteprima(testo: string): RigaAnteprima[]
  /** `righe`: quelle del lavoro aperto a cui corrispondono le voci. */
  importa(voci: Voce[], scarica: ModoScarica, righe?: number[]): Promise<EsitoImportazione>
  /** Apre un file al posto di quello di prima e comincia a cercare. */
  apri(nome: string, testo: string): Lavoro
  lavoro(): Lavoro | null
  annota(x: { scarica?: Lavoro['scarica']; scelte?: { riga: number; dati: object }[] }): void
  riprendi(): void
  fermaRicerca(): void
  chiudiLavoro(): void
  stato(): StatoImportazione
  /** Cerca ogni titolo su tutte le fonti, in sottofondo, anche con gli altri nomi della serie. Ferma la ricerca di prima. */
  cerca(righe: DaCercare[]): void
  /** I risultati dal numero `da` in poi. */
  ricerca(da: number): StatoRicerca
  /** Copertine e capitoli che mancano ancora, per esempio dopo un riavvio. */
  avvia(): void
  ferma(): Promise<void>
}

const STATI: Record<string, StatoLettura> = { reading: 'lettura', plan_to_read: 'daLeggere', on_hold: 'pausa', completed: 'completata', dropped: 'abbandonata' }
const NON_KENMEI = 'Questo file non è l’elenco esportato da Kenmei: scegli il file .csv scaricato da lì', TENTATIVI = 3, SIMILI = 4, LENTA = 8000, /** oltre, i titoli non aspettano più quel sito */ PAZIENZA = 4000, INSIEME = 6, ZERO: EsitoImportazione = { nuove: 0, unite: 0, avanzate: 0, collegate: 0, senzaSorgente: 0 }

/** Un campo tra virgolette può contenere virgole, virgolette raddoppiate e a capo. */
function leggiCsv(testo: string): string[][] {
  const righe: string[][] = []
  let riga: string[] = [], campo = '', dentro = false
  const chiudi = () => { riga.push(campo); campo = ''; if (riga.length > 1 || riga[0]) righe.push(riga); riga = [] }
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i]!
    if (dentro) { if (c !== '"') campo += c; else if (testo[i + 1] === '"') { campo += c; i++ } else dentro = false }
    else if (c === '"' && !campo) dentro = true
    else if (c === ',') { riga.push(campo); campo = '' }
    else if (c === '\n') chiudi()
    else if (c !== '\r') campo += c
  }
  if (dentro) throw new ErroreUtente(NON_KENMEI)
  chiudi()
  return righe
}

export function leggiKenmei(testo: string): RigaKenmei[] {
  const [testa = [], ...righe] = leggiCsv(testo.replace(/^\ufeff/, '')), posto = (n: string) => testa.indexOf(n)
  if (!righe.length || ['title', 'status', 'last_chapter_read'].some((n) => posto(n) < 0)) throw new ErroreUtente(NON_KENMEI)
  return righe.map((r, i) => {
    const di = (n: string) => (r[posto(n)] ?? '').trim(), problemi: string[] = [], x: RigaKenmei = { riga: i + 1, titolo: di('title').replace(/\s+/g, ' ').slice(0, 500), stato: STATI[di('status')] ?? 'daLeggere', etichette: [...new Set(di('tags').split(',').map((t) => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 30), problemi }
    if (!x.titolo) problemi.push('Manca il titolo')
    if (!STATI[di('status')]) problemi.push(`Stato "${di('status')}" non riconosciuto`)
    const v = Math.round(Number(di('score')) * 2) / 2
    if (di('score')) if (v >= 1 && v <= 10) x.voto = v; else problemi.push(`Voto "${di('score')}" non valido`)
    if (di('last_chapter_read')) if (/^\d+(\.\d+)?$/.test(di('last_chapter_read'))) x.letto = numeroPulito(di('last_chapter_read')); else problemi.push(`Capitolo "${di('last_chapter_read')}" non riconosciuto`)
    if (di('last_read_at')) { const t = Date.parse(di('last_read_at').replace(/^(\S+) (\S+) UTC$/, '$1T$2Z')); if (t > 0) x.lettoIl = t; else problemi.push('Data di lettura non riconosciuta') }
    if (di('notes')) x.note = di('notes').slice(0, 4000)
    if (di('tracked_site')) x.sito = di('tracked_site').slice(0, 100)
    if (di('series_url')) if (/^https?:\/\/\S+$/.test(di('series_url')) && di('series_url').length <= 500) x.indirizzo = di('series_url'); else problemi.push('Indirizzo della serie non valido')
    return x
  })
}

export function creaImportazione({ db, libreria, fonti, coda, aggiorna, ora, copie, file, cambiata }: { db: DatabaseSync; libreria: Libreria; fonti: Fonti; coda: Coda; aggiorna: ReturnType<typeof creaAggiornamento>; ora(): number; /** cartella delle copie del database */ copie: string; /** dove resta il lavoro aperto */ file: string; /** `serie`: sono cambiate le serie */ cambiata(): void }): Importazione {
  const fila = new Set<number>(), errori = new Map<Sito, string>()
  let corso: Promise<void> | null = null, chiusa = false, fatte = 0, totale = 0

  function fonteDi(indirizzo: string | undefined): RigaAnteprima['fonte'] {
    if (indirizzo) for (const { id, nome, modo } of fonti.elenco()) { const ref = (fonti.sorgenti.get(id) ?? fonti.cattura(id))?.riconosci?.(indirizzo); if (ref) return { sito: id, ref, nome, modo } }
    return undefined
  }
  const collegata = (f: { sito: Sito; ref: string }) => db.prepare('SELECT serie FROM collegamento WHERE sito = ? AND ref = ?').get(f.sito, f.ref)?.serie as number | undefined
  const trovata = (v: Dati, f: NonNullable<RigaAnteprima['fonte']>) => ({ sito: f.sito, ref: f.ref, titolo: v.titolo, titoliAlt: [], indirizzo: v.indirizzo! })
  const simile = (v: Dati, f: RigaAnteprima['fonte'], titoli = titoliDi(db)) => f ? libreria.simile(trovata(v, f), titoli)?.id : titoli.get(chiaveTitolo(v.titolo))?.id

  /** Titolo e copertina vengono dalla pagina della serie; i capitoli da tutte le sorgenti. */
  async function completa(serie: number) {
    if (db.prepare('SELECT 1 FROM serie WHERE id = ? AND copertina IS NULL').get(serie)) for (const l of db.prepare('SELECT sito, ref FROM collegamento WHERE serie = ? ORDER BY ordine').all(serie) as { sito: Sito; ref: string }[]) {
      const s = fonti.sorgenti.get(l.sito)
      if (!s || coda.stato().pause.some((p) => p.sito === l.sito)) continue
      const x = await conPausa(coda, l.sito, () => s.serie(l.ref))
      if (chiusa) return
      if (fallito(x)) errori.set(x.sito, x.messaggio); else { libreria.completa(serie, x); if (x.copertina) break }
    }
    for (const e of (await aggiorna(serie)).errori) errori.set(e.sito, e.messaggio)
  }
  const primoSito = (serie: number) => db.prepare('SELECT sito FROM collegamento WHERE serie = ? ORDER BY ordine').all(serie).map((l) => String(l.sito)).find((x) => fonti.sorgenti.has(x))
  type Base = { trovate: TrovateRiga[]; finite: number[] }
  type Giro = Base & { via: number; /** titoli già finiti in un giro di prima */ prima: number; righe: number; attive: Map<number, { siti: Set<Sito>; altriNomi: boolean }>; errori: Map<Sito, string>; lenti: Sito[]; inCorso: boolean }
  const nuovoGiro = (righe: number, { trovate, finite }: Base = { trovate: [], finite: [] }): Giro => ({ trovate, finite, via: ora(), prima: finite.length, righe, attive: new Map(), errori: new Map(), lenti: [], inCorso: righe > 0 })

  let salvataggio: NodeJS.Timeout | undefined
  function scrivi() { clearTimeout(salvataggio); salvataggio = undefined; if (aperto) try { writeFileSync(file + '.tmp', JSON.stringify(aperto)); renameSync(file + '.tmp', file) } catch (e) { console.error('Importazione non salvata:', e) } }
  /** Durante la ricerca basta salvare ogni tanto. */
  const salva = () => { if (aperto && !chiusa) salvataggio ??= setTimeout(scrivi, 2000) }
  function leggiLavoro(): LavoroSalvato | null { try { return JSON.parse(readFileSync(file, 'utf8')) } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Importazione aperta non leggibile:', e); return null } }
  let aperto = leggiLavoro(), giro: Giro = nuovoGiro(0, aperto ?? undefined), ricerche: Promise<unknown> = Promise.resolve()
  const mancano = (l: LavoroSalvato): DaCercare[] => l.righe.filter((r) => r.titolo && !l.finite.includes(r.riga) && !l.importate.includes(r.riga)).map((r) => ({ riga: r.riga, titolo: r.titolo, salta: [...new Set([...(r.fonte ? [r.fonte.sito] : []), ...(r.gia?.siti ?? [])])] }))
  function riprendi() { if (!aperto || chiusa) return; const m = mancano(aperto); aperto.inCorso = m.length > 0; cerca(m, aperto); scrivi() }
  function fermaRicerca() { giro = nuovoGiro(0, aperto ?? undefined); if (aperto) { aperto.inCorso = false; scrivi() } }

  function cerca(righe: DaCercare[], base?: Base): void {
    if (chiusa) return
    const g = giro = nuovoGiro(righe.length, base), viva = () => !chiusa && giro === g, segna = (t: TrovateRiga) => { const breve = (x: SerieTrovata) => ({ ...x, titoliAlt: x.titoliAlt.slice(0, 5) }); g.trovate.push({ ...t, esatte: t.esatte.map(breve), simili: t.simili.map(breve) }); salva() }
    const pause = new Set(coda.stato().pause.map((p) => p.sito))
    // Una domanda alla volta per sito. A un sito in difficoltà non si insiste.
    const siti = [...fonti.sorgenti].filter(([k]) => !pause.has(k)).map(([sito, s]) => {
      let male = 0, lente = 0, fatte = 0, fermo = false, occupato = false; const viste = new Map<string, SerieTrovata[]>(), lento = Promise.withResolvers<null>()
      const chiedi = async (nome: string): Promise<SerieTrovata[] | null> => {
        const k = chiaveTitolo(nome), gia = viste.get(k); if (gia) return gia
        if (fermo || !viva()) return null
        const via = ora(), t = fatte > 0 && !g.lenti.includes(sito) ? setTimeout(() => { if (!corso && viva()) { g.lenti.push(sito); lento.resolve(null) } }, PAZIENZA) : undefined
        const x = await conPausa(coda, sito, () => s.cerca(nome)).finally(() => clearTimeout(t))
        if (fallito(x)) { g.errori.set(sito, x.messaggio); if (++male === TENTATIVI || coda.stato().pause.some((p) => p.sito === sito)) fermo = true; return null }
        male = 0; const buone = x.filter((t) => s.riconosci(t.indirizzo) === t.ref); viste.set(k, buone)
        // La prima può leggere l'elenco intero; mentre si importa il sito sta già rispondendo ad altro.
        if (++fatte > 1 && !corso && ora() - via > LENTA && ++lente === TENTATIVI) { g.errori.set(sito, 'Risponde troppo lentamente: ricerca interrotta. Puoi cercare le singole serie.'); fermo = true }
        return buone
      }
      // Prima il titolo più in alto nell'elenco: così se ne completa uno alla volta.
      const attese: { nome: string; posto: number; ok(x: SerieTrovata[] | null): void; no(e: unknown): void }[] = []
      async function avanti() {
        if (occupato) return
        occupato = true
        for (;;) { const p = attese.sort((a, b) => a.posto - b.posto).shift(); if (!p) break; await chiedi(p.nome).then(p.ok, p.no) }
        occupato = false
      }
      return { sito, lento: lento.promise, chiedi: (nome: string, posto: number) => new Promise<SerieTrovata[] | null>((ok, no) => { attese.push({ nome, posto, ok, no }); void avanti() }) }
    })
    async function titolo(r: DaCercare, posto: number) {
      const miei = siti.filter((l) => !r.salta.includes(l.sito)), stato = { siti: new Set(miei.map((l) => l.sito)), altriNomi: false }, k = chiaveTitolo(r.titolo); g.attive.set(r.riga, stato)
      const primi = await Promise.all(miei.map((l) => { const p = primo(l); code.push(p); return Promise.race([p, l.lento.then(() => ({ l, x: null, esatte: [] }))]) }))
      async function primo(l: (typeof siti)[number]) {
        const x = await l.chiedi(r.titolo, posto); stato.siti.delete(l.sito); if (!x || !viva()) return { l, x: null, esatte: [] }
        const uguali = k ? conNome(x, [r.titolo]) : [], stesso = uguali.filter((t) => chiaveTitolo(t.titolo) === k), esatte = stesso.length ? stesso : uguali, simili = x.filter((t) => !esatte.includes(t)).slice(0, SIMILI)
        if (esatte.length || simili.length) segna({ riga: r.riga, sito: l.sito, ...(esatte.length && !stesso.length && { alternativo: true as const }), esatte, simili })
        return { l, x, esatte }
      }
      const nomi = nomiNoti(r.titolo, primi.flatMap((p) => p.x ?? [])), restano = nomi.length ? primi.filter((p) => p.x && !p.esatte.length) : []
      stato.altriNomi = restano.length > 0; for (const p of restano) stato.siti.add(p.l.sito)
      await Promise.all(restano.map(({ l, x }) => { const p = secondo(l, x!); code.push(p); return Promise.race([p, l.lento]) }))
      async function secondo(l: (typeof siti)[number], x: SerieTrovata[]) {
        let esatte = conNome(x, nomi)
        for (const n of nomi) { if (esatte.length || !viva() || g.lenti.includes(l.sito)) break; const y = await l.chiedi(n, posto); if (!y) break; esatte = conNome(y, nomi) }
        stato.siti.delete(l.sito); if (esatte.length && viva()) segna({ riga: r.riga, sito: l.sito, alternativo: true, esatte, simili: [] })
      }
      g.attive.delete(r.riga); if (viva()) { g.finite.push(r.riga); salva() }
    }
    // Pochi titoli insieme e nell'ordine del file: così si completano uno dopo l'altro e si confermano man mano.
    const resto = righe.entries(), code: Promise<unknown>[] = []
    ricerche = Promise.all(Array.from({ length: INSIEME }, async () => { for (const [i, r] of resto) { if (!viva()) return; await titolo(r, i) } })).then(() => Promise.all(code)).then((x) => x, (e) => console.error('Ricerca:', erroreSorgente(e)?.message ?? e)).finally(() => { g.inCorso = false; if (viva() && aperto) { aperto.inCorso = false; scrivi() } })
  }
  function ricerca(da: number): StatoRicerca {
    const g = giro, fatte = g.finite.length, viste = fatte - g.prima, minuti = Math.ceil((ora() - g.via) / viste * (g.righe - viste) / 60_000)
    return { lavoro: aperto?.id ?? null, importate: aperto?.importate ?? [], somma: aperto?.somma ?? ZERO, inCorso: g.inCorso, fatte, totale: g.prima + g.righe, ...(g.inCorso && viste >= 5 && { minuti }), finite: g.finite, attive: [...g.attive].map(([riga, a]) => ({ riga, siti: [...a.siti], altriNomi: a.altriNomi })), lenti: g.lenti.filter((k) => !g.errori.has(k)), errori: [...g.errori].map(([sito, messaggio]) => ({ sito, messaggio })), trovate: g.trovate.slice(da) }
  }
  const lavoro = (): Lavoro | null => aperto && { id: aperto.id, nome: aperto.nome, righe: aperto.righe, scarica: aperto.scarica, scelte: aperto.scelte }
  function anteprima(testo: string): RigaAnteprima[] {
    const righe = leggiKenmei(testo), titoli = titoliDi(db), gia = new Map(libreria.elenco({ ordine: 'titolo' }).map((s) => [s.id, s]))
    return righe.map((r) => {
      const fonte = fonteDi(r.indirizzo), mia = fonte && collegata(fonte), s = gia.get(mia ?? simile(r, fonte, titoli) ?? 0)
      return { ...r, ...(fonte && { fonte }), ...(s && { gia: { id: s.id, titolo: s.titolo, ...(s.letto !== undefined && { letto: s.letto }), certa: mia !== undefined, siti: s.siti } }) }
    })
  }
  function lavora(serie: number[]) {
    for (const s of serie) if (!fila.has(s)) { fila.add(s); totale++ }
    if (!fila.size || chiusa) return
    // Una fila per sito: uno lento non fa aspettare gli altri. Chi arriva durante il giro si prende subito dopo.
    corso ??= Promise.all([...Map.groupBy(fila, primoSito).values()].map(async (serie) => {
      for (const s of serie) {
        fila.delete(s); if (chiusa) return
        try { await completa(s) } catch (e) { if (!chiusa) console.error(`Importazione della serie ${s}:`, e) }
        fatte++; if (!chiusa) cambiata()
      }
    })).then(() => { corso = null; if (chiusa) return; cambiata(); if (fila.size) lavora([]) })
  }

  return {
    anteprima, lavoro, riprendi, fermaRicerca,
    apri(nome, testo) {
      const righe = anteprima(testo) // un file sbagliato non chiude quello di prima
      aperto = { id: Math.max(ora(), (aperto?.id ?? 0) + 1), nome, righe, scarica: 'nuovi', scelte: {}, importate: [], somma: ZERO, trovate: [], finite: [], inCorso: true, copiata: false }; riprendi(); return lavoro()!
    },
    annota({ scarica, scelte = [] }) { if (!aperto) return; if (scarica) aperto.scarica = scarica; for (const x of scelte) aperto.scelte[x.riga] = x.dati; scrivi() },
    chiudiLavoro() { clearTimeout(salvataggio); salvataggio = undefined; aperto = null; giro = nuovoGiro(0); rmSync(file, { force: true }) },
    async importa(voci, scarica, righe = []) {
      const mio = aperto, gia = mio?.copiata; if (mio) mio.copiata = true // confermando man mano basta la copia fatta all'inizio
      if (!gia && db.prepare('SELECT 1 FROM serie LIMIT 1').get()) { await mkdir(copie, { recursive: true }); await backup(db, join(copie, `prima-dell-importazione-${new Date(ora()).toISOString().replace(/[:.]/g, '-')}.db`)) }
      let fontiNuove = 0; const toccate = new Set<number>(), nuove = new Set<number>(), collegate = new Set<number>(), unite = new Set<number>(), avanzate = new Set<number>()
      transazione(db, () => {
        for (const v of voci) {
          const f = fonteDi(v.indirizzo), altre = (v.altre ?? []).map((u) => { const x = fonteDi(u); if (!x) throw new ErroreUtente(`Indirizzo non riconosciuto: ${u}`); return { ...x, indirizzo: u } }), mia = (f && collegata(f)) ?? (v.aParte ? undefined : simile(v, f))
          const da = f || altre.length || !v.indirizzo && !v.sito ? '' : `Da Kenmei: ${[v.sito, v.indirizzo].filter(Boolean).join(', ')}`
          const id = mia ?? Number(db.prepare('INSERT INTO serie (titolo, stato, note, scarica, aggiuntaIl) VALUES (?, ?, ?, ?, ?)').run(v.titolo, v.stato, [v.note, da].filter(Boolean).join('\n') || null, scarica, ora()).lastInsertRowid)
          if (f && collegata(f) === undefined) { libreria.collega(id, trovata(v, f)); collegate.add(id); fontiNuove++ }
          for (const x of altre) if (collegata(x) === undefined && !db.prepare('SELECT 1 FROM collegamento WHERE serie = ? AND sito = ?').get(id, x.sito)) { libreria.collega(id, { ...trovata(v, x), indirizzo: x.indirizzo }); collegate.add(id); fontiNuove++ }
          // In una serie che c'era già, quello che ha scritto la persona non si tocca.
          const s = db.prepare('SELECT voto, note, etichette FROM serie WHERE id = ?').get(id)!
          db.prepare('UPDATE serie SET voto = ?, note = ?, etichette = ? WHERE id = ?').run(s.voto ?? v.voto ?? null, s.note ?? v.note ?? null, JSON.stringify([...new Set([...JSON.parse(String(s.etichette)) as string[], ...v.etichette])]), id)
          const avanti = v.letto !== undefined && libreria.lettoFino(id, v.letto, v.lettoIl ?? ora())
          if (mia === undefined) nuove.add(id); else if (!nuove.has(id)) { unite.add(id); if (avanti) avanzate.add(id) }
          toccate.add(id)
        }
      })
      if (!corso) { fatte = totale = 0; errori.clear() }
      lavora([...toccate].filter((id) => collegate.has(id) || db.prepare('SELECT 1 FROM serie WHERE id = ? AND copertina IS NULL').get(id)).filter(primoSito)); cambiata()
      const esito: EsitoImportazione = { nuove: nuove.size, unite: unite.size, avanzate: avanzate.size, collegate: fontiNuove, senzaSorgente: [...toccate].filter((id) => !db.prepare('SELECT 1 FROM collegamento WHERE serie = ?').get(id)).length }
      if (mio && righe.length) { mio.importate = [...new Set([...mio.importate, ...righe])]; const s = mio.somma; mio.somma = { nuove: s.nuove + esito.nuove, unite: s.unite + esito.unite, avanzate: s.avanzate + esito.avanzate, collegate: s.collegate + esito.collegate, senzaSorgente: s.senzaSorgente + esito.senzaSorgente }; if (mio === aperto) scrivi() }
      return esito
    },
    stato: () => ({ inCorso: corso !== null, fatte, totale, errori: [...errori].map(([sito, messaggio]) => ({ sito, messaggio })), ...(aperto && { lavoro: { inCorso: giro.inCorso, fatte: giro.finite.length, totale: aperto.righe.filter((r) => r.titolo).length, restano: aperto.righe.filter((r) => r.titolo && !aperto!.importate.includes(r.riga)).length } }) }),
    cerca: (righe) => cerca(righe),
    ricerca,
    avvia: () => { if (aperto?.inCorso) riprendi(); lavora(db.prepare('SELECT id FROM serie WHERE copertina IS NULL').all().map((x) => Number(x.id)).filter(primoSito)) },
    async ferma() { if (salvataggio) scrivi(); chiusa = true; await Promise.all([corso?.catch(() => {}), ricerche]) },
  }
}
