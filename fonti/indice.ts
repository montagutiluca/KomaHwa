import { creaAsura } from './asura.ts'
import { creaAtsumaru } from './atsumaru.ts'
import { creaDeathToll } from './deathtoll.ts'
import { creaDrake } from './drake.ts'
import { creaFlame } from './flame.ts'
import { creaGenz } from './genz.ts'
import { creaHive } from './hive.ts'
import * as loghi from './loghi.ts'
import { catturaMadara, creaMadara } from './madara.ts'
import { creaMangaDex } from './mangadex.ts'
import { creaMangaReader } from './mangareader.ts'
import { creaStoneScape } from './stonescape.ts'
import { creaTapas } from './tapas.ts'
import { catturaTappytoon, creaTappytoon } from './tappytoon.ts'
import type { Pacchetto } from './tipi.ts'
import { catturaWebtoon, creaWebtoon } from './webtoon.ts'

// Contenuto del pacchetto delle fonti. A ogni pubblicazione si alza `versione` (anno.mese.giorno, più un numero se serve).
// Regole: un `id` non cambia mai, neppure se il sito cambia indirizzo; i `ref` non contengono il dominio;
// da qui si importa solo da `comune/`, e da `motore/` solo tipi.
const pacchetto: Pacchetto = {
  versione: '2026.12.25.6', contratto: 1,
  fonti: [
    { id: 'flame', nome: 'Flame', modo: 'auto', logo: loghi.flame, crea: (c) => creaFlame(c.rete, c.ora) },
    { id: 'mangadex', nome: 'MangaDex', modo: 'auto', logo: loghi.mangadex, crea: (c) => creaMangaDex(c.rete, c) },
    { id: 'drake', nome: 'Drake', modo: 'auto', logo: loghi.drake, crea: (c) => creaDrake(c.rete) },
    { id: 'atsumaru', nome: 'Atsumaru', modo: 'auto', logo: loghi.atsumaru, crea: (c) => creaAtsumaru(c.rete) },
    { id: 'gdscans', nome: 'GD Scans', modo: 'auto', logo: loghi.gdscans, crea: (c) => creaMadara(c.rete, c.ora, { sito: 'gdscans', base: 'https://gdscans.com', percorso: 'manga', ajax: true }) },
    { id: 'tritinia', nome: 'Tritinia', modo: 'auto', logo: loghi.tritinia, crea: (c) => creaMadara(c.rete, c.ora, { sito: 'tritinia', base: 'https://tritinia.org', percorso: 'manga', ajax: true }) },
    { id: 'manhuaplus', nome: 'ManhuaPlus', modo: 'auto', logo: loghi.manhuaplus, crea: (c) => creaMadara(c.rete, c.ora, { sito: 'manhuaplus', base: 'https://manhuaplus.com', percorso: 'manga', ajax: false }) },
    { id: 'thunder', nome: 'Thunder Scans', modo: 'auto', logo: loghi.thunder, crea: (c) => creaMangaReader(c.rete, c.ora, { sito: 'thunder', base: 'https://en-thunderscans.com' }) },
    { id: 'violet', nome: 'Violet Scans', modo: 'auto', logo: loghi.violet, crea: (c) => creaMangaReader(c.rete, c.ora, { sito: 'violet', base: 'https://violetmanga.com' }) },
    { id: 'genz', nome: 'GenzToons', modo: 'auto', logo: loghi.genz, crea: (c) => creaGenz(c.rete) },
    { id: 'deathtoll', nome: 'Death Toll', modo: 'auto', logo: loghi.deathtoll, crea: (c) => creaDeathToll(c.rete, c.ora) },
    { id: 'tapas', nome: 'Tapas', modo: 'auto', logo: loghi.tapas, crea: (c) => creaTapas(c.rete, c.ora) },
    { id: 'webtoon', nome: 'Webtoon', modo: 'mano', logo: loghi.webtoon, crea: (c) => creaWebtoon(c.rete, c.ora), cattura: () => catturaWebtoon() },
    { id: 'tappytoon', nome: 'Tappytoon', modo: 'mano', logo: loghi.tappytoon, crea: (c) => creaTappytoon(c.rete, c.ora), cattura: () => catturaTappytoon() },
    { id: 'asura', nome: 'Asura', modo: 'mano', logo: loghi.asura, cattura: (c) => creaAsura(c.ora) },
    { id: 'hive', nome: 'Hive Toons', modo: 'mano', logo: loghi.hive, cattura: () => creaHive() },
    { id: 'ksgroup', nome: 'KS Scans', modo: 'mano', logo: loghi.ksgroup, cattura: (c) => catturaMadara(c.ora, { sito: 'ksgroup', base: 'https://ksgroupscans.com', percorso: 'manga' }) },
    { id: 'stonescape', nome: 'StoneScape', modo: 'mano', logo: loghi.stonescape, cattura: (c) => creaStoneScape(c.ora) },
  ],
}
export default pacchetto
