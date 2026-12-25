import { Easing } from "remotion";
export const theme = {
  nero: "#0B0B0C", bianco: "#FFFFFF", carta: "#F6F6F5", grigio: "#8A8A8E",
  ease: { out: Easing.bezier(0.16, 1, 0.3, 1), inOut: Easing.bezier(0.83, 0, 0.17, 1), in: Easing.bezier(0.7, 0, 0.84, 0) },
  spring: { snappy: { damping: 14, stiffness: 160, mass: 0.6 }, smooth: { damping: 20, stiffness: 90, mass: 1 } },
} as const;
