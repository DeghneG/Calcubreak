import { describe, expect, it } from "vitest";
import { impactSpeedKmh, positionAt, stoppingDistances } from "./physics";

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
