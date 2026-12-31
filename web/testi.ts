/** L'indirizzo cambia con la copertina: il browser la tiene in memoria, e un numero di serie può tornare dopo un'eliminazione. */
export function indirizzoCopertina(s: { id: number; copertina?: string | null }): string {
  let h = 5381; for (const c of s.copertina ?? '') h = (h * 33 ^ c.codePointAt(0)!) >>> 0
  return `/api/serie/${s.id}/copertina?v=${h.toString(36)}`
}

/** Quanti capitoli ha una sorgente: il solo ultimo numero farebbe credere che li abbia tutti. */
export const quantiCapitoli = (p: { totale: number; ultimo?: string } | undefined) => !p?.ultimo ? 'Nessun capitolo' : p.totale === 1 ? `Solo il capitolo ${p.ultimo}` : `${p.totale} capitoli, ultimo ${p.ultimo}`

/** I capitoli con più copie salvate nella stessa lingua. */
export const quantiDoppi = (c: { copie: { lingua: string; stato: string }[] }[]) => c.filter(({ copie }) => { const l = copie.filter((k) => k.stato === 'archiviata').map((k) => k.lingua); return new Set(l).size < l.length }).length

/** Le pagine a gruppi: `pagina` è la prima del gruppo, `nome` va dal suo primo capitolo all'ultimo. */
export const gruppiPagine = (numeri: string[], perPagina: number, salto: number) => Array.from({ length: Math.ceil(numeri.length / (perPagina * salto)) }, (_, i) => { const n = perPagina * salto, g = numeri.slice(i * n, (i + 1) * n); return { pagina: i * salto, nome: g.length > 1 ? `${g[0]}–${g.at(-1)}` : g[0]! } })

const TAG: Record<string, string> = { action: 'Azione', adventure: 'Avventura', comedy: 'Commedia', drama: 'Drammatico', fantasy: 'Fantasy', 'full color': 'A colori', historical: 'Storico', horror: 'Horror', 'long strip': 'Formato verticale', magic: 'Magia', 'martial arts': 'Arti marziali', military: 'Militare', monsters: 'Mostri', murim: 'Murim', music: 'Musica', mystery: 'Mistero', philosophical: 'Filosofico', police: 'Polizia', psychological: 'Psicologico', reincarnation: 'Reincarnazione', regression: 'Regressione', revenge: 'Vendetta', romance: 'Sentimentale', 'school life': 'Vita scolastica', 'sci-fi': 'Fantascienza', 'slice of life': 'Vita quotidiana', sports: 'Sport', supernatural: 'Soprannaturale', survival: 'Sopravvivenza', thriller: 'Thriller', 'time travel': 'Viaggi nel tempo', tragedy: 'Tragedia', 'video games': 'Videogiochi', 'award winning': 'Premiato', adaptation: 'Adattamento', animals: 'Animali', cooking: 'Cucina', demons: 'Demoni', ghosts: 'Fantasmi', medical: 'Medico', superhero: 'Supereroi', villainess: 'Cattiva protagonista' }
/** I generi più comuni in italiano; gli altri restano come li scrive il sito. */
export const nomeTag = (t: string) => TAG[t.toLowerCase()] ?? t

/** Il sito con la copertina più grande, se batte tutte le altre. */
export function piuDefinita(c: { sito: string; larghezza: number; altezza: number }[]): string | undefined {
  const [a, b] = c.map((x) => ({ sito: x.sito, punti: x.larghezza * x.altezza })).sort((x, y) => y.punti - x.punti)
  return a && b && a.punti > b.punti ? a.sito : undefined
}

/** Un tempo a occhio: con `ancora`, quanto manca. */
export function durata(s: number, ancora = false): string {
  const m = Math.max(1, Math.round(s / 60)), mezze = Math.round(m / 30), h = mezze >> 1
  const t = m < 50 ? m === 1 ? 'un minuto' : `${m > 10 ? Math.round(m / 5) * 5 : m} minuti` : `${h === 1 ? 'un’ora' : `${h} ore`}${mezze % 2 ? ' e mezza' : ''}`
  return ancora ? `ancora ${t} circa` : `ci vuole circa ${t}`
}
