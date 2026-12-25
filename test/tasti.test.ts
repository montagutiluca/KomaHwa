import { test } from 'node:test'
import assert from 'node:assert/strict'
import { azioneDi, cambiaTasto, nomeTasto, PREDEFINITI } from '../web/lettore/tasti.ts'

const t = (key: string, x: object = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, ...x })
test('un tasto porta alla sua azione, maiuscole comprese; con Ctrl o Alt resta al browser', () => {
  assert.equal(azioneDi(PREDEFINITI, t('m')), 'comandi'); assert.equal(azioneDi(PREDEFINITI, t('M')), 'comandi'); assert.equal(azioneDi(PREDEFINITI, t(' ')), 'auto'); assert.equal(azioneDi(PREDEFINITI, t('r', { ctrlKey: true })), null); assert.equal(azioneDi(PREDEFINITI, t('q')), null)
})
test('cambiare un tasto: quello già usato passa alla nuova azione e l’altra resta senza', () => {
  const x = cambiaTasto(PREDEFINITI, 'intero', 'm')!; assert.equal(azioneDi(x, t('m')), 'intero'); assert.equal(x.comandi, ''); assert.equal(azioneDi(x, t('')), null); assert.equal(PREDEFINITI.comandi, 'm')
})
test('Tab, Esc, Invio e i soli modificatori non si possono assegnare', () => { for (const k of ['Tab', 'Escape', 'Enter', 'Shift', 'Control', 'Alt', 'Meta', 'F5']) assert.equal(cambiaTasto(PREDEFINITI, 'auto', k), null, k) })
test('nomi leggibili', () => { assert.deepEqual(['m', ' ', 'ArrowLeft', '+', ''].map(nomeTasto), ['M', 'Spazio', 'Freccia sinistra', '+', 'Nessuno']) })
