import { creaCoda, finita, type Messaggio, type Voce } from './coda.ts'
import { Annullato, clic, creaFile, GiaInLista, provaCollegamento, type Attrezzi, type Nas } from './consegna.ts'

declare const chrome: any
const attendi = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const file = creaFile(), ferma = new Map<number, AbortController>()
/** L'elenco resta sul disco: dopo una chiusura si vede che cosa è rimasto a metà. */
const pronta = (async () => creaCoda((await chrome.storage.local.get('coda')).coda ?? [], (coda: Voce[]) => { void chrome.storage.local.set({ coda }) }))()
// Il browser ferma l'estensione dopo 30 secondi senza eventi: un'immagine lenta può metterci di più.
setInterval(() => { if (ferma.size) void chrome.runtime.getPlatformInfo() }, 20_000)
const attrezzi = (nas: Nas, o: Pick<Attrezzi, 'passo' | 'inFila' | 'noto' | 'segnale' | 'daPagina'> = {}): Attrezzi => ({
  nas, attendi, file, rete: (u, x) => fetch(u, x), ...o,
  memoria: { leggi: async (k) => (await chrome.storage.session.get(k))[k], scrivi: (k, v) => v === undefined ? chrome.storage.session.remove(k) : chrome.storage.session.set({ [k]: v }) },
})

// ---- Funzioni eseguite dentro la pagina: non vedono nulla di questo file
const quantiRiquadri = (s: string) => document.querySelectorAll(s).length
async function mostraRiquadro(s: string, i: number) {
  const e = document.querySelectorAll(s)[i], visibile = () => { const m = e?.querySelector('img'); return !!m?.complete && !!m.naturalWidth }
  if (visibile()) return 'ok'
  e?.scrollIntoView({ block: 'start', behavior: 'instant' })
  for (let n = 0; n < 50; n++) { await new Promise((r) => setTimeout(r, 400)); if (visibile()) return 'ok'; if (document.hidden) return 'nascosta' } // in una scheda nascosta le immagini non compaiono
  return 'no'
}
/** I byte passano come testo: fra pagina ed estensione viaggia solo JSON. */
async function prendi(u: string, origine: string) {
  if (location.origin !== origine) throw new Error('altra pagina')
  const r = await fetch(u, { signal: AbortSignal.timeout(60_000) }), b = new Uint8Array(await r.arrayBuffer()); let t = ''
  for (let i = 0; i < b.length; i += 32_768) t += String.fromCharCode(...b.subarray(i, i + 32_768))
  return { stato: r.status, testo: btoa(t) }
}
function avviso(testo: string, male: boolean, resta: boolean) {
  document.getElementById('komahwa-avviso')?.remove()
  const d = document.createElement('div'); d.id = 'komahwa-avviso'; const o = d.attachShadow({ mode: 'closed' }), b = document.createElement('div')
  b.setAttribute('role', male ? 'alert' : 'status'); b.textContent = (male ? 'KomaHwa, non salvato: ' : 'KomaHwa: ') + testo
  // Colori di sistema: seguono il tema chiaro o scuro del browser.
  b.style.cssText = 'all:initial;color-scheme:light dark;position:fixed;z-index:2147483647;right:16px;top:16px;max-width:min(360px,calc(100vw - 32px));box-sizing:border-box;padding:14px 16px;border:1px solid GrayText;border-radius:10px;background:Canvas;color:CanvasText;font:15px/1.45 system-ui,sans-serif'
  o.append(b); document.documentElement.append(d); if (!resta) setTimeout(() => d.remove(), male ? 12_000 : 6000)
}

const NOME = 'Salva con KomaHwa'
chrome.action.onClicked.addListener(async (tab: { id: number; url?: string; title?: string; windowId: number }) => {
  // Prima di ogni attesa: il browser apre il pannello solo in risposta diretta al clic.
  void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {})
  const coda = await pronta, nas = (await chrome.storage.local.get('nas')).nas as Nas | undefined
  if (!nas) return chrome.runtime.openOptionsPage()
  const dentro = async <A extends unknown[], T>(func: (...a: A) => T, ...args: A) => (await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args }))[0].result as Awaited<T>
  const segno = (text: string) => chrome.action.setBadgeText({ tabId: tab.id, text }).catch(() => {}), dillo = (t: string, male = false, resta = false) => dentro(avviso, t, male, resta).then(() => true, () => false)
  void chrome.action.setBadgeText({ text: '' }); void chrome.action.setTitle({ title: NOME })
  let voce = 0, resta = false; const alt = new AbortController(), ora = (x: Partial<Voce>) => { if (voce) coda.cambia(voce, x) }
  try {
    await segno('…')
    const p = {
      indirizzo: tab.url ?? '', html: () => dentro(() => document.documentElement.outerHTML),
      async scorri(s: string) {
        const n = await dentro(quantiRiquadri, s); void dillo('scorro la pagina per far comparire le immagini. Resta su questa scheda finché ho finito.')
        for (let i = 0; i < n; i++) {
          alt.signal.throwIfAborted(); ora({ stato: 'scorre', fatte: i, totale: n }); await segno(`${i + 1}↓`)
          let r = await dentro(mostraRiquadro, s, i)
          if (r === 'nascosta') { ora({ stato: 'nascosta' }); await segno('II') }
          while (r === 'nascosta') { await attendi(1500); alt.signal.throwIfAborted(); r = await dentro(mostraRiquadro, s, i) } // riprende quando la scheda torna davanti
          ora({ stato: 'scorre' })
          if (r !== 'ok') throw new Error(`la pagina ${i + 1} non compare. Ricarica la scheda e riprova.`)
        }
      },
    }
    // La pagina può essere cambiata senza ricaricarsi: vale l'indirizzo di adesso.
    p.indirizzo = await dentro(() => location.href)
    const t = await clic(p, attrezzi(nas, {
      segnale: alt.signal,
      async daPagina(u) { const { stato, testo } = await dentro(prendi, u, new URL(p.indirizzo).origin); return { stato, byte: Uint8Array.from(atob(testo), (c) => c.charCodeAt(0)) } },
      noto({ sito, resta: r, ...x }) { resta ||= !!r; if (sito) { voce = coda.aggiungi({ indirizzo: p.indirizzo, titolo: tab.title || p.indirizzo, sito, scheda: tab.id }); ferma.set(voce, alt) } else ora({ ...x, stato: 'legge', fatte: 0, totale: 0 }) },
      passo({ fatte, totale }) { ora({ stato: 'salva', fatte, totale }); void segno(`${fatte}/${totale}`); if (!fatte) void dillo(resta ? 'salvo il capitolo. Lascia aperta questa scheda fino alla fine.' : 'salvo il capitolo. Puoi chiudere la scheda, ma non il browser.') },
      inFila(n) { ora({ stato: 'fila' }); void segno('fila'); void dillo(`in fila, ${n === 1 ? 'c’è un capitolo' : `ci sono ${n} capitoli`} di questo sito prima. ${resta ? 'Lascia aperta questa scheda fino alla fine.' : 'Puoi chiudere la scheda, ma non il browser.'}`) },
    }))
    ora({ stato: 'fatto', testo: t }); await segno('OK'); await dillo(t)
  } catch (e) {
    if (e instanceof GiaInLista) return void dillo(e.message)
    if (e instanceof Annullato || alt.signal.aborted) { ora({ stato: 'annullato' }); await segno(''); return void dillo('annullato. Se premi di nuovo l’icona, riprende da dove era.') }
    const t = e instanceof Error ? e.message : String(e)
    ora({ stato: 'errore', testo: t }); await segno('!')
    // Scheda chiusa o su un altro sito: l'errore resta sull'icona, finché non la si preme di nuovo.
    if (!await dillo(t, true)) { await chrome.action.setBadgeText({ text: '!' }); await chrome.action.setTitle({ title: `KomaHwa, non salvato: ${t} (${tab.title ?? tab.url})` }) }
  } finally { ferma.delete(voce) }
})
chrome.runtime.onMessage.addListener((m: { prova: Nas } | Messaggio, _: unknown, rispondi: (r: { ok: boolean; testo?: string }) => void) => {
  if (!('prova' in m)) {
    void pronta.then(async (coda) => {
      if ('annulla' in m) { const f = ferma.get(m.annulla); if (f) f.abort(); else if (coda.voci().some((v) => v.id === m.annulla && !finita(v))) coda.cambia(m.annulla, { stato: 'interrotto' }) }
      if ('togli' in m) coda.togli(m.togli)
      if ('pulisci' in m) coda.togliFinite()
      if ('vai' in m) { const v = coda.voci().find((x) => x.id === m.vai), s = v && await chrome.tabs.update(v.scheda, { active: true }).catch(() => null); if (s) await chrome.windows.update(s.windowId, { focused: true }) }
      if ('sveglia' in m) await chrome.storage.local.set({ coda: coda.voci() })
      rispondi({ ok: true })
    }); return true
  }
  provaCollegamento(attrezzi(m.prova)).then((testo) => rispondi({ ok: true, testo }), (e: Error) => rispondi({ ok: false, testo: e.message.replace(' Il capitolo non è stato salvato.', '') })); return true
})
