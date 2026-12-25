import type { Ponte } from '../windows/ponte.ts'

/** L'app Windows che contiene l'interfaccia; nel browser non c'è. */
export const app = (window as { komahwa?: Ponte }).komahwa
