import { isAbsolute, join, resolve } from 'node:path'

export type Ambiente = { dati: string; archivio: string; porta: number; host: string; password: boolean; /** nomi e indirizzi con cui si apre, oltre a questo computer */ nomi?: string[]; /** l'unico da cui si accettano le testate X-Forwarded */ proxy?: string; /** il nome per l'accesso da fuori: vale solo in https, dal proxy */ nomeHttps?: string }

const LOCALI = new Set(['127.0.0.1', 'localhost', '::1'])

export function leggiAmbiente(env: NodeJS.ProcessEnv): Ambiente {
  const dati = resolve(env.KH_DATI || 'dati')
  const porta = Number(env.KH_PORTA || 4778)
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error('KH_PORTA deve essere un numero fra 1 e 65535')
  const host = env.KH_HOST || '127.0.0.1'
  const a = env.KH_ARCHIVIO, nomeHttps = env.KH_HOST_HTTPS?.trim().toLowerCase()
  if (nomeHttps && !env.KH_PROXY) throw new Error('Con KH_HOST_HTTPS serve anche KH_PROXY: senza, nessuno potrebbe entrare da fuori')
  return { dati, archivio: a ? (isAbsolute(a) ? a : resolve(a)) : join(dati, 'archivio'), porta, host, password: !LOCALI.has(host), nomi: (env.KH_NOMI ?? '').split(',').map((n) => n.trim()).filter(Boolean), ...(env.KH_PROXY && { proxy: env.KH_PROXY }), ...(nomeHttps && { nomeHttps }) }
}
