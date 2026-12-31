import type { KeyObject } from 'node:crypto'
import { join } from 'node:path'
import { setTimeout as attendi } from 'node:timers/promises'
import type { FastifyInstance } from 'fastify'
import { DEPRECATI } from '../fonti/deprecati.ts'
import base from '../fonti/indice.ts'
import pacco from '../package.json' with { type: 'json' }
import type { Lingua } from '../comune/tipi.ts'
import { creaAccesso } from './accesso.ts'
import { creaAggiornamento, creaInformazioni } from './aggiornamento.ts'
import type { Ambiente } from './ambiente.ts'
import { creaApp, type Api } from './api.ts'
import { creaCampioni } from './campioni.ts'
import { creaArchivio } from './archivio.ts'
import { CHIAVE_FONTI } from './chiave-fonti.ts'
import { creaCoda } from './coda.ts'
import { creaConsegna } from './consegna.ts'
import { applicaRipristino, creaCopie, DA_ALLINEARE } from './copie.ts'
import { creaDoppie } from './copie-doppie.ts'
import { creaScarti } from './scarti.ts'
import { creaCompressione } from './comprimi.ts'
import { creaCopertine } from './copertine.ts'
import { apriDb } from './db.ts'
import { creaFonti, type Pacchetto } from './fonti.ts'
import { creaImportazione, type Importazione } from './importa.ts'
import { creaLettura } from './lettura.ts'
import { creaLibreria } from './libreria.ts'
import { creaQualita } from './qualita.ts'
import { creaUscite, type Novita } from './uscite.ts'
import { creaTagli } from './tagli.ts'
import { creaRete, type Rete } from './rete.ts'

const GIORNO = 86_400_000
const RITAGLI = 'ritagli:riconosciuti'
export type Opzioni = { ambiente: Ambiente; rete?: Rete; ora?: () => number; /** vedi `Parti` */ gettone?: string; /** a fine controllo, se sono usciti capitoli */ uscite?: (n: Novita[]) => void; base?: Pacchetto; chiave?: KeyObject | null; /** chiude e ricrea il motore, dopo il ripristino di una copia */ riavvia?: () => void; /** riceve il codice per creare la prima password */ codice?: (c: string) => void; web?: string; cestinoDiSistema?: (percorso: string) => Promise<void> }

export async function creaMotore(o: Opzioni): Promise<{ app: FastifyInstance; importazione: Importazione; chiudi(): Promise<void> }> {
  const { dati, archivio: cartella } = o.ambiente, ora = o.ora ?? Date.now, tempo = { ora, attendi: async (ms: number) => { await attendi(ms) } }
  applicaRipristino(dati)
  const db = apriDb(join(dati, 'komahwa.db')), archivio = creaArchivio(cartella, o.cestinoDiSistema), rete = o.rete ?? creaRete({ ...tempo, fetch, versione: pacco.version })

  // Il segno nell'archivio si crea solo quando la cartella viene scelta. Dopo, se manca, la cartella non è raggiungibile.
  if (db.prepare("SELECT valore FROM impostazione WHERE chiave = 'archivio'").get()?.valore !== cartella) {
    await archivio.inizializza()
    if (!db.prepare('SELECT 1 FROM serie LIMIT 1').get()) { const r = await archivio.ricostruisci(db); if (r.serie) console.log(`Libreria ricostruita dall'archivio: ${r.serie} serie, ${r.capitoli} capitoli, ${r.scartati.length} cartelle scartate`) }
    db.prepare("INSERT OR REPLACE INTO impostazione VALUES ('archivio', ?)").run(cartella)
  }

  let api: Api | undefined, chiuso = false, /** più pagine al secondo, un solo avviso */ cenno: NodeJS.Timeout | undefined
  const fonti = creaFonti({ cartella: join(dati, 'fonti'), base: o.base ?? base, chiave: o.chiave === undefined ? CHIAVE_FONTI : o.chiave, contesto: { rete, ...tempo }, cambiate: () => {
    coda.fontiCambiate(fonti.manuale)
    for (const { sito } of coda.stato().pause) if (!fonti.sorgenti.has(sito)) coda.riprendi(sito) // tolta o solo a mano: non c'è più nulla da mettere in pausa
  } })
  const { sorgenti, scaricabili } = fonti
  /** Un capitolo in più nell'archivio può cambiare la stima. Se non riesce, il capitolo è comunque salvo. */
  function valuta(serie: number, lingua: Lingua, copia?: number) {
    if (copia !== undefined) compressione.arrivata(copia)
    const cambiata = () => { coda.riscegli(serie, libreria.scelta(serie)); api?.avvisa('serie') }, male = (e: unknown) => { if (!chiuso) console.error('Stima della qualità:', e) }
    try { if (qualita.valuta(serie, lingua)) cambiata() } catch (e) { male(e) }
    qualita.accosta(serie, lingua).then((x) => { if (x && !chiuso) cambiata() }).catch(male)
  }
  const coda = creaCoda({ db, archivio, rete, sorgenti: scaricabili, ora, cambiata: () => api?.avvisa('coda'), archiviato: valuta, pari: (...x) => qualita.pari(...x), prova: (...x) => qualita.prova(...x).then(() => api?.avvisa('serie')) })
  const libreria = creaLibreria({ db, ora, manuale: fonti.manuale, presente: (s) => sorgenti.has(s) || fonti.manuale(s), accoda: (c) => coda.aggiungi(c) })
  const qualita = creaQualita({ db, rete, sorgenti: scaricabili, ora, inPausa: (s) => coda.stato().pause.some((x) => x.sito === s), bloccata: (s, m) => coda.pausa(s, m) })
  const campioni = creaCampioni({ qualita, rete, sorgenti: scaricabili, cartella: join(dati, 'temporanei'), bloccata: (s, m) => coda.pausa(s, m) })
  await campioni.svuota(); await fonti.carica()
  for (const s of DEPRECATI) if (!sorgenti.has(s)) try { const n = libreria.togliSito(s); if (n) console.log(`${s} non è più una fonte: tolta da ${n} serie`) } catch (e) { console.error(`Sorgente deprecata ${s}:`, e) } // riprova al prossimo avvio
  if (db.prepare('SELECT 1 FROM impostazione WHERE chiave = ?').get(DA_ALLINEARE) && await archivio.pronto()) {
    const r = await archivio.allinea(db, fonti.manuale); db.prepare('DELETE FROM impostazione WHERE chiave = ?').run(DA_ALLINEARE)
    console.log(`Libreria ripristinata da una copia: ${r.tolti} capitoli senza più i file, ${r.aggiunti} ritrovati nell'archivio`)
  }
  // Una volta sola: da qui in poi i ritagli si segnano quando si fanno.
  if (!db.prepare('SELECT 1 FROM impostazione WHERE chiave = ?').get(RITAGLI) && await archivio.pronto()) try {
    const n = await archivio.riconosciRitagli(db); db.prepare('INSERT INTO impostazione VALUES (?, ?)').run(RITAGLI, '1'); if (n) console.log(`Capitoli già ritagliati riconosciuti: ${n}`)
  } catch (e) { console.error('Ritagli già fatti:', e) } // riprova al prossimo avvio
  const tagli = creaTagli({ db, archivio, ritagliata: (k) => compressione.arrivata(k) }), compressione = creaCompressione({ db, tagli, ora, cambiata: () => { cenno ??= setTimeout(() => { cenno = undefined; api?.avvisa('compressione') }, 700).unref() } })
  const informazioni = creaInformazioni({ db, libreria, sorgenti, coda, ora }), aggiorna = creaAggiornamento({ db, libreria, sorgenti, coda, informazioni }), uscite = creaUscite({ db, ora, sorgenti, coda, aggiorna, ...(o.uscite && { trovate: o.uscite }), cambiata: (s) => { api?.avvisa('novita'); if (s) api?.avvisa('serie') } })
  const copertine = creaCopertine({ db, rete, sorgenti, ora, cartella: join(dati, 'copertine') }), consegna = creaConsegna({ aggiorna, db, archivio, libreria, coda, fonti, copertine, ora, cartella: join(dati, 'consegne'), archiviato: valuta })
  await consegna.svuota()
  const lettura = creaLettura({ db, ora }), importazione = creaImportazione({ db, libreria, fonti, coda, aggiorna, ora, copie: join(dati, 'copie'), file: join(dati, 'importazione.json'), cambiata: () => api?.avvisa('serie') })
  const copie = creaCopie({ db, dati, ora })
  api = creaApp({
    copie, ...(o.riavvia && { riavvia: o.riavvia }), avvio: Date.now(), db, archivio, coda, libreria, fonti, qualita, campioni, tagli, compressione, lettura, doppie: creaDoppie({ db, archivio, lettura, manuale: fonti.manuale }), scarti: creaScarti({ db, archivio, coda, ora, manuale: fonti.manuale }), copertine, consegna, importazione,
    aggiorna, informazioni, uscite, ora, versione: pacco.version, cartellaArchivio: cartella, nomi: o.ambiente.nomi ?? [], ...(o.ambiente.proxy && { proxy: o.ambiente.proxy }), ...(o.ambiente.nomeHttps && { nomeHttps: o.ambiente.nomeHttps }), ...(o.ambiente.password && { accesso: creaAccesso({ file: join(dati, 'accesso.json'), ora, codice: o.codice ?? ((c) => console.log(`Primo accesso. Codice per creare la password: ${c}`)) }) }), ...(o.web && { web: o.web }), ...(o.gettone && { gettone: o.gettone }),
  })
  await api.app.ready()
  // Sorgenti con capitoli già in archivio e mai misurate: salvati a mano prima di questa versione, o libreria ricostruita.
  for (const x of db.prepare(`SELECT DISTINCT c.serie, k.lingua FROM copia k JOIN capitolo c ON c.id = k.capitolo JOIN collegamento l ON l.serie = c.serie AND l.sito = k.sito
    WHERE k.stato = 'archiviata' AND NOT EXISTS (SELECT 1 FROM qualita q WHERE q.serie = c.serie AND q.sito = k.sito AND q.lingua = k.lingua)`).all()) valuta(Number(x.serie), x.lingua as Lingua)
  coda.avvia(); uscite.avvia(); importazione.avvia()
  const svuota = () => void archivio.svuotaCestino(ora() - 30 * GIORNO).catch((e) => console.error('Cestino:', e)), giro = setInterval(svuota, GIORNO)
  // Ogni ora, così la copia arriva anche se il computer dormiva a mezzanotte.
  const copia = () => copie.oggi().catch((e) => { if (!chiuso) console.error('Copia della libreria:', e) }), ore = setInterval(copia, GIORNO / 24), prima = copia()
  giro.unref(); ore.unref(); svuota()
  return { app: api.app, importazione, async chiudi() { chiuso = true; clearTimeout(cenno); clearInterval(giro); clearInterval(ore); await api!.app.close(); await Promise.all([uscite.ferma(), coda.ferma(), importazione.ferma(), prima]); await campioni.svuota().catch(() => {}); db.close() } }
}
