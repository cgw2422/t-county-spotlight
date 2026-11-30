/**
 * Christmas decorations (server components, plain SVG + CSS; no client JavaScript).
 *
 * Every piece is decorative: aria-hidden, pointer-events: none, absolutely positioned inside space its parent
 * already has (so nothing shifts or covers buttons). Animations live in globals.css (`festive-*`), are slow
 * (no flashing), use transform/opacity only, and stop under prefers-reduced-motion.
 */
import { cn } from "@/lib/utils";

/** Bulb colors shared with the Christmas Lights map page. */
export const BULB_COLORS = ["#ef4444", "#22c55e", "#facc15", "#3b82f6", "#f97316"];

/**
 * A strand of colored bulbs on a drooping wire. `twinkle` adds the slow glow animation. Used across the top of
 * the site header and on the Christmas Lights page.
 */
export function ChristmasLightStrand({ count = 48, twinkle = true, className, testid = "festive-strand" }: { count?: number; twinkle?: boolean; className?: string; testid?: string }) {
  return (
    <div aria-hidden className={cn("festive-strand pointer-events-none absolute inset-x-0 top-0 flex h-4 justify-center overflow-hidden", twinkle && "festive-twinkle", className)} data-testid={testid}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="festive-bulb-slot">
          <span className="festive-bulb" style={{ "--bulb": BULB_COLORS[i % BULB_COLORS.length], animationDelay: `${(i % 7) * 0.55}s` } as React.CSSProperties} />
        </span>
      ))}
    </div>
  );
}

/** Small Santa hat drawn over the corner of the logo (the logo image itself is untouched). */
export function SantaHat({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 64 52" className={cn("pointer-events-none", className)} data-testid="festive-logo-hat">
      <path d="M9 38 C11 20 24 6 42 7 C52 8 58 15 57 25 L51 24 C50 18 44 16 38 19 C29 24 26 31 46 38 Z" fill="#C8102E" />
      <path d="M14 33 C18 22 27 14 38 13" stroke="#E34A5E" strokeWidth="2.5" strokeLinecap="round" fill="none" opacity=".7" />
      <rect x="4" y="35" width="46" height="13" rx="6.5" fill="#FFFFFF" stroke="#D9DEE5" strokeWidth="1.2" />
      <circle cx="55" cy="27" r="7" fill="#FFFFFF" stroke="#D9DEE5" strokeWidth="1.2" />
    </svg>
  );
}

/** Gentle snowfall over a dark area (two slow CSS layers). Static flakes under reduced motion. */
export function Snowfall({ className, testid = "festive-snow" }: { className?: string; testid?: string }) {
  return <div aria-hidden className={cn("festive-snow pointer-events-none absolute inset-0 overflow-hidden", className)} data-testid={testid}><span /><span /></div>;
}

const svgUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** One 160×44 tile of evergreen swag with gold beads, ornaments and holly berries (repeats across). */
const GARLAND_TILE = svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="44" viewBox="0 0 160 44">
<path d="M-2 7 Q40 33 80 7 Q120 33 162 7" fill="none" stroke="#1E5631" stroke-width="10" stroke-linecap="round"/>
<path d="M-2 7 Q40 33 80 7 Q120 33 162 7" fill="none" stroke="#2F7D3F" stroke-width="10" stroke-dasharray="2 2.5"/>
<path d="M-2 5 Q40 30 80 5 Q120 30 162 5" fill="none" stroke="#4E9A57" stroke-width="2.5" stroke-dasharray="1 4" stroke-linecap="round"/>
<path d="M-2 11 Q40 37 80 11 Q120 37 162 11" fill="none" stroke="#E0B43C" stroke-width="2" stroke-dasharray="0.1 4.5" stroke-linecap="round"/>
<g><line x1="40" y1="25" x2="40" y2="30" stroke="#B08A2E" stroke-width="1"/><rect x="37.5" y="28" width="5" height="3" rx="1" fill="#C9A23A"/><circle cx="40" cy="36" r="6" fill="#C8102E"/><circle cx="38" cy="34" r="1.8" fill="#fff" opacity=".55"/></g>
<g><line x1="120" y1="25" x2="120" y2="30" stroke="#B08A2E" stroke-width="1"/><rect x="117.5" y="28" width="5" height="3" rx="1" fill="#C9A23A"/><circle cx="120" cy="36" r="6" fill="#D4A017"/><circle cx="118" cy="34" r="1.8" fill="#fff" opacity=".6"/></g>
<g fill="#B5121B"><circle cx="78" cy="6" r="2.6"/><circle cx="82.5" cy="6.5" r="2.6"/><circle cx="80" cy="10" r="2.6"/></g>
<g fill="#B5121B"><circle cx="-2" cy="6" r="2.6"/><circle cx="2.5" cy="6.5" r="2.6"/><circle cx="0" cy="10" r="2.6"/><circle cx="158" cy="6" r="2.6"/><circle cx="162.5" cy="6.5" r="2.6"/><circle cx="160" cy="10" r="2.6"/></g>
</svg>`);

/** Evergreen garland across the top edge of its (positioned) parent. */
export function Garland({ className, large = false, testid = "festive-garland" }: { className?: string; large?: boolean; testid?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 top-0 bg-repeat-x", large ? "h-[55px] [background-size:200px_55px]" : "h-[44px] [background-size:160px_44px]", className)}
      style={{ backgroundImage: GARLAND_TILE, backgroundPosition: "center top" }} data-testid={testid} />
  );
}

/** Zero-height section divider (no extra scrolling): a thin gold line with a sprig of holly in the middle. */
export function FestiveDivider() {
  return (
    <div aria-hidden className="festive-divider pointer-events-none relative z-[1] h-0" data-testid="festive-divider">
      <div className="container-page relative">
        <div className="absolute inset-x-4 top-0 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-[#D4A017]/60 to-transparent" />
        <svg viewBox="0 0 64 28" className="absolute left-1/2 top-0 h-7 w-16 -translate-x-1/2 -translate-y-1/2">
          <path d="M31 14 C24 4 14 6 6 9 C11 11 10 15 6 19 C14 21 24 22 31 14 Z" fill="#1E5631" />
          <path d="M33 14 C40 4 50 6 58 9 C53 11 54 15 58 19 C50 21 40 22 33 14 Z" fill="#2F7D3F" />
          <circle cx="29" cy="15" r="3.2" fill="#C8102E" /><circle cx="35" cy="15" r="3.2" fill="#B5121B" /><circle cx="32" cy="19.5" r="3.2" fill="#C8102E" />
        </svg>
      </div>
    </div>
  );
}

/** Hanging ornaments for the top-right of a dark hero (larger screens only; never over the text). */
export function HangingOrnaments({ large = false }: { large?: boolean }) {
  const items = [
    { x: 18, len: 46, r: 13, c: "#C8102E" },
    { x: 58, len: 78, r: 16, c: "#D4A017" },
    { x: 96, len: 34, r: 11, c: "#2F7D3F" },
    ...(large ? [{ x: 132, len: 62, r: 14, c: "#C8102E" }] : []),
  ];
  const w = large ? 160 : 124;
  return (
    <svg aria-hidden viewBox={`0 0 ${w} 110`} className={cn("festive-ornaments pointer-events-none absolute right-4 top-0 hidden lg:block xl:right-10", large ? "w-40" : "w-32")} data-testid="festive-ornaments">
      {items.map((o, i) => (
        <g key={i} className="festive-sway" style={{ transformOrigin: `${o.x}px 0px`, animationDelay: `${i * 1.3}s` }}>
          <line x1={o.x} y1="0" x2={o.x} y2={o.len} stroke="#E0B43C" strokeWidth="1.2" />
          <rect x={o.x - 3.5} y={o.len - 1} width="7" height="5" rx="1.2" fill="#C9A23A" />
          <circle cx={o.x} cy={o.len + 4 + o.r} r={o.r} fill={o.c} />
          <circle cx={o.x - o.r * 0.35} cy={o.len + 4 + o.r * 0.65} r={o.r * 0.28} fill="#fff" opacity=".45" />
        </g>
      ))}
    </svg>
  );
}
