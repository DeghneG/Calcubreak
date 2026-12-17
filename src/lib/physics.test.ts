import { describe, expect, it } from "vitest";
import {
  AVG_PERSON_KG,
  BRAKE_RAMP_S,
  CONDITIONS,
  CONDITION_IDS,
  brakeForceN,
  gripFactor,
  impactSpeedKmh,
  kineticEnergyKJ,
  maxReactionS,
  maxSafeSpeedKmh,
  passengersFor,
  positionAt,
  speedAtKmh,
  stoppingDistances,
  brakeInputFor,
  speedGripFactor,
  SURFACES,
} from "./physics";

// Expected values are worked by hand from d = v^2 / (2 * mu * g), g = 9.81.
// 60 km/h = 16.6667 m/s, v^2 = 277.78.

describe("stoppingDistances", () => {
  it("braking distance at 60 km/h on dry road is about 20.2 m", () => {
    const r = stoppingDistances({ speedKmh: 60, mu: 0.7, reactionS: 1.5 });
    expect(r.brakingM).toBeCloseTo(20.22, 1);
  });

  it("braking distance at 60 km/h on wet road is about 35.4 m", () => {
    const r = stoppingDistances({ speedKmh: 60, mu: 0.4, reactionS: 1.5 });
    expect(r.brakingM).toBeCloseTo(35.4, 1);
  });

  it("reaction distance at 60 km/h and 1.5 s is 25 m", () => {
    const r = stoppingDistances({ speedKmh: 60, mu: 0.7, reactionS: 1.5 });
    expect(r.reactionM).toBeCloseTo(25, 5);
  });

  it("total is reaction plus braking", () => {
    const r = stoppingDistances({ speedKmh: 60, mu: 0.7, reactionS: 1.5 });
    expect(r.totalM).toBeCloseTo(45.22, 1);
  });

  it("doubling speed quadruples braking distance", () => {
    const slow = stoppingDistances({ speedKmh: 30, mu: 0.7, reactionS: 1 });
    const fast = stoppingDistances({ speedKmh: 60, mu: 0.7, reactionS: 1 });
    expect(fast.brakingM / slow.brakingM).toBeCloseTo(4, 5);
  });

  it("a stationary vehicle needs no distance", () => {
    const r = stoppingDistances({ speedKmh: 0, mu: 0.7, reactionS: 1.5 });
    expect(r.totalM).toBe(0);
  });

  it("braking takes about 2.43 s from 60 km/h on a dry road", () => {
    const r = stoppingDistances({ speedKmh: 60, mu: 0.7, reactionS: 1.5 });
    expect(r.brakingS).toBeCloseTo(2.43, 1);
  });
});

describe("positionAt", () => {
  const input = { speedKmh: 60, mu: 0.7, reactionS: 1.5 };

  it("moves at constant speed during the reaction time", () => {
    expect(positionAt(input, 1)).toBeCloseTo(16.67, 1);
  });

  it("has covered the full stopping distance once stopped", () => {
    expect(positionAt(input, 10)).toBeCloseTo(45.22, 1);
  });

  it("never goes backwards after stopping", () => {
    expect(positionAt(input, 100)).toBeCloseTo(positionAt(input, 10), 5);
  });
});

describe("impactSpeedKmh", () => {
  const input = { speedKmh: 60, mu: 0.7, reactionS: 1.5 };

  it("stops in time when the obstacle is beyond the stopping distance", () => {
    expect(impactSpeedKmh(input, 50)).toBe(0);
  });

  it("hits at full speed if the obstacle is inside the reaction distance", () => {
    expect(impactSpeedKmh(input, 20)).toBeCloseTo(60, 5);
  });

  it("hits at about 42.7 km/h with 10 m of braking room", () => {
    expect(impactSpeedKmh(input, 35)).toBeCloseTo(42.66, 1);
  });
});

describe("speedAtKmh", () => {
  const input = { speedKmh: 60, mu: 0.4, reactionS: 1.5 };

  it("holds full speed during the reaction time", () => {
    expect(speedAtKmh(input, 1)).toBeCloseTo(60, 5);
    expect(speedAtKmh(input, 1.5)).toBeCloseTo(60, 5);
  });

  it("drops linearly while braking and reaches 0 at the stop", () => {
    // decel = 0.4 * 9.81 = 3.924 m/s^2; after 2 s of braking: 16.667 - 7.848 = 8.819 m/s = 31.75 km/h
    expect(speedAtKmh(input, 3.5)).toBeCloseTo(31.75, 1);
    expect(speedAtKmh(input, 100)).toBe(0);
  });
});

describe("mass effects", () => {
  it("kinetic energy of a 1500 kg vehicle at 36 km/h (10 m/s) is 75 kJ", () => {
    expect(kineticEnergyKJ(1500, 36)).toBeCloseTo(75, 5);
  });

  it("energy scales linearly with mass and with the square of speed", () => {
    expect(kineticEnergyKJ(3000, 60)).toBeCloseTo(2 * kineticEnergyKJ(1500, 60), 5);
    expect(kineticEnergyKJ(1500, 120)).toBeCloseTo(4 * kineticEnergyKJ(1500, 60), 5);
  });
});

describe("passengers", () => {
  it("converts payload to a head count using the average person weight", () => {
    expect(passengersFor(0)).toBe(0);
    expect(passengersFor(AVG_PERSON_KG * 12)).toBe(12);
    expect(passengersFor(AVG_PERSON_KG * 12 + 20)).toBe(12);
  });
});

describe("pedal strength and brake build-up", () => {
  const car = (mass: number, pedal: number, mu = 0.7, rampS = 0) => ({
    speedKmh: 60,
    mu,
    reactionS: 1.5,
    pedal,
    massKg: mass,
    brakeForceN: 12000,
    rampS,
  });

  it("light pedal: extra load makes a big difference (34.7 vs 44.6 m)", () => {
    expect(stoppingDistances(car(1200, 0.4)).brakingM).toBeCloseTo(34.7, 1);
    expect(stoppingDistances(car(1540, 0.4)).brakingM).toBeCloseTo(44.6, 1);
  });

  it("full pedal is grip-limited, so weight stops mattering", () => {
    const a = stoppingDistances(car(1200, 1));
    const b = stoppingDistances(car(1540, 1));
    expect(a.limit).toBe("grip");
    expect(a.brakingM).toBeCloseTo(20.2, 1);
    expect(b.brakingM).toBeCloseTo(a.brakingM, 6);
  });

  it("wet road hides the weight effect until the pedal is very light", () => {
    expect(stoppingDistances(car(1540, 0.6, 0.4)).brakingM).toBeCloseTo(35.4, 1);
  });

  it("a 0.2 s build-up adds distance and time (1540 kg, full pedal, dry)", () => {
    const d = stoppingDistances(car(1540, 1, 0.7, 0.2));
    expect(d.reactionM).toBeCloseTo(25, 5);
    expect(d.brakingM).toBeCloseTo(21.9, 1);
    expect(d.totalM).toBeCloseTo(46.9, 1);
    expect(d.brakingS).toBeCloseTo(2.53, 2);
  });

  it("position ends at the stopping distance and never goes backwards", () => {
    const i = car(1540, 1, 0.7, 0.2);
    const d = stoppingDistances(i);
    expect(positionAt(i, 20)).toBeCloseTo(d.totalM, 6);
    let prev = 0;
    for (let t = 0; t < 6; t += 0.05) {
      const p = positionAt(i, t);
      expect(p).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = p;
    }
  });

  it("copes with stopping inside the ramp (very low speed)", () => {
    const i = { ...car(1540, 1, 0.7, 0.2), speedKmh: 1 };
    const d = stoppingDistances(i);
    expect(d.brakingM).toBeGreaterThan(0);
    expect(speedAtKmh(i, 1.5 + d.brakingS + 1)).toBe(0);
  });

  it("impact speed is consistent with the stopping distance", () => {
    const i = car(1540, 1, 0.7, 0.2);
    const d = stoppingDistances(i);
    expect(impactSpeedKmh(i, d.totalM + 0.1)).toBe(0);
    expect(impactSpeedKmh(i, d.totalM - 3)).toBeGreaterThan(0);
  });
});

describe("ABS, slope and tyres", () => {
  const base = { speedKmh: 60, mu: 0.7, reactionS: 1.5 };

  it("slope: downhill lengthens and uphill shortens the stop", () => {
    const flat = stoppingDistances(base).brakingM;
    const down = stoppingDistances({ ...base, gradePct: -10 }).brakingM;
    const up = stoppingDistances({ ...base, gradePct: 10 }).brakingM;
    expect(down).toBeGreaterThan(flat);
    expect(up).toBeLessThan(flat);
  });

  it("slope: 10% downhill on dry gives v^2/(2 g (mu cos - sin))", () => {
    const th = Math.atan(0.1);
    const a = 9.81 * (0.7 * Math.cos(th) - Math.sin(th));
    expect(stoppingDistances({ ...base, gradePct: -10 }).brakingM).toBeCloseTo(277.78 / (2 * a), 1);
  });

  it("locked wheels slide at a lower friction: 0.8 x grip -> 1.25x the distance", () => {
    const abs = stoppingDistances({ ...base, abs: true }).brakingM;
    const locked = stoppingDistances({ ...base, abs: false, slideRatio: 0.8 });
    expect(locked.limit).toBe("locked");
    expect(locked.brakingM).toBeCloseTo(abs / 0.8, 3);
  });

  it("ABS makes no difference when the brakes, not the tyres, are the limit", () => {
    const light = { ...base, pedal: 0.4, massKg: 1540, brakeForceN: 12000 };
    expect(stoppingDistances({ ...light, abs: false }).brakingM).toBeCloseTo(
      stoppingDistances({ ...light, abs: true }).brakingM,
      6,
    );
  });

  it("flags a stop that is impossible: weak brakes on a steep downhill", () => {
    const d = stoppingDistances({ ...base, pedal: 0.1, massKg: 1500, brakeForceN: 12000, gradePct: -15 });
    expect(d.canStop).toBe(false);
  });

  it("deeper mud means a longer stop, and depth only matters on a muddy road", () => {
    const mk = (surface: "dry" | "muddy", mudDepth: "thin" | "medium" | "deep") =>
      stoppingDistances(
        brakeInputFor({ vehicle: "vios", surface, speedKmh: 60, reactionS: 0, pedal: 1, massKg: 1200, condition: "new", abs: true, gradePct: 0, mudDepth }),
      ).brakingM;
    expect(mk("muddy", "thin")).toBeLessThan(mk("muddy", "medium"));
    expect(mk("muddy", "deep")).toBeGreaterThan(mk("muddy", "medium") * 1.4);
    expect(mk("dry", "deep")).toBeCloseTo(mk("dry", "thin"), 6);
  });

  it("an old vehicle needs clearly more road than a new one on a wet road", () => {
    const mk = (condition: "new" | "old") =>
      stoppingDistances(
        brakeInputFor({
          vehicle: "vios",
          surface: "wet",
          speedKmh: 60,
          reactionS: 1.5,
          pedal: 1,
          massKg: 1200,
          condition,
          abs: true,
          gradePct: 0,
        }),
      );
    expect(mk("old").brakingM).toBeGreaterThan(mk("new").brakingM * 1.4);
    expect(mk("old").totalM).toBeGreaterThan(mk("new").totalM);
  });
});

describe("what-would-have-saved-you helpers", () => {
  const base = { mu: 0.4, reactionS: 1.5 };
  it("the max safe speed stops exactly at the gap", () => {
    const v = maxSafeSpeedKmh(base, 40);
    expect(stoppingDistances({ ...base, speedKmh: v }).totalM).toBeCloseTo(40, 3);
  });

  it("the max reaction time stops exactly at the gap", () => {
    const i = { speedKmh: 60, mu: 0.7, reactionS: 1.5 };
    const t = maxReactionS(i, 40);
    expect(stoppingDistances({ ...i, reactionS: t }).totalM).toBeCloseTo(40, 3);
  });

  it("is negative when braking alone needs more than the gap", () => {
    expect(maxReactionS({ speedKmh: 100, mu: 0.4, reactionS: 1.5 }, 20)).toBeLessThan(0);
  });
});

describe("vehicle condition", () => {
  it("a brand-new vehicle changes nothing", () => {
    expect(gripFactor("new", "wet")).toBe(1);
    expect(brakeForceN("corolla", "new")).toBe(brakeForceN("corolla"));
  });

  it("older vehicles stop in a longer distance, step by step", () => {
    const dist = CONDITION_IDS.map((c) =>
      stoppingDistances({
        speedKmh: 60,
        mu: 0.7 * gripFactor(c, "dry"),
        reactionS: 1.5,
        massKg: 1300,
        brakeForceN: brakeForceN("corolla", c),
        rampS: BRAKE_RAMP_S * CONDITIONS[c].ramp,
      }).totalM,
    );
    for (let i = 1; i < dist.length; i++) expect(dist[i]).toBeGreaterThan(dist[i - 1]);
  });

  it("worn tyres lose more grip on a wet road than a dry one", () => {
    expect(gripFactor("old", "wet")).toBeLessThan(gripFactor("old", "dry"));
  });
});

describe("second-order effects", () => {
  const c = { vehicle: "corolla" as const, surface: "wet" as const, speedKmh: 60, reactionS: 1, pedal: 1, massKg: 1400, condition: "new" as const, abs: true, gradePct: 0 };
  it("wet grip fades with speed more than dry grip", () => {
    expect(speedGripFactor("wet", 120)).toBeLessThan(speedGripFactor("dry", 120));
    expect(speedGripFactor("wet", 40)).toBe(1);
  });
  it("ABS holds a little under ideal peak grip", () => {
    const withAbs = stoppingDistances(brakeInputFor(c)).decelMs2;
    expect(withAbs).toBeLessThan(SURFACES.wet.mu * 9.81);
  });
  it("a motorbike cannot use as much grip as a car", () => {
    const car = stoppingDistances(brakeInputFor({ ...c, surface: "dry" })).decelMs2;
    const bike = stoppingDistances(brakeInputFor({ ...c, surface: "dry", vehicle: "sportbike", massKg: 260 })).decelMs2;
    expect(bike).toBeLessThan(car);
  });
  it("drag and rolling resistance shorten the stop slightly", () => {
    const i = brakeInputFor({ ...c, surface: "dry" });
    const plain = stoppingDistances({ ...i, rollingCoeff: 0, dragCdA: 0 }).brakingM;
    expect(stoppingDistances(i).brakingM).toBeLessThan(plain);
  });
  it("on mud, locked wheels can stop shorter than ABS", () => {
    const m = { ...c, surface: "muddy" as const };
    const locked = stoppingDistances(brakeInputFor({ ...m, abs: false }));
    const abs = stoppingDistances(brakeInputFor(m));
    expect(locked.brakingM).toBeLessThan(abs.brakingM);
  });
  it("a car lands in real-world braking ranges (road-test figures)", () => {
    const f = (surface: "dry" | "wet", speedKmh: number) => stoppingDistances(brakeInputFor({ ...c, surface, speedKmh })).brakingM;
    expect(f("dry", 60)).toBeGreaterThan(13);
    expect(f("dry", 60)).toBeLessThan(18);
    expect(f("wet", 60)).toBeGreaterThan(18);
    expect(f("wet", 60)).toBeLessThan(25);
    expect(f("dry", 100)).toBeGreaterThan(38);
    expect(f("dry", 100)).toBeLessThan(47);
    expect(f("wet", 100)).toBeGreaterThan(52);
    expect(f("wet", 100)).toBeLessThan(66);
  });
  it("a heavy jeepney brakes harder to stop than a car", () => {
    const car = stoppingDistances(brakeInputFor({ ...c, surface: "dry" })).decelMs2;
    const jeep = stoppingDistances(brakeInputFor({ ...c, surface: "dry", vehicle: "jeepney", massKg: 3500 })).decelMs2;
    expect(jeep).toBeLessThan(car);
    expect(jeep).toBeGreaterThan(6);
  });
});
