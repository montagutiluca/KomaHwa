/** Ogni quante ore si controlla, a partire da mezzanotte. */
const OGNI = 3
const alle = (d: Date, ore: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), ore)
/** L'ultimo fra 0, 3, 6… 21, ora locale. */
export const ultimoOrario = (ora: Date): Date => alle(ora, Math.floor(ora.getHours() / OGNI) * OGNI)
export const prossimoOrario = (ora: Date): Date => alle(ora, Math.floor(ora.getHours() / OGNI) * OGNI + OGNI)
