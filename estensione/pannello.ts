import { TRATTI } from '../web/tratti.ts'
import { finita, riassunto, type Messaggio, type Stato, type Voce } from './coda.ts'

declare const chrome: any
const $ = (id: string) => document.getElementById(id)!, manda = (m: Messaggio) => chrome.runtime.sendMessage(m).catch(() => {})
const icona = (n: keyof typeof TRATTI) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${TRATTI[n]}</svg>`
const ASPETTO: Record<Stato, [classe: string, icona: keyof typeof TRATTI | null, testo: (v: Voce) => string]> = {
  legge: ['', null, () => 'Leggo la pagina'], scorre: ['', null, (v) => v.totale ? `Scorro la pagina, ${v.fatte} di ${v.totale}. Resta sulla scheda` : 'Scorro la pagina. Resta sulla scheda'],
  nascosta: ['avviso', 'attenzione', () => 'In pausa: per scorrere, la scheda deve stare davanti'], fila: ['', null, (v) => `In fila: aspetta gli altri di ${v.sito}`],
  salva: ['', null, (v) => `${v.fatte} di ${v.totale} pagine`], fatto: ['ok', 'spunta', (v) => v.totale ? `Salvato, ${v.totale} pagine` : v.testo ?? 'Fatto'],
  errore: ['male', 'attenzione', (v) => 'Non salvato. ' + (v.testo ?? '')], annullato: ['', null, () => 'Annullato'], interrotto: ['avviso', 'attenzione', () => 'Interrotto: il browser si è chiuso o l’estensione è ripartita'],
}

// Ogni voce tiene il suo elemento: chi usa la tastiera non perde il posto a ogni pagina salvata.
const righe = new Map<number, { li: HTMLLIElement; ora(v: Voce): void }>()
function crea(id: number) {
  const li = document.createElement('li'); let v: Voce
  li.innerHTML = `<div><p class="titolo"></p><p class="sec"></p><p class="stato"></p></div><button class="b solo">${icona('chiudi')}</button><div class="barra" role="progressbar" aria-valuemin="0"><i></i></div><div class="fila"><button class="b mite vai">Vai alla scheda</button><a class="b bordo" target="_blank" rel="noopener">Riapri la pagina</a></div>`
  const q = <T extends HTMLElement>(s: string) => li.querySelector<T>(s)!, [titolo, sec, stato, via, barra, fila, vai, riapri] = [q('.titolo'), q('.sec'), q('.stato'), q('.solo'), q('.barra'), q('.fila'), q('.vai'), q<HTMLAnchorElement>('a')]
  via.onclick = () => manda(finita(v) ? { togli: id } : { annulla: id }); vai.onclick = () => manda({ vai: id })
  return { li, ora(n: Voce) {
    v = n; const [classe, ic, testo] = ASPETTO[v.stato], nome = v.numero ? `${v.titolo}, capitolo ${v.numero}` : v.titolo, misura = v.totale > 0 && (v.stato === 'salva' || v.stato === 'scorre')
    titolo.textContent = v.titolo; sec.textContent = (v.numero ? `Capitolo ${v.numero}, ` : '') + v.sito
    stato.className = 'stato ' + classe; stato.innerHTML = ic ? icona(ic) : ''; stato.append(Object.assign(document.createElement('span'), { textContent: testo(v) }))
    via.setAttribute('aria-label', `${finita(v) ? 'Togli dalla lista' : 'Annulla'}: ${nome}`); via.title = finita(v) ? 'Togli dalla lista' : 'Annulla'
    barra.hidden = !misura; barra.setAttribute('aria-label', nome); barra.setAttribute('aria-valuemax', String(v.totale)); barra.setAttribute('aria-valuenow', String(v.fatte)); (barra.firstElementChild as HTMLElement).style.transform = `scaleX(${v.totale ? v.fatte / v.totale : 0})`
    vai.hidden = v.stato !== 'nascosta'; riapri.hidden = !['errore', 'interrotto', 'annullato'].includes(v.stato); if (/^https:/.test(v.indirizzo)) riapri.href = v.indirizzo
    fila.hidden = vai.hidden && riapri.hidden
  } }
}
function mostra(voci: Voce[]) {
  for (const [id, r] of righe) if (!voci.some((v) => v.id === id)) { r.li.remove(); righe.delete(id) }
  const vive = voci.filter((v) => !finita(v)), finite = voci.filter(finita).reverse()
  for (const [ul, lista] of [[$('vive'), vive], [$('finite'), finite]] as const) {
    lista.forEach((v, i) => { let r = righe.get(v.id); if (!r) righe.set(v.id, r = crea(v.id)); r.ora(v); if (ul.children[i] !== r.li) ul.insertBefore(r.li, ul.children[i] ?? null) }); ul.parentElement!.hidden = !lista.length
  }
  $('vuoto').hidden = voci.length > 0; $('pulisci').hidden = !finite.length
  const t = voci.length ? riassunto(voci) : ''; if ($('riassunto').textContent !== t) $('riassunto').textContent = t
}
$('pulisci').onclick = () => { void manda({ pulisci: true }); $('riassunto').focus() }
chrome.storage.onChanged.addListener((c: { coda?: { newValue?: Voce[] } }, area: string) => { if (area === 'local' && c.coda) mostra(c.coda.newValue ?? []) })
// Sveglia l'estensione: se era stata fermata, segna come interrotto quello che non ha finito.
await manda({ sveglia: true }); mostra((await chrome.storage.local.get('coda')).coda ?? [])
