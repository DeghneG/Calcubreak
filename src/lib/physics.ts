// CalcuBreak physics: a simplified, educational stopping-distance model.
// Braking distance d = v^2 / (2 * mu * g). Reaction distance = v * t_reaction.

export const G = 9.81; // m/s^2

export type SurfaceId = "dry" | "wet" | "muddy";
export type MudDepth = "thin" | "medium" | "deep";

export type VehicleId =
  | "jeepney"
  | "modernJeepney"
  | "vios"
  | "corolla"
  | "camry"
  | "crv"
  | "modelY"
  | "hilux"
  | "raptor"
  | "underbone"
  | "sportbike"
  | "cruiser";
export type VehicleCategory = "car" | "jeepney" | "motorcycle";
export type VehicleShape = "jeepney" | "sedan" | "suv" | "pickup" | "motorcycle";

// Peak tyre-road friction for good modern tyres at moderate speed. The model then takes off speed
// fade, ABS pulsing, weight transfer and tyre wear, so these are higher than the 0.7 / 0.4 / 0.3
// textbook figures, which already bundle those losses into one number.
// Calibrated so a mid-size car with new tyres and ABS gives about 15 m (dry) and 21 m (wet) from
// 60 km/h and about 42 m (dry) and 58 m (wet) from 100 km/h, typical road-test figures.
export const SURFACES: Record<
  SurfaceId,
  { label: string; mu: number; color: string }
> = {
  dry: { label: "Dry road", mu: 1.1, color: "#4a4a52" },
  wet: { label: "Wet road", mu: 0.84, color: "#38424f" },
  muddy: { label: "Muddy road", mu: 0.4, color: "#5a4631" },
};

// How deep the mud is (muddy road only). It scales the muddy road's grip: a thin film over a
// packed road keeps decent grip, while deep churned clay is far slicker. Illustrative figures.
export const MUD_DEPTHS: Record<MudDepth, { label: string; grip: number; note: string }> = {
  thin: { label: "Thin", grip: 1.25, note: "a wet film over packed dirt" },
  medium: { label: "Medium", grip: 1, note: "a few centimetres of soft mud" },
  deep: { label: "Deep", grip: 0.6, note: "churned clay, the tyres sink and slide" },
};
export const MUD_DEPTH_IDS: MudDepth[] = ["thin", "medium", "deep"];

// Approximate lengths (m) and kerb masses (kg, with driver). Rounded typical figures,
// not exact specs for any model year. maxPayloadKg is roughly what the vehicle can carry.
export const VEHICLES: Record<
  VehicleId,
  {
    label: string;
    category: VehicleCategory;
    shape: VehicleShape;
    lengthM: number;
    massKg: number;
    maxPayloadKg: number;
    color: string; // paint colour in the 3D scene
  }
> = {
  jeepney: { label: "Traditional jeepney", category: "jeepney", shape: "jeepney", lengthM: 7, massKg: 3000, maxPayloadKg: 1400, color: "#2f7f79" },
  modernJeepney: { label: "Modern jeepney", category: "jeepney", shape: "jeepney", lengthM: 7.6, massKg: 3500, maxPayloadKg: 1800, color: "#f1f1ee" },
  vios: { label: "Toyota Vios", category: "car", shape: "sedan", lengthM: 4.425, massKg: 1100, maxPayloadKg: 400, color: "#c8241f" },
  corolla: { label: "Toyota Corolla", category: "car", shape: "sedan", lengthM: 4.63, massKg: 1300, maxPayloadKg: 450, color: "#aeb7bf" },
  camry: { label: "Toyota Camry", category: "car", shape: "sedan", lengthM: 4.92, massKg: 1550, maxPayloadKg: 450, color: "#e6e9ec" },
  crv: { label: "Honda CR-V", category: "car", shape: "suv", lengthM: 4.69, massKg: 1650, maxPayloadKg: 500, color: "#b3202a" },
  modelY: { label: "Tesla Model Y", category: "car", shape: "suv", lengthM: 4.75, massKg: 1990, maxPayloadKg: 500, color: "#5d646b" },
  hilux: { label: "Toyota Hilux", category: "car", shape: "pickup", lengthM: 5.34, massKg: 2000, maxPayloadKg: 1000, color: "#e7eaec" },
  raptor: { label: "Ford F-150 Raptor", category: "car", shape: "pickup", lengthM: 5.87, massKg: 2750, maxPayloadKg: 700, color: "#d9461c" },
  underbone: { label: "Underbone 110cc", category: "motorcycle", shape: "motorcycle", lengthM: 1.9, massKg: 100, maxPayloadKg: 150, color: "#2a5db0" },
  sportbike: { label: "Sport bike 600cc", category: "motorcycle", shape: "motorcycle", lengthM: 2.1, massKg: 190, maxPayloadKg: 150, color: "#d12a2a" },
  cruiser: { label: "Harley-Davidson Sportster Iron 1200", category: "motorcycle", shape: "motorcycle", lengthM: 2.3, massKg: 256, maxPayloadKg: 190, color: "#14161a" },
};

export const VEHICLE_CATEGORIES: { id: VehicleCategory; label: string }[] = [
  { id: "car", label: "Car" },
  { id: "jeepney", label: "Jeepney" },
  { id: "motorcycle", label: "Motorbike" },
];

export const vehiclesIn = (category: VehicleCategory): VehicleId[] =>
  (Object.keys(VEHICLES) as VehicleId[]).filter((id) => VEHICLES[id].category === category);

// Average adult body mass, used to turn passengers into kilograms (and back). 62 kg is the
// commonly cited world average for adults; the real figure varies a lot by country.
export const AVG_PERSON_KG = 62;
export const passengersFor = (payloadKg: number): number => Math.round(payloadKg / AVG_PERSON_KG);

// Kinetic energy in kilojoules: 1/2 m v^2.
export function kineticEnergyKJ(massKg: number, speedKmh: number): number {
  const v = speedKmh / 3.6;
  return (0.5 * massKg * v * v) / 1000;
}

// ---- Braking model ----------------------------------------------------------------------
// Timeline after the hazard appears:
//   1. reaction time   - still at full speed
//   2. brake build-up  - deceleration ramps linearly from 0 to `a` over rampS (hydraulics, pad contact)
//   3. steady braking  - constant deceleration `a` until stopped
// The steady deceleration is limited by whichever is weaker:
//   grip:   mu * g                       (tyres; mass cancels out)
//   brakes: pedal * brakeForceN / mass   (so extra load DOES matter at partial pedal)
// Mass therefore only changes the stopping distance when the brakes, not the tyres, are the limit.

export const BRAKE_RAMP_S = 0.2; // assumed brake build-up time (typical 0.1 - 0.3 s)
export const BRAKE_SIZING = 1.2; // brakes are sized to lock the tyres on dry road at full load
const MU_DRY_DESIGN = 0.9; // brakes are sized for this friction, a little under the tyres' peak

// Total braking force at a full pedal (N), sized for the vehicle's rated gross mass.
export function brakeForceN(id: VehicleId, condition: ConditionId = "new"): number {
  const v = VEHICLES[id];
  return BRAKE_SIZING * MU_DRY_DESIGN * G * (v.massKg + v.maxPayloadKg) * CONDITIONS[condition].brakes;
}

// ---- Vehicle condition ------------------------------------------------------------------
// Age and wear change how well the vehicle stops, independent of the road:
//   grip    - tyre tread and rubber hardening scale the tyre-road friction (and hurt more on wet/muddy
//             roads, where tread has to clear water and mud)
//   brakes  - worn pads, glazed discs and weak hydraulics scale the braking force at a full pedal
//   ramp    - sticky calipers and spongy lines make the brakes slower to bite (multiplies the build-up)
// The factors are illustrative round numbers for teaching, not measured data.
export type ConditionId = "new" | "good" | "used" | "worn" | "old";

export const CONDITIONS: Record<
  ConditionId,
  { label: string; age: string; grip: number; brakes: number; ramp: number; wear: number; note: string }
> = {
  new: { label: "Brand new", age: "0 yr", grip: 1, brakes: 1, ramp: 1, wear: 0, note: "Fresh tyres and brakes" },
  good: { label: "Good", age: "~3 yr", grip: 0.96, brakes: 0.96, ramp: 1.1, wear: 0.2, note: "Light wear, well kept" },
  used: { label: "Used", age: "~8 yr", grip: 0.88, brakes: 0.85, ramp: 1.3, wear: 0.45, note: "Half-worn tyres, tired pads" },
  worn: { label: "Worn", age: "~15 yr", grip: 0.78, brakes: 0.7, ramp: 1.7, wear: 0.72, note: "Thin tread, fading brakes" },
  old: { label: "Very old", age: "25+ yr", grip: 0.65, brakes: 0.55, ramp: 2.3, wear: 1, note: "Bald tyres, weak, slow brakes" },
};
export const CONDITION_IDS = Object.keys(CONDITIONS) as ConditionId[];

// Tyre-road friction after wear. Worn tread loses more on wet or muddy roads.
export function gripFactor(c: ConditionId, surface: SurfaceId): number {
  const loss = 1 - CONDITIONS[c].grip;
  return 1 - loss * (surface === "dry" ? 1 : 1.25);
}

export type BrakeInput = {
  speedKmh: number;
  mu: number;
  reactionS: number;
  pedal?: number; // 0..1, default 1 (full pedal)
  massKg?: number; // total mass; with brakeForceN enables the brake-limited case
  brakeForceN?: number;
  rampS?: number; // brake build-up time, default 0 (instant)
  gradePct?: number; // road slope in percent: + uphill, - downhill (default 0)
  abs?: boolean; // anti-lock brakes (default true). Off: a pedal harder than grip locks the wheels
  slideRatio?: number; // sliding friction / peak friction, used when the wheels lock (default 0.8)
  absEfficiency?: number; // share of peak grip ABS actually uses (default 1 = ideal)
  rollingCoeff?: number; // rolling resistance coefficient (default 0)
  dragCdA?: number; // aerodynamic drag area Cd*A in m^2 (default 0 = no drag)
};

export type StoppingDistances = {
  reactionM: number;
  brakingM: number;
  totalM: number;
  brakingS: number; // time from first brake contact to standstill, including the build-up
  decelMs2: number; // steady deceleration
  limit: "grip" | "brakes" | "locked";
  canStop: boolean; // false when the slope and weak brakes leave no real deceleration
};

// Sliding (locked-wheel) friction as a share of peak friction.
// On loose mud a locked wheel digs in and builds a wedge, so it can out-brake ABS there.
export const SLIDE_RATIO: Record<SurfaceId, number> = { dry: 0.8, wet: 0.7, muddy: 0.9 };

// ABS pulses the brakes, so it holds a little under peak grip (more is lost on loose surfaces).
export const ABS_EFFICIENCY: Record<SurfaceId, number> = { dry: 0.95, wet: 0.93, muddy: 0.85 };

// Tyre-road friction falls as speed rises, most on a wet road (water wedges under the tread).
// Fade is the share of grip lost between 50 km/h and 120 km/h; the value at the start speed is used.
const SPEED_FADE: Record<SurfaceId, number> = { dry: 0.04, wet: 0.12, muddy: 0.05 };
export function speedGripFactor(surface: SurfaceId, speedKmh: number): number {
  const t = Math.min(Math.max((speedKmh - 50) / 70, 0), 1.5);
  return 1 - SPEED_FADE[surface] * t;
}

// Share of the tyres' peak grip a whole vehicle can use: with fixed brake bias, weight shifts
// forward and the lightly loaded rear tyres cannot all be used. Tall or short-wheelbase vehicles
// lose more, and a motorbike is limited by lifting the rear wheel.
const AXLE_EFFICIENCY: Record<VehicleShape, number> = { sedan: 0.96, suv: 0.92, pickup: 0.84, jeepney: 0.75, motorcycle: 0.8 };
// Aerodynamic drag area Cd*A (m^2) by shape.
const DRAG_CDA: Record<VehicleShape, number> = { sedan: 0.68, suv: 0.85, pickup: 1.1, jeepney: 3.0, motorcycle: 0.6 };
const ROLLING_COEFF = 0.012;
const AIR_DENSITY = 1.2; // kg/m^3

export type Conditions = {
  vehicle: VehicleId;
  surface: SurfaceId;
  speedKmh: number;
  reactionS: number;
  pedal: number; // 0..1
  massKg: number;
  condition: ConditionId; // age and wear: tyre grip, brake force, brake build-up
  abs: boolean;
  gradePct: number;
  mudDepth?: MudDepth; // only used on a muddy road; defaults to medium
};

// Everything the braking model needs, from the user's settings. Pass `surface` to override it
// (used for the dry-road comparison run).
export function brakeInputFor(c: Conditions, surface: SurfaceId = c.surface): BrakeInput {
  return {
    speedKmh: c.speedKmh,
    mu:
      SURFACES[surface].mu *
      (surface === "muddy" ? MUD_DEPTHS[c.mudDepth ?? "medium"].grip : 1) *
      gripFactor(c.condition, surface) *
      speedGripFactor(surface, c.speedKmh) *
      AXLE_EFFICIENCY[VEHICLES[c.vehicle].shape],
    reactionS: c.reactionS,
    pedal: c.pedal,
    massKg: c.massKg,
    brakeForceN: brakeForceN(c.vehicle, c.condition),
    rampS: BRAKE_RAMP_S * CONDITIONS[c.condition].ramp,
    gradePct: c.gradePct,
    abs: c.abs,
    slideRatio: SLIDE_RATIO[surface],
    absEfficiency: ABS_EFFICIENCY[surface],
    rollingCoeff: ROLLING_COEFF,
    dragCdA: DRAG_CDA[VEHICLES[c.vehicle].shape],
  };
}

const toMs = (kmh: number) => kmh / 3.6;
const toKmh = (ms: number) => ms * 3.6;

const MIN_DECEL = 0.1; // m/s^2 floor so a hopeless downhill gives a huge but finite distance

export function decelOf(input: BrakeInput): { a: number; limit: "grip" | "brakes" | "locked"; canStop: boolean } {
  const th = Math.atan((input.gradePct ?? 0) / 100);
  const grip = input.mu * G * Math.cos(th); // slope takes some of the weight off the tyres
  const brake = input.massKg && input.brakeForceN ? ((input.pedal ?? 1) * input.brakeForceN) / input.massKg : Infinity;
  let a: number;
  let limit: "grip" | "brakes" | "locked";
  const absGrip = grip * (input.absEfficiency ?? 1);
  if (input.abs === false) {
    if (brake < grip) {
      a = brake;
      limit = "brakes";
    } else {
      a = grip * (input.slideRatio ?? 0.8); // wheels lock and slide
      limit = "locked";
    }
  } else if (brake < absGrip) {
    a = brake;
    limit = "brakes";
  } else {
    a = absGrip;
    limit = "grip";
  }
  a += G * Math.sin(th); // gravity helps uphill, works against you downhill
  // Rolling resistance, plus air drag. Drag grows with v^2, so use its average over the stop
  // (constant deceleration from v0 to 0 averages v^2 to v0^2 / 3) to keep the closed-form timeline.
  a += (input.rollingCoeff ?? 0) * G * Math.cos(th);
  if (input.dragCdA && input.massKg) {
    const v0 = toMs(input.speedKmh);
    a += (0.5 * AIR_DENSITY * input.dragCdA * (v0 * v0) / 3) / input.massKg;
  }
  const canStop = a > MIN_DECEL;
  return { a: Math.max(a, MIN_DECEL), limit, canStop };
}

// State t seconds after brake contact (t >= 0): distance and speed, clamped at standstill.
function brakeState(input: BrakeInput, t: number) {
  const v0 = toMs(input.speedKmh);
  const { a } = decelOf(input);
  const tr = input.rampS ?? 0;
  if (v0 <= 0) return { dist: 0, v: 0, T: 0 };
  // does it stop inside the ramp? v(t) = v0 - a t^2 / (2 tr)
  if (tr > 0 && (a * tr) / 2 >= v0) {
    const T = Math.sqrt((2 * v0 * tr) / a);
    const c = Math.min(Math.max(t, 0), T);
    return { dist: v0 * c - (a * c ** 3) / (6 * tr), v: Math.max(v0 - (a * c * c) / (2 * tr), 0), T };
  }
  const rampDist = tr > 0 ? v0 * tr - (a * tr * tr) / 6 : 0;
  const v1 = v0 - (a * tr) / 2;
  const T = tr + v1 / a;
  const c = Math.min(Math.max(t, 0), T);
  if (c < tr) return { dist: v0 * c - (a * c ** 3) / (6 * tr), v: v0 - (a * c * c) / (2 * tr), T };
  const u = c - tr;
  return { dist: rampDist + v1 * u - 0.5 * a * u * u, v: Math.max(v1 - a * u, 0), T };
}

export function stoppingDistances(input: BrakeInput): StoppingDistances {
  const v = toMs(input.speedKmh);
  const { a, limit, canStop } = decelOf(input);
  const end = brakeState(input, Infinity);
  const reactionM = v * input.reactionS;
  return { reactionM, brakingM: end.dist, totalM: reactionM + end.dist, brakingS: end.T, decelMs2: a, limit, canStop };
}

// Distance travelled (m) t seconds after the hazard appears.
export function positionAt(input: BrakeInput, t: number): number {
  const v = toMs(input.speedKmh);
  if (t <= input.reactionS) return v * Math.max(t, 0);
  return v * input.reactionS + brakeState(input, t - input.reactionS).dist;
}

// Speed (km/h) t seconds after the hazard appears (ignores any obstacle).
export function speedAtKmh(input: BrakeInput, t: number): number {
  if (t <= input.reactionS) return input.speedKmh;
  return toKmh(brakeState(input, t - input.reactionS).v);
}

// Speed (km/h) at which the vehicle reaches an obstacle `obstacleM` meters
// ahead of where it was when the hazard appeared. 0 means it stops in time.
export function impactSpeedKmh(input: BrakeInput, obstacleM: number): number {
  const { totalM, reactionM, brakingS } = stoppingDistances(input);
  if (totalM <= obstacleM) return 0;
  if (obstacleM <= reactionM) return input.speedKmh;
  let lo = input.reactionS;
  let hi = input.reactionS + brakingS;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (positionAt(input, mid) < obstacleM) lo = mid;
    else hi = mid;
  }
  return speedAtKmh(input, (lo + hi) / 2);
}

// Highest speed (km/h) at which the vehicle still stops within `gapM` metres of the hazard.
export function maxSafeSpeedKmh(base: Omit<BrakeInput, "speedKmh">, gapM: number): number {
  let lo = 0;
  let hi = 400;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (stoppingDistances({ ...base, speedKmh: mid }).totalM <= gapM) lo = mid;
    else hi = mid;
  }
  return lo;
}

// Longest reaction time (s) that still stops within `gapM` metres at this speed. Negative = even
// instant reaction is not enough.
export function maxReactionS(input: BrakeInput, gapM: number): number {
  const v = toMs(input.speedKmh);
  if (v <= 0) return Infinity;
  return (gapM - stoppingDistances(input).brakingM) / v;
}
