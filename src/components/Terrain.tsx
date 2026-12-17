"use client";

import { Concrete } from "./concrete";
import { useEffect, useMemo } from "react";
import * as THREE from "three";

// Ground, hills, mountains, rice paddies, houses and utility poles. Everything is deterministic
// (no Math.random) so the countryside is identical on every load.

const frac = (v: number) => v - Math.floor(v);
export const rnd = (i: number, k: number) => frac(Math.sin(i * 127.1 + k * 311.7 + 17.3) * 43758.5453);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Height of the land. Dead flat for 40 m either side of the road, then rolling hills. */
export function groundY(x: number, z: number) {
  const az = Math.abs(z);
  const ramp = smooth(40, 125, az);
  if (ramp === 0) return 0;
  const n =
    0.5 * Math.sin(x * 0.021 + az * 0.034 + z * 0.004) +
    0.3 * Math.sin(x * 0.047 - az * 0.021 + 1.3) +
    0.2 * Math.sin(x * 0.09 + az * 0.07 + 2.1);
  const n01 = (n + 1) / 2;
  return ramp * (1.5 + 22 * Math.pow(n01, 1.4));
}

// ---- Field layout -------------------------------------------------------------------------
// Ten 30 m cells along each side of the road. p = green paddy, g = golden (harvest) paddy,
// w = flooded paddy, m = meadow (houses, bushes, flowers).
const CELLS_LEFT = "mpwgmppwgm";
const CELLS_RIGHT = "pmwppgmpwm";
const CELL_X0 = -50;
const CELL_W = 30;
const FIELD_Z0 = 15;
const FIELD_Z1 = 40;

const cellsFor = (side: -1 | 1) => (side < 0 ? CELLS_LEFT : CELLS_RIGHT);

/** True when (x, z) lies on a rice paddy, so grass and rocks stay out of it. */
export function inPaddy(x: number, z: number) {
  const az = Math.abs(z);
  if (az < FIELD_Z0 - 1.2 || az > FIELD_Z1 + 1.2) return false;
  const c = Math.floor((x - CELL_X0) / CELL_W);
  if (c < 0 || c > 9) return false;
  const lx = x - CELL_X0 - c * CELL_W;
  if (lx > 27.4) return false;
  return cellsFor(z < 0 ? -1 : 1)[c] !== "m";
}

// ---- Terrain mesh -------------------------------------------------------------------------

function buildTerrain() {
  const geo = new THREE.PlaneGeometry(700, 360, 220, 96);
  geo.rotateX(-Math.PI / 2);
  geo.translate(100, 0, 0);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const dirt = new THREE.Color("#3b3224");
  const rock = new THREE.Color("#4a4a45");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = groundY(x, z);
    pos.setY(i, h - 0.03);

    const a = Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) * Math.sin(z * 0.13 + Math.sin(x * 0.05) * 2);
    const b = Math.sin(x * 0.35) * Math.sin(z * 0.31);
    const big = Math.sin(x * 0.02 + 1) * Math.sin(z * 0.03 + 0.5);
    const dry = smooth(0.35, 0.8, big);
    c.setHSL(0.27 - dry * 0.1, 0.45 - dry * 0.1, 0.12 + 0.035 * a + 0.015 * b + dry * 0.035);
    // forest floor gets darker with height
    c.multiplyScalar(1 - smooth(4, 22, h) * 0.3);
    // steep slopes show bare rock
    const slope = Math.abs(groundY(x + 2, z) - groundY(x - 2, z)) + Math.abs(groundY(x, z + 2) - groundY(x, z - 2));
    c.lerp(rock, smooth(1.1, 2.4, slope) * 0.8);
    // gravelly verge beside the asphalt
    c.lerp(dirt, smooth(8.5, 5.4, Math.abs(z)) * 0.85);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// Grass photo (public/grass.jpg, seamless, olive hue, mean luminance 0.6). It multiplies the
// vertex colours, which keep the large-scale light/dark patches, dirt verge and rock slopes; the
// gain brings the product back up to the brightness the vertex colours were authored for.
const GRASS_GAIN = new THREE.Color(1.5, 1.5, 1.5);
const GRASS_TILE_M = 2.8; // metres per texture repeat

export function Terrain() {
  const geo = useMemo(() => buildTerrain(), []);
  const map = useMemo(() => {
    const t = new THREE.TextureLoader().load("/grass.jpg");
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(700 / GRASS_TILE_M, 360 / GRASS_TILE_M);
    t.anisotropy = 8;
    return t;
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <>
      <mesh geometry={geo}>
        <meshStandardMaterial vertexColors map={map} color={GRASS_GAIN} roughness={1} />
      </mesh>
      {/* far ground beyond the mesh, fogged into the horizon */}
      <mesh position={[100, -0.6, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2400, 1800]} />
        <meshStandardMaterial color="#1f2f20" roughness={1} />
      </mesh>
    </>
  );
}

// ---- Mountains ----------------------------------------------------------------------------

function buildMountain(seed: number) {
  const geo = new THREE.ConeGeometry(1, 1, 9, 5, true);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const low = new THREE.Color("#a9c4d6");
  const high = new THREE.Color("#5d7f6d");
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = y + 0.5; // 0 at the base, 1 at the peak
    const j = 1 + (rnd(Math.round(x * 50) + Math.round(z * 70) * 13 + Math.round(y * 9) * 7, seed) - 0.5) * 0.35 * (1 - t);
    pos.setXYZ(i, x * j, y + (j - 1) * 0.25 * (1 - t), z * j);
    c.copy(low).lerp(high, Math.pow(t, 0.7));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function Mountains({ wet }: { wet: boolean }) {
  const peaks = useMemo(() => {
    const out: { geo: THREE.BufferGeometry; x: number; z: number; r: number; h: number }[] = [];
    let n = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        n++;
        out.push({
          geo: buildMountain(n),
          x: -220 + i * 78 + rnd(n, 1) * 40,
          z: side * (250 + rnd(n, 2) * 70),
          r: 70 + rnd(n, 3) * 60,
          h: 55 + rnd(n, 4) * 55,
        });
      }
    }
    return out;
  }, []);
  return (
    <group>
      {peaks.map((p, i) => (
        <mesh key={i} geometry={p.geo} position={[p.x, p.h / 2 - 4, p.z]} scale={[p.r, p.h, p.r]}>
          <meshLambertMaterial vertexColors fog={false} color={wet ? "#8c959d" : "#ffffff"} />
        </mesh>
      ))}
    </group>
  );
}

// ---- Rice paddies -------------------------------------------------------------------------

function paddyTexture(kind: "p" | "g" | "w") {
  const S = 128;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d")!;
  const base = { p: ["#4f8a2c", "#62a038"], g: ["#b99f45", "#cfb55a"], w: ["#58807c", "#6a938d"] }[kind];
  for (let y = 0; y < S; y += 8) {
    g.fillStyle = base[(y / 8) % 2];
    g.fillRect(0, y, S, 8);
  }
  if (kind === "w") {
    // sky glints on the water and rows of young seedlings
    g.fillStyle = "rgba(220,235,245,0.35)";
    for (let i = 0; i < 14; i++) g.fillRect(rnd(i, 1) * S, rnd(i, 2) * S, 12 + rnd(i, 3) * 26, 1.5);
    g.fillStyle = "#86b552";
    for (let y = 4; y < S; y += 16) for (let x = 3; x < S; x += 7) g.fillRect(x, y, 2, 2);
  } else {
    g.fillStyle = kind === "p" ? "rgba(30,70,20,0.35)" : "rgba(120,90,30,0.35)";
    for (let i = 0; i < 260; i++) g.fillRect(rnd(i, 4) * S, rnd(i, 5) * S, 2, 3);
    g.fillStyle = kind === "p" ? "rgba(150,210,90,0.3)" : "rgba(240,215,120,0.35)";
    for (let i = 0; i < 160; i++) g.fillRect(rnd(i, 6) * S, rnd(i, 7) * S, 2, 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 3);
  t.anisotropy = 4;
  return t;
}

export function Paddies() {
  const tex = useMemo(() => ({ p: paddyTexture("p"), g: paddyTexture("g"), w: paddyTexture("w") }), []);
  const cells = useMemo(() => {
    const out: { key: string; type: "p" | "g" | "w"; x: number; z: number }[] = [];
    for (const side of [-1, 1] as const) {
      const str = cellsFor(side);
      for (let c = 0; c < 10; c++) {
        const t = str[c];
        if (t === "m") continue;
        out.push({
          key: `${side}${c}`,
          type: t as "p" | "g" | "w",
          x: CELL_X0 + c * CELL_W + 13.7,
          z: side * ((FIELD_Z0 + FIELD_Z1) / 2),
        });
      }
    }
    return out;
  }, []);
  const depth = FIELD_Z1 - FIELD_Z0;
  return (
    <group>
      {cells.map((f) => (
        <group key={f.key} position={[f.x, 0, f.z]}>
          {/* raised earth bund around the field */}
          <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[27.4 + 1.6, depth + 1.6]} />
            <meshStandardMaterial color="#5a4a30" roughness={1} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
          </mesh>
          <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[27.4, depth]} />
            <meshStandardMaterial
              map={tex[f.type]}
              roughness={f.type === "w" ? 0.15 : 0.95}
              metalness={f.type === "w" ? 0.15 : 0}
              polygonOffset
              polygonOffsetFactor={-2}
              polygonOffsetUnits={-2}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// ---- Houses -------------------------------------------------------------------------------

function prism(w: number, h: number, len: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(0, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2);
  return g;
}

const WALLS = ["#e8dcc4", "#8fb7c9", "#d9a066", "#b5c98a", "#e3c6c0"];
const ROOFS = ["#a14a3a", "#7a8791", "#4a6a8a"];

function ConcreteHouse({ i }: { i: number }) {
  const roof = useMemo(() => prism(5.6, 1.6, 7.4), []);
  const wall = WALLS[i % WALLS.length];
  const rf = ROOFS[i % ROOFS.length];
  return (
    <group>
      <mesh position={[0, 1.4, 0]}>
        <boxGeometry args={[7, 2.8, 5]} />
        <Concrete color={wall} rx={2} ry={1} />
      </mesh>
      <mesh geometry={roof} position={[0, 2.8, 0]} rotation={[0, Math.PI / 2, 0]}>
        <meshStandardMaterial color={rf} roughness={0.7} metalness={0.2} />
      </mesh>
      <mesh position={[-1.6, 1.0, 2.51]}>
        <boxGeometry args={[1.0, 2.0, 0.05]} />
        <meshStandardMaterial color="#5b3f2a" />
      </mesh>
      {[1.6, 2.7].map((x) => (
        <mesh key={x} position={[x * 0.9, 1.6, 2.51]}>
          <boxGeometry args={[1.1, 0.9, 0.05]} />
          <meshStandardMaterial color="#9ec3d6" roughness={0.2} metalness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, 0.12, 2.9]}>
        <boxGeometry args={[7.4, 0.24, 0.9]} />
        <Concrete color="#c9c9c4" rx={2} ry={0.3} />
      </mesh>
    </group>
  );
}

/** A nipa hut: bamboo-and-thatch house raised on stilts. */
function NipaHut() {
  const roof = useMemo(() => prism(5.4, 2.2, 6.6), []);
  return (
    <group>
      {[-2, 2].flatMap((x) => [-1.4, 1.4].map((z) => (
        <mesh key={`${x}${z}`} position={[x, 0.55, z]}>
          <cylinderGeometry args={[0.1, 0.1, 1.1, 5]} />
          <meshStandardMaterial color="#6b4f33" roughness={1} />
        </mesh>
      )))}
      <mesh position={[0, 1.15, 0]}>
        <boxGeometry args={[5.2, 0.12, 3.6]} />
        <meshStandardMaterial color="#8a6a42" roughness={1} />
      </mesh>
      <mesh position={[0, 2.1, 0]}>
        <boxGeometry args={[4.6, 1.8, 3.0]} />
        <meshStandardMaterial color="#b58f5a" roughness={1} />
      </mesh>
      <mesh geometry={roof} position={[0, 3.0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <meshStandardMaterial color="#a8884a" roughness={1} />
      </mesh>
      <mesh position={[0, 1.95, 1.51]}>
        <boxGeometry args={[0.9, 1.4, 0.05]} />
        <meshStandardMaterial color="#4a3422" />
      </mesh>
    </group>
  );
}

const HOUSES: { x: number; z: number; kind: "c" | "n"; rot: number }[] = [
  // left side meadows: cells 0, 4, 9
  { x: -37, z: -21, kind: "c", rot: Math.PI },
  { x: 83, z: -19, kind: "n", rot: Math.PI },
  { x: 108, z: -27, kind: "c", rot: Math.PI },
  { x: 233, z: -22, kind: "n", rot: Math.PI },
  // right side meadows: cells 1, 6, 9
  { x: -7, z: 21, kind: "n", rot: 0 },
  { x: 143, z: 20, kind: "c", rot: 0 },
  { x: 168, z: 28, kind: "n", rot: 0 },
  { x: 233, z: 19, kind: "c", rot: 0 },
];

export function Houses({ hideNearRight }: { hideNearRight: boolean }) {
  return (
    <group>
      {HOUSES.map((h, i) => (
        <group key={i} position={[h.x, 0, h.z]} rotation={[0, h.rot, 0]} visible={!(hideNearRight && h.z > 0)}>
          {h.kind === "c" ? <ConcreteHouse i={i} /> : <NipaHut />}
        </group>
      ))}
    </group>
  );
}

// ---- Utility poles ------------------------------------------------------------------------

const POLE_Z = -7.4;
const POLE_XS = Array.from({ length: 9 }, (_, i) => -45 + i * 36);

export function Poles() {
  const wires = useMemo(() => {
    const pts: number[] = [];
    for (let k = 0; k < POLE_XS.length - 1; k++) {
      for (const dz of [-0.95, 0, 0.95]) {
        const x0 = POLE_XS[k];
        const x1 = POLE_XS[k + 1];
        const N = 10;
        let prev: [number, number] | null = null;
        for (let s = 0; s <= N; s++) {
          const t = s / N;
          const x = x0 + (x1 - x0) * t;
          const y = 7.3 - 1.1 * 4 * t * (1 - t); // sagging catenary
          if (prev) pts.push(prev[0], prev[1], POLE_Z + dz, x, y, POLE_Z + dz);
          prev = [x, y];
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <group>
      {POLE_XS.map((x) => (
        <group key={x} position={[x, 0, POLE_Z]}>
          <mesh position={[0, 4, 0]}>
            <cylinderGeometry args={[0.12, 0.2, 8, 7]} />
            <meshStandardMaterial color="#6d6358" roughness={1} />
          </mesh>
          <mesh position={[0, 7.25, 0]}>
            <boxGeometry args={[0.14, 0.14, 2.4]} />
            <meshStandardMaterial color="#51473b" roughness={1} />
          </mesh>
          {[-0.95, 0, 0.95].map((dz) => (
            <mesh key={dz} position={[0, 7.4, dz]}>
              <cylinderGeometry args={[0.05, 0.07, 0.18, 6]} />
              <meshStandardMaterial color="#cfd8dc" />
            </mesh>
          ))}
        </group>
      ))}
      <lineSegments geometry={wires}>
        <lineBasicMaterial color="#15171a" />
      </lineSegments>
    </group>
  );
}
