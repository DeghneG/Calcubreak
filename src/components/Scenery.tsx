"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

// Roadside scenery, all drawn with instanced meshes so thousands of pieces cost a handful of
// draw calls. Placement is deterministic (hash of the index), so every layer of a tree agrees
// on where that tree is and the scene looks the same on every load.

const frac = (v: number) => v - Math.floor(v);
const rnd = (i: number, k: number) => frac(Math.sin(i * 127.1 + k * 311.7 + 17.3) * 43758.5453);

const X_MIN = -45;
const X_MAX = 250;

type Place = (i: number, o: THREE.Object3D, c: THREE.Color) => void;

function Instances({
  count,
  place,
  children,
}: {
  count: number;
  place: Place;
  children: React.ReactNode;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      o.position.set(0, 0, 0);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      place(i, o, c);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [count, place]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
      {children}
    </instancedMesh>
  );
}

// Where tree i stands. `sign` picks the side of the road; zMin..zMax is the distance band.
function treeSpot(i: number, seed: number, sign: -1 | 1, zMin: number, zMax: number) {
  const k = i + seed * 1000;
  return {
    x: X_MIN + rnd(k, 1) * (X_MAX - X_MIN),
    z: sign * (zMin + rnd(k, 2) * (zMax - zMin)),
    s: 0.8 + rnd(k, 3) * 0.9,
    rot: rnd(k, 4) * Math.PI * 2,
    t: rnd(k, 5),
  };
}

const flat = (c: string) => <meshStandardMaterial color={c} roughness={0.95} flatShading />;

function Pines({ count, seed, sign, zMin, zMax }: { count: number; seed: number; sign: -1 | 1; zMin: number; zMax: number }) {
  const trunk = useMemo<Place>(
    () => (i, o, c) => {
      const t = treeSpot(i, seed, sign, zMin, zMax);
      o.position.set(t.x, 0.6 * t.s, t.z);
      o.scale.set(t.s, t.s, t.s);
      c.set("#4a3524");
    },
    [seed, sign, zMin, zMax],
  );
  const cone = (yOff: number, scale: number, lum: number): Place => (i, o, c) => {
    const t = treeSpot(i, seed, sign, zMin, zMax);
    o.position.set(t.x, yOff * t.s, t.z);
    o.rotation.y = t.rot;
    o.scale.set(t.s * scale, t.s * scale, t.s * scale);
    c.setHSL(0.31 + t.t * 0.06, 0.5, lum + t.t * 0.07);
  };
  const lower = useMemo(() => cone(2.4, 1, 0.14), [seed, sign, zMin, zMax]); // eslint-disable-line react-hooks/exhaustive-deps
  const upper = useMemo(() => cone(4.1, 0.72, 0.17), [seed, sign, zMin, zMax]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = useMemo(() => cone(5.5, 0.45, 0.2), [seed, sign, zMin, zMax]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Instances count={count} place={trunk}>
        <cylinderGeometry args={[0.14, 0.2, 1.2, 6]} />
        {flat("#ffffff")}
      </Instances>
      <Instances count={count} place={lower}>
        <coneGeometry args={[1.5, 3.2, 7]} />
        {flat("#ffffff")}
      </Instances>
      <Instances count={count} place={upper}>
        <coneGeometry args={[1.5, 2.8, 7]} />
        {flat("#ffffff")}
      </Instances>
      <Instances count={count} place={top}>
        <coneGeometry args={[1.5, 2.4, 7]} />
        {flat("#ffffff")}
      </Instances>
    </>
  );
}

function RoundTrees({ count, seed, sign, zMin, zMax }: { count: number; seed: number; sign: -1 | 1; zMin: number; zMax: number }) {
  const trunk = useMemo<Place>(
    () => (i, o, c) => {
      const t = treeSpot(i, seed, sign, zMin, zMax);
      o.position.set(t.x, 1.1 * t.s, t.z);
      o.scale.set(t.s, t.s * 1.1, t.s);
      c.set("#5b4331");
    },
    [seed, sign, zMin, zMax],
  );
  const crown = (dx: number, dy: number, dz: number, sc: number): Place => (i, o, c) => {
    const t = treeSpot(i, seed, sign, zMin, zMax);
    o.position.set(t.x + dx * t.s, dy * t.s, t.z + dz * t.s);
    o.rotation.y = t.rot;
    o.scale.set(t.s * sc, t.s * sc * 0.9, t.s * sc);
    c.setHSL(0.24 + t.t * 0.1, 0.45, 0.17 + t.t * 0.1);
  };
  const a = useMemo(() => crown(0, 3.5, 0, 1.5), [seed, sign, zMin, zMax]); // eslint-disable-line react-hooks/exhaustive-deps
  const b = useMemo(() => crown(0.9, 3.0, 0.4, 1.0), [seed, sign, zMin, zMax]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = useMemo(() => crown(-0.8, 3.1, -0.5, 1.1), [seed, sign, zMin, zMax]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Instances count={count} place={trunk}>
        <cylinderGeometry args={[0.18, 0.28, 2.2, 6]} />
        {flat("#ffffff")}
      </Instances>
      {[a, b, d].map((p, k) => (
        <Instances key={k} count={count} place={p}>
          <icosahedronGeometry args={[1, 1]} />
          {flat("#ffffff")}
        </Instances>
      ))}
    </>
  );
}

// Coconut palms: a slim trunk with six drooping fronds each.
function Palms({ count, seed, sign, zMin, zMax }: { count: number; seed: number; sign: -1 | 1; zMin: number; zMax: number }) {
  const trunk = useMemo<Place>(
    () => (i, o, c) => {
      const t = treeSpot(i, seed, sign, zMin, zMax);
      const h = 5.5 + t.t * 2.5;
      o.position.set(t.x, h / 2, t.z);
      o.rotation.z = (t.rot - Math.PI) * 0.03;
      o.scale.set(t.s * 0.8, h / 6, t.s * 0.8);
      c.set("#7a6248");
    },
    [seed, sign, zMin, zMax],
  );
  const fronds = useMemo<Place>(
    () => (i, o, c) => {
      const tree = Math.floor(i / 6);
      const f = i % 6;
      const t = treeSpot(tree, seed, sign, zMin, zMax);
      const h = 5.5 + t.t * 2.5;
      const yaw = (f / 6) * Math.PI * 2 + t.rot;
      o.position.set(t.x + Math.cos(yaw) * 0.9 * t.s, h - 0.15 - 0.2 * t.s, t.z + Math.sin(yaw) * 0.9 * t.s);
      o.rotation.set(0, -yaw, -0.45, "YXZ");
      o.scale.set(t.s, 1, t.s);
      c.setHSL(0.3 + t.t * 0.05, 0.55, 0.2 + (f % 2) * 0.05);
    },
    [seed, sign, zMin, zMax],
  );
  return (
    <>
      <Instances count={count} place={trunk}>
        <cylinderGeometry args={[0.16, 0.24, 6, 6]} />
        {flat("#ffffff")}
      </Instances>
      <Instances count={count * 6} place={fronds}>
        <boxGeometry args={[2.6, 0.05, 0.55]} />
        {flat("#ffffff")}
      </Instances>
    </>
  );
}

function Grass() {
  const COUNT = 5200;
  const tuft = useMemo<Place>(
    () => (i, o, c) => {
      const side = rnd(i, 1) < 0.5 ? -1 : 1;
      const z = side * (5.1 + Math.pow(rnd(i, 2), 1.6) * 34);
      const s = 0.5 + rnd(i, 3) * 0.8;
      o.position.set(X_MIN + rnd(i, 4) * (X_MAX - X_MIN), 0.2 * s, z);
      o.rotation.y = rnd(i, 5) * Math.PI;
      o.scale.set(s, s, s);
      c.setHSL(0.25 + rnd(i, 6) * 0.08, 0.5, 0.14 + rnd(i, 7) * 0.12);
    },
    [],
  );
  return (
    <Instances count={COUNT} place={tuft}>
      <coneGeometry args={[0.07, 0.4, 4]} />
      {flat("#ffffff")}
    </Instances>
  );
}

function Rocks() {
  const COUNT = 260;
  const rock = useMemo<Place>(
    () => (i, o, c) => {
      const side = rnd(i, 1) < 0.5 ? -1 : 1;
      const big = rnd(i, 8) > 0.9;
      const dist = big ? 16 + rnd(i, 2) * 40 : 5.4 + rnd(i, 2) * 30;
      const s = big ? 1.1 + rnd(i, 3) * 1.4 : 0.15 + rnd(i, 3) * 0.5;
      o.position.set(X_MIN + rnd(i, 4) * (X_MAX - X_MIN), s * 0.3, side * dist);
      o.rotation.set(rnd(i, 5) * 0.6, rnd(i, 6) * Math.PI * 2, rnd(i, 7) * 0.6);
      o.scale.set(s * (0.9 + rnd(i, 9) * 0.5), s * 0.65, s * (0.9 + rnd(i, 10) * 0.5));
      c.setHSL(0.08 + rnd(i, 11) * 0.06, 0.06 + rnd(i, 12) * 0.08, 0.26 + rnd(i, 13) * 0.14);
    },
    [],
  );
  return (
    <Instances count={COUNT} place={rock}>
      <icosahedronGeometry args={[1, 0]} />
      {flat("#ffffff")}
    </Instances>
  );
}

// Large soft patches of lighter and darker grass so the ground is not one flat colour.
function Patches() {
  const COUNT = 70;
  const patch = useMemo<Place>(
    () => (i, o, c) => {
      const s = 7 + rnd(i, 1) * 18;
      const side = rnd(i, 2) < 0.5 ? -1 : 1;
      o.position.set(X_MIN + rnd(i, 3) * (X_MAX - X_MIN), -0.015 + rnd(i, 9) * 0.006, side * (6 + rnd(i, 4) * 60));
      o.rotation.set(-Math.PI / 2, 0, 0);
      o.scale.set(s, s * (0.5 + rnd(i, 5) * 0.5), 1);
      c.setHSL(0.27 + rnd(i, 6) * 0.07, 0.4, 0.1 + rnd(i, 7) * 0.08);
    },
    [],
  );
  return (
    <Instances count={COUNT} place={patch}>
      <circleGeometry args={[1, 16]} />
      <meshStandardMaterial color="#ffffff" roughness={1} />
    </Instances>
  );
}

function Shoulders() {
  return (
    <>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[100, 0.004, s * 4.75]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[340, 1.4]} />
          <meshStandardMaterial color="#3a3025" roughness={1} />
        </mesh>
      ))}
    </>
  );
}

// `hideNearRight`: the side camera sits on the +z side, so trees there would block the view.
export default function Scenery({ hideNearRight }: { hideNearRight: boolean }) {
  return (
    <group>
      <Patches />
      <Shoulders />
      <Grass />
      <Rocks />
      {/* near left (-z) and far both sides: always visible */}
      <Pines count={34} seed={1} sign={-1} zMin={11} zMax={45} />
      <RoundTrees count={22} seed={2} sign={-1} zMin={10} zMax={40} />
      <Palms count={16} seed={3} sign={-1} zMin={9} zMax={30} />
      <Pines count={40} seed={4} sign={1} zMin={50} zMax={95} />
      <Pines count={30} seed={5} sign={-1} zMin={50} zMax={95} />
      <RoundTrees count={22} seed={6} sign={1} zMin={48} zMax={90} />
      {/* near right (+z): hidden in the side view */}
      <group visible={!hideNearRight}>
        <Pines count={30} seed={7} sign={1} zMin={12} zMax={46} />
        <RoundTrees count={20} seed={8} sign={1} zMin={11} zMax={40} />
        <Palms count={14} seed={9} sign={1} zMin={10} zMax={30} />
      </group>
    </group>
  );
}
