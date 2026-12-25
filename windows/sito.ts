import { BrowserWindow, session, WebContentsView, type WebContents, type WebPreferences } from 'electron'
import { ammesso, cifrato } from '../comune/indirizzo.ts'
import type { Guardata, Salvato } from '../motore/consegna.ts'
import type { ComandoSito, StatoSito } from './ponte.ts'

const BARRA = 64, PAUSA = 1000, OCCHIATA = 1500, MASSIMO = 50 * 1024 ** 2
export type FinestraSito = { barra: WebContents; apri(indirizzo?: string): void; comando(c: ComandoSito | 'stato'): void; chiudi(): void }
type Chiama = <T>(metodo: string, percorso: string, corpo?: unknown) => Promise<T>

/** Un sito da salvare a mano. Sopra la barra di KomaHwa, sotto il sito, che non vede nulla dell'app. */
export function creaFinestraSito(o: { fonte: { id: string; nome: string; inizio: string; domini: string[]; nellaPagina?: boolean }; origine: string; icona: string; fondo: string; sicura: WebPreferences; chiama: Chiama; recinta(w: BrowserWindow): void; libreria(percorso?: string): void; chiusa(): void }): FinestraSito {
  const { fonte } = o, ses = session.fromPartition('persist:sito-' + fonte.id), va = (u: string) => URL.canParse(u) && ammesso(new URL(u), fonte.domini)
  ses.setPermissionRequestHandler((_, __, f) => f(false)); ses.setPermissionCheckHandler(() => false); ses.removeAllListeners('will-download'); ses.on('will-download', (e) => e.preventDefault())
  const w = new BrowserWindow({ width: 1100, height: 860, minWidth: 480, minHeight: 500, title: fonte.nome, icon: o.icona, backgroundColor: o.fondo, webPreferences: o.sicura })
  const vista = new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } }), s = vista.webContents
  w.setMenuBarVisibility(false); o.recinta(w); w.contentView.addChildView(vista)
  const disponi = () => { const { width, height } = w.getContentBounds(); const alta = Math.round(BARRA * w.webContents.getZoomFactor()); vista.setBounds({ x: 0, y: alta, width, height: Math.max(0, height - alta) }) }
  disponi(); w.on('resize', disponi)

  let pagina: Guardata | null = null, lavoro: StatoSito['lavoro'], esito: StatoSito['esito'], fermo = new AbortController(), finita = false, sveglia: NodeJS.Timeout | undefined, giro = 0, quanto = '', guasto: StatoSito['esito'], rimando = ''
  // L'ingrandimento vale per tutte le pagine dell'app, barra compresa.
  const manda = () => { if (!finita) disponi(); if (!finita) w.webContents.send('kh:stato', { nome: fonte.nome, carica: s.isLoading(), indietro: s.navigationHistory.canGoBack(), avanti: s.navigationHistory.canGoForward(), pagina, ...(lavoro && { lavoro }), ...(esito && { esito }) } satisfies StatoSito) }
  const errore = (e: unknown) => { esito = { errore: true, testo: e instanceof Error ? e.message : String(e) }; manda() }

  const vedi = async () => ({ sito: fonte.id, indirizzo: s.getURL(), html: String(await s.executeJavaScriptInIsolatedWorld(999, [{ code: 'document.documentElement.outerHTML' }])) })
  async function guarda(ancora = true) {
    const n = ++giro
    try {
      const g = va(s.getURL()) ? await o.chiama<Guardata>('POST', '/api/consegna/guarda', await vedi()) : { tipo: 'altro' as const }
      if (finita || n !== giro) return
      // Rileggendo la stessa serie, i capitoli nuovi già contati restano nel conto.
      if (g.tipo === 'serie' && pagina?.tipo === 'serie' && pagina.serie === g.serie && pagina.nuovi) g.nuovi = (g.nuovi ?? 0) + pagina.nuovi
      pagina = g; manda()
      if (g.tipo === 'serie' && g.serie !== undefined) await copertina(g.serie, g.copertina)
      if (g.tipo === 'altro' && !g.motivo && ancora) sveglia = setTimeout(() => void guarda(false), 2500) // la pagina può completarsi dopo
    } catch (e) { if (!finita && n === giro) errore(e) }
  }
  const nuova = () => { clearTimeout(sveglia); giro++; if (!lavoro) esito = guasto; guasto = undefined; pagina = null; manda(); sveglia = setTimeout(() => void guarda(), 600) }

  // Alcuni siti aggiungono pagine e capitoli mentre si scorre: se ne compaiono, si rilegge.
  const occhiata = setInterval(async () => {
    if (lavoro || !pagina || s.isLoading()) return
    const n = giro, q = String(await s.executeJavaScriptInIsolatedWorld(999, [{ code: 'document.images.length + "/" + document.links.length' }]).catch(() => quanto))
    if (finita || lavoro || n !== giro || q === quanto) return
    quanto = q; void guarda(false)
  }, OCCHIATA)

  // ---- Il sito resta nei suoi domini
  // `guasto` resta visibile anche dopo la fine del caricamento, che altrimenti lo cancellerebbe.
  const nonVa = (t: string) => { guasto = { errore: true, testo: t }; esito = guasto; manda() }
  const devia = (e: { isMainFrame: boolean; url: string; preventDefault(): void }, spiega: boolean) => {
    if (!e.isMainFrame || va(e.url)) return
    e.preventDefault(); const u = cifrato(e.url, fonte.domini)
    if (u && u !== rimando) { rimando = u; setImmediate(() => { if (!finita) void s.loadURL(u).catch(() => {}) }) } else if (spiega) nonVa(`${fonte.nome} rimanda a un altro sito, che KomaHwa non apre.`)
  }
  s.on('will-navigate', (e) => devia(e, false)); s.on('will-redirect', (e) => devia(e, true)); s.on('did-navigate', () => { rimando = '' })
  s.setWindowOpenHandler(({ url }) => { if (va(url)) void s.loadURL(url).catch(() => {}); return { action: 'deny' } })
  s.on('did-start-loading', manda); s.on('did-stop-loading', nuova); s.on('did-navigate-in-page', (_, __, principale) => { if (principale) nuova() })
  s.on('did-fail-load', (_, codice, __, ___, principale) => { if (principale && codice !== -3) nonVa(`${fonte.nome} non risponde. Controlla la connessione e ricarica.`) })

  /** Per i siti che danno le immagini solo alla pagina aperta: le chiede lei. Fra pagina e app viaggia testo. */
  async function dallaPagina(u: string): Promise<Response> {
    if (!va(s.getURL())) throw Object.assign(new Error('Hai cambiato pagina.'), { basta: true })
    const x = await s.executeJavaScriptInIsolatedWorld(999, [{ code: `(async () => { const r = await fetch(${JSON.stringify(u)}, { signal: AbortSignal.timeout(60000) }), b = new Uint8Array(await r.arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768)); return { stato: r.status, testo: btoa(t) } })()` }]) as { stato: number; testo: string }
    return new Response(Buffer.from(x.testo, 'base64'), { status: x.stato })
  }
  /** Con la sessione della finestra, come farebbe la pagina. Una alla volta. */
  async function immagine(u: string, segnale: AbortSignal): Promise<Uint8Array> {
    for (let n = 1; ; n++) {
      segnale.throwIfAborted()
      try {
        const r = fonte.nellaPagina ? await dallaPagina(u) : await ses.fetch(u, { signal: AbortSignal.any([segnale, AbortSignal.timeout(60_000)]), referrer: fonte.inizio, credentials: 'include' } as RequestInit)
        if (r.url && !va(r.url)) throw Object.assign(new Error('Un’immagine arriva da un indirizzo non previsto'), { basta: true })
        if (r.status === 403 || r.status === 429) throw Object.assign(new Error(`${fonte.nome} ha rifiutato un’immagine. Ricarica la pagina, supera l’eventuale verifica e riprova.`), { basta: true })
        if (!r.ok) throw new Error(`Un’immagine non risponde (${r.status})`)
        if (Number(r.headers.get('content-length') ?? 0) > MASSIMO) throw Object.assign(new Error('Un’immagine è troppo grande'), { basta: true })
        return new Uint8Array(await r.arrayBuffer())
      } catch (e) { segnale.throwIfAborted(); if (n >= 3 || (e as { basta?: boolean }).basta) throw e; await pausa(3000 * n, segnale) }
    }
  }
  const pausa = (ms: number, segnale: AbortSignal) => new Promise<void>((si, no) => { const t = setTimeout(() => { segnale.removeEventListener('abort', f); si() }, ms), f = () => { clearTimeout(t); no(segnale.reason) }; segnale.addEventListener('abort', f, { once: true }) })
  async function copertina(serie: number, u: string | undefined) { if (u && va(u)) await immagine(u, fermo.signal).then((b) => o.chiama('PUT', `/api/consegna/copertina/${serie}`, b)).catch(() => {}) } // senza, resta il disegno

  async function salva() {
    if (lavoro || pagina?.tipo !== 'capitolo') return
    const { numero, pagine } = pagina; fermo = new AbortController(); lavoro = { fatte: 0, totale: pagine }; esito = undefined; manda()
    try {
      const a = await o.chiama<{ id: string; pagine: string[] }>('POST', '/api/consegna', await vedi())
      lavoro = { fatte: 0, totale: a.pagine.length }
      for (const [i, u] of a.pagine.entries()) {
        const da = Date.now()
        await o.chiama('PUT', `/api/consegna/${a.id}/${i}`, await immagine(u, fermo.signal)); lavoro = { fatte: i + 1, totale: a.pagine.length }; manda()
        if (i + 1 < a.pagine.length) await pausa(Math.max(0, PAUSA - (Date.now() - da)), fermo.signal)
      }
      const x = await o.chiama<Salvato>('POST', `/api/consegna/${a.id}/fine`); esito = { testo: `Capitolo ${numero} salvato nell’archivio.` }
      await copertina(x.serie, x.copertina)
    } catch (e) { if (!fermo.signal.aborted) esito = { errore: true, testo: `Capitolo ${numero} non salvato. ${e instanceof Error ? e.message : e}` }; else esito = { testo: `Salvataggio del capitolo ${numero} interrotto.` } }
    lavoro = undefined; if (!finita) { manda(); void guarda(false) }
  }
  /** Porta in vista un riquadro alla volta, come farebbe la persona, poi salva. */
  async function scorri() {
    if (lavoro || pagina?.tipo !== 'altro' || !pagina.scorri) return
    const q = JSON.stringify(pagina.scorri), casa = s.getURL(); fermo = new AbortController(); const segnale = fermo.signal; esito = undefined; lavoro = { fatte: 0, totale: 1, scorre: true }
    const js = (code: string) => s.executeJavaScriptInIsolatedWorld(999, [{ code }])
    try {
      const totale = Number(await js(`document.querySelectorAll(${q}).length`)); lavoro = { fatte: 0, totale, scorre: true }; manda()
      for (let i = 0; i < totale; i++) {
        await js(`document.querySelectorAll(${q})[${i}]?.scrollIntoView({ block: 'start', behavior: 'instant' })`)
        for (let n = 0; ; n++) {
          await pausa(400, segnale)
          if (s.getURL() !== casa) throw new Error('Hai cambiato pagina.')
          if (await js(`(() => { const m = document.querySelectorAll(${q})[${i}]?.querySelector('img'); return !!m && m.complete && m.naturalWidth > 0 })()`)) break
          if (n >= 50) throw new Error(`La pagina ${i + 1} non compare: ricarica e riprova.`)
        }
        lavoro = { fatte: i + 1, totale, scorre: true }; manda()
      }
      await guarda(false)
    } catch (e) { esito = segnale.aborted ? { testo: 'Interrotto: non ho salvato nulla.' } : { errore: true, testo: `Capitolo non salvato. ${e instanceof Error ? e.message : e}` } }
    lavoro = undefined; if (finita) return
    const p = pagina as Guardata | null
    if (!esito && p?.tipo === 'capitolo' && p.salvato === undefined) return salva()
    if (!esito && p?.tipo !== 'capitolo') esito = { errore: true, testo: 'Capitolo non salvato: mancano ancora delle pagine. Riprova.' }
    manda(); void guarda(false)
  }
  async function serie() {
    try { const x = await o.chiama<{ serie: number; copertina?: string }>('POST', '/api/consegna/serie', await vedi()); esito = { testo: 'La serie è nella tua libreria.' }; await copertina(x.serie, x.copertina); await guarda(false) } catch (e) { errore(e) }
  }

  w.on('closed', () => { finita = true; clearTimeout(sveglia); clearInterval(occhiata); fermo.abort(); if (!s.isDestroyed()) s.close(); o.chiusa() })
  void w.loadURL(`${o.origine}/finestra/${fonte.id}`)
  return {
    barra: w.webContents,
    apri(u) { const a = u && va(u) ? u : undefined; if (a || !s.getURL()) void s.loadURL(a ?? fonte.inizio).catch(() => {}); if (w.isMinimized()) w.restore(); w.show(); w.focus() },
    comando(c) {
      if (c === 'stato') manda(); else if (c === 'salva') void salva(); else if (c === 'scorri') void scorri(); else if (c === 'interrompi') fermo.abort(); else if (c === 'serie') void serie()
      else if (c === 'indietro') s.navigationHistory.goBack(); else if (c === 'avanti') s.navigationHistory.goForward(); else if (c === 'ricarica') s.reload()
      else if (c === 'libreria' && pagina && pagina.tipo !== 'altro' && pagina.serie !== undefined) o.libreria(pagina.tipo === 'capitolo' && pagina.salvato !== undefined ? `/leggi/${pagina.serie}/${pagina.salvato}` : `/serie/${pagina.serie}`)
    },
    chiudi: () => w.destroy(),
  }
}
