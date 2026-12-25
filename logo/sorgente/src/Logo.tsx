import React from "react";
import { AbsoluteFill, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { IconaHwa, Scritta } from "./icone";
import { theme } from "./theme";
const fisso = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
// Da dove arriva ogni pezzo: le vignette spuntano, il resto scorre in posizione.
const DA: [number, number][] = [[-420, 0], [0, -160], [0, 0], [0, 0], [0, 0], [0, 0], [0, -420], [0, 420], [420, 0]];
const ORDINE = [0, 2, 6, 7, 8, 9, 3, 4, 5];

const Fondo: React.FC<{ scuro: boolean }> = ({ scuro }) => {
  const f = useCurrentFrame();
  const punto = scuro ? "rgba(255,255,255,.16)" : "rgba(0,0,0,.15)";
  return <AbsoluteFill style={{ background: scuro ? theme.nero : theme.carta }}>
    <AbsoluteFill style={{ backgroundImage: `radial-gradient(${punto} 26%, transparent 29%)`, backgroundSize: "18px 18px", backgroundPosition: `${f * 0.25}px ${f * 0.25}px`, maskImage: "linear-gradient(135deg, transparent 58%, black 100%)" }} />
  </AbsoluteFill>;
};
const Grana: React.FC = () => {
  const f = useCurrentFrame();
  return <><AbsoluteFill style={{ opacity: 0.05 }}><svg width="100%" height="100%"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={Math.floor(random(Math.floor(f / 2)) * 999)} /><feColorMatrix type="saturate" values="0" /></filter><rect width="100%" height="100%" filter="url(#g)" /></svg></AbsoluteFill>
    <AbsoluteFill style={{ background: "radial-gradient(ellipse, transparent 62%, rgba(0,0,0,.05))" }} /></>;
};

export const Logo: React.FC<{ scuro?: boolean }> = ({ scuro = false }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = (sec: number) => sec * fps;
  const c = scuro ? { fondo: theme.bianco, segno: theme.nero } : { fondo: theme.nero, segno: theme.bianco };
  const base = spring({ frame: f, fps, config: theme.spring.snappy });
  // Prima l'icona è sola al centro, poi si sposta e lascia posto al nome.
  const m = interpolate(f, [s(1.45), s(2.05)], [0, 1], { ...fisso, easing: theme.ease.inOut });
  const respiro = 1 + Math.sin((f / fps) * 1.6) * 0.006 * m;
  const pezzo = (i: number): React.CSSProperties => {
    const p = spring({ frame: f - s(0.22) - ORDINE[i] * (fps / 10), fps, config: theme.spring.snappy });
    const vignetta = i >= 2 && i <= 5;
    return { opacity: interpolate(p, [0, 0.25], [0, 1], fisso), transform: `translate(${DA[i][0] * (1 - p)}px, ${DA[i][1] * (1 - p)}px) scale(${vignetta ? p : 0.9 + 0.1 * p})` };
  };
  const lettera = (i: number): React.CSSProperties => {
    const p = spring({ frame: f - s(1.75) - i * (fps / 10), fps, config: theme.spring.snappy });
    return { opacity: interpolate(p, [0, 0.4], [0, 1], fisso), transform: `translateY(${(1 - p) * 260}px) scale(${0.8 + 0.2 * p})` };
  };
  return <AbsoluteFill>
    <Fondo scuro={scuro} />
    <AbsoluteFill>
      <svg viewBox="0 0 512 512" width={300} height={300} style={{ position: "absolute", top: 390, left: interpolate(m, [0, 1], [810, 268]), opacity: interpolate(base, [0, 0.4], [0, 1], fisso), transform: `scale(${(0.7 + 0.3 * base) * (1.5 - 0.5 * m) * respiro}) rotate(${(1 - base) * -10}deg)` }}>
        <defs><clipPath id="t"><rect width={512} height={512} rx={112} /></clipPath></defs>
        <g clipPath="url(#t)"><IconaHwa c={c} stile={pezzo} /></g>
      </svg>
      <div style={{ position: "absolute", left: 628, top: 455 }}><Scritta altezza={170} fill={c.fondo} lettera={lettera} /></div>
    </AbsoluteFill>
    <Grana />
  </AbsoluteFill>;
};
