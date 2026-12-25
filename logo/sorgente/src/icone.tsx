import React from "react";
import glifi from "./glifi.json";
import { theme } from "./theme";

type G = { d: string; x: number; y: number; w: number; h: number; passo: number };
export const Glifo: React.FC<{ g: G; x: number; y: number; w: number; h: number; fill: string }> = ({ g, x, y, w, h, fill }) => {
  const s = Math.min(w / g.w, h / g.h);
  return <path d={g.d} fill={fill} transform={`translate(${x + (w - g.w * s) / 2 - g.x * s} ${y + (h - g.h * s) / 2 - g.y * s}) scale(${s})`} />;
};
export type Colori = { fondo: string; segno: string };
const positivo: Colori = { fondo: theme.nero, segno: theme.bianco };
const Base: React.FC<{ c: Colori }> = ({ c }) => <rect width={512} height={512} rx={112} fill={c.fondo} />;

/** A. 漫画 a pennello, in verticale come nell'immagine di riferimento. */
export const IconaManga: React.FC<{ c?: Colori }> = ({ c = positivo }) => (
  <><Base c={c} /><Glifo g={glifi.man} x={120} y={42} w={272} h={222} fill={c.segno} /><Glifo g={glifi.ga} x={132} y={272} w={248} h={196} fill={c.segno} /></>
);
/** B. 画 (in coreano "hwa") costruito con le vignette ("koma"): le quattro centrali sono una tavola. */
export const PEZZI = [
  { id: "barra", x: 88, y: 84, w: 336, h: 40 }, { id: "gambo", x: 236, y: 124, w: 40, h: 42 },
  { id: "v1", x: 160, y: 182, w: 88, h: 88 }, { id: "v2", x: 264, y: 182, w: 88, h: 88 },
  { id: "v3", x: 160, y: 286, w: 88, h: 88 }, { id: "v4", x: 264, y: 286, w: 88, h: 88 },
  { id: "sinistra", x: 88, y: 182, w: 40, h: 246 }, { id: "destra", x: 384, y: 182, w: 40, h: 246 }, { id: "base", x: 88, y: 402, w: 336, h: 40 },
] as const;
export const IconaHwa: React.FC<{ c?: Colori; stile?: (i: number) => React.CSSProperties }> = ({ c = positivo, stile }) => (
  <><Base c={c} />{PEZZI.map((p, i) => <rect key={p.id} x={p.x} y={p.y} width={p.w} height={p.h} fill={c.segno} style={{ transformBox: "fill-box", transformOrigin: "50% 50%", ...stile?.(i) }} />)}</>
);
/** C. Tavola di vignette separate da canalini bianchi che formano una K. */
export const IconaK: React.FC<{ c?: Colori }> = ({ c = positivo }) => (
  <><Base c={c} /><path d="M92 84H204V428H92Z" fill={c.segno} /><path d="M228 232L330 84H440L312 256H228Z" fill={c.segno} /><path d="M228 280H312L440 428H330L228 316Z" fill={c.segno} /></>
);
/** D. 画 a pennello dentro un fumetto. */
export const IconaFumetto: React.FC<{ c?: Colori }> = ({ c = positivo }) => (
  <><Base c={c} /><path d="M256 70C366 70 446 140 446 232S366 394 256 394C240 394 224 392 209 389L128 448L142 361C94 331 66 285 66 232C66 140 146 70 256 70Z" fill={c.segno} />
    <Glifo g={glifi.ga} x={148} y={132} w={216} h={200} fill={c.fondo} /></>
);
export const ICONE = { A: IconaManga, B: IconaHwa, C: IconaK, D: IconaFumetto } as const;
export const Scritta: React.FC<{ altezza: number; fill: string; lettera?: (i: number) => React.CSSProperties }> = ({ altezza, fill, lettera }) => {
  let x = 0;
  const passi = glifi.scritta.map((g) => { const p = x; x += g.passo; return p; });
  return <svg height={altezza} width={(altezza * x) / 1000} viewBox={`0 -860 ${x} 1000`} style={{ overflow: "visible" }}>
    {glifi.scritta.map((g, i) => <g key={i} style={{ transformBox: "fill-box", transformOrigin: "50% 100%", ...lettera?.(i) }}><path d={g.d} transform={`translate(${passi[i]} 0)`} fill={fill} /></g>)}
  </svg>;
};
