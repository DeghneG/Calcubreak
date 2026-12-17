"use client";

import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  SURFACES,
  AVG_PERSON_KG,
  VEHICLES,
  VEHICLE_CATEGORIES,
  vehiclesIn,
  impactSpeedKmh,
  kineticEnergyKJ,
  brakeInputFor,
  CONDITIONS,
  CONDITION_IDS,
  MUD_DEPTHS,
  MUD_DEPTH_IDS,
  type MudDepth,
  maxSafeSpeedKmh,
  passengersFor,
  stoppingDistances,
  type ConditionId,
  type SurfaceId,
  type VehicleCategory,
  type VehicleId,
} from "@/lib/physics";
import DriverInterior from "./DriverInterior";
import type { MapId, Phase, Pov } from "./Scene";
import { LogoMark } from "./Logo";

const Scene = dynamic(() => import("./Scene"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center text-sm text-white/50">Loading 3D scene…</div>
  ),
});

const POVS: { id: Pov; label: string }[] = [
  { id: "chase", label: "Chase" },
  { id: "side", label: "Side" },
  { id: "front", label: "Front" },
  { id: "top", label: "Top" },
  { id: "driver", label: "Driver" },
];

const STATUS: Record<Phase, string> = {
  idle: "Ready",
  approach: "Approaching the brake point…",
  reacting: "Hazard! Reacting…",
  braking: "Braking…",
  done: "Stopped",
};

// Each step can spotlight part of the page: `target` is a data-tour id (several elements may share
// one and are outlined together), `area` is a fraction box [x, y, w, h] of the 3D view (used for the
// road, which is not a DOM element).
type TourStep = { title: string; body: React.ReactNode; target?: string; area?: [number, number, number, number] };

const TOUR: TourStep[] = [
  {
    title: "What is CalcuBreak?",
    body: (
      <>
        <p>
          It shows how far a vehicle really travels before it stops, and whether that is enough to avoid an obstacle
          on the road.
        </p>
        <p className="mt-2">
          The vehicle holds its speed up to the <b>brake point</b>, then the brakes build up and the tyres slow it
          down. The distance that takes is the <b>braking distance</b>, and it depends on speed, load, the road and the
          condition of the vehicle.
        </p>
        <p className="mt-2 text-white/60">This short tour highlights each part of the screen. Use Next to step through.</p>
      </>
    ),
  },
  {
    title: "1 · Choose a vehicle and road",
    target: "setup",
    body: (
      <p>
        Pick a <b>vehicle</b>, a <b>road surface</b> (the keys at the top left of the 3D view; this sets the grip, and a wet road comes with rain), then set the <b>speed</b> and{" "}
        <b>load</b> below them. Heavier loads and wet or muddy roads mean less grip, so the vehicle needs more road
        to stop. <b>Obstacle position</b> places the red barrier.
      </p>
    ),
  },
  {
    title: "2 · Pick the brake point",
    target: "road",
    area: [0.08, 0.5, 0.84, 0.46],
    body: (
      <p>
        <b>Click on the road</b> where the driver starts braking. A yellow line shows the spot, and the hint
        under the Start button tells you how far it is from the start. The obstacle never moves, so the closer you set
        the brake point, the smaller the gap you have to stop in.
      </p>
    ),
  },
  {
    title: "3 · Press START",
    target: "start",
    body: (
      <p>
        The vehicle cruises up to the brake point at constant speed, then the run begins. You can press it again after
        the vehicle has stopped.
      </p>
    ),
  },
  {
    title: "4 · Watch the phases",
    target: "status",
    body: (
      <p>
        These lights follow the run: <b>braking</b> (brake lights and skid marks), then <b>stopped</b> or{" "}
        <b>crash</b>. The green bar in the 3D view is the live gap to the obstacle.
      </p>
    ),
  },
  {
    title: "5 · Read the result",
    target: "result",
    body: (
      <p>
        The bar shows how far the vehicle needs to stop. The white marker is the obstacle:
        if the bar passes it you crash, and the console tells you the impact speed. Otherwise it shows how many metres
        you had to spare.
      </p>
    ),
  },
  {
    title: "6 · Change the camera",
    target: "camera",
    body: (
      <p>
        The bar at the top of the 3D view switches the <b>camera</b>: chase, side, front, top, or the driver&rsquo;s
        seat.
      </p>
    ),
  },
  {
    title: "7 · Compare and tweak",
    target: "view",
    body: (
      <p>
        Turn on <b>Compare side by side</b> to put a second vehicle in the left lane. Give it a different road surface, or different tyres and brakes, and watch both stop together.
        You can also slow the run down, or switch ABS off to see locked wheels.
      </p>
    ),
  },
];

function Tour({ step, setStep, onClose }: { step: number; setStep: (n: number) => void; onClose: () => void }) {
  const last = step === TOUR.length - 1;
  const t = TOUR[step];
  const cardRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [card, setCard] = useState<{ left: number; top: number } | null>(null);

  // Find the target's rectangle (union of every element carrying the id), scrolling it into view first.
  useLayoutEffect(() => {
    const measure = () => {
      let r: { x: number; y: number; w: number; h: number } | null = null;
      if (t.area) {
        const sc = document.querySelector('[data-tour~="scene"]');
        if (sc) {
          const b = sc.getBoundingClientRect();
          r = { x: b.left + b.width * t.area[0], y: b.top + b.height * t.area[1], w: b.width * t.area[2], h: b.height * t.area[3] };
        }
      } else if (t.target) {
        const els = Array.from(document.querySelectorAll(`[data-tour~="${t.target}"]`));
        if (els.length) {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const el of els) {
            const b = el.getBoundingClientRect();
            x0 = Math.min(x0, b.left);
            y0 = Math.min(y0, b.top);
            x1 = Math.max(x1, b.right);
            y1 = Math.max(y1, b.bottom);
          }
          r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        }
      }
      // Phone: the card sits over the 3D view, so bring the target just under the sticky START
      // button at the top of the scrolling panel.
      if (r && t.target && t.target !== "start" && !t.area && window.innerWidth < 640 && !fitted) {
        let p: HTMLElement | null = (document.querySelector(`[data-tour~="${t.target}"]`) as HTMLElement | null)?.parentElement ?? null;
        while (p) {
          const oy = getComputedStyle(p).overflowY;
          if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) break;
          p = p.parentElement;
        }
        if (p) {
          const delta = r.y - (p.getBoundingClientRect().top + 100);
          if (Math.abs(delta) > 4) {
            p.scrollBy({ top: delta, behavior: "instant" });
            fitted = true;
            measure();
            return;
          }
        }
      }
      setBox(r);
    };
    let fitted = false;
    if (t.target && !t.area && window.innerWidth >= 640) {
      const first = document.querySelector(`[data-tour~="${t.target}"]`);
      first?.scrollIntoView({ block: "nearest" });
    }
    measure();
    const id = window.setTimeout(measure, 120); // after any scroll settles
    const id2 = window.setTimeout(measure, 450);
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(id2);
      window.removeEventListener("resize", measure);
    };
  }, [t]);

  // Put the card beside the highlighted area: left of it, else right, below or above.
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cw = el.offsetWidth;
    const ch = el.offsetHeight;
    const m = 16;
    if (vw < 640 && box) {
      const low = box.y + box.h / 2 < vh * 0.45;
      setCard({ left: (vw - cw) / 2, top: low ? vh - ch - 8 : 8 });
      return;
    }
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    if (!box) {
      setCard({ left: (vw - cw) / 2, top: (vh - ch) / 2 });
      return;
    }
    const cy = clamp(box.y + box.h / 2 - ch / 2, m, vh - ch - m);
    const cx = clamp(box.x + box.w / 2 - cw / 2, m, vw - cw - m);
    if (box.x - cw - 2 * m >= 0) setCard({ left: box.x - cw - m * 1.5, top: cy });
    else if (box.x + box.w + cw + 2 * m <= vw) setCard({ left: box.x + box.w + m * 1.5, top: cy });
    else if (box.y + box.h + ch + 2 * m <= vh) setCard({ left: cx, top: box.y + box.h + m * 1.5 });
    else if (box.y - ch - 2 * m >= 0) setCard({ left: cx, top: box.y - ch - m * 1.5 });
    else setCard({ left: (vw - cw) / 2, top: m });
  }, [box, step]);

  const pad = 6;
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="How CalcuBreak works">
      {/* click-blocker; when there is no target it also dims the page */}
      <div className={`absolute inset-0 ${box ? "" : "bg-black/60"}`} />
      {box && (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-lg ring-2 ring-[#ffc21a] transition-all duration-300"
          style={{
            left: box.x - pad,
            top: box.y - pad,
            width: box.w + pad * 2,
            height: box.h + pad * 2,
            boxShadow: "0 0 0 9999px rgba(0,0,0,0.62), 0 0 22px 4px rgba(255,194,26,0.45)",
          }}
        />
      )}
      <div
        ref={cardRef}
        className="absolute max-h-[46vh] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-white/15 bg-[#12161a] p-5 text-sm leading-relaxed max-sm:w-[calc(100vw-1rem)] max-sm:p-3.5 max-sm:text-[13px] max-sm:leading-snug text-white/85 shadow-2xl transition-all duration-300"
        style={card ? { left: card.left, top: card.top } : { left: 16, top: 16, visibility: "hidden" }}
      >
        <div className="mb-3 flex items-center justify-between max-sm:mb-1.5">
          <span className="text-[11px] tracking-widest text-white/50">
            STEP {step + 1} OF {TOUR.length}
          </span>
          <button type="button" onClick={onClose} className="text-xs text-white/60 hover:text-white">
            Skip
          </button>
        </div>
        <h2 className="mb-2 text-lg font-semibold text-white max-sm:mb-1 max-sm:text-base">{t.title}</h2>
        <div>{t.body}</div>
        <div className="mt-5 flex items-center justify-between max-sm:mt-3">
          <div className="flex gap-1.5" aria-hidden>
            {TOUR.map((_, i) => (
              <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === step ? "bg-[#ffc21a]" : "bg-white/25"}`} />
            ))}
          </div>
          <div className="flex gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="rounded-md border border-white/20 px-3 py-1.5 text-xs hover:border-white/50"
              >
                Back
              </button>
            )}
            <button
              type="button"
              autoFocus
              onClick={() => (last ? onClose() : setStep(step + 1))}
              className="rounded-md bg-[#ffc21a] px-4 py-1.5 text-xs font-semibold text-black hover:bg-[#ffd04d]"
            >
              {last ? "Got it" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Cockpit parts ---------- */

function Module({
  title,
  children,
  className = "",
  tour,
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
  tour?: string;
}) {
  return (
    <section className={`module ${className}`} data-tour={tour}>
      <span className="screw left-1.5 top-1.5" aria-hidden />
      <span className="screw right-1.5 top-1.5" aria-hidden />
      <span className="screw bottom-1.5 left-1.5" aria-hidden />
      <span className="screw bottom-1.5 right-1.5" aria-hidden />
      {title && <h2 className="engrave mb-3 text-center">{title}</h2>}
      {children}
    </section>
  );
}

// One drawn pictogram per camera, all on a 24-unit grid with the same 1.6 stroke.
function CamIcon({ id }: { id: Pov }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      {id === "chase" && (
        <>
          <path d="M9 16v-2.6l1.6-.7L12 9.8h4.2l1.9 2.9 1.9.7V16z" />
          <circle cx="11.6" cy="17" r="1.5" />
          <circle cx="17.8" cy="17" r="1.5" />
          <path d="M2.5 11h3.2M1.5 14h4.2M3.5 17h2.2" />
        </>
      )}
      {id === "side" && (
        <>
          <path d="M3 15.5v-2.4l2.5-.8 2.3-3.4h7l3 3.4 2.7.7v2.5z" />
          <circle cx="7.6" cy="16.6" r="1.8" />
          <circle cx="16.8" cy="16.6" r="1.8" />
          <path d="M3 20.2h18" />
        </>
      )}
      {id === "front" && (
        <>
          <path d="M5 17v-4l1.7-4.6h10.6L19 13v4z" />
          <path d="M6.8 12.6h10.4" />
          <circle cx="8" cy="14.8" r="1" />
          <circle cx="16" cy="14.8" r="1" />
          <path d="M7 17v2.4M17 17v2.4" />
        </>
      )}
      {id === "top" && (
        <>
          <rect x="3" y="8" width="18" height="8" rx="3" />
          <path d="M8.5 8.6v6.8M15.5 8.6v6.8M3 12h2" />
        </>
      )}
      {id === "driver" && (
        <>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="2" />
          <path d="M4.2 11h5.8M14 11h5.8M12 14v6" />
        </>
      )}
    </svg>
  );
}

function PushButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className="pbtn">
      {children}
    </button>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="toggle group relative"
    >
      <span className="led" aria-hidden />
      <span className="toggle-slot" aria-hidden>
        <span className="toggle-lever" />
      </span>
      <span className="engrave text-center leading-tight">{label}</span>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 [.toggle:first-child_&]:left-0 [.toggle:first-child_&]:translate-x-0 [.toggle:last-child_&]:left-auto [.toggle:last-child_&]:right-0 [.toggle:last-child_&]:translate-x-0 z-30 mb-2 w-44 -translate-x-1/2 rounded-md border border-white/15 bg-[#0d1013] px-3 py-2 text-left text-[11px] font-normal normal-case leading-snug tracking-normal text-white/90 opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        <b className="mb-0.5 block text-white">{label}</b>
        {hint}
      </span>
    </button>
  );
}

function Fader({
  label,
  value,
  unit,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <div className="mb-0.5 flex items-end justify-between">
        <span className="engrave">{label}</span>
        <span className="digits glow-amber text-base">
          {value} <span className="text-[11px] opacity-70">{unit}</span>
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="fader"
        style={{ "--p": `${p}%` } as React.CSSProperties}
      />
      <div className="digits flex justify-between px-1 text-[9px] text-white/30" aria-hidden>
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </label>
  );
}

// Round analog gauge. 270° sweep, 0 at lower left.
function Dial({
  value,
  min,
  max,
  major,
  minor,
  label,
  unit,
  decimals = 0,
  redFrom,
}: {
  value: number;
  min: number;
  max: number;
  major: number;
  minor: number;
  label: string;
  unit: string;
  decimals?: number;
  redFrom?: number;
}) {
  const sweep = 270;
  const ang = (v: number) => -135 + (sweep * (v - min)) / (max - min);
  const pt = (a: number, r: number) => {
    const rad = (a * Math.PI) / 180;
    return [60 + r * Math.sin(rad), 60 - r * Math.cos(rad)] as const;
  };
  const ticks: React.ReactNode[] = [];
  const count = Math.round((max - min) / minor);
  for (let i = 0; i <= count; i++) {
    const v = min + i * minor;
    const isMajor = Math.abs((v - min) / major - Math.round((v - min) / major)) < 1e-6;
    const a = ang(v);
    const [x1, y1] = pt(a, isMajor ? 38 : 42);
    const [x2, y2] = pt(a, 47);
    const red = redFrom !== undefined && v >= redFrom;
    ticks.push(
      <line
        key={`t${i}`}
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={red ? "#ff4b3a" : "#cfd5db"}
        strokeWidth={isMajor ? 1.6 : 0.8}
      />,
    );
    if (isMajor) {
      const [tx, ty] = pt(a, 30);
      ticks.push(
        <text
          key={`n${i}`}
          x={tx}
          y={ty}
          fontSize="7"
          fill="#cfd5db"
          textAnchor="middle"
          dominantBaseline="central"
          style={{ fontFamily: "var(--font-digits)" }}
        >
          {decimals ? v.toFixed(decimals) : v}
        </text>,
      );
    }
  }
  const needle = ang(Math.min(Math.max(value, min), max));
  return (
    <figure className="text-center">
      <svg viewBox="0 0 120 120" role="img" aria-label={`${label}: ${value.toFixed(decimals)} ${unit}`} className="mx-auto w-full max-w-[150px]">
        <circle cx="60" cy="60" r="58" fill="#0a0b0d" stroke="#2b2f36" strokeWidth="2" />
        <circle cx="60" cy="60" r="53" fill="#06080a" stroke="#000" />
        {ticks}
        <text
          x="60"
          y="89"
          fontSize="12"
          fontWeight="700"
          fill="#ffb12b"
          textAnchor="middle"
          style={{ fontFamily: "var(--font-digits)" }}
        >
          {value.toFixed(decimals)}
        </text>
        <text x="60" y="98" fontSize="5.6" fill="#cfd5db" textAnchor="middle" letterSpacing="1.2">
          {label}
        </text>
        <text x="60" y="105.5" fontSize="5" fill="#8d96a0" textAnchor="middle">
          {unit}
        </text>
        <g
          style={{
            transform: `rotate(${needle}deg)`,
            transformOrigin: "60px 60px",
            transition: "transform 0.35s cubic-bezier(.3,1.4,.5,1)",
          }}
        >
          <line x1="60" y1="66" x2="60" y2="16" stroke="#ff7a1a" strokeWidth="2" strokeLinecap="round" />
        </g>
        <circle cx="60" cy="60" r="5" fill="#2b2f36" stroke="#000" />
        <circle cx="60" cy="60" r="1.6" fill="#8d96a0" />
      </svg>
    </figure>
  );
}

function Readout({
  label,
  value,
  tone = "amber",
  big = false,
}: {
  label: string;
  value: string;
  tone?: "amber" | "green" | "red";
  big?: boolean;
}) {
  return (
    <div className="text-center">
      <dt className="engrave !text-[9.5px]">{label}</dt>
      <dd className={`digits glow-${tone} ${big ? "text-2xl" : "text-lg"} font-semibold`}>{value}</dd>
    </div>
  );
}

// The windshield: water droplets that form, swell and run down the glass, plus tandem wipers
// that sweep over them and clear what they touch. One 2D canvas over the 3D view; the geometry
// follows the same stage the interior artwork uses, so the wipers pivot at the cowl.
function Windshield({ wet, wipers, jeep, speedoRef, rightOnly = false }: { wet: boolean; wipers: boolean; jeep: boolean; speedoRef: React.RefObject<HTMLElement | null>; rightOnly?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wetRef = useRef(wet);
  const wipersRef = useRef(wipers);
  useEffect(() => {
    wetRef.current = wet;
    wipersRef.current = wipers;
  }, [wet, wipers]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    type Drop = {
      x: number;
      y: number;
      r: number;
      vy: number;
      trail: number;
      slide: boolean;
      limit: number;
      wait: number; // > 0: wiped clean, waiting to reform
    };
    let w = 0;
    let h = 0;
    const spawn = (anywhere: boolean, small = false): Drop => ({
      x: Math.random() * w,
      y: Math.random() * h * (anywhere ? 0.85 : 0.35),
      r: small ? 1.2 : 2 + Math.random() * 3.5,
      vy: 0,
      trail: 0,
      slide: false,
      limit: 6 + Math.random() * 3,
      wait: 0,
    });
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();
    const drops = Array.from({ length: 60 }, () => spawn(true));

    // Wiper geometry in screen space (angles in degrees, counter-clockwise from +x).
    // Cars use a tandem pair: both blades pivot low on the glass and swing the same way together.
    // Jeepneys (like buses and trucks) use an opposed pair that sweeps out to both pillars.
    const ends = jeep
      ? [
          { x: 330, from: 4, to: 140, len: 1 }, // driver-side wiper sweeps out to the left
          { x: 870, from: 176, to: 40, len: 1 }, // passenger-side wiper sweeps out to the right
        ]
      : [
          { x: 330, from: 4, to: 138, len: 1 }, // driver blade (longer)
          { x: 700, from: 4, to: 138, len: 0.84 }, // passenger blade, in step with it
        ];
    let phase = 0; // 0 parked, 0..1 sweeping (fraction of a stroke), < 0 resting (seconds left)
    let prev = 0; // previous stroke progress 0..1
    let last = performance.now();
    let raf = 0;

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      ctx.clearRect(0, 0, w, h);

      const stageW = Math.min(1.12 * w, 1.2 * h);
      const u = stageW / 1200;
      const stageTop = h - stageW / 3;
      const py = stageTop + (jeep ? 160 : 178) * u;
      const L = (jeep ? 360 : 335) * u; // long blades, like a real tandem pair

      // Rain-sensing wipers: the faster you drive, the more water hits the glass, so the stroke gets
      // quicker and the pause between strokes shrinks to nothing (continuous wiping above ~45 km/h).
      const kmh = Number(speedoRef.current?.style.getPropertyValue("--spd")) || 0;
      const intensity = 0.3 + 0.7 * Math.min(kmh / 100, 1);
      const sweepS = 1.5 - 0.6 * intensity; // seconds per full up-and-back stroke
      const restS = 1.8 * Math.max(0, 0.6 - intensity);

      // advance the wiper cycle
      const on = wipersRef.current && !reduce;
      if (phase === 0) {
        if (on) phase = 1e-4;
      } else if (phase < 0) {
        phase += dt;
        if (phase >= 0) phase = on ? 1e-4 : 0;
      } else {
        phase += dt / sweepS;
        if (phase >= 1) phase = on ? (restS > 0 ? -restS : 1e-4) : 0;
      }
      let prog = 0;
      if (phase > 0 && phase < 1) {
        // harmonic motion, like a crank-driven linkage: slows to a stop at each end of the stroke
        prog = (1 - Math.cos(2 * Math.PI * phase)) / 2;
      }

      // wipers clear drops inside the sector they swept this frame
      const swept = prog !== prev;
      const lo = Math.min(prog, prev);
      const hi = Math.max(prog, prev);

      for (const d of drops) {
        if (!wetRef.current) break;
        if (d.wait > 0) {
          d.wait -= dt;
          if (d.wait <= 0) Object.assign(d, spawn(true, true));
          continue;
        }
        if (swept) {
          for (const e of ends) {
            const px = w / 2 + (e.x - 600) * u;
            const dx = d.x - px;
            const dy = py - d.y;
            const dist = Math.hypot(dx, dy);
            if (dist > L * e.len * 1.02 || dist < L * e.len * 0.12) continue;
            const phi = (Math.atan2(dy, dx) * 180) / Math.PI;
            const a0 = e.from + (e.to - e.from) * lo;
            const a1 = e.from + (e.to - e.from) * hi;
            if (phi >= Math.min(a0, a1) - 3 && phi <= Math.max(a0, a1) + 3) {
              d.wait = 1.5 + Math.random() * 5;
              break;
            }
          }
          if (d.wait > 0) continue;
        }
        if (!reduce) {
          if (!d.slide) {
            d.r += dt * 0.4;
            if (d.r > d.limit) d.slide = true;
          } else {
            d.vy = Math.min(d.vy + dt * (70 + d.r * 12), 200);
            d.y += d.vy * dt;
            d.trail = Math.min(d.trail + d.vy * dt, 160);
            d.r = Math.max(d.r - dt * 0.25, 2.4);
            if (d.y > h + 20) Object.assign(d, spawn(false));
          }
        }
        if (d.slide && d.trail > 1) {
          ctx.strokeStyle = "rgba(190,215,255,0.10)";
          ctx.lineWidth = d.r * 0.7;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(d.x, d.y - d.trail);
          ctx.lineTo(d.x, d.y);
          ctx.stroke();
        }
        const rx = d.r;
        const ry = d.r * (d.slide ? 1.35 : 1.1);
        const g = ctx.createRadialGradient(d.x - rx * 0.3, d.y - ry * 0.3, 0, d.x, d.y, ry * 1.2);
        g.addColorStop(0, "rgba(225,238,255,0.38)");
        g.addColorStop(0.6, "rgba(120,150,190,0.14)");
        g.addColorStop(1, "rgba(15,25,45,0.4)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.22)";
        ctx.lineWidth = 0.7;
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.beginPath();
        ctx.ellipse(d.x - rx * 0.35, d.y - ry * 0.42, rx * 0.26, ry * 0.18, -0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      prev = prog;

      // draw the wipers on top of the drops
      for (const e of ends) {
        const px = w / 2 + (e.x - 600) * u;
        const Le = L * e.len;
        const a = ((e.from + (e.to - e.from) * prog) * Math.PI) / 180;
        const dx = Math.cos(a);
        const dy = -Math.sin(a);
        ctx.lineCap = "round";
        ctx.strokeStyle = "#0a0a0b";
        ctx.lineWidth = Math.max(3.5, Le * 0.022);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + dx * Le * 0.97, py + dy * Le * 0.97);
        ctx.stroke();
        ctx.strokeStyle = "#050506";
        ctx.lineWidth = Math.max(6, Le * 0.034);
        ctx.beginPath();
        ctx.moveTo(px + dx * Le * 0.2, py + dy * Le * 0.2);
        ctx.lineTo(px + dx * Le, py + dy * Le);
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + dx * Le * 0.2 - dy * 1.5, py + dy * Le * 0.2 + dx * 1.5);
        ctx.lineTo(px + dx * Le - dy * 1.5, py + dy * Le + dx * 1.5);
        ctx.stroke();
        ctx.fillStyle = "#1a1c20";
        ctx.beginPath();
        ctx.arc(px, py, Math.max(5, Le * 0.028), 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [jeep, speedoRef]);
  // Compare mode: the left half of the view is the dry, sunny lane, so no drops or wiper blades there.
  return (
    <canvas
      ref={ref}
      className="absolute inset-0 h-full w-full"
      style={rightOnly ? { clipPath: "inset(0 0 0 50%)" } : undefined}
    />
  );
}
// Windshield frame and dashboard drawn over the 3D view for the driver's seat.
function DriverHud({
  vehicle,
  speedoRef,
  gapHudRef,
  phase,
  crash,
  runKey,
  wet,
  split = false,
}: {
  vehicle: VehicleId;
  speedoRef: React.RefObject<HTMLDivElement | null>;
  gapHudRef: React.RefObject<HTMLSpanElement | null>;
  phase: Phase;
  crash: boolean;
  runKey: number;
  wet: boolean;
  split?: boolean;
}) {
  const spec = VEHICLES[vehicle];
  const bike = spec.shape === "motorcycle";
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {!bike && <Windshield wet={wet} wipers={wet} jeep={spec.shape === "jeepney"} speedoRef={speedoRef} rightOnly={split} />}
      {/* run cues: drawn under the cabin so pillars and dash stay in front */}
      {phase === "braking" && <div className="hud-brake-vignette absolute inset-0" />}
      {phase === "done" && crash && <div key={runKey} className="hud-crash-flash absolute inset-0" />}
      <DriverInterior
        shape={spec.shape}
        color={spec.color}
        model={vehicle === "corolla" || vehicle === "vios" || vehicle === "camry" || vehicle === "hilux" ? vehicle : undefined}
        phase={phase}
        crash={crash}
        speedoRef={speedoRef}
        gapHudRef={gapHudRef}
      />
      {phase === "braking" && (
        <div className="absolute left-1/2 top-[16%] -translate-x-1/2 rounded-md border-2 border-[#ff4b3a] bg-black/60 px-5 py-2">
          <p className="digits glow-red text-2xl font-bold tracking-[0.25em]">BRAKING</p>
        </div>
      )}
      {phase === "done" && (
        <div
          className={`absolute left-1/2 top-[16%] -translate-x-1/2 rounded-md border-2 bg-black/60 px-5 py-2 ${
            crash ? "border-[#ff4b3a]" : "border-[#5cff9d]"
          }`}
        >
          <p className={`digits text-2xl font-bold tracking-[0.25em] ${crash ? "glow-red" : "glow-green"}`}>
            {crash ? "IMPACT" : "STOPPED"}
          </p>
        </div>
      )}
    </div>
  );
}

export default function CalcuBreak() {
  const [vehicle, setVehicle] = useState<VehicleId>("jeepney");
  const [condition, setCondition] = useState<ConditionId>("new");
  const [abs, setAbs] = useState(true);
  const [gradePct, setGradePct] = useState(0);
  const [surface, setSurface] = useState<SurfaceId>("wet");
  const [compareSurface, setCompareSurface] = useState<SurfaceId>("dry");
  const [compareCondition, setCompareCondition] = useState<ConditionId>("new");
  const [speedKmh, setSpeedKmh] = useState(60);
  const [payloadKg, setPayloadKg] = useState(8 * AVG_PERSON_KG);
  const reactionS = 0; // braking starts the moment the vehicle reaches the brake point
  const [pedalPct, setPedalPct] = useState(100);
  const [obstacleAt, setObstacleAt] = useState(60); // fixed spot on the road, metres from the start line
  const [startM, setStartM] = useState(20);
  const [showGhost, setShowGhost] = useState(false);
  const [map, setMap] = useState<MapId>("road");
  const [mudDepth, setMudDepth] = useState<MudDepth>("medium");
  const [zoomPct, setZoomPct] = useState(100);
  const [slowMo, setSlowMo] = useState(false);
  const [closeUp, setCloseUp] = useState(true);
  const [chosenPov, setPov] = useState<Pov>("chase");
  const speedoRef = useRef<HTMLDivElement>(null);
  const gapHudRef = useRef<HTMLSpanElement>(null);
  const [runId, setRunId] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [tour, setTour] = useState<number | null>(null); // null = closed, else the step index
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        if (!localStorage.getItem("calcubreak-tour-seen")) setTour(0);
      } catch {}
    }, 0);
    return () => clearTimeout(id);
  }, []);
  const closeTour = () => {
    setTour(null);
    try {
      localStorage.setItem("calcubreak-tour-seen", "1");
    } catch {}
  };

  // Any change to the setup resets the run so the numbers and the scene always match.
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setRunId(0);
  };
  const selectCategory = (c: VehicleCategory) => {
    if (VEHICLES[vehicle].category !== c) selectVehicle(vehiclesIn(c)[0]);
  };
  const selectVehicle = (id: VehicleId) => {
    const next = VEHICLES[id];
    const changed = next.category !== VEHICLES[vehicle].category;
    setVehicle(id);
    setPayloadKg((p) => {
      if (next.category === "jeepney") {
        const unit = AVG_PERSON_KG;
        const cap = Math.floor(next.maxPayloadKg / unit) * unit;
        return Math.min(changed ? 8 * unit : Math.round(p / unit) * unit, cap);
      }
      return Math.min(changed ? 100 : p, next.maxPayloadKg);
    });
    setRunId(0);
  };

  const spec = VEHICLES[vehicle];
  const isJeep = spec.category === "jeepney";
  // Jeepney load is whole passengers (average person weight each); other vehicles use 50 kg steps.
  const payStep = isJeep ? AVG_PERSON_KG : 50;
  const payMax = isJeep ? Math.floor(spec.maxPayloadKg / AVG_PERSON_KG) * AVG_PERSON_KG : spec.maxPayloadKg;
  const payload = Math.min(payloadKg, payMax);
  const people = passengersFor(payload);
  const massKg = spec.massKg + payload;
  const cond = CONDITIONS[condition];
  // Deceleration is the weaker of tyre grip (mu*g) and the brakes (pedal * force / total mass),
  // adjusted for age and wear, slope and (without ABS) locked wheels.
  const conditions = { vehicle, surface, speedKmh, reactionS, pedal: pedalPct / 100, massKg, condition, abs, gradePct, mudDepth };
  const input = brakeInputFor(conditions);
  const mu = input.mu;
  const d = stoppingDistances(input);
  const obstacleM = Math.max(obstacleAt - startM, 1); // gap from the brake point to the obstacle
  const impact = impactSpeedKmh(input, obstacleM);
  const energyKJ = kineticEnergyKJ(massKg, speedKmh);
  const impactKJ = kineticEnergyKJ(massKg, impact);
  const lengths = d.totalM / VEHICLES[vehicle].lengthM;
  const margin = obstacleM - d.totalM;
  // Compare mode: the left lane has its own surface and tyres, so it gets its own result.
  const inputL = brakeInputFor({ ...conditions, condition: compareCondition }, compareSurface);
  const dL = stoppingDistances(inputL);
  const impactL = impactSpeedKmh(inputL, obstacleM);
  const lanes = [
    { key: "L", name: "Left lane", surf: compareSurface, cond: compareCondition, dd: dL, imp: impactL },
    { key: "R", name: "Right lane", surf: surface, cond: condition, dd: d, imp: impact },
  ];
  const span = Math.max(d.totalM, showGhost ? dL.totalM : 0, obstacleM) * 1.08;
  const pct = (m: number) => `${(m / span) * 100}%`;
  // After a run: what would have changed the outcome.
  const hints: string[] = [];
  if (phase === "done") {
    const crashed = impact > 0;
    const vMax = Math.floor(maxSafeSpeedKmh(input, obstacleM));
    if (crashed) {
      if (vMax >= 5) hints.push(`Slow down to ${vMax} km/h or less (you were doing ${speedKmh}).`);
      else hints.push("The gap is too short for any normal speed. The obstacle is simply too close to this brake point.");
      if (d.brakingM > obstacleM) hints.push(`Braking alone needs ${d.brakingM.toFixed(1)} m and the gap is only ${obstacleM.toFixed(0)} m, so move the brake point earlier.`);
      if (d.limit === "brakes") {
        const full = stoppingDistances({ ...input, pedal: 1 });
        if (full.totalM < d.totalM)
          hints.push(
            `Press the pedal harder: you used ${pedalPct}%. At full pedal the tyres are the limit and you would need ${full.totalM.toFixed(1)} m instead of ${d.totalM.toFixed(1)} m${full.totalM <= obstacleM ? ", enough to stop in time" : ""}.`,
          );
      }
      if (condition !== "new") {
        const fresh = stoppingDistances(brakeInputFor({ ...conditions, condition: "new" }));
        if (fresh.totalM <= obstacleM)
          hints.push(`Age cost you the stop: a brand-new ${spec.label} would have stopped ${(obstacleM - fresh.totalM).toFixed(1)} m short (needs ${fresh.totalM.toFixed(1)} m vs ${d.totalM.toFixed(1)} m).`);
      }
      if (d.limit === "locked") {
        const withAbs = stoppingDistances(brakeInputFor({ ...conditions, abs: true }));
        if (withAbs.totalM < d.totalM)
          hints.push(`Your wheels locked and slid. With ABS you would have needed ${withAbs.totalM.toFixed(1)} m instead of ${d.totalM.toFixed(1)} m${withAbs.totalM <= obstacleM ? ", enough to stop in time" : ""}.`);
      }
      if (gradePct < 0) {
        const flat = stoppingDistances(brakeInputFor({ ...conditions, gradePct: 0 }));
        hints.push(`Downhill cost you ${(d.totalM - flat.totalM).toFixed(1)} m of extra stopping distance. On the flat you needed ${flat.totalM.toFixed(1)} m.`);
      }
      if (!d.canStop) hints.push("These brakes cannot hold the vehicle on this slope at this pedal pressure. Press harder or pick a gentler slope.");
      const latest = Math.floor(obstacleAt - d.totalM);
      if (latest >= 0 && latest < startM) hints.push(`Start braking by ${latest} m from the start line (you braked at ${startM} m).`);
      if (surface !== "dry") {
        const dry = stoppingDistances(brakeInputFor(conditions, "dry"));
        if (dry.totalM <= obstacleM) hints.push(`On a dry road you would have stopped ${(obstacleM - dry.totalM).toFixed(1)} m short.`);
      }
    } else {
      if (margin < 5) hints.push(`Close call, only ${margin.toFixed(1)} m to spare. A little more speed and this is a crash.`);
      else hints.push(`Comfortable: ${margin.toFixed(1)} m to spare.`);
      hints.push(`Fastest you could go here and still stop: ${vMax} km/h.`);
    }
  }
  // Compare mode splits the road into two surfaces, which the driver's-seat view cannot show.
  const compare = showGhost && (compareSurface !== surface || compareCondition !== condition);
  const pov: Pov = compare && chosenPov === "driver" ? "chase" : chosenPov;
  // Pedal pressure at which the tyres, not the brakes, become the limit.
  const satPct = Math.min(
    100,
    Math.round(((input.mu * (abs ? (input.absEfficiency ?? 1) : 1) * 9.81 * Math.cos(Math.atan(gradePct / 100)) * (input.massKg ?? massKg)) / (input.brakeForceN || Infinity)) * 100),
  );
  const running = phase === "approach" || phase === "braking";

  return (
    <main className="grid h-dvh grid-rows-[48dvh_1fr] lg:grid-cols-[1fr_440px] lg:grid-rows-1">
      <section className="relative min-h-0" data-tour="scene">
        <div className="camera-dock absolute right-3 top-3 z-20 max-sm:right-2 max-sm:top-auto max-sm:bottom-2 max-sm:scale-90 max-sm:origin-bottom-right" role="group" aria-label="Zoom">
          <button type="button" className="camkey zoomkey" aria-label="Zoom out" disabled={zoomPct <= 50} onClick={() => setZoomPct((z) => Math.max(50, z - 25))}>
            −
          </button>
          <button type="button" className="camkey zoomkey zoomval" aria-label="Reset zoom to 100%" title="Reset zoom" onClick={() => setZoomPct(100)}>
            {zoomPct}%
          </button>
          <button type="button" className="camkey zoomkey" aria-label="Zoom in" disabled={zoomPct >= 300} onClick={() => setZoomPct((z) => Math.min(300, z + 25))}>
            +
          </button>
        </div>
        <nav
          aria-label="Camera view"
          data-tour="camera"
          className="camera-dock absolute left-1/2 top-3 z-20 -translate-x-1/2 max-sm:left-auto max-sm:right-2 max-sm:top-2 max-sm:translate-x-0"
        >
          {POVS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setPov(v.id)}
              aria-pressed={pov === v.id}
              disabled={compare && v.id === "driver"}
              title={compare && v.id === "driver" ? "Not available while comparing. Turn off Compare to use the driver's seat." : undefined}
              className="camkey"
            >
              <CamIcon id={v.id} />
              <span className="max-sm:sr-only">{v.label}</span>
            </button>
          ))}
        </nav>
        <div className="road-dock absolute left-3 top-36 z-20 max-sm:left-2 max-sm:top-[3.6rem]" data-tour="road" role="group" aria-label="Road surface">
          {!showGhost ? (
            <div className="road-row">
              <span className="road-label">Road surface</span>
              <div className="flex gap-1">
                {(Object.keys(SURFACES) as SurfaceId[]).map((id) => (
                  <button key={id} type="button" aria-pressed={surface === id} onClick={() => edit(setSurface)(id)} className="camkey roadkey">
                    {SURFACES[id].label.replace(" road", "")}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="cmp-grid">
              <span />
              <span className="road-label">Left lane</span>
              <span className="road-label">Right lane</span>
              <span className="road-label">Road</span>
              <select aria-label="Left lane road" className="road-select" value={compareSurface} onChange={(e) => edit(setCompareSurface)(e.target.value as SurfaceId)}>
                {(Object.keys(SURFACES) as SurfaceId[]).map((id) => (
                  <option key={id} value={id}>{SURFACES[id].label.replace(" road", "")}</option>
                ))}
              </select>
              <select aria-label="Right lane road" className="road-select" value={surface} onChange={(e) => edit(setSurface)(e.target.value as SurfaceId)}>
                {(Object.keys(SURFACES) as SurfaceId[]).map((id) => (
                  <option key={id} value={id}>{SURFACES[id].label.replace(" road", "")}</option>
                ))}
              </select>
              <span className="road-label">Tyres</span>
              <select aria-label="Left lane tyres" className="road-select" value={compareCondition} onChange={(e) => edit(setCompareCondition)(e.target.value as ConditionId)}>
                {CONDITION_IDS.map((id) => (
                  <option key={id} value={id}>{CONDITIONS[id].label}</option>
                ))}
              </select>
              <select aria-label="Right lane tyres" className="road-select" value={condition} onChange={(e) => edit(setCondition)(e.target.value as ConditionId)}>
                {CONDITION_IDS.map((id) => (
                  <option key={id} value={id}>{CONDITIONS[id].label}</option>
                ))}
              </select>
            </div>
          )}
          {(surface === "muddy" || (showGhost && compareSurface === "muddy")) && (
            <div className="road-row">
              <span className="road-label">Mud depth</span>
              <div className="flex gap-1">
                {MUD_DEPTH_IDS.map((id) => (
                  <button key={id} type="button" aria-pressed={mudDepth === id} onClick={() => edit(setMudDepth)(id)} className="camkey roadkey" title={MUD_DEPTHS[id].note}>
                    {MUD_DEPTHS[id].label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button type="button" aria-pressed={showGhost} onClick={() => edit(setShowGhost)(!showGhost)} className="road-drop">
            {showGhost ? "Single lane" : "Compare lanes"}
          </button>
        </div>
        <Scene
          map={map}
          mudDepth={mudDepth}
          zoom={zoomPct / 100}
          vehicle={vehicle}
          condition={condition}
          surface={surface}
          compareSurface={compareSurface}
          compareCondition={compareCondition}
          speedKmh={speedKmh}
          massKg={massKg}
          passengers={isJeep ? people : 0}
          reactionS={reactionS}
          pedal={pedalPct / 100}
          abs={abs}
          gradePct={gradePct}
          obstacleM={obstacleAt}
          startM={startM}
          onPickStart={(m) => {
            setStartM(m);
            setRunId(0);
          }}
          showGhost={showGhost}
          slowMo={slowMo}
          closeUp={closeUp}
          pov={pov}
          speedoRef={speedoRef}
          gapHudRef={gapHudRef}
          runId={runId}
          onPhase={setPhase}
        />
        <div className="pointer-events-none absolute left-4 top-4 z-10 max-sm:left-3 max-sm:top-2.5">
          <h1 className="flex items-center gap-2 text-xl tracking-tight text-[#f6efe2] max-sm:text-base">
            <LogoMark className="h-8 w-auto max-sm:h-6" />
            <span>
              <span className="font-light">Calcu</span>
              <b className="font-bold">Break</b>
            </span>
          </h1>
          <button
            type="button"
            onClick={() => setTour(0)}
            className="pointer-events-auto mt-1 rounded-full max-sm:hidden border border-white/25 bg-black/30 px-2.5 py-0.5 text-[11px] text-white/80 transition hover:border-white/60 hover:text-white"
          >
            ? How it works
          </button>
          <p className="text-xs text-white/60 max-sm:hidden">See how far you really need to stop.</p>
        </div>
        {pov === "driver" && (
          <DriverHud
            vehicle={vehicle}
            speedoRef={speedoRef}
            gapHudRef={gapHudRef}
            phase={phase}
            crash={impact > 0}
            runKey={runId}
            wet={surface === "wet" && map === "road"}
          />
        )}
        <div className="sr-only" aria-live="polite">
          {STATUS[phase]}
        </div>
        {phase === "done" && (
          <div
            className={`absolute inset-x-4 ${pov === "driver" ? "bottom-[27%]" : "bottom-4"} rounded-xl px-4 py-3 text-center text-base font-semibold lg:left-1/2 lg:w-[460px] lg:-translate-x-1/2 ${
              impact > 0 ? "bg-[#c8452d] text-white" : "bg-[#2f7f79] text-white"
            }`}
          >
            {impact > 0
              ? `Crash! You hit the obstacle at ${Math.round(impact)} km/h.`
              : `Stopped ${(obstacleM - d.totalM).toFixed(1)} m before the obstacle.`}
          </div>
        )}
      </section>

      {tour !== null && <Tour step={tour} setStep={setTour} onClose={closeTour} />}
      <aside className="console min-h-0 space-y-4 overflow-y-auto overflow-x-hidden border-l border-black p-4">
        {/* Annunciator strip */}
        <div className="grid grid-cols-3 gap-2" data-tour="status" role="status" aria-label={STATUS[phase]}>
          <div className="annun" data-on={phase === "idle" || phase === "approach"} data-tone="green">READY</div>
          <div className="annun" data-on={phase === "braking"} data-tone="red">BRAKING</div>
          <div className="annun" data-on={phase === "done"} data-tone={impact > 0 ? "red" : "green"}>
            {phase === "done" && impact > 0 ? "CRASH" : "STOPPED"}
          </div>
        </div>

        {/* Start (stays pinned to the top of the console on phones so it is always in reach) */}
        <div className="start-stick">
        <div className="brake-frame" data-tour="start">
          <button
            type="button"
            disabled={running}
            onClick={() => setRunId((n) => n + 1)}
            className="brake-cap"
          >
            {phase === "done" ? "Start again" : "Start"}
          </button>
        </div>
        </div>
        <p className="engrave text-center text-[11px]">
          Click or tap the road to set the brake point: <b>{startM} m</b> from the start
        </p>
        {phase === "done" && (
          <section
            aria-label="Run summary"
            className={`rounded-lg border p-3 text-sm ${impact > 0 ? "border-[#c8452d]/60 bg-[#c8452d]/10" : "border-[#2f7f79]/60 bg-[#2f7f79]/10"}`}
          >
            <h3 className={`mb-2 text-base font-semibold ${impact > 0 ? "text-[#ff8a73]" : "text-[#6fd1c9]"}`}>
              {impact > 0 ? `Crash at ${Math.round(impact)} km/h` : `Stopped ${margin.toFixed(1)} m short`}
            </h3>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              <dt className="text-white/60">Braking distance</dt>
              <dd className="text-right font-semibold">{d.brakingM.toFixed(1)} m</dd>
              <dt className="text-white/60">Total needed</dt>
              <dd className="text-right font-semibold">{d.totalM.toFixed(1)} m</dd>
              <dt className="text-white/60">Gap available</dt>
              <dd className="text-right font-semibold">{obstacleM.toFixed(1)} m</dd>
              <dt className="text-white/60">Deceleration</dt>
              <dd className="text-right font-semibold">
                {d.decelMs2.toFixed(2)} m/s² ({d.limit === "grip" ? "grip" : d.limit === "locked" ? "wheels locked" : "brake"}-limited)
              </dd>
              <dt className="text-white/60">Braking time</dt>
              <dd className="text-right font-semibold">{d.brakingS.toFixed(1)} s</dd>
              <dt className="text-white/60">{impact > 0 ? "Impact energy" : "Energy absorbed"}</dt>
              <dd className="text-right font-semibold">{Math.round(impact > 0 ? impactKJ : energyKJ)} kJ</dd>
            </dl>
            <p className="mt-3 text-[11px] font-semibold tracking-widest text-white/50">
              {impact > 0 ? "WHAT WOULD HAVE SAVED YOU" : "TAKEAWAYS"}
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-white/85">
              {hints.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </section>
        )}
        {runId > 0 && (
          <button
            type="button"
            onClick={() => setRunId(0)}
            className="w-full rounded-md border border-amber-300/60 bg-amber-300/10 py-2.5 text-sm font-bold uppercase tracking-[0.25em] text-amber-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition hover:bg-amber-300/20 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 active:translate-y-px"
          >
            Reset
          </button>
        )}

        {/* Result */}
        <Module title="Result: stopping distance" tour="result">
          {showGhost && phase !== "done" && (
            <p className="glass mb-3 p-3 text-center text-xs text-white/60">Press Start to see the result for each lane.</p>
          )}
          {showGhost && phase === "done" && (
            <div className="glass mb-3 grid grid-cols-2 gap-2 p-3" aria-label="Result for each lane">
              {lanes.map((l) => {
                const crash = l.imp > 0;
                return (
                  <div key={l.key} className={`rounded-md border p-2 text-center ${crash ? "border-[#c8452d]/60 bg-[#c8452d]/10" : "border-[#2f7f79]/60 bg-[#2f7f79]/10"}`}>
                    <p className="engrave !text-[9.5px]">{l.name}</p>
                    <p className="text-[11px] text-white/70">
                      {SURFACES[l.surf].label.replace(" road", "")} · {CONDITIONS[l.cond].label}
                    </p>
                    <p className={`digits mt-1 text-xl font-bold ${crash ? "glow-red" : "glow-green"}`}>{l.dd.totalM.toFixed(1)} m</p>
                    <p className="engrave !text-[9px]">total needed</p>
                    <p className="mt-1 text-xs text-white/80">braking {l.dd.brakingM.toFixed(1)} m</p>
                    <p className={`mt-1 text-xs font-semibold ${crash ? "text-[#ff8a73]" : "text-[#6fd1c9]"}`}>
                      {crash ? `Crash at ${Math.round(l.imp)} km/h` : `Stops ${(obstacleM - l.dd.totalM).toFixed(1)} m short`}
                    </p>
                  </div>
                );
              })}
              <p className="col-span-2 text-center text-[11px] text-white/60">
                {dL.totalM === d.totalM ? "Both lanes need the same distance." : `The ${dL.totalM > d.totalM ? "left" : "right"} lane needs ${Math.abs(dL.totalM - d.totalM).toFixed(1)} m more.`} The details below are for the right lane.
              </p>
            </div>
          )}
          <div className="glass p-3">
            <div className="relative h-6 overflow-hidden rounded-sm bg-black/60 ring-1 ring-white/10">
              <div className="absolute inset-y-0 left-0 bg-[#ff4b3a]/90" style={{ width: pct(d.brakingM) }} />
              <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_6px_#fff]" style={{ left: pct(obstacleM) }} />
            </div>
            <div className="engrave mt-1 flex flex-wrap items-center justify-between gap-x-3 !text-[9px]">
              <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#ff4b3a]" />braking</span>
              <span><i className="mr-1 inline-block h-2 w-0.5 bg-white" />obstacle</span>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-2">
              <Readout label="Braking dist." value={`${d.brakingM.toFixed(1)} m`} tone="red" />
              <Readout label="Gap available" value={`${obstacleM.toFixed(1)} m`} tone="green" />
            </dl>

            <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3">
              <Readout label="Vehicle mass" value={`${massKg.toLocaleString()} kg`} />
              <Readout label="Energy" value={`${energyKJ.toFixed(0)} kJ`} tone="red" />
              <Readout label="Crash energy" value={impact > 0 ? `${impactKJ.toFixed(0)} kJ` : "0 kJ"} tone={impact > 0 ? "red" : "green"} />
            </dl>

            <div className="mt-3 border-t border-white/10 pt-3 text-center">
              <p className="engrave !text-[9.5px]">{margin >= 0 ? "Gap to obstacle" : "Overshoot"}</p>
              <p className={`digits text-3xl font-bold ${margin >= 0 ? "glow-green" : "glow-red"}`}>
                {margin >= 0 ? "+" : "−"}
                {Math.abs(margin).toFixed(1)} m
              </p>
              {impact > 0 && (
                <p className="digits glow-red text-sm">Impact at {Math.round(impact)} km/h</p>
              )}
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-white/60">
            About {lengths.toFixed(1)} {VEHICLES[vehicle].label.toLowerCase()} lengths lined up, just to stop. At {speedKmh} km/h this {massKg.toLocaleString()} kg vehicle carries {energyKJ.toFixed(0)} kJ of energy, and the brakes have to turn all of it into heat.
          </p>
        </Module>

        <Module title="1 · Vehicle" tour="setup">
          <div className="grid grid-cols-3 gap-2">
            {VEHICLE_CATEGORIES.map((c) => (
              <PushButton
                key={c.id}
                active={spec.category === c.id}
                onClick={() => selectCategory(c.id)}
              >
                {c.label}
              </PushButton>
            ))}
          </div>
          <label className="mt-3 block">
            <span className="engrave">Model</span>
            <select
              className="cockpit-select mt-1"
              value={vehicle}
              onChange={(e) => selectVehicle(e.target.value as VehicleId)}
            >
              {vehiclesIn(spec.category).map((id) => (
                <option key={id} value={id}>
                  {VEHICLES[id].label} · {VEHICLES[id].massKg.toLocaleString()} kg
                </option>
              ))}
            </select>
          </label>
          <div className="mt-3">
            <span className="engrave">Condition</span>
            <div className="mt-1 grid grid-cols-5 gap-1.5 [&>*]:min-w-0 [&>*]:px-0">
              {CONDITION_IDS.map((id) => (
                <PushButton key={id} active={condition === id} onClick={() => edit(setCondition)(id)}>
                  <span className="text-[10px] leading-tight">{CONDITIONS[id].label}</span>
                </PushButton>
              ))}
            </div>
            <p className="engrave mt-1.5 text-center text-[11px]">
              {cond.age} · {cond.note}
              {condition !== "new" && (
                <>
                  {" "}
                  (tyre grip ×{cond.grip.toFixed(2)}, brakes ×{cond.brakes.toFixed(2)})
                </>
              )}
            </p>
          </div>
        </Module>

        <Module title="Map" tour="setup">
          <div className="grid grid-cols-2 gap-2">
            <PushButton active={map === "road"} onClick={() => setMap("road")}>
              1 · Road
            </PushButton>
            <PushButton active={map === "studio"} onClick={() => setMap("studio")}>
              2 · Studio
            </PushButton>
          </div>
          <p className="engrave mt-1.5 text-center text-[11px]">
            {map === "road" ? "A country road with trees, houses and rain on wet days." : "A plain photo studio: dark floor, grey backdrop, no weather."}
          </p>
        </Module>

        {/* Settings */}
        <Module title="2 · Driving and load" tour="setup">
          <div className="space-y-3">
            <Fader label="Speed" value={speedKmh} unit="km/h" min={10} max={120} step={5} onChange={edit(setSpeedKmh)} />
            <div>
              <Fader label="Brake pedal pressure" value={pedalPct} unit="%" min={10} max={100} step={5} onChange={edit(setPedalPct)} />
              <p className="engrave mt-1 text-center text-[11px]">
                {d.limit === "grip"
                  ? `Tyre grip maxes out at ${satPct}% pedal on this road: pressing harder will not stop you sooner`
                  : d.limit === "locked"
                    ? "Wheels are locking and sliding: ease off or switch ABS on"
                    : "Brake force is the limit: more pedal or less load stops you sooner"}
              </p>
            </div>
            <div>
              <Fader label="Road slope" value={gradePct} unit="%" min={-15} max={15} step={1} onChange={edit(setGradePct)} />
              <p className="engrave mt-1 text-center text-[11px]">
                {gradePct === 0 ? "Flat" : gradePct < 0 ? `${-gradePct}% downhill` : `${gradePct}% uphill`} (physics only, the road is drawn flat)
              </p>
            </div>
            <div>
              <Fader
                label={isJeep ? "Passengers" : "Passengers & cargo"}
                value={payload}
                unit="kg"
                min={0}
                max={payMax}
                step={payStep}
                onChange={edit(setPayloadKg)}
              />
              <p className="engrave !text-[9.5px]">
                {isJeep
                  ? `${people} passenger${people === 1 ? "" : "s"} × ${AVG_PERSON_KG} kg average`
                  : `about ${people} ${people === 1 ? "person" : "people"} at ${AVG_PERSON_KG} kg average`}
              </p>
            </div>
            <Fader
              label="Obstacle position"
              value={obstacleAt}
              unit="m"
              min={10}
              max={200}
              step={5}
              onChange={(v) => {
                setObstacleAt(v);
                setStartM((m) => Math.min(m, v - 5));
                setRunId(0);
              }}
            />
            <p className="engrave text-center text-[11px]">
              Gap from brake point to obstacle: <b>{Math.round(obstacleM)} m</b>
            </p>
          </div>
        </Module>

        {/* Live gauges */}
        <Module title="Speed and grip">
          <div className="grid grid-cols-2 gap-2">
            <Dial value={speedKmh} min={0} max={120} major={20} minor={10} label="SPEED" unit="KM/H" redFrom={100} />
            <Dial value={mu} min={0} max={1} major={0.2} minor={0.1} label="ROAD GRIP" unit="FRICTION μ" decimals={1} />
          </div>
        </Module>

        {/* Options */}
        <Module title="Options" tour="view">
          <div className="grid grid-cols-4 gap-2">
            <Toggle hint="Splits the road down the middle: the left lane gets its own road surface and tyre condition (dry and brand new by default), the right lane is your chosen setup. Both vehicles brake at the same moment so you can see how much farther a wet or muddy road costs you." label="Compare side by side" checked={showGhost} onChange={edit(setShowGhost)} />
            <Toggle hint="Plays the run at about a third of real speed so you can watch the braking." label="Slow motion" checked={slowMo} onChange={setSlowMo} />
            <Toggle hint="After the run, the chase camera moves in on the space left between the vehicle and the obstacle. Only affects the chase view." label="Zoom on gap (chase view)" checked={closeUp} onChange={setCloseUp} />
            <Toggle hint="Anti-lock brakes pulse the brakes so the wheels keep rolling and gripping. Switch off to see what happens when a hard stab on the pedal locks the wheels and they slide, which gives a longer stop." label="ABS" checked={abs} onChange={edit(setAbs)} />
          </div>
        </Module>

        <details className="module text-sm text-white/70">
          <summary className="engrave cursor-pointer !text-white/80">How the numbers work</summary>
          <div className="mt-3 space-y-2">
            <p className="digits text-[13px] text-white">a = min( μ·g , pedal · F_brake / m )</p>
            <p className="digits text-[13px] text-white">stop = ramp distance + v₁² / (2a)</p>
            <p>
              v is speed in m/s, μ is tire-road friction ({SURFACES[surface].label.toLowerCase()}: μ ={" "}
              {mu.toFixed(2)}{condition !== "new" ? `, after tyre wear on a ${cond.label.toLowerCase()} vehicle` : ""}), g = 9.81 m/s². At
              the brake point the brakes build up over {(input.rampS ?? 0).toFixed(2)} s (deceleration ramps from 0 to a),
              then hold steady until you stop. An older vehicle has worn tyres (less μ) and tired brakes
              (less F_brake, slower to bite).
              Double your speed and braking distance becomes about 4 times longer.
            </p>
            <p className="digits text-[13px] text-white">energy = ½ · m · v²</p>
            <p>
              Tyre grip scales with weight, so mass cancels out when the tyres are the limit (full
              pedal). At a lighter pedal the brakes are the limit, and then extra passengers and
              baggage do lengthen the stop. Weight always raises the energy the brakes must absorb
              and how hard a crash hits. Full brake force is sized per vehicle to just lock the
              tyres on dry road at full load (an assumption, not a measured spec).
            </p>
            <p className="text-white/50">
              Educational estimate, not a safety guarantee. Friction values are typical textbook
              numbers and vehicle lengths are approximate.
            </p>
          </div>
        </details>
      </aside>
    </main>
  );
}
