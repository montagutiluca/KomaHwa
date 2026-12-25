import type { Nas } from './consegna.ts'

declare const chrome: any
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, indirizzo = $<HTMLInputElement>('indirizzo'), chiave = $<HTMLInputElement>('chiave'), esito = $('esito'), salva = $<HTMLButtonElement>('salva')
const dillo = (testo: string, male = false) => { esito.textContent = testo; esito.className = male ? 'nota err' : 'nota ok' }

const prima = (await chrome.storage.local.get('nas')).nas as Nas | undefined
if (prima) { indirizzo.value = prima.indirizzo; chiave.value = prima.chiave }
$<HTMLFormElement>('modulo').onsubmit = async (e) => {
  e.preventDefault(); const u = new URL(indirizzo.value.trim()), nas: Nas = { indirizzo: u.origin, chiave: chiave.value.trim() }
  if (!/^https?:$/.test(u.protocol)) return dillo('L’indirizzo deve cominciare con http:// o https://', true)
  // Il permesso si chiede solo per il NAS, e solo qui: il browser vuole che parta dal clic. La porta non si può indicare.
  if (!await chrome.permissions.request({ origins: [`${u.protocol}//${u.hostname}/*`] })) return dillo('Senza il permesso per il NAS non posso mandare i capitoli.', true)
  salva.disabled = true
  const r = await chrome.runtime.sendMessage({ prova: nas }) as { ok: boolean; testo: string }
  if (r.ok) { await chrome.storage.local.set({ nas }); indirizzo.value = nas.indirizzo }
  dillo(r.testo, !r.ok); salva.disabled = false
}
