"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { groundY, inPaddy, Terrain, Mountains, Paddies, Houses, Poles } from "./Terrain";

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
      // stand on the hills, and keep clear of the rice paddies
      if (inPaddy(o.position.x, o.position.z)) o.scale.set(0, 0, 0);
      o.position.y += groundY(o.position.x, o.position.z);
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

// Hand-painted leaf texture shared by the broad-leaf canopies and the shrubs. Instance colours
// multiply it, so they stay pale (see leafTint) and only shade/tint the painted leaves.
function LeafMaterial() {
  const map = useMemo(() => {
    const t = new THREE.TextureLoader().load("/leaves.png");
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 1.5);
    t.anisotropy = 4;
    return t;
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  return <meshStandardMaterial map={map} color="#ffffff" roughness={0.9} flatShading />;
}

// hue offset from pure green (-0.5..0.5), brightness 0 (shaded) .. 1 (sunlit) -> pale tint
const leafTint = (c: THREE.Color, hue: number, bright: number) =>
  c.setHSL(0.3 + hue * 0.12, 0.3, 0.5 + bright * 0.4);

const flat = (c: string) => <meshStandardMaterial color={c} roughness={0.95} flatShading />;

// Conifers: a straight trunk carrying seven drooping tiers of boughs. Each tier is a cone whose
// rim is notched into a star so it reads as layered branches instead of a smooth party hat.
const TIERS = 7;

function Pines({ count, seed, sign, zMin, zMax }: { count: number; seed: number; sign: -1 | 1; zMin: number; zMax: number }) {
  const tierGeo = useMemo(() => {
    const segs = 10;
    const g = new THREE.ConeGeometry(1, 1.7, segs, 1, false);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (y < 0 && Math.hypot(x, z) > 0.01) {
        const k = Math.round((Math.atan2(z, x) / (Math.PI * 2)) * segs + segs) % segs;
        const f = k % 2 ? 0.7 : 1.05; // alternate long and short bough tips
        pos.setXYZ(i, x * f, y + (k % 2 ? 0.1 : -0.05), z * f);
      }
    }
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(() => () => tierGeo.dispose(), [tierGeo]);
  const trunk = useMemo<Place>(
    () => (i, o, c) => {
      const t = treeSpot(i, seed, sign, zMin, zMax);
      o.position.set(t.x, 1.8 * t.s, t.z);
      o.scale.set(t.s, t.s * 1.5, t.s);
      c.set("#4a3524");
    },
    [seed, sign, zMin, zMax],
  );
  const tier = useMemo<Place>(
    () => (i, o, c) => {
      const tree = Math.floor(i / TIERS);
      const j = i % TIERS;
      const t = treeSpot(tree, seed, sign, zMin, zMax);
      const r = (1.8 - j * 0.23) * t.s * (0.9 + rnd(i, 50) * 0.2);
      o.position.set(t.x, (1.3 + j * 0.72 + 0.85) * t.s, t.z);
      o.rotation.set((rnd(i, 51) - 0.5) * 0.08, rnd(i, 52) * 6.28, (rnd(i, 53) - 0.5) * 0.08);
      o.scale.set(r, t.s * 1.05, r);
      // darker in the skirts, lighter toward the tip, alternating a little tier to tier
      c.setHSL(0.31 + t.t * 0.06, 0.55, 0.1 + j * 0.014 + (j % 2) * 0.018 + rnd(i, 54) * 0.02);
    },
    [seed, sign, zMin, zMax],
  );
  return (
    <>
      <Instances count={count} place={trunk}>
        <cylinderGeometry args={[0.12, 0.22, 2.4, 6]} />
        {flat("#ffffff")}
      </Instances>
      <Instances count={count * TIERS} place={tier}>
        <primitive object={tierGeo} attach="geometry" />
        {flat("#ffffff")}
      </Instances>
    </>
  );
}

// Broad-leaf shade trees: a thick flared trunk that forks into three limbs, carrying a layered
// canopy of eleven foliage clumps (lighter on top, darker underneath), in four leaf colours.
const CLUMPS = 11;
const LIMB_DIRS = [0, 2.1, 4.2];

function RoundTrees({ count, seed, sign, zMin, zMax }: { count: number; seed: number; sign: -1 | 1; zMin: number; zMax: number }) {
  const trunk = useMemo<Place>(
    () => (i, o, c) => {
      const t = treeSpot(i, seed, sign, zMin, zMax);
      const k = 0.85 + t.s * 0.45;
      o.position.set(t.x, 1.7 * k, t.z);
      o.scale.set(k, k, k);
      c.set("#5a4130");
    },
    [seed, sign, zMin, zMax],
  );
  const limb = useMemo<Place>(
    () => (i, o, c) => {
      const tree = Math.floor(i / 3);
      const j = i % 3;
      const t = treeSpot(tree, seed, sign, zMin, zMax);
      const k = 0.85 + t.s * 0.45;
      const a = t.rot + LIMB_DIRS[j];
      const tilt = 0.5 + rnd(tree * 3 + j, 21) * 0.25;
      const d = new THREE.Vector3(Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a));
      const len = 2.6 * k;
      o.position.set(t.x + d.x * len * 0.5, 3.0 * k + d.y * len * 0.5, t.z + d.z * len * 0.5);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      o.scale.set(k, len, k);
      c.set("#5f4632");
    },
    [seed, sign, zMin, zMax],
  );
  const clump = useMemo<Place>(
    () => (i, o, c) => {
      const tree = Math.floor(i / CLUMPS);
      const n = i % CLUMPS;
      const t = treeSpot(tree, seed, sign, zMin, zMax);
      const k = 0.85 + t.s * 0.45;
      const j = (q: number) => (rnd(tree * CLUMPS + n, 30 + q) - 0.5) * 0.7;
      let r: number, h: number, sc: number, ang: number;
      if (n < 6) {
        // wide lower skirt of clumps
        ang = (n / 6) * Math.PI * 2 + t.rot;
        r = 2.1 + j(1);
        h = 4.5 + j(2) * 0.8;
        sc = 1.45 + j(3) * 0.4;
      } else if (n < 10) {
        ang = ((n - 6) / 4) * Math.PI * 2 + t.rot + 0.7;
        r = 1.0 + j(1) * 0.6;
        h = 5.7 + j(2) * 0.6;
        sc = 1.4 + j(3) * 0.3;
      } else {
        ang = 0;
        r = 0;
        h = 6.5;
        sc = 1.2;
      }
      o.position.set(t.x + Math.cos(ang) * r * k, h * k, t.z + Math.sin(ang) * r * k);
      o.rotation.set(rnd(i, 40) * 0.4, rnd(i, 41) * 6.28, rnd(i, 42) * 0.4);
      o.scale.set(sc * k, sc * k * 0.78, sc * k);
      const up = n >= 6;
      // lower skirt is shaded, upper clumps catch the light; each species leans a different hue
      const hue = t.t < 0.25 ? -0.3 : t.t < 0.5 ? 0.3 : t.t < 0.75 ? 0 : -0.5;
      leafTint(c, hue + (rnd(i, 44) - 0.5) * 0.2, (up ? 0.75 : 0.25) + (rnd(i, 43) - 0.5) * 0.4 + (n === 10 ? 0.15 : 0));
    },
    [seed, sign, zMin, zMax],
  );
  return (
    <>
      <Instances count={count} place={trunk}>
        <cylinderGeometry args={[0.2, 0.45, 3.4, 8]} />
        {flat("#ffffff")}
      </Instances>
      <Instances count={count * 3} place={limb}>
        <cylinderGeometry args={[0.07, 0.14, 1, 6]} />
        {flat("#ffffff")}
      </Instances>
      <Instances count={count * CLUMPS} place={clump}>
        <icosahedronGeometry args={[1, 1]} />
        <LeafMaterial />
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
      c.setHSL(0.2 + rnd(i, 6) * 0.1, 0.5, 0.13 + rnd(i, 7) * 0.14);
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

// Low shrubs along the verge, round the houses and across the meadows.
function Bushes() {
  const COUNT = 260;
  const bush = useMemo<Place>(
    () => (i, o, c) => {
      const side = rnd(i, 1) < 0.5 ? -1 : 1;
      const near = rnd(i, 2) < 0.55;
      const z = side * (near ? 5.8 + rnd(i, 3) * 4 : 11 + rnd(i, 3) * 50);
      const sc = 0.5 + rnd(i, 4) * 0.9;
      o.position.set(X_MIN + rnd(i, 5) * (X_MAX - X_MIN), 0.35 * sc, z);
      o.rotation.y = rnd(i, 6) * 6;
      o.scale.set(sc * 1.3, sc * 0.85, sc * 1.1);
      leafTint(c, rnd(i, 7) - 0.5, 0.2 + rnd(i, 8) * 0.4);
    },
    [],
  );
  return (
    <Instances count={COUNT} place={bush}>
      <icosahedronGeometry args={[0.7, 1]} />
      <LeafMaterial />
    </Instances>
  );
}

// Wildflowers: tiny white, yellow, pink and violet dots scattered on the grass.
const FLOWER_COLORS = ["#f4f1e4", "#f2d34a", "#e98fb0", "#a58be0", "#f08a4b"];
function Flowers() {
  const COUNT = 1100;
  const flower = useMemo<Place>(
    () => (i, o, c) => {
      const side = rnd(i, 1) < 0.5 ? -1 : 1;
      const sc = 0.05 + rnd(i, 3) * 0.06;
      o.position.set(X_MIN + rnd(i, 4) * (X_MAX - X_MIN), 0.2, side * (5.4 + Math.pow(rnd(i, 2), 1.3) * 45));
      o.scale.set(sc, sc, sc);
      c.set(FLOWER_COLORS[Math.floor(rnd(i, 5) * FLOWER_COLORS.length)]);
    },
    [],
  );
  return (
    <Instances count={COUNT} place={flower}>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color="#ffffff" roughness={0.8} />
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
export default function Scenery({ hideNearRight, wet }: { hideNearRight: boolean; wet: boolean }) {
  return (
    <group>
      <Terrain />
      <Mountains wet={wet} />
      <Paddies />
      <Houses hideNearRight={hideNearRight} />
      <Poles />
      <Shoulders />
      <Grass />
      <Bushes />
      <Flowers />
      <Rocks />
      {/* near left (-z) and far both sides: always visible */}
      <Pines count={14} seed={1} sign={-1} zMin={9.5} zMax={13} />
      <RoundTrees count={12} seed={2} sign={-1} zMin={9.5} zMax={13.5} />
      <RoundTrees count={10} seed={3} sign={-1} zMin={14} zMax={20} />
      <Pines count={70} seed={4} sign={1} zMin={46} zMax={120} />
      <Pines count={70} seed={5} sign={-1} zMin={46} zMax={120} />
      <RoundTrees count={40} seed={6} sign={1} zMin={44} zMax={110} />
      <RoundTrees count={40} seed={10} sign={-1} zMin={44} zMax={110} />
      <Pines count={110} seed={11} sign={1} zMin={120} zMax={200} />
      <Pines count={110} seed={12} sign={-1} zMin={120} zMax={200} />
      {/* near right (+z): hidden in the side view */}
      <group visible={!hideNearRight}>
        <Pines count={12} seed={7} sign={1} zMin={9.5} zMax={13} />
        <RoundTrees count={10} seed={8} sign={1} zMin={9.5} zMax={13.5} />
        <RoundTrees count={8} seed={9} sign={1} zMin={14} zMax={20} />
      </group>
    </group>
  );
}
