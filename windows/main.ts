import { randomBytes } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, Notification, screen, session, shell, Tray, utilityProcess, type IpcMainInvokeEvent, type UtilityProcess } from 'electron'
import type { InfoFonte } from '../motore/fonti.ts'
import type { Novita } from '../motore/uscite.ts'
import { controllaCartella, leggiConfig, proposta, salvaConfig, sincronizzata, type Config } from './config.ts'
import type { AlMotore, DalMotore } from './motore.ts'
import { testoNotifica } from './notifica.ts'
import type { Avviso, ComandoSito, Preferenze } from './ponte.ts'
import { creaFinestraSito, type FinestraSito } from './sito.ts'

const QUI = dirname(fileURLToPath(import.meta.url)), ID = 'it.komahwa.app', ICONA = join(QUI, 'icona.ico'), PRELOAD = join(QUI, 'preload.cjs'), PRIMO = pathToFileURL(join(QUI, 'primo-avvio.html')).href
const NASCOSTA = '--nascosta', ESCI = '--esci', AVVIO = { name: 'KomaHwa', args: [NASCOSTA] }, SICURA = { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: PRELOAD }
const attendi = (ms: number) => new Promise((r) => setTimeout(r, ms))

app.setAppUserModelId(ID)
if (process.argv.includes(ESCI)) {
  // Lo chiede l'installatore: la copia aperta chiude in ordine, e si aspetta che abbia finito.
  void (async () => { for (let i = 0; i < 60 && !app.requestSingleInstanceLock(); i++) await attendi(300); app.exit() })()
} else if (!app.requestSingleInstanceLock()) app.exit()
else void avviaApp() // senza `await`: Electron si dice pronto solo a modulo caricato

async function avviaApp() {
  const casa = app.getPath('userData'), FILE = join(casa, 'app.json'), dati = join(casa, 'libreria'), gettone = randomBytes(32).toString('hex'), siti = new Map<string, FinestraSito>()
  let config: Config = leggiConfig(FILE), motore: UtilityProcess | undefined, porta = 0, finestra: BrowserWindow | undefined, vassoio: Tray | undefined, uscita = false, cadute = 0, attesa: string[] = []
  const vietate = [casa, ...(app.isPackaged ? [dirname(app.getPath('exe'))] : [])], origine = () => `http://127.0.0.1:${porta}`
  const cambia = (x: Partial<Config>) => { config = { ...config, ...x }; salvaConfig(FILE, config) }

  // ---- Registro: errori del motore, al massimo due file da 1 MB
  const REGISTRO = join(casa, 'registro.log')
  const annota = (t: string | Buffer) => { try { mkdirSync(casa, { recursive: true }); try { if (statSync(REGISTRO).size > 1024 ** 2) renameSync(REGISTRO, REGISTRO + '.vecchio') } catch { /* non c'è ancora */ } appendFileSync(REGISTRO, t) } catch { /* disco pieno: l'app va avanti */ } }
  process.on('uncaughtException', (e) => annota(`${new Date().toISOString()} ${e.stack}\n`)); process.on('unhandledRejection', (e) => annota(`${new Date().toISOString()} ${e instanceof Error ? e.stack : e}\n`))

  app.on('second-instance', (_, argv) => { if (argv.includes(ESCI)) void esci(); else { apri(); void installaFonti(argv) } })
  app.on('window-all-closed', () => { /* resta nell'area di notifica */ })
  app.on('before-quit', (e) => { if (!uscita) { e.preventDefault(); void esci() } })
  app.on('web-contents-created', (_, w) => { w.on('will-attach-webview', (e) => e.preventDefault()) })
  await app.whenReady()
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Vista', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' as const }])] }]))

  // ---- Motore
  const manda = (m: AlMotore) => motore?.postMessage(m)
  function avviaMotore(): Promise<void> {
    return new Promise((si, no) => {
      const p = motore = utilityProcess.fork(join(QUI, 'motore.js'), [], { serviceName: 'Motore di KomaHwa', stdio: 'pipe' }); let pronto = false
      p.stdout?.on('data', annota); p.stderr?.on('data', annota)
      p.on('message', (m: DalMotore) => {
        if (m.tipo === 'pronto') { pronto = true; porta = m.porta; if (config.porta !== porta) cambia({ porta }); si() }
        else if (m.tipo === 'errore') { no(new Error(m.messaggio)); p.kill() }
        else if (m.tipo === 'cestina') void shell.trashItem(m.percorso).then(() => p.postMessage({ tipo: 'cestinato', n: m.n } satisfies AlMotore), (e) => p.postMessage({ tipo: 'cestinato', n: m.n, errore: String(e) } satisfies AlMotore))
        else notifica(m.novita)
      })
      p.on('exit', (c) => {
        if (motore !== p) return
        motore = undefined; annota(`${new Date().toISOString()} motore chiuso, codice ${c}\n`)
        if (!pronto) no(new Error(`Il motore si è chiuso (codice ${c})`))
        else if (!uscita && !fermando) void riparti()
      })
      p.once('spawn', () => manda({ tipo: 'avvia', dati, archivio: config.archivio!, porta: config.porta ?? 0, gettone, web: join(QUI, 'web') }))
    })
  }
  let fermando = false
  async function fermaMotore() {
    const p = motore
    if (!p) return
    fermando = true
    try { const chiuso = new Promise<void>((si) => p.once('exit', () => si())); p.postMessage({ tipo: 'chiudi' } satisfies AlMotore); await Promise.race([chiuso, attendi(12_000).then(() => { p.kill() })]) } finally { fermando = false; motore = undefined }
  }
  async function riparti() {
    if (++cadute > 3) { fallito(new Error('Il motore continua a chiudersi')); return }
    setTimeout(() => { cadute = 0 }, 10 * 60_000).unref()
    try { await avviaMotore(); if (finestra) void finestra.loadURL(origine() + '/') } catch (e) { fallito(e) }
  }
  function fallito(e: unknown) {
    annota(`${new Date().toISOString()} ${e instanceof Error ? e.stack : e}\n`)
    const r = dialog.showMessageBoxSync({ type: 'error', title: 'KomaHwa', message: 'KomaHwa non riesce a partire', detail: `${e instanceof Error ? e.message : e}\n\nLa tua libreria e i capitoli non sono stati toccati.`, buttons: ['Scegli un’altra cartella per l’archivio', 'Apri il registro', 'Esci'], defaultId: 2, cancelId: 2 })
    if (r === 0) void primoAvvio(); else { if (r === 1) shell.showItemInFolder(REGISTRO); void esci() }
  }
  const chiama = async <T>(metodo: string, percorso: string, corpo?: unknown): Promise<T> => {
    const byte = corpo instanceof Uint8Array, r = await fetch(origine() + percorso, { method: metodo, headers: { 'x-komahwa-gettone': gettone, ...(corpo !== undefined && { 'content-type': byte ? 'application/octet-stream' : 'application/json' }) }, ...(corpo !== undefined && { body: byte ? corpo as BodyInit : JSON.stringify(corpo) }) })
    const j = await r.json().catch(() => null) as { errore?: string } | null
    if (!r.ok) throw Object.assign(new Error(j?.errore ?? 'Qualcosa non ha funzionato'), { dati: j })
    return j as T
  }
  // Solo le finestre dell'app portano il gettone, e solo verso il motore.
  session.defaultSession.webRequest.onBeforeSendHeaders((d, f) => { const mio = porta && URL.canParse(d.url) && new URL(d.url).origin === origine(); f({ requestHeaders: mio ? { ...d.requestHeaders, 'x-komahwa-gettone': gettone } : d.requestHeaders }) })
  session.defaultSession.setPermissionRequestHandler((_, p, f) => f(p === 'fullscreen' || p === 'clipboard-sanitized-write' || p === 'screen-wake-lock'))

  // ---- Finestra principale
  const fondo = () => nativeTheme.shouldUseDarkColors ? '#161719' : '#F5F5F3'
  /** La finestra mostra solo KomaHwa; il resto si apre nel browser. */
  function recinta(w: BrowserWindow) {
    const fuori = (u: string) => { if (/^https:\/\//.test(u)) void shell.openExternal(u) }
    w.webContents.on('will-navigate', (e) => { if (!URL.canParse(e.url) || new URL(e.url).origin !== origine()) { e.preventDefault(); fuori(e.url) } })
    w.webContents.setWindowOpenHandler(({ url }) => { fuori(url); return { action: 'deny' } })
  }
  function creaFinestra(): BrowserWindow {
    const f = config.finestra, visibile = f && screen.getAllDisplays().some(({ workArea: a }) => f.x < a.x + a.width - 80 && f.x + f.width > a.x + 80 && f.y >= a.y - 10 && f.y < a.y + a.height - 80)
    const w = new BrowserWindow({ width: 1280, height: 860, ...(f && visibile && { x: f.x, y: f.y, width: f.width, height: f.height }), minWidth: 400, minHeight: 500, show: false, title: 'KomaHwa', icon: ICONA, backgroundColor: fondo(), webPreferences: SICURA })
    w.setMenuBarVisibility(false); recinta(w); if (f?.massima) w.maximize()
    w.once('ready-to-show', () => w.show())
    w.on('close', (e) => {
      cambia({ finestra: { ...w.getNormalBounds(), massima: w.isMaximized() } })
      if (uscita) return
      e.preventDefault()
      if (w.isFullScreen()) w.setFullScreen(false)
      w.hide()
      if (!config.spiegata) { cambia({ spiegata: true }); new Notification({ title: 'KomaHwa resta attivo', body: 'Continua a cercare nuovi capitoli. Lo trovi vicino all’orologio: da lì puoi anche uscire.', icon: ICONA }).show() }
    })
    w.on('closed', () => { finestra = undefined })
    return w
  }
  function apri(percorso?: string) {
    if (!porta) { BrowserWindow.getAllWindows()[0]?.show(); return }
    if (!finestra) { finestra = creaFinestra(); void finestra.loadURL(origine() + (percorso ?? '/')) }
    else { if (percorso) void finestra.loadURL(origine() + percorso); if (finestra.isMinimized()) finestra.restore(); finestra.show(); finestra.focus() }
  }

  // ---- Notifiche. Si tengono da parte: se il sistema le libera, il clic non arriva più.
  const mostrate = new Set<Notification>()
  function notifica(novita: Novita[]) {
    const t = testoNotifica(novita)
    if (!t || !config.notifiche || finestra?.isFocused()) return
    const n = new Notification({ title: t.titolo, body: t.testo, icon: ICONA }); mostrate.add(n)
    // Al clic il capitolo può essere già arrivato: si guarda adesso.
    n.on('click', () => { mostrate.delete(n); void (async () => { const uno = novita.length === 1 ? novita[0]! : null, ora = uno && await chiama<{ righe: Novita[] }>('GET', '/api/novita').catch(() => null); apri(ora?.righe.find((x) => x.capitolo === uno!.capitolo)?.stato === 'archiviata' ? `/leggi/${uno!.serie}/${uno!.capitolo}` : t.vai) })() })
    n.on('close', () => mostrate.delete(n)); n.on('failed', (_, e) => annota(`${new Date().toISOString()} notifica non mostrata: ${e}\n`)); n.show()
  }

  // ---- Uscita
  async function esci() {
    if (uscita) return
    uscita = true; vassoio?.setToolTip('KomaHwa si sta chiudendo')
    for (const s of siti.values()) s.chiudi()
    finestra?.close(); await fermaMotore(); vassoio?.destroy(); app.exit()
  }

  // ---- Fonti: doppio clic su un file .khfonti
  async function installaFonti(argv: string[]) {
    const file = argv.slice(1).find((x) => extname(x).toLowerCase() === '.khfonti')
    if (!file) return
    if (!porta) { attesa = argv; return }
    try {
      const r = await chiama<{ versione: string; aggiunte: string[]; tolte: string[] }>('POST', '/api/fonti', new Uint8Array(readFileSync(file)))
      await dialog.showMessageBox({ type: 'info', title: 'KomaHwa', message: `Fonti aggiornate alla versione ${r.versione}`, detail: [r.aggiunte.length && `Aggiunte: ${r.aggiunte.join(', ')}.`, r.tolte.length && `Tolte: ${r.tolte.join(', ')}.`].filter(Boolean).join('\n') })
    } catch (e) { await dialog.showMessageBox({ type: 'error', title: 'KomaHwa', message: 'Fonti non aggiornate', detail: e instanceof Error ? e.message : String(e) }) }
  }

  // ---- Ciò che l'interfaccia può chiedere
  const dallApp = (e: { senderFrame: IpcMainInvokeEvent['senderFrame'] }) => !!porta && !!e.senderFrame && !e.senderFrame.parent && URL.canParse(e.senderFrame.url) && new URL(e.senderFrame.url).origin === origine()
  const dalPrimo = (e: IpcMainInvokeEvent) => e.senderFrame?.url.split(/[?#]/)[0] === PRIMO
  const ascolta = (nome: string, chi: (e: IpcMainInvokeEvent) => boolean, f: (...a: unknown[]) => unknown) => ipcMain.handle('kh:' + nome, (e, ...a) => { if (!chi(e)) throw new Error('Richiesta non ammessa'); return f(...a) })
  const preferenze = (): Preferenze => ({ avvio: app.getLoginItemSettings(AVVIO).launchItems.some((x) => x.name === AVVIO.name && x.enabled), notifiche: config.notifiche })
  ascolta('preferenze', dallApp, preferenze)
  ascolta('cambia', dallApp, (x) => {
    const p = x as Partial<Preferenze>
    if (typeof p?.notifiche === 'boolean') cambia({ notifiche: p.notifiche })
    if (typeof p?.avvio === 'boolean' && app.isPackaged) app.setLoginItemSettings({ ...AVVIO, openAtLogin: p.avvio, enabled: p.avvio })
    return preferenze()
  })
  ascolta('apriCartella', dallApp, async () => { const e = await shell.openPath(config.archivio!); if (e) throw new Error('La cartella dell’archivio non è raggiungibile') })
  ascolta('cambiaCartella', dallApp, async () => {
    const r = await dialog.showOpenDialog(finestra!, { title: 'Dove si trova adesso l’archivio?', defaultPath: config.archivio!, properties: ['openDirectory', 'createDirectory'] }), nuova = r.filePaths[0]
    if (!nuova || nuova === config.archivio) return null
    const piena = (await chiama<unknown[]>('GET', '/api/serie')).length > 0, no = await controllaCartella(nuova, vietate, piena)
    if (no) return no
    if (!await accetta(nuova, finestra)) return null
    const prima = config.archivio!
    await fermaMotore(); cambia({ archivio: nuova })
    try { await avviaMotore() } catch (e) { cambia({ archivio: prima }); await avviaMotore(); void finestra?.loadURL(origine() + '/impostazioni'); return e instanceof Error ? e.message : String(e) }
    void finestra?.loadURL(origine() + '/impostazioni'); return null
  })
  ascolta('apriSito', dallApp, async (sito, indirizzo) => {
    const f = (await chiama<{ fonti: InfoFonte[] }>('GET', '/api/fonti')).fonti.find((x) => x.id === sito)
    if (!f?.inizio || !f.domini) throw new Error('Questo sito non si può aprire dall’app')
    let s = siti.get(f.id)
    if (!s) { s = creaFinestraSito({ fonte: { id: f.id, nome: f.nome, inizio: f.inizio, domini: f.domini, ...(f.nellaPagina && { nellaPagina: true }) }, origine: origine(), icona: ICONA, fondo: fondo(), sicura: SICURA, chiama, recinta, libreria: apri, chiusa: () => siti.delete(f.id) }); siti.set(f.id, s) }
    s.apri(typeof indirizzo === 'string' ? indirizzo : undefined)
  })
  ipcMain.on('kh:sito', (e, c) => { if (dallApp(e)) [...siti.values()].find((s) => s.barra === e.sender)?.comando(c as ComandoSito | 'stato') })

  // ---- Primo avvio: una domanda sola
  const avviso = (cartella: string): Avviso => ({ cartella, sincronizza: sincronizzata(cartella, process.env) })
  async function accetta(cartella: string, w?: BrowserWindow) {
    const s = sincronizzata(cartella, process.env)
    if (!s) return true
    const o = { type: 'warning' as const, title: 'KomaHwa', message: `Questa cartella è sincronizzata con ${s}`, detail: 'Un archivio di manga pesa molti GB: riempirebbe lo spazio online e rallenterebbe il PC.', buttons: ['Usala lo stesso', 'Annulla'], defaultId: 1, cancelId: 1 }
    return (w ? await dialog.showMessageBox(w, o) : await dialog.showMessageBox(o)).response === 0
  }
  let scelta = '', primo: BrowserWindow | undefined
  function primoAvvio(): Promise<void> {
    scelta = config.archivio ?? proposta(app.getPath('documents'), homedir(), process.env)
    return new Promise((fatto) => {
      const w = primo = new BrowserWindow({ width: 620, height: 560, resizable: false, maximizable: false, title: 'KomaHwa', icon: ICONA, backgroundColor: fondo(), webPreferences: SICURA })
      w.setMenuBarVisibility(false); w.webContents.on('will-navigate', (e) => e.preventDefault()); w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      w.on('closed', () => { primo = undefined; if (!porta && !uscita) void esci(); fatto() }); void w.loadURL(PRIMO)
    })
  }
  ascolta('primo:proposta', dalPrimo, () => avviso(scelta))
  ascolta('primo:scegli', dalPrimo, async () => { const r = await dialog.showOpenDialog(primo!, { title: 'Dove tenere i capitoli', defaultPath: dirname(scelta), properties: ['openDirectory', 'createDirectory'] }); if (!r.filePaths[0]) return null; scelta = r.filePaths[0]; return avviso(scelta) })
  ascolta('primo:conferma', dalPrimo, async () => {
    const no = await controllaCartella(scelta, vietate, false)
    if (no) return no
    const prima = config.archivio
    cambia({ archivio: scelta })
    try { await avviaMotore() } catch (e) { config = { ...config }; if (prima) cambia({ archivio: prima }); else { delete config.archivio; salvaConfig(FILE, config) } return e instanceof Error ? e.message : String(e) }
    apri(); primo?.close(); return null
  })

  // ---- Avvio
  vassoio = new Tray(ICONA); vassoio.setToolTip('KomaHwa'); vassoio.on('click', () => apri())
  vassoio.setContextMenu(Menu.buildFromTemplate([
    { label: 'Apri KomaHwa', click: () => apri() }, { label: 'Controlla nuove uscite', click: () => { if (porta) void chiama('POST', '/api/novita/controlla').catch((e) => annota(`${e}\n`)) } }, { type: 'separator' }, { label: 'Esci', click: () => void esci() },
  ]))
  if (!config.archivio) await primoAvvio()
  else { try { await avviaMotore(); if (!process.argv.includes(NASCOSTA)) apri() } catch (e) { fallito(e) } }
  await installaFonti(attesa.length ? attesa : process.argv)
}
