"use client";

import { useRef, type ReactNode } from "react";
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import type { Focus, Shot as ShotData } from "./types";

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Scale and slide that move the focus point toward the middle; the image edges never come into view.
function zoomAt(f: Focus, p: number): string {
  const s = 1 + (f.scale - 1) * p;
  const tx = clamp(f.x + (0.5 - f.x) * p - s * f.x, 1 - s, 0);
  const ty = clamp(f.y + (0.5 - f.y) * p - s * f.y, 1 - s, 0);
  return `translate(${(tx * 100).toFixed(3)}%, ${(ty * 100).toFixed(3)}%) scale(${s.toFixed(4)})`;
}

// Where the focus point sits in the frame when fully zoomed, 0-1 from the top.
function landing(f: Focus): number {
  return clamp(0.5 - f.scale * f.y, 1 - f.scale, 0) + f.scale * f.y;
}

function Zoomed({ focus, children }: { focus: Focus; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const still = useReducedMotion();
  // Holds still until the outlined spot passes 60% of the screen, and is fully zoomed with it at 32%.
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.6", "start 0.32"] });
  const p: MotionValue<number> = useTransform(scrollYProgress, (v) => (still ? 1 : ease(clamp(v, 0, 1))));
  const transform = useTransform(p, (v) => (still ? "none" : zoomAt(focus, v)));
  const tag = useTransform(p, [0.75, 1], [0, 1]);
  const [left, top, width, height] = focus.ring;
  return (
    <div className="wl-ft-img wl-ft-zoom">
      <span className="wl-ft-anchor" ref={ref} style={{ top: `${(landing(focus) * 100).toFixed(2)}%` }} />
      <motion.div className="wl-ft-layer" style={{ transform }}>
        {children}
        <motion.span className="wl-ft-ring" style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`, opacity: p }} />
      </motion.div>
      <motion.span className="wl-ft-tag" aria-hidden="true" style={{ opacity: tag }}>{focus.tag}</motion.span>
    </div>
  );
}

// A real screenshot in a browser frame, with its source and a caption under it at full width.
export function Shot({ shot, overlay, wide, eager }: { shot: ShotData; overlay?: ReactNode; wide?: boolean; eager?: boolean }) {
  const img = <img src={shot.src} width={shot.width} height={shot.height} alt={shot.alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" />;
  return (
    <figure className="wl-ft-figure">
      <div className="wl-ft-frame">
        <div className="wl-ft-bar" aria-hidden="true"><i /><i /><i /><span>{shot.bar}</span></div>
        {shot.focus
          ? <Zoomed focus={shot.focus}>{img}</Zoomed>
          : <div className={`wl-ft-img${wide ? " wl-ft-wide" : ""}`}><div className="wl-ft-layer">{img}{overlay}</div></div>}
      </div>
      <figcaption>
        <span className="wl-ft-src">{shot.source[0]}{shot.source[1] ? <><br />{shot.source[1]}</> : null}</span>
        <p>{shot.caption}</p>
      </figcaption>
    </figure>
  );
}
