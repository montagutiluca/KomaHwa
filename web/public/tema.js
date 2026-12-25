// Prima del resto, per non mostrare un lampo del tema sbagliato.
(() => { const t = localStorage.getItem('kh_tema'); document.documentElement.dataset.tema = t === 'chiaro' || t === 'scuro' ? t : matchMedia('(prefers-color-scheme: dark)').matches ? 'scuro' : 'chiaro' })()
