import React from "react";
import { Composition, Still } from "remotion";
import { ICONE } from "./icone";
import { Logo } from "./Logo";
import { Tavola } from "./Tavola";
const Icona: React.FC<{ k: keyof typeof ICONE }> = ({ k }) => { const I = ICONE[k]; return <svg viewBox="0 0 512 512" width={1024}><I /></svg>; };
export const Root: React.FC = () => (<>
  <Composition id="Logo" component={Logo} width={1920} height={1080} fps={30} durationInFrames={120} defaultProps={{ scuro: false }} />
  <Composition id="LogoScuro" component={Logo} width={1920} height={1080} fps={30} durationInFrames={120} defaultProps={{ scuro: true }} />
  <Still id="Tavola" component={Tavola} width={1920} height={900} />
  {(Object.keys(ICONE) as (keyof typeof ICONE)[]).map((k) => <Still key={k} id={`Icona${k}`} component={Icona} width={1024} height={1024} defaultProps={{ k }} />)}
</>);
