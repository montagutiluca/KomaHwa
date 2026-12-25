import { createPublicKey, type KeyObject } from 'node:crypto'

// Chiave pubblica con cui si riconoscono i pacchetti delle fonti. La privata è in `.chiavi/fonti-privata.pem`, fuori da git: chi la perde non può più aggiornare le app già installate.
const PEM = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAl+mEUUtqLTwszF9VLdZ0Kppa+5zYm36Ahkjo1YsTUnw=\n-----END PUBLIC KEY-----'
export const CHIAVE_FONTI: KeyObject | null = PEM ? createPublicKey(PEM) : null
