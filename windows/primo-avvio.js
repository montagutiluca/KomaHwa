const $ = (id) => document.getElementById(id), scuro = matchMedia('(prefers-color-scheme: dark)')
const tema = () => { document.documentElement.dataset.tema = scuro.matches ? 'scuro' : 'chiaro' }
const mostra = (e, t) => { e.hidden = !t; e.textContent = t ?? '' }
const scrivi = (a) => { if (!a) return; $('cartella').textContent = a.cartella; mostra($('errore')); mostra($('nota'), a.sincronizza && `Questa cartella è sincronizzata con ${a.sincronizza}: i capitoli riempirebbero lo spazio online. Meglio sceglierne un’altra.`); $('inizia').disabled = false }
tema(); scuro.addEventListener('change', tema)
komahwa.proposta().then(scrivi)
$('scegli').onclick = async () => scrivi(await komahwa.scegli())
$('inizia').onclick = async () => {
  $('inizia').disabled = $('scegli').disabled = true; $('inizia').textContent = 'Preparo l’archivio…'; mostra($('errore'))
  const no = await komahwa.conferma().catch((e) => String(e))
  if (no) { mostra($('errore'), no); $('inizia').disabled = $('scegli').disabled = false; $('inizia').textContent = 'Inizia' }
}
