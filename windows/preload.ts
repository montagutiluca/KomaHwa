import { contextBridge, ipcRenderer } from 'electron'
import type { Ponte, PontePrimo, StatoSito } from './ponte.ts'

const chiedi = (c: string) => (...a: unknown[]) => ipcRenderer.invoke('kh:' + c, ...a)
const primo: PontePrimo = { proposta: chiedi('primo:proposta'), scegli: chiedi('primo:scegli'), conferma: chiedi('primo:conferma') }
const app: Ponte = {
  preferenze: chiedi('preferenze'), cambia: chiedi('cambia'), apriCartella: chiedi('apriCartella'), cambiaCartella: chiedi('cambiaCartella'), apriSito: chiedi('apriSito'),
  statoSito(f) { const g = (_: unknown, s: StatoSito) => f(s); ipcRenderer.on('kh:stato', g); ipcRenderer.send('kh:sito', 'stato'); return () => { ipcRenderer.off('kh:stato', g) } },
  comandoSito: (c) => ipcRenderer.send('kh:sito', c),
}
contextBridge.exposeInMainWorld('komahwa', location.protocol === 'file:' ? primo : app)
