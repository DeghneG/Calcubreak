// CalcuBreak physics: a simplified, educational stopping-distance model.
// Braking distance d = v^2 / (2 * mu * g). Reaction distance = v * t_reaction.

export const G = 9.81; // m/s^2

export type SurfaceId = "dry" | "wet" | "muddy";
export type VehicleId =
  | "jeepney"
  | "modernJeepney"
  | "vios"
  | "corolla"
  | "camry"
  | "hilux"
  | "raptor"
  | "underbone"
  | "sportbike"
  | "cruiser";
export type VehicleCategory = "car" | "pickup" | "jeepney" | "motorcycle";
export type VehicleShape = "jeepney" | "sedan" | "pickup" | "motorcycle";

// Typical textbook friction coefficients (tire on road). Approximate values.
export const SURFACES: Record<
  SurfaceId,
  { label: string; mu: number; color: string }
> = {
  dry: { label: "Dry road", mu: 0.7, color: "#4a4a52" },
  wet: { label: "Wet road", mu: 0.4, color: "#38424f" },
  muddy: { label: "Muddy road", mu: 0.3, color: "#5a4631" },
};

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
  modernJeepney: { label: "Modern jeepney", category: "jeepney", shape: "jeepney", lengthM: 7.6, massKg: 3500, maxPayloadKg: 1800, color: "#2b5fa8" },
  vios: { label: "Toyota Vios", category: "car", shape: "sedan", lengthM: 4.425, massKg: 1100, maxPayloadKg: 400, color: "#c8241f" },
  corolla: { label: "Toyota Corolla", category: "car", shape: "sedan", lengthM: 4.63, massKg: 1300, maxPayloadKg: 450, color: "#aeb7bf" },
  camry: { label: "Toyota Camry", category: "car", shape: "sedan", lengthM: 4.92, massKg: 1550, maxPayloadKg: 450, color: "#e6e9ec" },
  hilux: { label: "Toyota Hilux", category: "pickup", shape: "pickup", lengthM: 5.34, massKg: 2000, maxPayloadKg: 1000, color: "#e7eaec" },
  raptor: { label: "Ford F-150 Raptor", category: "pickup", shape: "pickup", lengthM: 5.87, massKg: 2750, maxPayloadKg: 700, color: "#d9461c" },
  underbone: { label: "Underbone 110cc", category: "motorcycle", shape: "motorcycle", lengthM: 1.9, massKg: 100, maxPayloadKg: 150, color: "#2a5db0" },
  sportbike: { label: "Sport bike 600cc", category: "motorcycle", shape: "motorcycle", lengthM: 2.1, massKg: 190, maxPayloadKg: 150, color: "#d12a2a" },
  cruiser: { label: "Harley-Davidson Sportster Iron 1200", category: "motorcycle", shape: "motorcycle", lengthM: 2.3, massKg: 256, maxPayloadKg: 190, color: "#14161a" },
};

export const VEHICLE_CATEGORIES: { id: VehicleCategory; label: string }[] = [
  { id: "car", label: "Car" },
  { id: "pickup", label: "Pickup" },
  { id: "jeepney", label: "Jeepney" },
  { id: "motorcycle", label: "Motorbike" },
];

export const vehiclesIn = (category: VehicleCategory): VehicleId[] =>
  (Object.keys(VEHICLES) as VehicleId[]).filter((id) => VEHICLES[id].category === category);

// Average adult body mass, used to turn passengers into kilograms (and back). 62 kg is the
// commonly cited world average for adults; the real figure varies a lot by country.
export const AVG_PERSON_KG = 62;
export const passengersFor = (payloadKg: number): number => Math.round(payloadKg / AVG_PERSON_KG);

// Mass does not appear in v^2 / (2 * mu * g): tire grip scales with weight, so it cancels.
// Real tires are slightly load-sensitive though (friction falls a little as load rises),
// which we model as mu * (m / 1500 kg)^-0.1. This is an approximation, and a small effect.
export const REF_MASS_KG = 1500;
export const LOAD_SENSITIVITY = 0.1;
export function loadFactor(massKg: number): number {
  return Math.pow(massKg / REF_MASS_KG, -LOAD_SENSITIVITY);
}

// Kinetic energy in kilojoules: 1/2 m v^2.
export function kineticEnergyKJ(massKg: number, speedKmh: number): number {
  const v = speedKmh / 3.6;
  return (0.5 * massKg * v * v) / 1000;
}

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

// Highest speed (km/h) at which the vehicle still stops within `gapM` metres of the hazard.
export function maxSafeSpeedKmh(mu: number, reactionS: number, gapM: number): number {
  const a = mu * G;
  // reaction*v + v^2/(2a) = gap  ->  v = a * (-t + sqrt(t^2 + 2*gap/a))
  const v = a * (-reactionS + Math.sqrt(reactionS * reactionS + (2 * gapM) / a));
  return toKmh(Math.max(v, 0));
}

// Longest reaction time (s) that still stops within `gapM` metres at this speed. Negative = even
// instant braking is not enough.
export function maxReactionS(speedKmh: number, mu: number, gapM: number): number {
  const v = toMs(speedKmh);
  return (gapM - (v * v) / (2 * mu * G)) / v;
}
