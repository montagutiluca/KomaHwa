import type { SerieTrovata, Sito } from '../comune/tipi.ts'
import { altriNomi, provaNomi } from './altri-nomi.ts'
import { fallito, type ErroreSito } from './aggiornamento.ts'

/** Cosa succede su un sito durante la ricerca. `cerco`: riprova con gli altri nomi della serie. */
export type Passo<T extends SerieTrovata = SerieTrovata> = { sito: Sito; stato: 'cerco' | 'trovata' | 'vuota' | 'errore'; trovate?: T[]; messaggio?: string }

/** Chiede a tutti i siti insieme e racconta ogni risposta appena arriva. Dopo `attesa`, o prima se hanno risposto tutti, chi non ha la serie prova gli altri nomi. */
export async function cercaPassi(q: string, siti: Sito[], cerca: (sito: Sito, q: string) => Promise<SerieTrovata[] | ErroreSito>, passo: (p: Passo) => void, { attesa = 2500, fermo = () => false }: { attesa?: number; fermo?: () => boolean } = {}): Promise<void> {
  const trovate: SerieTrovata[] = []
  const primi = siti.map(async (sito) => {
    const x = await cerca(sito, q); if (fallito(x)) { passo({ sito, stato: 'errore', messaggio: x.messaggio }); return null }
    trovate.push(...x); passo({ sito, stato: x.length ? 'trovata' : 'vuota', trovate: x }); return x
  })
  let t: NodeJS.Timeout | undefined
  const pronti = Promise.race([Promise.all(primi), new Promise((ok) => { t = setTimeout(ok, attesa) })])
  try {
    await Promise.all(siti.map(async (sito, i) => {
      const mie = await primi[i]; await pronti
      const altri = mie && !fermo() ? altriNomi(q, trovate, [sito]) : undefined; if (!altri) return
      passo({ sito, stato: 'cerco' })
      const nuove = (await provaNomi(altri.nomi, async (n) => { if (fermo()) return null; const x = await cerca(sito, n); return fallito(x) ? null : x })).filter((n) => !mie!.some((m) => m.ref === n.ref))
      trovate.push(...nuove); passo({ sito, stato: mie!.length || nuove.length ? 'trovata' : 'vuota', trovate: nuove })
    }))
  } finally { clearTimeout(t) }
}
