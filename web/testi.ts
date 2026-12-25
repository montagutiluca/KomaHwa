/** L'indirizzo cambia con la copertina: il browser la tiene in memoria, e un numero di serie può tornare dopo un'eliminazione. */
export function indirizzoCopertina(s: { id: number; copertina?: string | null }): string {
  let h = 5381; for (const c of s.copertina ?? '') h = (h * 33 ^ c.codePointAt(0)!) >>> 0
  return `/api/serie/${s.id}/copertina?v=${h.toString(36)}`
}

/** Quanti capitoli ha una sorgente: il solo ultimo numero farebbe credere che li abbia tutti. */
export const quantiCapitoli = (p: { totale: number; ultimo?: string } | undefined) => !p?.ultimo ? 'Nessun capitolo' : p.totale === 1 ? `Solo il capitolo ${p.ultimo}` : `${p.totale} capitoli, ultimo ${p.ultimo}`

/** I capitoli con più copie salvate nella stessa lingua. */
export const quantiDoppi = (c: { copie: { lingua: string; stato: string }[] }[]) => c.filter(({ copie }) => { const l = copie.filter((k) => k.stato === 'archiviata').map((k) => k.lingua); return new Set(l).size < l.length }).length
