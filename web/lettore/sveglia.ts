type Blocco = { release(): Promise<unknown> }
/** Senza toccare nulla per questo tempo, lo schermo può spegnersi come al solito. */
export const FERMO = 10 * 60_000

export function creaSveglia({ chiedi, ora }: { chiedi(): Promise<Blocco>; ora(): number }) {
  let blocco: Blocco | null = null, chiede = false, chiusa = false, ultima = 0
  const lascia = () => { void blocco?.release().catch(() => {}); blocco = null }
  return {
    /** Un tocco, un tasto o uno scorrimento, anche automatico. */
    mossa() {
      ultima = ora(); if (blocco || chiede || chiusa) return
      chiede = true
      chiedi().then((b) => { blocco = b; if (chiusa) lascia() }, () => { /* batteria scarica o browser che non lo permette */ }).finally(() => { chiede = false })
    },
    guarda() { if (ora() - ultima >= FERMO) lascia() },
    /** Il browser lo toglie da solo quando la pagina si nasconde. */
    persa() { blocco = null },
    chiudi() { chiusa = true; lascia() },
  }
}
