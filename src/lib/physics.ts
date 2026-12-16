// CalcuBreak physics: a simplified, educational stopping-distance model.
// Braking distance d = v^2 / (2 * mu * g). Reaction distance = v * t_reaction.

export const G = 9.81; // m/s^2

export type SurfaceId = "dry" | "wet" | "muddy";
export type VehicleId = "jeepney" | "car" | "motorcycle";

// Typical textbook friction coefficients (tire on road). Approximate values.
export const SURFACES: Record<
  SurfaceId,
  { label: string; mu: number; color: string }
> = {
  dry: { label: "Dry road", mu: 0.7, color: "#4a4a52" },
  wet: { label: "Wet road", mu: 0.4, color: "#38424f" },
  muddy: { label: "Muddy road", mu: 0.3, color: "#5a4631" },
};

// Approximate lengths in meters, used only for "how many vehicles long" comparisons.
export const VEHICLES: Record<VehicleId, { label: string; lengthM: number }> = {
  jeepney: { label: "Jeepney", lengthM: 7 },
  car: { label: "Car", lengthM: 4.5 },
  motorcycle: { label: "Motorcycle", lengthM: 2 },
};

export type BrakeInput = {
  speedKmh: number;
  mu: number;
  reactionS: number;
};

export type StoppingDistances = {
  reactionM: number;
  brakingM: number;
  totalM: number;
  brakingS: number;
};

const toMs = (kmh: number) => kmh / 3.6;
const toKmh = (ms: number) => ms * 3.6;

export function stoppingDistances({
  speedKmh,
  mu,
  reactionS,
}: BrakeInput): StoppingDistances {
  const v = toMs(speedKmh);
  const decel = mu * G;
  const reactionM = v * reactionS;
  const brakingM = (v * v) / (2 * decel);
  const brakingS = v / decel;
  return { reactionM, brakingM, totalM: reactionM + brakingM, brakingS };
}

// Distance travelled (m) t seconds after the hazard appears.
export function positionAt(input: BrakeInput, t: number): number {
  const v = toMs(input.speedKmh);
  const decel = input.mu * G;
  if (t <= input.reactionS) return v * Math.max(t, 0);
  const { brakingS, reactionM } = stoppingDistances(input);
  const tb = Math.min(t - input.reactionS, brakingS);
  return reactionM + v * tb - 0.5 * decel * tb * tb;
}

// Speed (km/h) t seconds after the hazard appears (ignores any obstacle).
export function speedAtKmh(input: BrakeInput, t: number): number {
  if (t <= input.reactionS) return input.speedKmh;
  const v = toMs(input.speedKmh) - input.mu * G * (t - input.reactionS);
  return v <= 0 ? 0 : toKmh(v);
}

// Speed (km/h) at which the vehicle reaches an obstacle `obstacleM` meters
// ahead of where it was when the hazard appeared. 0 means it stops in time.
export function impactSpeedKmh(input: BrakeInput, obstacleM: number): number {
  const v = toMs(input.speedKmh);
  const { reactionM } = stoppingDistances(input);
  if (obstacleM <= reactionM) return input.speedKmh;
  const vSq = v * v - 2 * input.mu * G * (obstacleM - reactionM);
  return vSq <= 0 ? 0 : toKmh(Math.sqrt(vSq));
}
