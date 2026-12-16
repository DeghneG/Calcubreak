"use client";

import type { CSSProperties } from "react";
import type { VehicleShape } from "@/lib/physics";
import type { Phase } from "./Scene";

// The driver's-seat overlay: everything you see of the inside of the vehicle. It is drawn
// on a fixed 1200x400 stage anchored to the bottom of the 3D view, so the artwork and the
// live readouts always line up. The stage element carries the CSS variable --spd, which
// the 3D scene updates every frame; the needle and the digital readout both read it.

type Props = {
  shape: VehicleShape;
  color: string;
  /** Toyota sedans get a grey headliner and their own dash. */
  model?: "corolla" | "vios" | "camry" | "hilux";
  phase: Phase;
  crash: boolean;
  speedoRef: React.RefObject<HTMLDivElement | null>;
  gapHudRef: React.RefObject<HTMLSpanElement | null>;
};

const pct = (n: number, of: number) => `${(n / of) * 100}%`;
const X = (n: number) => pct(n, 1200);
const Y = (n: number) => pct(n, 400);

// Dial furniture shared by the car cluster and the bike pod.
function DialFace({
  cx,
  cy,
  r,
  max = 150,
  step = 10,
  labelEvery = 30,
  redFrom = 120,
}: {
  cx: number;
  cy: number;
  r: number;
  max?: number;
  step?: number;
  labelEvery?: number;
  redFrom?: number;
}) {
  const marks: React.ReactNode[] = [];
  for (let v = 0; v <= max; v += step) {
    const a = ((-135 + (270 * v) / max) * Math.PI) / 180;
    const major = v % labelEvery === 0;
    const r1 = r * (major ? 0.78 : 0.86);
    const r2 = r * 0.95;
    marks.push(
      <line
        key={v}
        x1={cx + r1 * Math.sin(a)}
        y1={cy - r1 * Math.cos(a)}
        x2={cx + r2 * Math.sin(a)}
        y2={cy - r2 * Math.cos(a)}
        stroke={v >= redFrom ? "#ff4b3a" : "#d5dbe1"}
        strokeWidth={major ? 2 : 1}
      />,
    );
    if (major) {
      const rt = r * 0.58;
      marks.push(
        <text
          key={`t${v}`}
          x={cx + rt * Math.sin(a)}
          y={cy - rt * Math.cos(a)}
          fontSize={r * 0.2}
          fill="#d5dbe1"
          textAnchor="middle"
          dominantBaseline="central"
          style={{ fontFamily: "var(--font-digits)" }}
        >
          {v}
        </text>,
      );
    }
  }
  return <>{marks}</>;
}

// Needle that follows --spd (km/h) on a 0..150 scale over 270 degrees.
function Needle({ cx, cy, len }: { cx: number; cy: number; len: number }) {
  return (
    <g
      style={{
        transform: "rotate(calc(var(--spd) * 1.8deg - 135deg))",
        transformOrigin: `${cx}px ${cy}px`,
        transition: "transform 0.25s linear",
      }}
    >
      <line x1={cx} y1={cy + len * 0.18} x2={cx} y2={cy - len} stroke="#ff7a1a" strokeWidth={2.4} strokeLinecap="round" />
    </g>
  );
}

function SmallGauge({ cx, cy, r, level, label }: { cx: number; cy: number; r: number; level: number; label: string }) {
  const a = -60 + 120 * level;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#05080a" stroke="#2a2e34" strokeWidth={2} />
      <path
        d={`M ${cx - r * 0.7} ${cy - r * 0.2} A ${r * 0.74} ${r * 0.74} 0 0 1 ${cx + r * 0.7} ${cy - r * 0.2}`}
        fill="none"
        stroke="#4b535c"
        strokeWidth={1.4}
      />
      <g style={{ transform: `rotate(${a}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
        <line x1={cx} y1={cy + 2} x2={cx} y2={cy - r * 0.72} stroke="#ff7a1a" strokeWidth={1.6} strokeLinecap="round" />
      </g>
      <circle cx={cx} cy={cy} r={2.6} fill="#2a2e34" />
      <text x={cx} y={cy + r * 0.55} fontSize={r * 0.28} fill="#8d96a0" textAnchor="middle">
        {label}
      </text>
    </g>
  );
}

function Vent({ x, y, w = 120, h = 34 }: { x: number; y: number; w?: number; h?: number }) {
  const slats = Array.from({ length: 5 }, (_, i) => y + 6 + (i * (h - 12)) / 4);
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={9} fill="#07080a" stroke="#2c3036" strokeWidth={1.5} />
      {slats.map((sy) => (
        <line key={sy} x1={x + 10} y1={sy} x2={x + w - 10} y2={sy} stroke="#23272d" strokeWidth={2.2} strokeLinecap="round" />
      ))}
    </g>
  );
}

// --- Cars and pickups --------------------------------------------------------------

function CarDash({ color, pickup, braking, reacting }: { color: string; pickup: boolean; braking: boolean; reacting: boolean }) {
  const hoodTop = pickup ? 96 : 126;
  const topCurve = "M 0 196 C 160 176 330 180 410 182 L 790 182 C 870 180 1040 176 1200 196";
  return (
    <svg viewBox="0 0 1200 400" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="hoodShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.38" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0.04" />
          <stop offset="1" stopColor="#000" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id="dashShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b2e34" />
          <stop offset="0.35" stopColor="#17191d" />
          <stop offset="1" stopColor="#0a0b0d" />
        </linearGradient>
        <linearGradient id="clusterGlass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1612" />
          <stop offset="1" stopColor="#030706" />
        </linearGradient>
        <linearGradient id="doorShade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0b0c0e" />
          <stop offset="1" stopColor="#1a1c20" />
        </linearGradient>
        <radialGradient id="screenGlow" cx="0.5" cy="0.5" r="0.7">
          <stop offset="0" stopColor="#0b2a1c" />
          <stop offset="1" stopColor="#031009" />
        </radialGradient>
      </defs>

      {/* hood in the vehicle's paint, with a crease, scoops (pickup) and a dark cowl */}
      <path d={`M 90 190 C 280 ${hoodTop + 14} 450 ${hoodTop} 600 ${hoodTop} C 750 ${hoodTop} 920 ${hoodTop + 14} 1110 190 Z`} fill={color} />
      <path d={`M 90 190 C 280 ${hoodTop + 14} 450 ${hoodTop} 600 ${hoodTop} C 750 ${hoodTop} 920 ${hoodTop + 14} 1110 190 Z`} fill="url(#hoodShade)" />
      <path d={`M 600 ${hoodTop} L 600 190`} stroke="#fff" strokeOpacity="0.14" strokeWidth="2" />
      {pickup && (
        <>
          <path d={`M 330 186 C 380 ${hoodTop + 30} 450 ${hoodTop + 16} 520 ${hoodTop + 16} L 520 186 Z`} fill="#000" fillOpacity="0.18" />
          <path d={`M 870 186 C 820 ${hoodTop + 30} 750 ${hoodTop + 16} 680 ${hoodTop + 16} L 680 186 Z`} fill="#000" fillOpacity="0.18" />
        </>
      )}
      <path d={`M 150 ${hoodTop + 8} C 330 ${hoodTop - 6} 480 ${hoodTop - 10} 600 ${hoodTop - 10}`} fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="3" strokeLinecap="round" />
      <path d="M 130 176 L 1070 176 L 1100 192 L 100 192 Z" fill="#050506" />

      {/* side mirrors */}
      {[0, 1].map((i) => (
        <g key={i} transform={i ? "translate(1152 0) scale(-1 1)" : "translate(48 0)"}>
          <path d="M 18 156 Q 18 124 66 120 L 118 132 L 116 176 L 28 180 Z" fill={color} />
          <path d="M 18 156 Q 18 124 66 120 L 118 132 L 116 176 L 28 180 Z" fill="url(#hoodShade)" />
          <path d="M 40 150 L 104 146 L 102 168 L 44 170 Z" fill="#0d151d" />
        </g>
      ))}

      {/* dashboard top, brow over the cluster, stitching */}
      <path d={`${topCurve} L 1200 400 L 0 400 Z`} fill="url(#dashShade)" />
      <path d={topCurve} fill="none" stroke="#fff" strokeOpacity="0.16" strokeWidth="2" />
      <path d="M 0 216 C 160 196 330 200 410 202 L 790 202 C 870 200 1040 196 1200 216" fill="none" stroke="#ffc878" strokeOpacity="0.28" strokeWidth="1.6" strokeDasharray="7 6" />

      {/* instrument binnacle */}
      <path d="M 396 268 L 396 196 Q 396 160 440 160 L 760 160 Q 804 160 804 196 L 804 268 Z" fill="#08090b" stroke="#000" strokeWidth="2" />
      <rect x="408" y="172" width="384" height="88" rx="24" fill="url(#clusterGlass)" stroke="#1c2024" strokeWidth="2" />
      <SmallGauge cx={488} cy={224} r={26} level={0.7} label="FUEL" />
      <SmallGauge cx={712} cy={224} r={26} level={0.45} label="TEMP" />
      <circle cx={600} cy={220} r={46} fill="#05080a" stroke="#2a2e34" strokeWidth={2.5} />
      <DialFace cx={600} cy={220} r={44} />
      <Needle cx={600} cy={220} len={38} />
      <circle cx={600} cy={220} r={4.5} fill="#2a2e34" stroke="#000" />
      {/* warning lights */}
      <circle cx={540} cy={186} r={4.5} fill={braking ? "#ff3b2a" : "#3a0f0c"} style={braking ? { filter: "drop-shadow(0 0 5px #ff3b2a)" } : undefined} />
      <path d="M 660 192 L 666 181 L 672 192 Z" fill={reacting ? "#ffb12b" : "#3a2a08"} style={reacting ? { filter: "drop-shadow(0 0 5px #ffb12b)" } : undefined} />
      <circle cx={560} cy={186} r={4.5} fill="#0d3b22" />
      <circle cx={640} cy={186} r={4.5} fill="#10283e" />

      {/* vents */}
      <Vent x={110} y={218} />
      <Vent x={236} y={222} w={104} h={30} />
      <Vent x={1000} y={218} />

      {/* centre stack: infotainment, hazard, climate */}
      <rect x="822" y="196" width="150" height="76" rx="10" fill="url(#screenGlow)" stroke="#000" strokeWidth="2" />
      <rect x="822" y="196" width="150" height="76" rx="10" fill="none" stroke="#2c3036" strokeWidth="3" />
      <path d="M 872 302 L 897 302 L 884.5 286 Z" fill="none" stroke="#ff4b3a" strokeWidth="3" strokeLinejoin="round" />
      {[846, 922].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={330} r={16} fill="#0b0c0e" stroke="#30353b" strokeWidth="2" />
          <line x1={cx} y1={330} x2={cx + 6} y2={319} stroke="#c9d0d7" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}

      {/* door panels with armrest and switches */}
      <path d="M 0 400 L 0 236 L 92 262 L 170 400 Z" fill="url(#doorShade)" stroke="#000" strokeWidth="2" />
      <path d="M 1200 400 L 1200 236 L 1108 262 L 1030 400 Z" fill="url(#doorShade)" stroke="#000" strokeWidth="2" transform="matrix(1 0 0 1 0 0)" />
      <path d="M 12 300 L 100 322" stroke="#fff" strokeOpacity="0.14" strokeWidth="2" />
      <path d="M 1188 300 L 1100 322" stroke="#fff" strokeOpacity="0.14" strokeWidth="2" />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={20 + i * 22} y={338 + i * 7} width="16" height="8" rx="2" fill="#2a2d33" />
      ))}

      {/* steering wheel: leather ring seen at an angle, centre marker, spokes */}
      <ellipse cx="600" cy="456" rx="206" ry="150" fill="none" stroke="#0a0b0c" strokeWidth="34" />
      <ellipse cx="600" cy="456" rx="206" ry="150" fill="none" stroke="#fff" strokeOpacity="0.11" strokeWidth="3" transform="translate(0 -12)" />
      <ellipse cx="600" cy="456" rx="206" ry="150" fill="none" stroke="#ffc878" strokeOpacity="0.2" strokeWidth="1.4" strokeDasharray="6 6" />
      <rect x="595" y="284" width="10" height="30" rx="3" fill="#c8452d" />
      <path d="M 396 420 L 470 402 L 480 450 L 396 462 Z" fill="#0a0b0c" />
      <path d="M 804 420 L 730 402 L 720 450 L 804 462 Z" fill="#0a0b0c" />
    </svg>
  );
}


// --- Toyota Corolla Altis Hybrid ---------------------------------------------------------
// Modelled on the real cabin: charcoal soft-touch dash with a silver trim line, a 7-inch
// digital cluster, a floating 9-inch screen, slim vents and a flat-bottom leather wheel.

function CorollaDash({ color, braking, reacting, model }: { color: string; braking: boolean; reacting: boolean; model: "corolla" | "vios" | "camry" | "hilux" }) {
  const vios = model === "vios";
  const camry = model === "camry";
  const hilux = model === "hilux";
  const hoodTop = hilux ? 104 : 128;
  const hood = `M 90 190 C 280 ${hoodTop + 14} 450 ${hoodTop} 600 ${hoodTop} C 750 ${hoodTop} 920 ${hoodTop + 14} 1110 190 Z`;
  const topCurve = "M 0 196 C 160 176 330 180 410 182 L 790 182 C 870 180 1040 176 1200 196";
  return (
    <svg viewBox="0 0 1200 400" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="cHoodShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.42" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0.05" />
          <stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id="cDash" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a2c30" />
          <stop offset="0.3" stopColor="#1b1d20" />
          <stop offset="1" stopColor="#0c0d0f" />
        </linearGradient>
        <linearGradient id="cPad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2a2c31" />
          <stop offset="1" stopColor="#141518" />
        </linearGradient>
        <linearGradient id="cTft" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#06141c" />
          <stop offset="1" stopColor="#020a0e" />
        </linearGradient>
        <linearGradient id="cScreen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0c2748" />
          <stop offset="0.6" stopColor="#06182e" />
          <stop offset="1" stopColor="#04101f" />
        </linearGradient>
        <linearGradient id="cDoor" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0a0b0c" />
          <stop offset="1" stopColor="#1d1f23" />
        </linearGradient>
        <linearGradient id="cSilver" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8d949b" />
          <stop offset="0.5" stopColor="#e4e8eb" />
          <stop offset="1" stopColor="#8d949b" />
        </linearGradient>
      </defs>

      {/* hood in the car's paint */}
      <path d={hood} fill={color} />
      <path d={hood} fill="url(#cHoodShade)" />
      <path d={`M 150 ${hoodTop + 8} C 330 ${hoodTop - 6} 480 ${hoodTop - 10} 600 ${hoodTop - 10}`} fill="none" stroke="#fff" strokeOpacity="0.3" strokeWidth="3" strokeLinecap="round" />
      <path d="M 130 176 L 1070 176 L 1100 192 L 100 192 Z" fill="#050506" />

      {/* mirrors: body colour shell around the glass */}
      {[0, 1].map((i) => (
        <g key={i} transform={i ? "translate(1152 0) scale(-1 1)" : "translate(48 0)"}>
          <path d="M 18 156 Q 18 124 66 120 L 118 132 L 116 176 L 28 180 Z" fill="#17191c" />
          <path d="M 18 156 Q 18 124 66 120 L 118 132 L 116 176 L 28 180 Z" fill="url(#cHoodShade)" />
          <path d="M 38 152 L 106 147 L 104 170 L 42 172 Z" fill="#7d8fa2" />
          <path d="M 38 152 L 106 147 L 104 158 L 40 162 Z" fill="#fff" fillOpacity="0.25" />
        </g>
      ))}

      {/* dashboard: soft-touch top, leather pad below, silver trim line */}
      <path d={`${topCurve} L 1200 400 L 0 400 Z`} fill="url(#cDash)" />
      <path d={topCurve} fill="none" stroke="#fff" strokeOpacity="0.14" strokeWidth="2" />
      <path d="M 0 232 C 200 214 360 222 440 224 L 760 224 C 880 222 1030 214 1200 236 L 1200 400 L 0 400 Z" fill="url(#cPad)" opacity="0.9" />
      <path d="M 0 232 C 200 214 360 222 440 224 L 760 224 C 880 222 1030 214 1200 236" fill="none" stroke="#ffc878" strokeOpacity="0.22" strokeWidth="1.4" strokeDasharray="6 5" transform="translate(0 7)" />
      {/* the long silver accent that runs across the dash */}
      <path d="M 120 246 C 280 234 400 240 440 242 L 780 242 C 940 240 1060 232 1160 250" fill="none" stroke="url(#cSilver)" strokeWidth="3" strokeLinecap="round" />

      {vios ? (
        <>
      {/* Vios: twin analogue dials ringed in blue, tacho and speedo, with temp gauge */}
      <path d="M 392 272 L 392 198 Q 392 160 436 160 L 764 160 Q 808 160 808 198 L 808 272 Z" fill="#08090b" stroke="#000" strokeWidth="2" />
      <rect x="404" y="172" width="392" height="92" rx="26" fill="url(#cTft)" stroke="#23282d" strokeWidth="2" />
      <circle cx="508" cy="226" r="34" fill="#05080a" stroke="#2f6fd0" strokeWidth="3" />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((v) => {
        const a = ((-135 + (270 * v) / 8) * Math.PI) / 180;
        return (
          <g key={v}>
            <line x1={508 + 26 * Math.sin(a)} y1={226 - 26 * Math.cos(a)} x2={508 + 31 * Math.sin(a)} y2={226 - 31 * Math.cos(a)} stroke={v >= 7 ? "#ff4b3a" : "#d5dbe1"} strokeWidth="1.6" />
            <text x={508 + 18 * Math.sin(a)} y={226 - 18 * Math.cos(a)} fontSize="7" fill="#d5dbe1" textAnchor="middle" dominantBaseline="central" style={{ fontFamily: "var(--font-digits)" }}>{v}</text>
          </g>
        );
      })}
      <line x1="508" y1="226" x2="494" y2="240" stroke="#ff7a1a" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="508" cy="226" r="3.4" fill="#2a2e34" />
      <circle cx="600" cy="220" r="46" fill="#05080a" stroke="#2f6fd0" strokeWidth="4" />
      <circle cx="600" cy="220" r="40" fill="none" stroke="#10151a" strokeWidth="1" />
      <DialFace cx={600} cy={220} r={44} />
      <Needle cx={600} cy={220} len={38} />
      <circle cx="600" cy="220" r="4.5" fill="#2a2e34" stroke="#000" />
      <SmallGauge cx={700} cy={226} r={26} level={0.45} label="TEMP" />
      <circle cx="544" cy="190" r="4.5" fill={braking ? "#ff3b2a" : "#3a0f0c"} style={braking ? { filter: "drop-shadow(0 0 5px #ff3b2a)" } : undefined} />
      <path d="M 660 192 L 666 181 L 672 192 Z" fill={reacting ? "#ffb12b" : "#3a2a08"} style={reacting ? { filter: "drop-shadow(0 0 5px #ffb12b)" } : undefined} />
      <circle cx="560" cy="190" r="4.5" fill="#0d3b22" />

        </>
      ) : (
        <>
      {/* digital cluster */}
      <path d="M 392 272 L 392 198 Q 392 160 436 160 L 764 160 Q 808 160 808 198 L 808 272 Z" fill="#08090b" stroke="#000" strokeWidth="2" />
      <rect x="404" y="172" width="392" height="92" rx="26" fill="url(#cTft)" stroke="#23282d" strokeWidth="2" />
      {/* left: hybrid power meter */}
      <path d="M 452 244 A 52 52 0 0 1 452 192" fill="none" stroke="#1a2a33" strokeWidth="9" strokeLinecap="round" />
      <path d="M 452 244 A 52 52 0 0 1 452 192" fill="none" stroke="#3fe08a" strokeWidth="9" strokeLinecap="round" strokeDasharray="30 200" opacity="0.9" />
      <text x="470" y="198" fontSize="10" fill="#7fd6ff" style={{ fontFamily: "var(--font-digits)" }}>PWR</text>
      <text x="470" y="248" fontSize="10" fill="#3fe08a" style={{ fontFamily: "var(--font-digits)" }}>ECO</text>
      {/* right: fuel and battery bars */}
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <rect key={i} x={716 + i * 9} y={208} width="6" height="14" rx="1.5" fill={i < 5 ? "#47c6ff" : "#1c2d37"} />
      ))}
      <text x="716" y="238" fontSize="9" fill="#8d96a0" style={{ fontFamily: "var(--font-digits)" }}>HV BATT</text>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <rect key={i} x={716 + i * 9} y={180} width="6" height="9" rx="1.5" fill={i < 4 ? "#ffb12b" : "#2a2418"} />
      ))}
      {/* speed ring around the live digits: fills with --spd */}
      <circle cx="600" cy="218" r="40" fill="none" stroke="#14232c" strokeWidth="6" />
      <circle
        cx="600"
        cy="218"
        r="40"
        fill="none"
        stroke="#47c6ff"
        strokeWidth="6"
        strokeLinecap="round"
        pathLength={150}
        style={{
          strokeDasharray: "150 150",
          strokeDashoffset: "calc(150px - var(--spd) * 1px)",
          transform: "rotate(135deg)",
          transformOrigin: "600px 218px",
          transition: "stroke-dashoffset 0.25s linear",
          filter: "drop-shadow(0 0 4px #47c6ff)",
          clipPath: "inset(0)",
        }}
      />
      <text x="600" y="248" fontSize="9" fill="#8d96a0" textAnchor="middle" style={{ fontFamily: "var(--font-digits)" }}>km/h</text>
      {/* warning lights */}
      <circle cx="534" cy="182" r="4.5" fill={braking ? "#ff3b2a" : "#3a0f0c"} style={braking ? { filter: "drop-shadow(0 0 5px #ff3b2a)" } : undefined} />
      <path d="M 660 184 L 666 173 L 672 184 Z" fill={reacting ? "#ffb12b" : "#3a2a08"} style={reacting ? { filter: "drop-shadow(0 0 5px #ffb12b)" } : undefined} />
      <circle cx="552" cy="182" r="4.5" fill="#0d3b22" />

        </>
      )}

      {/* slim vents */}
      {[[96, 222, 120], [984, 224, 120]].map(([x, y, w]) => (
        <g key={x}>
          <rect x={x} y={y} width={w} height="22" rx="10" fill="#06070a" stroke="url(#cSilver)" strokeWidth="1.6" />
          {[0, 1, 2].map((k) => (
            <line key={k} x1={x + 10} x2={x + w - 10} y1={y + 6 + k * 5} y2={y + 6 + k * 5} stroke="#1f2328" strokeWidth="2" strokeLinecap="round" />
          ))}
        </g>
      ))}

      {vios ? (
        <>
      {/* Vios: silver bell-shaped centre trim, CarPlay screen, twin vents, rotary climate knobs */}
      <path d="M 796 192 Q 806 184 818 184 L 976 184 Q 988 184 998 192 L 1010 364 Q 900 376 788 364 Z" fill="url(#cSilver)" opacity="0.5" />
      <path d="M 796 192 Q 806 184 818 184 L 976 184 Q 988 184 998 192 L 1010 364 Q 900 376 788 364 Z" fill="none" stroke="#6b7178" strokeWidth="1.6" />
      <rect x="814" y="188" width="166" height="92" rx="8" fill="#050607" stroke="#000" strokeWidth="2" />
      <rect x="820" y="194" width="154" height="80" rx="5" fill="#2a1a3a" />
      <rect x="820" y="194" width="154" height="80" rx="5" fill="url(#cScreen)" opacity="0.55" />
      {[["#3bd05a", 0], ["#3b8cf0", 1], ["#3bd05a", 2], ["#f0506a", 3]].map(([c, i]) => (
        <rect key={String(i)} x={828 + Number(i) * 36} y={244} width="26" height="26" rx="6" fill={String(c)} />
      ))}
      <text x="826" y="203" fontSize="7" fill="#e6ecf2" style={{ fontFamily: "var(--font-digits)" }}>12:00</text>
      {[836, 912].map((x) => (
        <g key={x}>
          <rect x={x} y="286" width="64" height="26" rx="3" fill="#06070a" stroke="#3a3f45" strokeWidth="1.4" />
          {[0, 1, 2, 3].map((k) => (
            <line key={k} x1={x + 5} x2={x + 59} y1={291 + k * 5} y2={291 + k * 5} stroke="#23272d" strokeWidth="2" />
          ))}
        </g>
      ))}
      <path d="M 888 326 L 906 326 L 897 316 Z" fill="#0a0a0c" stroke="#ff4b3a" strokeWidth="2.2" strokeLinejoin="round" />
      {[846, 897, 948].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={344} r={13} fill="#0b0c0e" stroke="#c9d0d7" strokeWidth="2" />
          <circle cx={cx} cy={344} r={8} fill="#15171a" stroke="#3a3f45" />
          <line x1={cx} y1={344} x2={cx + 3} y2={336} stroke="#d5dbe1" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      ))}

        </>
      ) : camry ? (
        <>
      {/* Camry: black dash, wide screen, long vent strip and cognac leather trim */}
      <defs>
        <linearGradient id="cTan" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c98a4c" />
          <stop offset="1" stopColor="#8f5a2c" />
        </linearGradient>
      </defs>
      <path d="M 1006 246 C 1070 236 1140 238 1200 248 L 1200 342 C 1130 322 1060 326 1012 356 Z" fill="url(#cTan)" />
      <path d="M 1006 246 C 1070 236 1140 238 1200 248" fill="none" stroke="url(#cSilver)" strokeWidth="2.6" />
      <path d="M 1012 356 C 1060 326 1130 322 1200 342" fill="none" stroke="#2a1608" strokeOpacity="0.6" strokeWidth="2" />
      <rect x="1014" y="206" width="94" height="26" rx="4" fill="#050607" stroke="url(#cSilver)" strokeWidth="1.6" />
      {[0, 1, 2, 3, 4].map((k) => (
        <line key={k} x1="1020" x2="1102" y1={212 + k * 4.4} y2={212 + k * 4.4} stroke="#23272d" strokeWidth="1.6" />
      ))}
      <rect x="806" y="184" width="196" height="92" rx="7" fill="#050607" stroke="#000" strokeWidth="2" />
      <rect x="812" y="190" width="184" height="80" rx="4" fill="#0b1522" />
      <rect x="812" y="190" width="184" height="80" rx="4" fill="url(#cScreen)" opacity="0.7" />
      <path d="M 930 252 L 962 238 L 990 244 L 960 262 Z" fill="#8fb4d8" opacity="0.35" />
      <rect x="816" y="194" width="176" height="7" fill="#0f2238" />
      <text x="820" y="200" fontSize="5.5" fill="#9fc4ee" style={{ fontFamily: "var(--font-digits)" }}>4:16 PM</text>
      <rect x="814" y="280" width="190" height="14" rx="3" fill="#06070a" stroke="url(#cSilver)" strokeWidth="1.4" />
      <text x="868" y="291" fontSize="8" fill="#9ce0ff" style={{ fontFamily: "var(--font-digits)" }}>24</text>
      <text x="944" y="291" fontSize="8" fill="#9ce0ff" style={{ fontFamily: "var(--font-digits)" }}>24</text>
      <path d="M 826 322 L 840 322 L 833 311 Z" fill="#0a0a0c" stroke="#ff4b3a" strokeWidth="2" strokeLinejoin="round" />
      <rect x="852" y="304" width="150" height="24" rx="5" fill="#06070a" stroke="url(#cSilver)" strokeWidth="1.6" />
      {[0, 1].map((k) => (
        <rect key={k} x={880 + k * 62} y="314" width="34" height="4" rx="2" fill="#aab2b9" />
      ))}
      <circle cx="778" cy="300" r="14" fill="#0b0c0e" stroke="#9aa2a9" strokeWidth="1.8" />
        </>
      ) : hilux ? (
        <>
      {/* Hilux: floating landscape screen, wide vent slab, climate strip */}
      <rect x="800" y="180" width="206" height="92" rx="9" fill="#06070a" stroke="#2c3036" strokeWidth="2.4" />
      <rect x="807" y="187" width="192" height="78" rx="5" fill="#1a1f6e" />
      <rect x="807" y="187" width="192" height="78" rx="5" fill="url(#cScreen)" opacity="0.5" />
      <ellipse cx="880" cy="250" rx="70" ry="9" fill="#b44bd0" opacity="0.45" />
      <rect x="936" y="196" width="58" height="56" rx="3" fill="#dfe3ee" opacity="0.14" />
      <text x="812" y="196" fontSize="6" fill="#cfe0ff" style={{ fontFamily: "var(--font-digits)" }}>12:28</text>
      <rect x="806" y="268" width="196" height="8" rx="2" fill="#0a0b0d" />
      <rect x="792" y="282" width="224" height="30" rx="8" fill="#0a0b0d" stroke="#3a3f45" strokeWidth="1.6" />
      {Array.from({ length: 26 }, (_, k) => (
        <line key={k} x1={802 + k * 8.4} x2={802 + k * 8.4} y1="287" y2="307" stroke="#262a30" strokeWidth="2" />
      ))}
      <rect x="896" y="285" width="24" height="24" rx="3" fill="#15171a" stroke="#3a3f45" />
      <path d="M 901 304 L 915 304 L 908 291 Z" fill="none" stroke="#ff4b3a" strokeWidth="2" strokeLinejoin="round" />
      <rect x="792" y="318" width="224" height="22" rx="6" fill="#06070a" stroke="#3a3f45" strokeWidth="1.4" />
      <text x="834" y="334" fontSize="12" fill="#6fd0ff" style={{ fontFamily: "var(--font-digits)" }}>18.0</text>
      <text x="954" y="334" fontSize="12" fill="#6fd0ff" style={{ fontFamily: "var(--font-digits)" }}>18.0</text>
      {[880, 902, 924].map((x) => (
        <circle key={x} cx={x} cy={329} r="2" fill="#f0e040" />
      ))}
        </>
      ) : (
        <>
      {/* floating 9-inch screen */}
      <rect x="814" y="186" width="166" height="92" rx="8" fill="#050607" stroke="#000" strokeWidth="2" />
      <rect x="820" y="192" width="154" height="80" rx="5" fill="url(#cScreen)" />
      <circle cx="882" cy="262" r="40" fill="#3b86d6" opacity="0.12" />
      <text x="826" y="203" fontSize="7" fill="#9fc4ee" style={{ fontFamily: "var(--font-digits)" }}>08:57</text>
      <rect x="946" y="196" width="22" height="3" rx="1.5" fill="#6aa2dd" opacity="0.7" />
      <rect x="824" y="214" width="62" height="52" rx="3" fill="none" stroke="#6aa2dd" strokeOpacity="0.45" />
      <rect x="908" y="214" width="62" height="52" rx="3" fill="none" stroke="#6aa2dd" strokeOpacity="0.25" />

      {/* centre stack: slit vents, hazard, climate panel */}
      {[836, 912].map((x) => (
        <rect key={x} x={x} y="286" width="52" height="6" rx="3" fill="#050607" stroke="#2c3036" />
      ))}
      <path d="M 884 308 L 907 308 L 895.5 294 Z" fill="#0a0a0c" stroke="#ff4b3a" strokeWidth="2.6" strokeLinejoin="round" transform="translate(-6 0)" />
      <rect x="822" y="318" width="156" height="34" rx="6" fill="#08090b" stroke="url(#cSilver)" strokeWidth="1.6" />
      <text x="900" y="341" fontSize="15" fill="#ff5a3d" textAnchor="middle" style={{ fontFamily: "var(--font-digits)" }}>20.0</text>
      {[838, 962].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={335} r={11} fill="#0b0c0e" stroke="#9aa2a9" strokeWidth="1.6" />
          <line x1={cx} y1={335} x2={cx + 4} y2={327} stroke="#d5dbe1" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ))}

        </>
      )}

      {/* door panels with the silver swoosh and grab handle */}
      <path d="M 0 400 L 0 232 L 96 262 L 176 400 Z" fill="url(#cDoor)" stroke="#000" strokeWidth="2" />
      <path d="M 1200 400 L 1200 232 L 1104 262 L 1024 400 Z" fill="url(#cDoor)" stroke="#000" strokeWidth="2" />
      {camry && (
        <>
          <path d="M 0 250 L 100 274 L 120 306 L 0 284 Z" fill="url(#cTan)" />
          <path d="M 1200 250 L 1100 274 L 1080 306 L 1200 284 Z" fill="url(#cTan)" />
        </>
      )}
      <path d="M 8 262 C 62 300 112 350 146 400" fill="none" stroke="url(#cSilver)" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M 1192 262 C 1138 300 1088 350 1054 400" fill="none" stroke="url(#cSilver)" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M 18 322 L 86 344 L 84 358 L 16 338 Z" fill="#0a0a0b" stroke="#6d757c" strokeWidth="1.4" />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={26 + i * 20} y={372 + i * 4} width="13" height="7" rx="2" fill="#2a2d33" />
      ))}

      {/* steering wheel: flat-bottom leather rim, hub with emblem, thumb pads on the spokes */}
      <ellipse cx="600" cy="440" rx="212" ry="152" fill="none" stroke="#0b0c0d" strokeWidth="36" />
      <ellipse cx="600" cy="440" rx="212" ry="152" fill="none" stroke="#fff" strokeOpacity="0.1" strokeWidth="3" transform="translate(0 -13)" />
      <ellipse cx="600" cy="440" rx="212" ry="152" fill="none" stroke="#cfd4d8" strokeOpacity="0.35" strokeWidth="1.2" strokeDasharray="5 6" />
      <path d="M 392 398 L 478 386 L 500 400 L 392 400 Z" fill="#101113" />
      <path d="M 808 398 L 722 386 L 700 400 L 808 400 Z" fill="#101113" />
      {[[440, 392], [486, 392]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="6" fill="#1c1f23" stroke="#7b838a" strokeWidth="1.2" />
      ))}
      {[[760, 392], [714, 392]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="6" fill="#1c1f23" stroke="#7b838a" strokeWidth="1.2" />
      ))}
      {hilux ? (
        <>
          <rect x="530" y="372" width="140" height="40" rx="14" fill="#15171a" stroke="#2f343a" strokeWidth="2" />
          <text x="600" y="391" fontSize="11" fill="#c7ccd1" textAnchor="middle" letterSpacing="2" style={{ fontFamily: "var(--font-digits)" }}>TOYOTA</text>
        </>
      ) : (
        <>
          <path d="M 520 400 Q 548 366 600 364 Q 652 366 680 400 Z" fill="#141518" stroke="url(#cSilver)" strokeWidth="2" />
          <ellipse cx="600" cy="389" rx="24" ry="14" fill="none" stroke="#d6dce1" strokeWidth="2.4" />
          <ellipse cx="600" cy="389" rx="10" ry="14" fill="none" stroke="#d6dce1" strokeWidth="2" />
          <ellipse cx="600" cy="387" rx="14" ry="6" fill="none" stroke="#d6dce1" strokeWidth="2" />
        </>
      )}
    </svg>
  );
}

// --- Jeepney -----------------------------------------------------------------------

function JeepneyDash({ color, braking, reacting }: { color: string; braking: boolean; reacting: boolean }) {
  return (
    <svg viewBox="0 0 1200 400" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="jHood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.4" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.04" />
          <stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id="jDash" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.3" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id="jChrome" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2f5f8" />
          <stop offset="0.5" stopColor="#8a929b" />
          <stop offset="1" stopColor="#d7dde3" />
        </linearGradient>
      </defs>
      {/* flat hood with a chrome grille crest */}
      <path d="M 170 196 L 230 156 L 970 156 L 1030 196 Z" fill={color} />
      <path d="M 170 196 L 230 156 L 970 156 L 1030 196 Z" fill="url(#jHood)" />
      <rect x="560" y="156" width="80" height="40" fill="url(#jChrome)" opacity="0.9" />
      <path d="M 235 168 L 560 164" stroke="#fff" strokeOpacity="0.3" strokeWidth="3" strokeLinecap="round" />
      {[0, 1].map((i) => (
        <g key={i} transform={i ? "translate(1160 0) scale(-1 1)" : "translate(40 0)"}>
          <rect x="30" y="116" width="86" height="64" rx="14" fill="#0b0e12" stroke="url(#jChrome)" strokeWidth="5" />
          <path d="M 40 130 L 106 126 L 104 150 L 44 154 Z" fill="#1a2733" />
        </g>
      ))}

      {/* painted dash with yellow stripe and chrome trim */}
      <path d="M 0 206 L 1200 206 L 1200 400 L 0 400 Z" fill={color} />
      <path d="M 0 206 L 1200 206 L 1200 400 L 0 400 Z" fill="url(#jDash)" />
      <rect x="0" y="206" width="1200" height="8" fill="url(#jChrome)" />
      <rect x="0" y="236" width="1200" height="16" fill="#f2b33d" />
      <rect x="0" y="256" width="1200" height="4" fill="#c8452d" />

      {/* single round gauge pod */}
      <rect x="500" y="148" width="200" height="104" rx="22" fill="#0b0c0e" stroke="url(#jChrome)" strokeWidth="5" />
      <circle cx="600" cy="204" r="42" fill="#05080a" stroke="#2a2e34" strokeWidth="2.5" />
      <DialFace cx={600} cy={204} r={40} />
      <Needle cx={600} cy={204} len={34} />
      <circle cx={600} cy={204} r={4} fill="#2a2e34" stroke="#000" />
      <circle cx={530} cy={166} r={4.5} fill={braking ? "#ff3b2a" : "#3a0f0c"} style={braking ? { filter: "drop-shadow(0 0 5px #ff3b2a)" } : undefined} />
      <path d="M 664 172 L 670 161 L 676 172 Z" fill={reacting ? "#ffb12b" : "#3a2a08"} style={reacting ? { filter: "drop-shadow(0 0 5px #ffb12b)" } : undefined} />

      {/* aftermarket radio and switches */}
      <rect x="800" y="270" width="150" height="44" rx="6" fill="#0a0b0d" stroke="url(#jChrome)" strokeWidth="3" />
      <rect x="812" y="280" width="62" height="24" rx="3" fill="#06150e" />
      <circle cx="904" cy="292" r="9" fill="#1b1e22" stroke="#8a929b" strokeWidth="2" />
      <circle cx="932" cy="292" r="9" fill="#1b1e22" stroke="#8a929b" strokeWidth="2" />
      {[250, 290, 330].map((x) => (
        <rect key={x} x={x} y="272" width="26" height="14" rx="3" fill="#0b0c0e" stroke="#8a929b" strokeWidth="1.5" />
      ))}

      {/* big thin steering wheel with a knob */}
      <ellipse cx="600" cy="470" rx="244" ry="214" fill="none" stroke="#0b0c0d" strokeWidth="20" />
      <ellipse cx="600" cy="470" rx="244" ry="214" fill="none" stroke="#fff" strokeOpacity="0.16" strokeWidth="2" transform="translate(0 -8)" />
      <circle cx="404" cy="372" r="15" fill="url(#jChrome)" stroke="#000" strokeWidth="2" />
      <path d="M 392 386 L 420 360" stroke="#0b0c0d" strokeWidth="10" strokeLinecap="round" />
    </svg>
  );
}

// --- Motorcycle --------------------------------------------------------------------

function BikeCockpit({ color, braking, reacting }: { color: string; braking: boolean; reacting: boolean }) {
  return (
    <svg viewBox="0 0 1200 400" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="tankShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.42" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0.04" />
          <stop offset="1" stopColor="#000" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id="mirrorGlass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9fb4c9" />
          <stop offset="0.5" stopColor="#3a4a5c" />
          <stop offset="1" stopColor="#141c25" />
        </linearGradient>
        <linearGradient id="barChrome" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9d0d7" />
          <stop offset="0.5" stopColor="#4a5058" />
          <stop offset="1" stopColor="#15171a" />
        </linearGradient>
      </defs>

      {/* mirrors on stalks */}
      {[0, 1].map((i) => (
        <g key={i} transform={i ? "translate(1200 0) scale(-1 1)" : undefined}>
          <path d="M 196 372 C 170 300 140 250 112 214" fill="none" stroke="#0e0f11" strokeWidth="8" strokeLinecap="round" />
          <g transform="rotate(-14 96 180)">
            <rect x="40" y="132" width="112" height="76" rx="22" fill="#0b0c0e" stroke="#000" strokeWidth="2" />
            <rect x="48" y="140" width="96" height="60" rx="16" fill="url(#mirrorGlass)" />
            <path d="M 58 150 L 100 146" stroke="#fff" strokeOpacity="0.5" strokeWidth="3" strokeLinecap="round" />
          </g>
        </g>
      ))}

      {/* tank with a highlight and filler cap */}
      <path d="M 250 400 C 290 330 430 292 600 290 C 770 292 910 330 950 400 Z" fill={color} />
      <path d="M 250 400 C 290 330 430 292 600 290 C 770 292 910 330 950 400 Z" fill="url(#tankShade)" />
      <path d="M 330 372 C 400 326 500 310 600 308" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="4" strokeLinecap="round" />
      <circle cx="600" cy="332" r="20" fill="#14161a" stroke="url(#barChrome)" strokeWidth="4" />

      {/* instrument pod */}
      <path d="M 520 300 L 520 210 Q 520 160 600 160 Q 680 160 680 210 L 680 300 Z" fill="#0b0c0e" stroke="#000" strokeWidth="2" />
      <circle cx="600" cy="218" r="56" fill="#05080a" stroke="#2a2e34" strokeWidth="3" />
      <DialFace cx={600} cy={218} r={54} />
      <Needle cx={600} cy={218} len={46} />
      <circle cx="600" cy="218" r="5" fill="#2a2e34" stroke="#000" />
      <circle cx="548" cy="270" r="5" fill={braking ? "#ff3b2a" : "#3a0f0c"} style={braking ? { filter: "drop-shadow(0 0 5px #ff3b2a)" } : undefined} />
      <path d="M 646 276 L 652 265 L 658 276 Z" fill={reacting ? "#ffb12b" : "#3a2a08"} style={reacting ? { filter: "drop-shadow(0 0 5px #ffb12b)" } : undefined} />
      <rect x="696" y="236" width="104" height="44" rx="8" fill="#04100c" stroke="#2a2e34" strokeWidth="2.5" />

      <g transform="translate(0 -34)">
      {/* handlebars, grips, levers */}
      <path d="M 600 350 C 450 340 300 350 166 380" fill="none" stroke="#050506" strokeWidth="20" strokeLinecap="round" />
      <path d="M 600 350 C 750 340 900 350 1034 380" fill="none" stroke="#050506" strokeWidth="20" strokeLinecap="round" />
      <path d="M 600 345 C 450 335 300 345 170 374" fill="none" stroke="url(#barChrome)" strokeWidth="6" strokeLinecap="round" />
      <path d="M 600 345 C 750 335 900 345 1030 374" fill="none" stroke="url(#barChrome)" strokeWidth="6" strokeLinecap="round" />
      <rect x="570" y="334" width="60" height="30" rx="8" fill="#16181c" stroke="#000" strokeWidth="2" />
      <path d="M 240 370 C 200 344 160 330 118 326" fill="none" stroke="#0a0a0b" strokeWidth="7" strokeLinecap="round" />
      <path d="M 960 370 C 1000 344 1040 330 1082 326" fill="none" stroke="#0a0a0b" strokeWidth="7" strokeLinecap="round" />

      {/* gloved hands */}
      {[0, 1].map((i) => (
        <g key={i} transform={i ? "translate(1200 0) scale(-1 1)" : undefined}>
          <ellipse cx="146" cy="384" rx="78" ry="44" fill="#1a1d22" stroke="#000" strokeWidth="2" />
          <path d="M 80 372 C 110 356 150 352 196 360" fill="none" stroke="#fff" strokeOpacity="0.14" strokeWidth="3" strokeLinecap="round" />
          {[0, 1, 2, 3].map((f) => (
            <path key={f} d={`M ${92 + f * 12} ${396 + f * 2} Q 84 ${410 + f * 2} ${100 + f * 12} ${420}`} fill="none" stroke="#050506" strokeWidth="2.4" strokeLinecap="round" />
          ))}
          <path d="M 200 384 C 220 372 236 372 250 380 L 244 408 C 226 410 208 404 200 396 Z" fill="#15171b" stroke="#000" strokeWidth="2" />
        </g>
      ))}
      </g>
    </svg>
  );
}

// --- Cabin furniture: roof, pillars, mirror (cars and jeepney) ------------------------

function Cabin({ shape, phase, crash, light }: { shape: VehicleShape; phase: Phase; crash: boolean; light?: boolean }) {
  const swing = phase === "done" && crash ? -38 : phase === "braking" ? -24 : phase === "done" ? -4 : null;
  return (
    <>
      <div className={`absolute inset-x-0 top-0 h-[3.5%] bg-gradient-to-b ${light ? "from-[#d9d9d4] to-[#a8a8a3]" : "from-black to-[#0b0c0e]"}`} />
      <div
        className={`absolute inset-y-0 left-0 w-[7%] bg-gradient-to-r ${light ? "from-[#c4c4bf] to-[#6e6f70]" : "from-black to-[#0f1114]"}`}
        style={{ clipPath: "polygon(0 0, 100% 0, 25% 100%, 0 100%)" }}
      />
      <div
        className={`absolute inset-y-0 right-0 w-[7%] bg-gradient-to-l ${light ? "from-[#c4c4bf] to-[#6e6f70]" : "from-black to-[#0f1114]"}`}
        style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%, 75% 100%)" }}
      />
      {/* rear-view mirror: reflective glass in a dark housing */}
      <div className="absolute left-1/2 top-[3.5%] h-[4.5%] w-[11%] -translate-x-1/2 rounded-b-xl border border-black bg-[#0b0c0e] p-[3px] shadow-xl">
        <div
          className="h-full w-full rounded-b-lg"
          style={{ background: "linear-gradient(160deg,#8aa0b8 0%,#33414f 45%,#10171f 100%)" }}
        />
      </div>
      {shape === "jeepney" && (
        <div
          className="absolute left-[53%] top-[12%] origin-top"
          style={{
            transform: swing === null ? undefined : `rotate(${swing}deg)`,
            transition: "transform 0.5s ease-out",
            animation: swing === null ? "ornament-sway 3.4s ease-in-out infinite" : undefined,
          }}
        >
          <svg width="30" height="86" viewBox="0 0 30 86">
            <line x1="15" y1="0" x2="15" y2="46" stroke="#d9c9a0" strokeWidth="1.4" />
            {[6, 14, 22, 30, 38].map((y) => (
              <circle key={y} cx="15" cy={y} r="3.2" fill="#c8452d" stroke="#5a1a0e" />
            ))}
            <rect x="12.6" y="48" width="4.8" height="26" rx="1.2" fill="#f2b33d" stroke="#6b4a08" />
            <rect x="7" y="55" width="16" height="4.8" rx="1.2" fill="#f2b33d" stroke="#6b4a08" />
          </svg>
        </div>
      )}
    </>
  );
}

export default function DriverInterior({ shape, color, model, phase, crash, speedoRef, gapHudRef }: Props) {
  const corolla = model === "corolla" || model === "camry" || model === "hilux";
  const bike = shape === "motorcycle";
  const jeep = shape === "jeepney";
  const braking = phase === "braking" || (phase === "done" && crash);
  const reacting = phase === "reacting";
  const stage: CSSProperties = {
    width: "min(112cqw, 120cqh)",
    aspectRatio: "3 / 1",
    ["--spd" as string]: 0,
    fontFamily: "var(--font-digits)",
  };
  const fs = (k: number) => `calc(min(112cqw, 120cqh) * ${k})`;

  return (
    <div className="absolute inset-0" style={{ containerType: "size" }} aria-hidden>
      {!bike && <Cabin shape={shape} phase={phase} crash={crash} light={model === "corolla" || model === "vios" || model === "hilux"} />}

      {/* fills the dash colour out to the edges when the view is wider than the stage */}
      {!bike && (
        <div
          className="absolute inset-x-0 bottom-0"
          style={{
            height: "min(19.8cqw, 21.2cqh)",
            background: jeep ? color : "linear-gradient(#17191d,#09090a)",
          }}
        />
      )}

      <div ref={speedoRef} className="spd-stage absolute bottom-0 left-1/2 -translate-x-1/2" style={stage}>
        {bike ? (
          <BikeCockpit color={color} braking={braking} reacting={reacting} />
        ) : jeep ? (
          <JeepneyDash color={color} braking={braking} reacting={reacting} />
        ) : model ? (
          <CorollaDash color={color} braking={braking} reacting={reacting} model={model} />
        ) : (
          <CarDash color={color} pickup={shape === "pickup"} braking={braking} reacting={reacting} />
        )}

        {/* live digital speed: under the needle */}
        <span
          className="spd-digits glow-amber absolute -translate-x-1/2 font-bold leading-none"
          style={{
            left: X(600),
            top: Y(bike ? 250 : jeep ? 226 : corolla ? 206 : 240),
            fontSize: fs(bike ? 0.021 : corolla ? 0.024 : 0.018),
            ...(corolla ? { color: "#d8f1ff", textShadow: "0 0 8px rgba(71,198,255,0.7)" } : {}),
          }}
        />

        {/* gap readout on the centre screen / radio / bike LCD */}
        <div
          className="absolute -translate-x-1/2 text-center leading-none"
          style={{
            left: X(bike ? 748 : jeep ? 843 : 897),
            top: Y(bike ? 242 : jeep ? 271 : 204),
            width: X(bike ? 96 : jeep ? 58 : 140),
          }}
        >
          <div className="engrave whitespace-nowrap !text-[0.9em] !tracking-normal" style={{ fontSize: fs(0.0085) }}>
            gap m
          </div>
          <div className="glow-green font-bold" style={{ fontSize: fs(bike ? 0.017 : jeep ? 0.015 : 0.022) }}>
            <span ref={gapHudRef}>—</span>
          </div>
        </div>
      </div>
    </div>
  );
}
