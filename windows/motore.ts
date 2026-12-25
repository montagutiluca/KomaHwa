import { creaMotore } from '../motore/index.ts'
import type { Novita } from '../motore/uscite.ts'

// Il motore in un processo a parte: se si blocca non trascina con sé la finestra.
export type AlMotore = { tipo: 'avvia'; dati: string; archivio: string; porta: number; gettone: string; web: string } | { tipo: 'cestinato'; n: number; errore?: string } | { tipo: 'chiudi' }
export type DalMotore = { tipo: 'pronto'; porta: number } | { tipo: 'errore'; messaggio: string } | { tipo: 'cestina'; n: number; percorso: string } | { tipo: 'uscite'; novita: Novita[] }

const porta = process.parentPort, manda = (m: DalMotore) => porta.postMessage(m), attese = new Map<number, { si(): void; no(e: Error): void }>()
let motore: Awaited<ReturnType<typeof creaMotore>> | undefined, n = 0, qui = 0

async function avvia(a: Extract<AlMotore, { tipo: 'avvia' }>) {
  motore = await creaMotore({
    riavvia: () => { void motore!.chiudi().then(() => avvia({ ...a, porta: qui })).catch((e) => { console.error(e); process.exit(1) }) }, // se non riesce, l'app fa ripartire il processo
    ambiente: { dati: a.dati, archivio: a.archivio, porta: a.porta, host: '127.0.0.1', password: false }, gettone: a.gettone, web: a.web, uscite: (novita) => manda({ tipo: 'uscite', novita }),
    cestinoDiSistema: (percorso) => new Promise((si, no) => { attese.set(++n, { si, no }); manda({ tipo: 'cestina', n, percorso }) }),
  })
  const ascolta = (p: number) => motore!.app.listen({ port: p, host: '127.0.0.1' })
  try { await ascolta(a.porta) } catch (e) { if (!a.porta || (e as NodeJS.ErrnoException).code !== 'EADDRINUSE' && (e as NodeJS.ErrnoException).code !== 'EACCES') throw e; await ascolta(0) }
  qui = (motore.app.server.address() as { port: number }).port; manda({ tipo: 'pronto', porta: qui })
}
porta.on('message', ({ data }: { data: AlMotore }) => {
  if (data.tipo === 'avvia') avvia(data).catch((e) => { console.error(e); manda({ tipo: 'errore', messaggio: e instanceof Error ? e.message : String(e) }) })
  else if (data.tipo === 'cestinato') { const x = attese.get(data.n); attese.delete(data.n); data.errore === undefined ? x?.si() : x?.no(new Error(data.errore)) }
  else void (motore?.chiudi() ?? Promise.resolve()).catch((e) => console.error(e)).then(() => process.exit(0))
})
