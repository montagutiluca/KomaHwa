import { createHash, randomUUID } from 'node:crypto'
import { access, copyFile, mkdir, readdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative, resolve, sep, isAbsolute } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { LINGUE, sitoValido, type DatiCapitolo, type Lingua, type PaginaSalvata, type SerieArchivio, type Sito } from '../comune/tipi.ts'
import { transazione } from './db.ts'
import { nomeSicuro, numeroLungo } from '../comune/cbz.ts'
import { unisci } from '../comune/tagli.ts'
import { misura } from './immagini.ts'

export interface Cantiere {
  /** Nome della cartella della serie, da conservare nel database. */
  cartellaSerie: string
  scrivi(indice: number, b: Uint8Array): Promise<PaginaSalvata>
  concludi(dati: DatiCapitolo): Promise<string>
  annulla(): Promise<void>
}
export interface Archivio {
  inizializza(): Promise<void>
  pronto(): Promise<boolean>
  prepara(serie: SerieArchivio, numero: string, sito: Sito, lingua?: Lingua): Promise<Cantiere>
/** Elimina dal `.cestino` i giorni precedenti a `prima`; quello di Windows lo gestisce Windows. */
  svuotaCestino(prima: number): Promise<number>
  pulisci(): Promise<void>
  /** Percorso assoluto di un file dell'archivio. */
  file(percorso: string): Promise<string>
  cestina(percorso: string): Promise<void>
  /** Un capitolo con tutti i suoi file al loro posto. */
  intero(cartella: string): Promise<boolean>
  /** Cambia capitolo.json e restituisce com'era. */
  cambiaCapitolo(cartella: string, f: (d: DatiCapitolo) => DatiCapitolo): Promise<DatiCapitolo>
  salvaSerie(serie: SerieArchivio): Promise<void>
  /** Mette al posto di una pagina la sua nuova immagine; una copia dell'originale finisce prima nel Cestino. */
  sostituisci(percorso: string, b: Uint8Array, indice: number): Promise<PaginaSalvata>
  /** Scrive accanto a una pagina la sua versione AVIF, anche in più parti. L'originale resta dov'è: lo toglie chi chiama, quando tutto è registrato. */
  affianca(percorso: string, parti: Uint8Array[]): Promise<PaginaSalvata[]>
  /** Elimina un file già messo al sicuro nel Cestino. */
  scarta(percorso: string): Promise<void>
  spazioLibero(): Promise<number>
  /** Segna i capitoli ritagliati prima che KomaHwa lo annotasse, dagli originali ancora nel `.cestino`. Quanti ne ha trovati. */
  riconosciRitagli(db: DatabaseSync): Promise<number>
  /** Dopo il ripristino di una copia della libreria: i capitoli seguono i file che ci sono adesso. Le serie che la copia non conosce restano fuori. */
  allinea(db: DatabaseSync, manuale: (sito: Sito) => boolean): Promise<{ tolti: number; aggiunti: number }>
  ricostruisci(db: DatabaseSync): Promise<{ serie: number; capitoli: number; scartati: string[] }>
}

export class ErroreArchivio extends Error { override name = 'ErroreArchivio' }

// Il segno distingue l'archivio vero da una cartella vuota rimasta al suo posto (disco o NAS scollegato).
const SEGNO = '.komahwa', PARZIALE = '.parziale-', CESTINO = '.cestino'
const ESTENSIONI = { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif', avif: 'avif' }
// La lettera è di una pagina altissima divisa in parti: 012a, 012b.
const FILE_PAGINA = /^\d{3,}[a-z]?\.(jpg|png|webp|gif|avif)$/

export function nomeCapitolo(numero: string, sito: Sito, lingua: Lingua = 'en'): string {
  return `${numeroLungo(numero)} [${sito}${lingua === 'en' ? '' : ' ' + lingua}]`
}

const esiste = (p: string) => access(p).then(() => true, () => false)
async function libera(cartella: string, nome: string): Promise<string> {
  for (let n = 1; ; n++) { const x = n === 1 ? nome : `${nome} (${n})`; if (!await esiste(join(cartella, x))) return x }
}
// Su Windows antivirus e indicizzazione possono tenere aperto un file per un istante.
async function sposta(da: string, a: string) {
  for (let n = 0; ; n++) {
    try { return await rename(da, a) } catch (e) {
      if (n >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
      await new Promise((r) => setTimeout(r, 50 * 2 ** n))
    }
  }
}
async function scriviJson(file: string, v: unknown) { const t = `${file}.${randomUUID()}.tmp`; await writeFile(t, JSON.stringify(v, null, 2)); await sposta(t, file) }
async function leggiJson<T>(file: string): Promise<T | null> { try { return JSON.parse(await readFile(file, 'utf8')) as T } catch { return null } }

export function creaArchivio(cartella: string, cestinoDiSistema?: (percorso: string) => Promise<void>): Archivio {
  const radice = resolve(cartella)
  const dentro = (p: string) => {
    const a = resolve(radice, p), r = relative(radice, a)
    if (!p || !r || isAbsolute(p) || isAbsolute(r) || r === '..' || r.startsWith('..' + sep)) throw new ErroreArchivio('Percorso fuori dall’archivio')
    return a
  }
  const pronto = () => esiste(join(radice, SEGNO))
  const richiedi = async () => { if (!await pronto()) throw new ErroreArchivio('Cartella dell’archivio non raggiungibile') }

  async function cartellaSerie(s: SerieArchivio): Promise<string> {
    if (s.cartella) { dentro(s.cartella); return s.cartella }
    const nome = nomeSicuro(s.titolo)
    for (let n = 1; ; n++) {
      const x = n === 1 ? nome : `${nome} (${n})`
      if (!await esiste(join(radice, x))) return x
      const j = await leggiJson<SerieArchivio>(join(radice, x, 'serie.json'))
      if (j?.collegamenti?.some((a) => s.collegamenti.some((b) => a.sito === b.sito && a.ref === b.ref))) return x
    }
  }

  // Una alla volta: scelta del nome e scrittura di serie.json non devono intrecciarsi.
  let turno: Promise<unknown> = Promise.resolve()
  function apriSerie(serie: SerieArchivio): Promise<string> {
    const p = turno.then(async () => {
      const nome = await cartellaSerie(serie), qui = dentro(nome)
      await mkdir(qui, { recursive: true })
      const { cartella: _, ...dati } = serie
      await scriviJson(join(qui, 'serie.json'), dati)
      return nome
    })
    turno = p.catch(() => {})
    return p
  }

  async function cestina(percorso: string) {
    const da = dentro(percorso)
    await richiedi()
    if (cestinoDiSistema) return cestinoDiSistema(da)
    const a = join(radice, CESTINO, new Date().toLocaleDateString('sv'), relative(radice, da))
    await mkdir(dirname(a), { recursive: true })
    await sposta(da, join(dirname(a), await libera(dirname(a), relative(dirname(a), a))))
  }

  return {
    pronto, cestina,
    async inizializza() { await mkdir(radice, { recursive: true }); if (!await pronto()) await writeFile(join(radice, SEGNO), 'Archivio di KomaHwa: non eliminare questo file.\n') },
    async spazioLibero() { const s = await statfs(radice); return s.bavail * s.bsize },

    async prepara(serie, numero, sito, lingua) {
      await richiedi()
      const nome = await apriSerie(serie), qui = dentro(nome)
      const provvisoria = join(qui, PARZIALE + randomUUID()), scritte = new Map<string, string>()
      await mkdir(provvisoria)
      return {
        cartellaSerie: nome,
        async scrivi(indice, b) {
          const m = misura(b)
          if (!m) throw new ErroreArchivio(`La pagina ${indice + 1} non è un'immagine valida`)
          const file = `${String(indice + 1).padStart(3, '0')}.${ESTENSIONI[m.tipo]}`, impronta = createHash('sha256').update(b).digest('hex')
          await writeFile(join(provvisoria, file), b)
          scritte.set(file, impronta)
          return { file, larghezza: m.larghezza, altezza: m.altezza, impronta, byte: b.length }
        },
        async concludi(d) {
          if (!d.pagine.length || d.pagine.length !== scritte.size || d.pagine.some((p) => scritte.get(p.file) !== p.impronta)) throw new ErroreArchivio('Mancano delle pagine: il capitolo non è completo')
          await scriviJson(join(provvisoria, 'capitolo.json'), d)
          const finale = await libera(qui, nomeCapitolo(numero, sito, lingua))
          await sposta(provvisoria, join(qui, finale))
          return `${nome}/${finale}`
        },
        async annulla() { await rm(provvisoria, { recursive: true, force: true, maxRetries: 5 }) },
      }
    },

    async svuotaCestino(prima) {
      if (cestinoDiSistema || !await pronto()) return 0
      const giorni = await readdir(join(radice, CESTINO)).catch(() => [] as string[]), limite = new Date(prima).toLocaleDateString('sv')
      const vecchi = giorni.filter((g) => /^\d{4}-\d{2}-\d{2}$/.test(g) && g < limite)
      for (const g of vecchi) await rm(join(radice, CESTINO, g), { recursive: true, force: true, maxRetries: 5 })
      return vecchi.length
    },

    async pulisci() {
      await richiedi()
      for (const s of await readdir(radice, { withFileTypes: true })) if (s.isDirectory() && !s.name.startsWith('.'))
        for (const c of await readdir(join(radice, s.name), { withFileTypes: true })) if (c.isDirectory() && c.name.startsWith(PARZIALE)) await rm(join(radice, s.name, c.name), { recursive: true, force: true, maxRetries: 5 })
    },

    async file(percorso) { const p = dentro(percorso); await richiedi(); return p },

    async intero(cartella) { const qui = dentro(cartella), d = await leggiJson<DatiCapitolo>(join(qui, 'capitolo.json')); return !!d && integro(qui, d) },
    async salvaSerie(serie) { await richiedi(); await apriSerie(serie) },
    async cambiaCapitolo(cartella, f) {
      const file = join(dentro(cartella), 'capitolo.json'); await richiedi()
      const d = await leggiJson<DatiCapitolo>(file)
      if (!d) throw new ErroreArchivio('Non riesco a leggere i dati del capitolo nell’archivio')
      await scriviJson(file, f(d)); return d
    },
    async sostituisci(percorso, b, indice) {
      const vecchio = dentro(percorso), m = misura(b); await richiedi()
      if (!m) throw new ErroreArchivio(`La pagina ${indice + 1} non è un'immagine valida`)
      const base = percorso.slice(percorso.lastIndexOf('/') + 1).replace(/\.\w+$/, ''), file = `${base}.${ESTENSIONI[m.tipo]}`, qui = dirname(vecchio), nuovo = join(qui, `${base}.${randomUUID()}.tmp`)
      const copia = join(qui, await libera(qui, `${base} (originale)${extname(vecchio)}`))
      try {
        await writeFile(nuovo, b); await copyFile(vecchio, copia)
        try { await cestina(relative(radice, copia)) } catch (e) { console.error('Cestino:', e); throw new ErroreArchivio('Non riesco a mettere l’originale nel Cestino: il file non è stato modificato') }
        await sposta(nuovo, join(qui, file))
      } finally { for (const x of [nuovo, copia]) await rm(x, { force: true, maxRetries: 5 }) }
      return { file, larghezza: m.larghezza, altezza: m.altezza, impronta: createHash('sha256').update(b).digest('hex'), byte: b.length }
    },
    async affianca(percorso, parti) {
      const vecchio = dentro(percorso); await richiedi()
      const qui = dirname(vecchio), base = percorso.slice(percorso.lastIndexOf('/') + 1).replace(/\.\w+$/, ''), fatte: PaginaSalvata[] = []
      if (parti.length > 26 || (parti.length > 1 && !/^\d+$/.test(base)) || /\.avif$/.test(percorso)) throw new ErroreArchivio('Questa pagina non si può convertire')
      for (const [i, b] of parti.entries()) {
        const m = misura(b); if (m?.tipo !== 'avif') throw new ErroreArchivio('L’immagine ricevuta non è un AVIF valido')
        const file = `${base}${parti.length > 1 ? String.fromCharCode(97 + i) : ''}.avif`, nuovo = join(qui, `${base}.${randomUUID()}.tmp`), impronta = createHash('sha256').update(b).digest('hex')
        try {
          await writeFile(nuovo, b)
          if (createHash('sha256').update(await readFile(nuovo)).digest('hex') !== impronta) throw new ErroreArchivio('La pagina convertita non si è scritta bene: l’originale resta al suo posto')
          await sposta(nuovo, join(qui, file))
        } finally { await rm(nuovo, { force: true, maxRetries: 5 }) }
        fatte.push({ file, larghezza: m.larghezza, altezza: m.altezza, impronta, byte: b.length })
      }
      return fatte
    },
    async scarta(percorso) { const p = dentro(percorso); await richiedi(); await rm(p, { force: true, maxRetries: 5 }) },

    async riconosciRitagli(db) {
      if (cestinoDiSistema) return 0 // il Cestino di Windows non si può leggere
      const cestino = join(radice, CESTINO), vuoto = () => [] as string[]; let n = 0
      const trovati = new Map<string, string[]>()
      for (const g of await readdir(cestino).catch(vuoto)) for (const s of await readdir(join(cestino, g)).catch(vuoto)) for (const c of await readdir(join(cestino, g, s)).catch(vuoto)) trovati.set(`${s}/${c}`, [...trovati.get(`${s}/${c}`) ?? [], join(cestino, g, s, c)])
      for (const k of db.prepare("SELECT id, cartella FROM copia WHERE stato = 'archiviata' AND ritagliata = 0").all() as { id: number; cartella: string }[]) {
        const pagine = db.prepare('SELECT file, larghezza, altezza FROM pagina WHERE copia = ?').all(k.id) as { file: string; larghezza: number; altezza: number }[]
        const senza = (f: string) => f.replace(/\.\w+$/, ''), nate = async () => Math.min(...await Promise.all(pagine.map((p) => stat(join(dentro(k.cartella), p.file)).then((x) => x.mtimeMs))))
        const ritagliato = async (qui: string) => {
          const file = await readdir(qui).catch(vuoto), intero = file.includes('capitolo.json')
          for (const f of file) {
            const orig = /^(\d+) \(originale\)/.exec(f)?.[1]
            // Un capitolo riscaricato ha di nuovo la pagina intera: conta solo se quella di adesso è più corta.
            if (orig) { const p = pagine.find((x) => senza(x.file) === orig), m = p && misura(await readFile(join(qui, f))); if (p && m && m.larghezza === p.larghezza && m.altezza > p.altezza) return true }
            // Una pagina eliminata è nata insieme alle altre; in un capitolo intero nel Cestino non dice nulla.
            else if (!intero && /^\d+\.\w+$/.test(f) && !pagine.some((x) => senza(x.file) === senza(f)) && (await stat(join(qui, f))).mtimeMs >= await nate() - 600_000) return true
          }
          return false
        }
        for (const qui of trovati.get(k.cartella) ?? []) if (await ritagliato(qui)) {
          await this.cambiaCapitolo(k.cartella, (d) => ({ ...d, ritagliato: true })); db.prepare('UPDATE copia SET ritagliata = 1 WHERE id = ?').run(k.id); n++; break
        }
      }
      return n
    },

    async allinea(db, manuale) {
      await richiedi()
      let tolti = 0, aggiunti = 0
      for (const k of db.prepare("SELECT id, sito, cartella FROM copia WHERE stato = 'archiviata'").all() as { id: number; sito: Sito; cartella: string }[]) {
        const d = await leggiJson<DatiCapitolo>(join(dentro(k.cartella), 'capitolo.json'))
        if (!d || !Array.isArray(d.pagine)) { togliCopia(db, k, manuale); tolti++ }
        // Ritagli e pagine eliminate dopo la copia stanno già in capitolo.json.
        else if (firma(d.pagine, d.tagli ?? [], !!d.ritagliato) !== firmaDi(db, k.id)) registraPagine(db, k.id, k.cartella, d)
      }
      const note = new Set(db.prepare("SELECT cartella FROM copia WHERE stato = 'archiviata'").all().map((x) => String(x.cartella)))
      for (const s of await readdir(radice, { withFileTypes: true })) {
        if (!s.isDirectory() || s.name.startsWith('.')) continue
        const j = await leggiJson<SerieArchivio>(join(radice, s.name, 'serie.json')), id = j && Array.isArray(j.collegamenti) ? serieDi(db, s.name, j) : undefined
        if (id === undefined) continue
        db.prepare('UPDATE serie SET cartella = coalesce(cartella, ?) WHERE id = ?').run(s.name, id)
        for (const c of await readdir(join(radice, s.name), { withFileTypes: true })) {
          const cartella = `${s.name}/${c.name}`
          if (!c.isDirectory() || c.name.startsWith(PARZIALE) || note.has(cartella)) continue
          const d = await leggiJson<DatiCapitolo>(join(radice, cartella, 'capitolo.json'))
          if (d && await integro(join(radice, cartella), d) && transazione(db, () => rigaCopia(db, id, cartella, d))) aggiunti++
        }
      }
      return { tolti, aggiunti }
    },

    async ricostruisci(db) {
      await richiedi()
      const scartati: string[] = []
      let serie = 0, capitoli = 0
      for (const s of await readdir(radice, { withFileTypes: true })) {
        if (!s.isDirectory() || s.name.startsWith('.')) continue
        const qui = join(radice, s.name), j = await leggiJson<SerieArchivio>(join(qui, 'serie.json'))
        if (typeof j?.titolo !== 'string' || !Array.isArray(j.collegamenti)) { scartati.push(s.name); continue }
        const buoni: { cartella: string; d: DatiCapitolo }[] = []
        for (const c of await readdir(qui, { withFileTypes: true })) {
          if (!c.isDirectory()) continue
          const d = c.name.startsWith(PARZIALE) ? null : await leggiJson<DatiCapitolo>(join(qui, c.name, 'capitolo.json'))
          if (d && await integro(join(qui, c.name), d)) buoni.push({ cartella: `${s.name}/${c.name}`, d })
          else scartati.push(`${s.name}/${c.name}`)
        }
        transazione(db, () => {
          const prima = Number(db.prepare('SELECT count(*) n FROM serie').get()!.n), id = rigaSerie(db, s.name, j), lingue = LINGUE.filter((l) => buoni.some((b) => (b.d.lingua ?? 'en') === l))
          if (lingue.length && Number(db.prepare('SELECT count(*) n FROM serie').get()!.n) > prima) db.prepare('UPDATE serie SET lingue = ? WHERE id = ?').run(JSON.stringify(lingue), id)
          for (const b of buoni) if (rigaCopia(db, id, b.cartella, b.d)) capitoli++; else scartati.push(b.cartella)
        })
        serie++
      }
      return { serie, capitoli, scartati }
    },
  }
}

async function integro(cartella: string, d: DatiCapitolo): Promise<boolean> {
  if (typeof d.numero !== 'string' || !sitoValido(d.sito) || (d.lingua !== undefined && !LINGUE.includes(d.lingua)) || !Array.isArray(d.pagine) || !d.pagine.length) return false
  for (const p of d.pagine) if (!FILE_PAGINA.test(p.file) || !await stat(join(cartella, p.file)).then((x) => x.size > 0, () => false)) return false
  return true
}

/** La copia torna da scaricare; il segno di lettura del capitolo resta. */
export function togliCopia(db: DatabaseSync, k: { id: number; sito: Sito }, manuale: (sito: Sito) => boolean): void {
  transazione(db, () => {
    db.prepare('DELETE FROM posizione WHERE copia = ?').run(k.id); db.prepare('DELETE FROM pagina WHERE copia = ?').run(k.id)
    db.prepare('UPDATE copia SET stato = ?, cartella = NULL, ritagliata = 0 WHERE id = ?').run(manuale(k.sito) ? 'da salvare a mano' : 'disponibile', k.id)
  })
}
const firma = (pagine: { file: string; impronta: string }[], tagli: { pagina: number; da: number; a: number }[], ritagliato: boolean) => JSON.stringify([ritagliato, pagine.map((p) => [p.file, p.impronta]), unisci(tagli.map(({ pagina, da, a }) => ({ pagina, da, a })))])
const firmaDi = (db: DatabaseSync, copia: number) => firma(db.prepare('SELECT file, impronta FROM pagina WHERE copia = ? ORDER BY ordine').all(copia) as { file: string; impronta: string }[], db.prepare('SELECT p.ordine pagina, t.da, t.a FROM taglio t JOIN pagina p ON p.id = t.pagina WHERE p.copia = ?').all(copia) as { pagina: number; da: number; a: number }[], db.prepare('SELECT ritagliata FROM copia WHERE id = ?').get(copia)!.ritagliata === 1)

function serieDi(db: DatabaseSync, cartella: string, j: SerieArchivio): number | undefined {
  let id = db.prepare('SELECT id FROM serie WHERE cartella = ?').get(cartella)?.id as number | undefined
  for (const c of j.collegamenti) id ??= db.prepare('SELECT serie FROM collegamento WHERE sito = ? AND ref = ?').get(c.sito, c.ref)?.serie as number | undefined
  return id
}

function rigaSerie(db: DatabaseSync, cartella: string, j: SerieArchivio): number {
  let id = serieDi(db, cartella, j)
  if (id === undefined) id = Number(db.prepare('INSERT INTO serie (titolo, titoliAlt, cartella) VALUES (?, ?, ?)').run(j.titolo, JSON.stringify(j.titoliAlt ?? []), cartella).lastInsertRowid)
  else db.prepare('UPDATE serie SET cartella = coalesce(cartella, ?) WHERE id = ?').run(cartella, id)
  for (const n of j.nascoste ?? []) if (typeof n === 'string') db.prepare('INSERT OR IGNORE INTO immagine_nascosta (serie, impronta) VALUES (?, ?)').run(id, n)
  j.collegamenti.forEach((c, i) => db.prepare('INSERT OR IGNORE INTO collegamento (serie, sito, ref, ordine) VALUES (?, ?, ?, ?)').run(id, c.sito, c.ref, i))
  return id
}

// false se per lo stesso capitolo, sito, gruppo e lingua c'è già un'altra cartella archiviata.
function rigaCopia(db: DatabaseSync, serie: number, cartella: string, d: DatiCapitolo): boolean {
  db.prepare('INSERT OR IGNORE INTO capitolo (serie, numero, ordine, titolo, uscitoIl) VALUES (?, ?, ?, ?, ?)').run(serie, d.numero, Number.parseFloat(d.numero) || 0, d.titolo ?? null, d.uscitoIl ?? null)
  const cap = db.prepare('SELECT id FROM capitolo WHERE serie = ? AND numero = ?').get(serie, d.numero)!.id as number, lingua = d.lingua ?? 'en'
  db.prepare('INSERT OR IGNORE INTO copia (capitolo, sito, gruppo, lingua, ref, indirizzo) VALUES (?, ?, ?, ?, ?, ?)').run(cap, d.sito, d.gruppo ?? '', lingua, d.ref ?? null, d.indirizzo ?? null)
  const k = db.prepare('SELECT id, stato, cartella FROM copia WHERE capitolo = ? AND sito = ? AND gruppo = ? AND lingua = ?').get(cap, d.sito, d.gruppo ?? '', lingua) as { id: number; stato: string; cartella: string | null }
  if (k.stato === 'archiviata') return k.cartella === cartella
  registraPagine(db, k.id, cartella, d)
  return true
}

/** Segna la copia come archiviata con le sue pagine e i suoi tagli. */
export function registraPagine(db: DatabaseSync, copia: number, cartella: string, d: DatiCapitolo): void {
  transazione(db, () => {
    db.prepare('DELETE FROM pagina WHERE copia = ?').run(copia)
    const ids = d.pagine.map((p, i) => db.prepare('INSERT INTO pagina (copia, ordine, file, larghezza, altezza, impronta, byte, resa) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(copia, i, p.file, p.larghezza, p.altezza, p.impronta, p.byte ?? 0, p.resa ?? null).lastInsertRowid)
    for (const t of d.tagli ?? []) if (ids[t.pagina] !== undefined) db.prepare('INSERT INTO taglio (pagina, da, a) VALUES (?, ?, ?)').run(ids[t.pagina]!, t.da, t.a)
    db.prepare("UPDATE copia SET stato = 'archiviata', cartella = ?, ritagliata = ? WHERE id = ?").run(cartella, d.ritagliato ? 1 : 0, copia)
    db.prepare('DELETE FROM coda WHERE copia = ?').run(copia)
  })
}
