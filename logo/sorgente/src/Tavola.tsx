import React from "react";
import { AbsoluteFill } from "remotion";
import { ICONE, Scritta } from "./icone";
import { theme } from "./theme";
const nomi = { A: "漫画, pennello", B: "画 (hwa) di vignette", C: "K di vignette", D: "画 nel fumetto" };
export const Tavola: React.FC = () => (
  <AbsoluteFill style={{ background: theme.carta, fontFamily: "Segoe UI, Yu Gothic", color: theme.nero, padding: 70, gap: 46, flexDirection: "column" }}>
    <div style={{ display: "flex", gap: 60 }}>{Object.entries(ICONE).map(([k, I]) => (
      <div key={k} style={{ width: 400 }}>
        <svg viewBox="0 0 512 512" width={360}><I /></svg>
        <div style={{ display: "flex", gap: 20, alignItems: "flex-end", margin: "26px 0" }}>
          <svg viewBox="0 0 512 512" width={128}><rect x={4} y={4} width={504} height={504} rx={110} fill="none" stroke="#d5d5d5" strokeWidth={8} /><I c={{ fondo: theme.bianco, segno: theme.nero }} /></svg>
          {[64, 32, 16].map((s) => <svg key={s} viewBox="0 0 512 512" width={s}><I /></svg>)}
        </div>
        <div style={{ fontSize: 28, fontWeight: 600 }}>{k}. {nomi[k as "A"]}</div>
      </div>))}</div>
    <div style={{ display: "flex", gap: 60, alignItems: "center" }}>{Object.entries(ICONE).map(([k, I]) => (
      <div key={k} style={{ width: 400, display: "flex", alignItems: "center", gap: 18 }}><svg viewBox="0 0 512 512" width={84} style={{ flexShrink: 0 }}><I /></svg><Scritta altezza={48} fill={theme.nero} /></div>))}</div>
  </AbsoluteFill>
);
