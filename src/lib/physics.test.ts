import { describe, expect, it } from "vitest";
import {
  AVG_PERSON_KG,
  REF_MASS_KG,
  impactSpeedKmh,
  kineticEnergyKJ,
  loadFactor,
  maxReactionS,
  maxSafeSpeedKmh,
  passengersFor,
  positionAt,
  speedAtKmh,
  stoppingDistances,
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

  it("load factor is 1 at the reference mass and shrinks as load grows", () => {
    expect(loadFactor(REF_MASS_KG)).toBeCloseTo(1, 10);
    expect(loadFactor(3000)).toBeLessThan(1);
    expect(loadFactor(3000)).toBeCloseTo(0.933, 3); // 2^-0.1
    expect(loadFactor(750)).toBeGreaterThan(1);
  });
});

describe("passengers", () => {
  it("converts payload to a head count using the average person weight", () => {
    expect(passengersFor(0)).toBe(0);
    expect(passengersFor(AVG_PERSON_KG * 12)).toBe(12);
    expect(passengersFor(AVG_PERSON_KG * 12 + 20)).toBe(12);
  });
});

describe("what-would-have-saved-you helpers", () => {
  it("the max safe speed stops exactly at the gap", () => {
    const v = maxSafeSpeedKmh(0.4, 1.5, 40);
    const d = stoppingDistances({ speedKmh: v, mu: 0.4, reactionS: 1.5 });
    expect(d.totalM).toBeCloseTo(40, 3);
  });

  it("the max reaction time stops exactly at the gap", () => {
    const t = maxReactionS(60, 0.7, 40);
    const d = stoppingDistances({ speedKmh: 60, mu: 0.7, reactionS: t });
    expect(d.totalM).toBeCloseTo(40, 3);
  });

  it("is negative when braking alone needs more than the gap", () => {
    expect(maxReactionS(100, 0.4, 20)).toBeLessThan(0);
  });
});
