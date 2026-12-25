import { ammesso } from '../comune/indirizzo.ts'
import type { Guardata, Salvato } from '../motore/consegna.ts'

// Dal clic al capitolo sul NAS. Qui non si tocca il browser: lo fa `sfondo.ts`.
export type Nas = { indirizzo: string; chiave: string }
export type Pagina = { indirizzo: string; html(): Promise<string>; /** porta in vista un riquadro alla volta, finché l'immagine c'è */ scorri(selettore: string): Promise<void> }
export type Attrezzi = {
  nas: Nas; rete(u: string, o?: RequestInit): Promise<Response>; attendi(ms: number): Promise<void>
  /** Resta anche se il browser ferma l'estensione: serve a riprendere. */
  memoria: { leggi(k: string): Promise<unknown>; scrivi(k: string, v: unknown): Promise<void> }
  /** Fa chiedere l'immagine alla scheda aperta, per i siti che rispondono solo a lei. */
  daPagina?(u: string): Promise<{ stato: number; byte: Uint8Array }>
  passo?(p: { fatte: number; totale: number }): void
  file: File
  /** Quanti capitoli dello stesso sito ci sono prima di questo. */
  inFila?(davanti: number): void
  /** Quello che si sa del capitolo, appena si sa. */
  noto?(x: { /** la scheda serve fino alla fine */ resta?: boolean; sito?: string; titolo?: string; numero?: string }): void
  /** Annulla: subito se è in fila, altrimenti prima della prossima pagina. */
  segnale?: AbortSignal
}
type Fonte = { id: string; nome: string; domini: string[]; nellaPagina?: boolean }
type Lavoro = { id: string; pagine: string[] }
type Corpo = NonNullable<RequestInit['body']>
const PAUSA = 1000, MASSIMO = 50 * 1024 ** 2
class Definitivo extends Error {}
export class GiaInLista extends Error {}
export class Annullato extends Error {}
const fermo = (a: Pick<Attrezzi, 'segnale'>) => { if (a.segnale?.aborted) throw new Annullato('Annullato') }
class Rifiuto extends Definitivo {}

/** Un capitolo alla volta per ogni sito; siti diversi vanno insieme. */
export type File = ReturnType<typeof creaFile>
export function creaFile() {
  const siti = new Map<string, { turno: Promise<unknown>; dentro: number; giro: number; motivo: string }>()
  return {
    /** Gli indirizzi già premuti e non ancora finiti. */
    inCorso: new Set<string>(),
    entra<T>(sito: string, a: Pick<Attrezzi, 'attendi' | 'inFila' | 'segnale'>, f: () => Promise<T>): Promise<T> {
      const s = siti.get(sito) ?? { turno: Promise.resolve(), dentro: 0, giro: 0, motivo: '' }, davanti = s.dentro++, giro = s.giro
      siti.set(sito, s); let dentro = true, iniziato = false; const esci = () => { if (dentro) { dentro = false; s.dentro-- } }
      const p = s.turno.then(async () => { fermo(a); if (davanti) await a.attendi(PAUSA); fermo(a); if (s.giro !== giro) throw new Error(s.motivo); iniziato = true; return f() })
        .catch((e) => { if (e instanceof Rifiuto) { s.giro++; s.motivo = e.message } throw e }) // chi era già in fila si ferma: al sito non si insiste
        .finally(esci)
      s.turno = p.catch(() => {})
      if (!davanti) return p
      // Chi annulla mentre è in fila non aspetta il suo turno.
      const via = new Promise<never>((_, no) => a.segnale?.addEventListener('abort', () => { if (!iniziato) { esci(); no(new Annullato('Annullato')) } }, { once: true }))
      a.inFila?.(davanti); return Promise.race([p, via])
    },
  }
}

async function chiedi<T>({ nas, rete }: Attrezzi, metodo: string, percorso: string, corpo?: object | Uint8Array): Promise<{ stato: number; j: T & { errore?: string; mancano?: number[] } }> {
  const byte = corpo instanceof Uint8Array; let r: Response
  try { r = await rete(nas.indirizzo + percorso, { method: metodo, credentials: 'omit', headers: { 'x-komahwa-chiave': nas.chiave, ...(corpo && { 'content-type': byte ? 'application/octet-stream' : 'application/json' }) }, ...(corpo && { body: byte ? corpo as Corpo : JSON.stringify(corpo) }) }) }
  catch { throw new Error('KomaHwa non risponde: controlla che il NAS sia acceso e raggiungibile. Il capitolo non è stato salvato.') }
  const j = await r.json().catch(() => null)
  if (r.status === 401) throw new Error('KomaHwa non accetta questa chiave. Creane una nuova in Impostazioni e mettila nelle opzioni dell’estensione.')
  if (!j) throw new Error(`A questo indirizzo non c’è KomaHwa (${r.status}).`)
  return { stato: r.status, j: j as T & { errore?: string; mancano?: number[] } }
}
async function sicuro<T>(a: Attrezzi, metodo: string, percorso: string, corpo?: object | Uint8Array): Promise<T> { const { stato, j } = await chiedi<T>(a, metodo, percorso, corpo); if (stato >= 400) throw new Error(j.errore ?? 'KomaHwa ha risposto con un errore'); return j }

export async function provaCollegamento(a: Attrezzi): Promise<string> { const s = await sicuro<{ versione: string; fonti: Fonte[] }>(a, 'GET', '/api/consegna/stato'); return `Collegata a KomaHwa ${s.versione}. Siti: ${s.fonti.map((f) => f.nome).join(', ')}.` }

/** Come farebbe la pagina, con i cookie del browser. Se il sito rifiuta, non si insiste. */
async function immagine(a: Attrezzi, f: Fonte, u: string): Promise<Uint8Array> {
  const { rete, attendi } = a
  for (let n = 1; ; n++) try {
    fermo(a)
    if (!URL.canParse(u) || !ammesso(new URL(u), f.domini)) throw new Definitivo('Un’immagine arriva da un indirizzo non previsto')
    if (f.nellaPagina && a.daPagina) {
      const r = await a.daPagina(u).catch(() => { throw new Definitivo(`Le immagini di ${f.nome} si leggono dalla pagina aperta: lascia la scheda sul capitolo fino alla fine e riprova.`) })
      if (r.stato === 403 || r.stato === 429) throw new Rifiuto(`${f.nome} ha rifiutato un’immagine. Ricarica la pagina, supera l’eventuale verifica e riprova.`)
      if (r.stato < 200 || r.stato > 299) throw new Error(`Un’immagine non risponde (${r.stato})`)
      if (r.byte.length > MASSIMO) throw new Definitivo('Un’immagine è troppo grande')
      return r.byte
    }
    const r = await rete(u, { credentials: 'include', signal: AbortSignal.timeout(60_000) })
    if (r.url && !ammesso(new URL(r.url), f.domini)) throw new Definitivo('Un’immagine arriva da un indirizzo non previsto')
    if (r.status === 403 || r.status === 429) throw new Rifiuto(`${f.nome} ha rifiutato un’immagine. Ricarica la pagina, supera l’eventuale verifica e riprova.`)
    if (!r.ok) throw new Error(`Un’immagine non risponde (${r.status})`)
    const b = new Uint8Array(await r.arrayBuffer()); if (b.length > MASSIMO) throw new Definitivo('Un’immagine è troppo grande')
    return b
  } catch (e) { if (n >= 3 || e instanceof Definitivo || e instanceof Annullato) throw e; await attendi(3000 * n) }
}

/** Un clic: una serie da aggiungere, o un solo capitolo da salvare. Dà la frase da mostrare. */
export async function clic(p: Pagina, a: Attrezzi): Promise<string> {
  const k = p.indirizzo.replace(/#.*/, ''), { inCorso } = a.file
  if (inCorso.has(k)) throw new GiaInLista('questa pagina è già in lista.')
  inCorso.add(k)
  try { return await salva(p, a, 'lavoro:' + k) } finally { inCorso.delete(k) }
}
async function salva(p: Pagina, a: Attrezzi, k: string): Promise<string> {
  const { fonti } = await sicuro<{ fonti: Fonte[] }>(a, 'GET', '/api/consegna/stato'), f = fonti.find((x) => URL.canParse(p.indirizzo) && ammesso(new URL(p.indirizzo), x.domini))
  if (!f) throw new Error('Questo sito non si salva con l’estensione.')
  a.noto?.({ sito: f.nome, ...(f.nellaPagina && { resta: true }) })
  // La pagina si legge solo qui, prima della fila: poi la scheda può cambiare o chiudersi.
  let vista = { sito: f.id, indirizzo: p.indirizzo, html: '' }
  const guarda = async () => { vista = { ...vista, html: await p.html() }; return sicuro<Guardata>(a, 'POST', '/api/consegna/guarda', vista) }
  const copertina = async (x: { serie: number; copertina?: string }) => { if (x.copertina) await immagine(a, f, x.copertina).then((b) => sicuro(a, 'PUT', `/api/consegna/copertina/${x.serie}`, b)).catch(() => {}) } // senza, resta il disegno
  let g = await guarda()
  if (g.tipo === 'altro' && g.scorri) { await p.scorri(g.scorri); g = await guarda() }
  if (g.tipo === 'altro') throw new Error(g.motivo ?? 'Apri una serie o un capitolo da salvare.')
  a.noto?.({ titolo: g.titolo, ...(g.tipo === 'capitolo' && { numero: g.numero }) }); fermo(a)
  if (g.tipo === 'serie') {
    if (g.serie !== undefined) await copertina({ serie: g.serie, ...(g.copertina && { copertina: g.copertina }) })
    if (g.serie !== undefined) return `"${g.titolo}" è già nella tua libreria${g.nuovi ? `: ${g.nuovi === 1 ? '1 capitolo nuovo' : `${g.nuovi} capitoli nuovi`}` : ''}.`
    await copertina(await sicuro<{ serie: number; copertina?: string }>(a, 'POST', '/api/consegna/serie', vista))
    return g.simile ? `Collegata a "${g.simile.titolo}", che era già nella tua libreria.` : `"${g.titolo}" è nella tua libreria.`
  }
  if (g.salvato !== undefined) return `Il capitolo ${g.numero} di "${g.titolo}" è già nell’archivio.`

  return a.file.entra(f.id, a, async () => {
    // Un salvataggio interrotto si riprende: il NAS dice quali pagine gli mancano.
    let l = await a.memoria.leggi(k) as Lavoro | undefined, mancano: number[] | undefined, fatto: Salvato | undefined
    const fine = async () => { const { stato, j } = await chiedi<Salvato>(a, 'POST', `/api/consegna/${l!.id}/fine`); if (stato === 200) fatto = j; else if (stato === 422) mancano = j.mancano; else return j.errore ?? 'KomaHwa ha risposto con un errore' }
    if (l && await fine()) l = undefined // scaduto
    if (!l) { l = await sicuro<Lavoro>(a, 'POST', '/api/consegna', vista); await a.memoria.scrivi(k, l); mancano = [...l.pagine.keys()] }
    for (let giro = 0; !fatto; giro++) {
      if (giro === 2) throw new Error('Alcune pagine non arrivano al NAS. Riprova.')
      const lista = mancano!, totale = l.pagine.length; let fatte = totale - lista.length; a.passo?.({ fatte, totale })
      for (const [i, n] of lista.entries()) {
        const da = Date.now(); await sicuro(a, 'PUT', `/api/consegna/${l.id}/${n}`, await immagine(a, f, l.pagine[n]!)); a.passo?.({ fatte: ++fatte, totale })
        if (i + 1 < lista.length) await a.attendi(Math.max(0, PAUSA - (Date.now() - da)))
      }
      const no = await fine(); if (no) throw new Error(no)
    }
    await a.memoria.scrivi(k, undefined); await copertina(fatto)
    return `Capitolo ${g.numero} di "${g.titolo}" salvato nell’archivio.`
  })
}
