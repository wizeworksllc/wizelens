"use client";

import { useRef, type ReactNode } from "react";
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import type { Focus, Shot as ShotData } from "./data";

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Scale and slide that move the focus point toward the middle; the image edges never come into view.
function zoomAt(f: Focus, p: number): string {
  const s = 1 + (f.scale - 1) * p;
  const tx = clamp(f.x + (0.5 - f.x) * p - s * f.x, 1 - s, 0);
  const ty = clamp(f.y + (0.5 - f.y) * p - s * f.y, 1 - s, 0);
  return `translate(${(tx * 100).toFixed(3)}%, ${(ty * 100).toFixed(3)}%) scale(${s.toFixed(4)})`;
}

function Zoomed({ focus, children }: { focus: Focus; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  // Holds still until the shot's middle passes 60% of the screen, and is fully zoomed by 32%.
  const { scrollYProgress } = useScroll({ target: ref, offset: ["center 0.6", "center 0.32"] });
  const p: MotionValue<number> = useTransform(scrollYProgress, (v) => (still ? 1 : ease(clamp(v, 0, 1))));
  const transform = useTransform(p, (v) => (still ? "none" : zoomAt(focus, v)));
  const tag = useTransform(p, [0.75, 1], [0, 1]);
  const [left, top, width, height] = focus.ring;
  return (
    <div className="wl-tr-img wl-tr-zoom" ref={ref}>
      <motion.div className="wl-tr-layer" style={{ transform }}>
        {children}
        <motion.span className="wl-tr-ring" style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`, opacity: p }} />
      </motion.div>
      <motion.span className="wl-tr-tag" aria-hidden="true" style={{ opacity: tag }}>{focus.tag}</motion.span>
    </div>
  );
}

// A real screenshot in a browser frame, with its source and a caption under it at full width.
export function Shot({ shot, overlay, wide, eager }: { shot: ShotData; overlay?: ReactNode; wide?: boolean; eager?: boolean }) {
  const img = <img src={shot.src} width={shot.width} height={shot.height} alt={shot.alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" />;
  return (
    <figure className="wl-tr-figure">
      <div className="wl-tr-frame">
        <div className="wl-tr-bar" aria-hidden="true"><i /><i /><i /><span>{shot.bar}</span></div>
        {shot.focus
          ? <Zoomed focus={shot.focus}>{img}</Zoomed>
          : <div className={`wl-tr-img${wide ? " wl-tr-wide" : ""}`}><div className="wl-tr-layer">{img}{overlay}</div></div>}
      </div>
      <figcaption>
        <span className="wl-tr-src">{shot.source[0]}{shot.source[1] ? <><br />{shot.source[1]}</> : null}</span>
        <p>{shot.caption}</p>
      </figcaption>
    </figure>
  );
}
