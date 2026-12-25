// Estrae i tracciati dei caratteri usati nel logo, così le icone non dipendono dai font installati.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import opentype from 'opentype.js'
const cerca = (font, ch) => {
  const dir = `node_modules/@fontsource/${font}/files`
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.woff'))) {
    const b = readFileSync(`${dir}/${f}`)
    try {
      const o = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
      if (o.charToGlyphIndex(ch) > 0) return o
    } catch {}
  }
  throw new Error(`${ch} assente in ${font}`)
}
const glifo = (font, ch) => {
  const o = cerca(font, ch), g = o.charToGlyph(ch), k = 1000 / o.unitsPerEm
  const p = g.getPath(0, 0, 1000), b = p.getBoundingBox()
  return { d: p.toPathData(2), x: b.x1, y: b.y1, w: b.x2 - b.x1, h: b.y2 - b.y1, passo: g.advanceWidth * k }
}
const out = { man: glifo('yuji-syuku', '漫'), ga: glifo('yuji-syuku', '画'), gaNero: glifo('dela-gothic-one', '画'), scritta: [...'KomaHwa'].map((c) => glifo('dela-gothic-one', c)) }
writeFileSync('src/glifi.json', JSON.stringify(out))
console.log(Object.entries(out).map(([k, v]) => k + ' ' + JSON.stringify(v).length).join('\n'))
