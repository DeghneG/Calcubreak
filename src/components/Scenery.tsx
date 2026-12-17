"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { groundY, Terrain, Mountains, Houses, Poles } from "./Terrain";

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
      // stand on the hills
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

// Cartoon foliage blob: a lumpy, scalloped ball whose underside is shaded and whose top is
// sunlit, baked into vertex colours. Instance colours then pick the leaf hue.
function blobGeometry(lump: number, seed: number) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const bump =
      Math.sin(v.x * 4.3 + seed) * Math.sin(v.y * 5.1 + seed * 2) * Math.sin(v.z * 4.7 + seed * 3) +
      0.45 * Math.sin(v.x * 9 + v.z * 8 + seed * 5);
    const r = 1 + lump * bump;
    pos.setXYZ(i, v.x * r, v.y * r * 0.9, v.z * r);
    const t = THREE.MathUtils.clamp(v.y * 0.5 + 0.5, 0, 1);
    const l = 0.4 + 0.6 * Math.pow(t, 0.85);
    col[i * 3] = l;
    col[i * 3 + 1] = l;
    col[i * 3 + 2] = l;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const BLOB = blobGeometry(0.2, 1.7);
const BLOB_SMALL = blobGeometry(0.16, 4.2);

// Faceted boulders: a jittered low-poly solid with pale blue-grey tops and dark brown-grey sides.
function rockGeometry(kind: number, seed: number) {
  const base =
    kind === 0
      ? new THREE.DodecahedronGeometry(1, 0)
      : kind === 1
        ? new THREE.IcosahedronGeometry(1, 0)
        : new THREE.OctahedronGeometry(1, 0);
  const g = base.index ? base.toNonIndexed() : base;
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const h = frac(Math.sin((x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453));
    const k = 0.7 + 0.6 * h;
    pos.setXYZ(i, x * k * (1 + 0.15 * kind), y * k * 0.72, z * k);
  }
  g.computeVertexNormals();
  const col = new Float32Array(pos.count * 3);
  const n = g.attributes.normal;
  const top = new THREE.Color("#b9c6cf");
  const side = new THREE.Color("#6a6762");
  const under = new THREE.Color("#3b3733");
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = n.getY(i);
    if (ny > 0.35) c.copy(side).lerp(top, THREE.MathUtils.smoothstep(ny, 0.35, 0.8));
    else c.copy(under).lerp(side, THREE.MathUtils.smoothstep(ny, -0.5, 0.25));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  // box-projected UVs (per flat face, dominant axis) so the rock photo tiles without stretching
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const [u, v] = ay >= ax && ay >= az ? [x, z] : ax >= az ? [z, y] : [x, y];
    uv[i * 2] = u * 0.7;
    uv[i * 2 + 1] = v * 0.7;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}
const ROCKS = [rockGeometry(0, 3.1), rockGeometry(1, 7.7), rockGeometry(2, 11.3)];

// [hue, saturation, sunlit lightness]: lime, emerald, mid green, olive
function species(t: number) {
  return t < 0.25 ? [0.24, 0.8, 0.5] : t < 0.5 ? [0.38, 0.62, 0.3] : t < 0.75 ? [0.33, 0.58, 0.38] : [0.2, 0.62, 0.4];
}

const foliage = () => <meshStandardMaterial vertexColors flatShading roughness={0.9} />;

// A sprig of real leaves on a transparent card: a fan of pointed leaves with midribs and a light/dark
// gradient. Cards are scattered over each canopy clump so the silhouette is leafy, not a smooth blob.
const leafCache: { map?: THREE.CanvasTexture } = {};
function getLeafMap() {
  if (leafCache.map) return leafCache.map;
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const leaf = (len: number, ang: number, shade: number) => {
    const w = len * 0.3;
    g.save();
    g.translate(S / 2, S * 0.93);
    g.rotate(ang);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(w * 1.3, -len * 0.25, w * 1.1, -len * 0.75, 0, -len);
    g.bezierCurveTo(-w * 1.1, -len * 0.75, -w * 1.3, -len * 0.25, 0, 0);
    g.closePath();
    const grad = g.createLinearGradient(-w, 0, w, 0);
    grad.addColorStop(0, `hsl(110 30% ${52 * shade}%)`);
    grad.addColorStop(0.5, `hsl(105 34% ${84 * shade}%)`);
    grad.addColorStop(1, `hsl(110 30% ${60 * shade}%)`);
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = `hsl(110 30% ${34 * shade}%)`;
    g.lineWidth = 2.5;
    g.stroke();
    g.strokeStyle = `hsl(100 40% ${96 * shade}%)`;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -6);
    g.lineTo(0, -len * 0.92);
    g.stroke();
    g.strokeStyle = `hsl(110 30% ${44 * shade}%)`;
    g.lineWidth = 1.5;
    for (let i = 1; i <= 4; i++) {
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(0, -len * 0.18 * i);
        g.lineTo(sd * w * (1 - i * 0.14), -len * 0.18 * i - len * 0.14);
        g.stroke();
      }
    }
    g.restore();
  };
  // back row dark, front row light, so each sprig has depth
  const fan = [
    [150, -1.05, 0.72],
    [150, 1.05, 0.72],
    [170, -0.6, 0.85],
    [170, 0.6, 0.85],
    [185, -0.25, 1],
    [185, 0.25, 1],
    [195, 0, 1.08],
  ];
  for (const [len, ang, shade] of fan) leaf(len, ang, shade);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  leafCache.map = t;
  return t;
}

// Bushes use a photographed clipped-shrub texture (public/bush.jpg), mirrored so tiles do not show seams.
const bushCache: { map?: THREE.Texture } = {};
function getBushMap() {
  if (!bushCache.map) {
    const t = new THREE.TextureLoader().load("/bush.jpg");
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    t.repeat.set(1.6, 1.2);
    t.anisotropy = 4;
    bushCache.map = t;
  }
  return bushCache.map;
}
const bushy = () => <meshStandardMaterial vertexColors flatShading roughness={0.9} map={getBushMap()} color={[1.8, 1.8, 1.8]} />;

const flat = (c: string) => <meshStandardMaterial color={c} roughness={0.95} flatShading />;

// Conifers: a straight trunk carrying seven drooping tiers of boughs. Each tier is a cone whose
// rim is notched into a star so it reads as layered branches instead of a smooth party hat.
const TIERS = 6;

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
const CLUMPS = 16;
const CARDS = 12;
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
  const info = useMemo(
    () => (i: number) => {
      const tree = Math.floor(i / CLUMPS);
      const n = i % CLUMPS;
      const t = treeSpot(tree, seed, sign, zMin, zMax);
      const k = 0.85 + t.s * 0.45;
      const j = (q: number) => (rnd(tree * CLUMPS + n, 30 + q) - 0.5) * 0.7;
      let r: number, h: number, sc: number, ang: number, shade: number;
      if (n < 7) {
        // wide shaded skirt
        ang = (n / 7) * Math.PI * 2 + t.rot;
        r = 2.2 + j(1);
        h = 4.4 + j(2) * 0.8;
        sc = 1.5 + j(3) * 0.4;
        shade = 0.7;
      } else if (n < 12) {
        ang = ((n - 7) / 5) * Math.PI * 2 + t.rot + 0.7;
        r = 1.2 + j(1) * 0.6;
        h = 5.5 + j(2) * 0.5;
        sc = 1.45 + j(3) * 0.3;
        shade = 0.95;
      } else {
        // small bright highlight puffs on top
        ang = ((n - 12) / 4) * Math.PI * 2 + t.rot * 2;
        r = 0.55 + j(1) * 0.5;
        h = 6.6 + j(2) * 0.4;
        sc = 0.95 + j(3) * 0.25;
        shade = 1.25;
      }
      const sp = species(t.t);
      const hue = sp[0] + (rnd(i, 44) - 0.5) * 0.03 - (shade > 1 ? 0.025 : 0);
      const light = Math.min(0.62, sp[2] * shade * (0.92 + rnd(i, 43) * 0.2));
      return { x: t.x + Math.cos(ang) * r * k, y: h * k, z: t.z + Math.sin(ang) * r * k, sc: sc * k, hue, sat: sp[1], light };
    },
    [seed, sign, zMin, zMax],
  );
  const clump = useMemo<Place>(
    () => (i, o, c) => {
      const d = info(i);
      o.position.set(d.x, d.y, d.z);
      o.rotation.set(rnd(i, 40) * 0.4, rnd(i, 41) * 6.28, rnd(i, 42) * 0.4);
      o.scale.set(d.sc, d.sc * 0.8, d.sc);
      c.setHSL(d.hue, d.sat, d.light * 0.8);
    },
    [info],
  );
  const card = useMemo<Place>(
    () => (i, o, c) => {
      const d = info(Math.floor(i / CARDS));
      // random direction over the clump, favouring the top and sides
      const u = rnd(i, 50) * Math.PI * 2;
      const y = -0.15 + rnd(i, 51) * 1.15;
      const rr = Math.sqrt(Math.max(0, 1 - y * y));
      const dir = new THREE.Vector3(Math.cos(u) * rr, y, Math.sin(u) * rr);
      o.position.set(d.x + dir.x * d.sc * 1.0, d.y + dir.y * d.sc * 0.85, d.z + dir.z * d.sc * 1.0);
      // card faces outward; its "up" leans away from the canopy centre, then spins about its normal
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      o.rotateZ(rnd(i, 52) * Math.PI * 2);
      const w = d.sc * (0.95 + rnd(i, 53) * 0.45);
      o.scale.set(w, w, w);
      const lift = 0.9 + rnd(i, 54) * 0.35 + (y > 0.4 ? 0.12 : 0);
      c.setHSL(d.hue + (rnd(i, 55) - 0.5) * 0.04, d.sat, Math.min(0.62, d.light * lift));
    },
    [info],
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
const CLUMPS = 16;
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
      let r: number, h: number, sc: number, ang: number, shade: number;
      if (n < 7) {
        // wide shaded skirt
        ang = (n / 7) * Math.PI * 2 + t.rot;
        r = 2.2 + j(1);
        h = 4.4 + j(2) * 0.8;
        sc = 1.5 + j(3) * 0.4;
        shade = 0.7;
      } else if (n < 12) {
        ang = ((n - 7) / 5) * Math.PI * 2 + t.rot + 0.7;
        r = 1.2 + j(1) * 0.6;
        h = 5.5 + j(2) * 0.5;
        sc = 1.45 + j(3) * 0.3;
        shade = 0.95;
      } else {
        // small bright highlight puffs on top
        ang = ((n - 12) / 4) * Math.PI * 2 + t.rot * 2;
        r = 0.55 + j(1) * 0.5;
        h = 6.6 + j(2) * 0.4;
        sc = 0.95 + j(3) * 0.25;
        shade = 1.25;
      }
      o.position.set(t.x + Math.cos(ang) * r * k, h * k, t.z + Math.sin(ang) * r * k);
      o.rotation.set(rnd(i, 40) * 0.4, rnd(i, 41) * 6.28, rnd(i, 42) * 0.4);
      o.scale.set(sc * k, sc * k * 0.8, sc * k);
      const sp = species(t.t);
      const hue = sp[0] + (rnd(i, 44) - 0.5) * 0.03 - (shade > 1 ? 0.025 : 0);
      c.setHSL(hue, sp[1], Math.min(0.62, sp[2] * shade * (0.92 + rnd(i, 43) * 0.2)));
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
        <primitive object={BLOB} attach="geometry" />
        {foliage()}
      </Instances>
      <Instances count={count * CLUMPS * CARDS} place={card}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial
          map={getLeafMap()}
          color={[1.7, 1.7, 1.7]}
          alphaTest={0.5}
          side={THREE.DoubleSide}
          roughness={0.85}
        />
      </Instances>
    </>
  );
}

// Stylised grass: fans of tapered blades, dark at the root fading to a light tip, with every other
// blade a shade lighter (like flat-colour illustrations). Four shapes are instanced separately.
type BladeOpts = { blades: number; h: number; w: number; spread: number; lean: number; seed: number };
function bladeTuft({ blades, h, w, spread, lean, seed }: BladeOpts) {
  const pos: number[] = [];
  const col: number[] = [];
  const root = new THREE.Color("#1d5a2b");
  const mid = new THREE.Color("#3f9a45");
  const tip = new THREE.Color("#8fd16a");
  const tmp = new THREE.Color();
  const push = (x: number, y: number, z: number, c: THREE.Color) => {
    pos.push(x, y, z);
    col.push(c.r, c.g, c.b);
  };
  for (let b = 0; b < blades; b++) {
    const k = seed * 97 + b;
    const ang = (b / blades) * Math.PI * 2 + rnd(k, 1) * 0.8;
    const fan = (rnd(k, 2) - 0.5) * 2; // -1..1 across the tuft, so outer blades lean more
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const px = -dz;
    const pz = dx;
    const bx = dx * spread * 0.25 * rnd(k, 3);
    const bz = dz * spread * 0.25 * rnd(k, 3);
    const hh = h * (0.55 + rnd(k, 4) * 0.6) * (1 - Math.abs(fan) * 0.15);
    const ww = w * (0.8 + rnd(k, 5) * 0.5);
    const leanM = lean * spread * (0.4 + Math.abs(fan) * 0.6);
    const light = b % 2 === 0 ? 1 : 0.78;
    const at = (t: number, hw: number, c: THREE.Color) => {
      const o = leanM * t * t;
      const y = hh * t;
      return [
        [bx + dx * o - px * hw, y, bz + dz * o - pz * hw, c],
        [bx + dx * o + px * hw, y, bz + dz * o + pz * hw, c],
      ] as const;
    };
    const cb = tmp.clone().copy(root).multiplyScalar(light);
    const cm = new THREE.Color().copy(mid).multiplyScalar(light);
    const ct = new THREE.Color().copy(tip).multiplyScalar(light);
    const [b0, b1] = at(0, ww / 2, cb);
    const [m0, m1] = at(0.5, ww * 0.42, cm);
    const tipO = leanM;
    const tipP: [number, number, number] = [bx + dx * tipO, hh, bz + dz * tipO];
    for (const v of [b0, b1, m1, b0, m1, m0]) push(v[0], v[1], v[2], v[3]);
    for (const v of [m0, m1]) push(v[0], v[1], v[2], v[3]);
    push(tipP[0], tipP[1], tipP[2], ct);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// A reed: thin curved stems, each ending in a little star-shaped seed head.
function reedGeometry() {
  const pos: number[] = [];
  const col: number[] = [];
  const stem = new THREE.Color("#4f7a3a");
  const head = new THREE.Color("#7a6a3c");
  const push = (x: number, y: number, z: number, c: THREE.Color) => {
    pos.push(x, y, z);
    col.push(c.r, c.g, c.b);
  };
  for (let b = 0; b < 4; b++) {
    const a = b * 1.6 + 0.4;
    const hh = 0.9 + rnd(b, 21) * 0.5;
    const lx = Math.cos(a) * 0.22;
    const lz = Math.sin(a) * 0.22;
    const w = 0.012;
    push(-w, 0, 0, stem); push(w, 0, 0, stem); push(lx + w, hh, lz, stem);
    push(-w, 0, 0, stem); push(lx + w, hh, lz, stem); push(lx - w, hh, lz, stem);
    for (let k = 0; k < 3; k++) {
      const ha = k * 2.1;
      push(lx, hh, lz, head);
      push(lx + Math.cos(ha) * 0.09, hh + 0.11, lz + Math.sin(ha) * 0.09, head);
      push(lx + Math.cos(ha + 0.35) * 0.02, hh + 0.01, lz + Math.sin(ha + 0.35) * 0.02, head);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

const GRASS_SHAPES = [
  bladeTuft({ blades: 8, h: 0.62, w: 0.1, spread: 0.5, lean: 1.0, seed: 1 }), // tall fan
  bladeTuft({ blades: 6, h: 0.5, w: 0.07, spread: 0.22, lean: 0.8, seed: 2 }), // narrow upright
  bladeTuft({ blades: 10, h: 0.42, w: 0.06, spread: 0.7, lean: 1.2, seed: 3 }), // low spiky clump
];
const REED = reedGeometry();

function Grass() {
  const COUNT = 850;
  const mk = (v: number) =>
    ((i, o, c) => {
      const k = i * 4 + v;
      const side = rnd(k, 1) < 0.5 ? -1 : 1;
      const z = side * (5.1 + Math.pow(rnd(k, 2), 1.6) * 34);
      const sc = 0.7 + rnd(k, 3) * 1.1;
      o.position.set(X_MIN + rnd(k, 4) * (X_MAX - X_MIN), 0, z);
      o.rotation.y = rnd(k, 5) * Math.PI * 2;
      o.scale.set(sc, sc * (0.8 + rnd(k, 8) * 0.5), sc);
      c.setHSL(0.22 + rnd(k, 6) * 0.08, 0.35, 0.8 + rnd(k, 7) * 0.2);
    }) as Place;
  const places = useMemo(() => [mk(0), mk(1), mk(2)], []);
  const reeds = useMemo<Place>(
    () => (i, o, c) => {
      const side = rnd(i, 31) < 0.5 ? -1 : 1;
      o.position.set(X_MIN + rnd(i, 34) * (X_MAX - X_MIN), 0, side * (5.6 + rnd(i, 32) * 12));
      o.rotation.y = rnd(i, 35) * Math.PI * 2;
      const sc = 0.8 + rnd(i, 33) * 0.7;
      o.scale.set(sc, sc, sc);
      c.setHSL(0.2 + rnd(i, 36) * 0.08, 0.3, 0.85 + rnd(i, 37) * 0.15);
    },
    [],
  );
  const mat = <meshStandardMaterial vertexColors roughness={0.95} side={THREE.DoubleSide} flatShading />;
  return (
    <>
      {GRASS_SHAPES.map((g, v) => (
        <Instances key={v} count={COUNT} place={places[v]}>
          <primitive object={g} attach="geometry" />
          {mat}
        </Instances>
      ))}
      <Instances count={220} place={reeds}>
        <primitive object={REED} attach="geometry" />
        {mat}
      </Instances>
    </>
  );
}

const ROCK_GAIN = new THREE.Color(2.4, 2.4, 2.4);
function Rocks() {
  const COUNT = 190;
  const rockMap = useMemo(() => {
    const t = new THREE.TextureLoader().load("/rock.jpg");
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }, []);
  useEffect(() => () => rockMap.dispose(), [rockMap]);
  const mk = (v: number) =>
    ((i, o, c) => {
      const k = i * 3 + v;
      const side = rnd(k, 1) < 0.5 ? -1 : 1;
      const big = rnd(k, 8) > 0.86;
      const dist = big ? 14 + rnd(k, 2) * 60 : 5.4 + Math.pow(rnd(k, 2), 1.3) * 45;
      const s = big ? 1.1 + rnd(k, 3) * 1.5 : 0.18 + rnd(k, 3) * 0.55;
      o.position.set(X_MIN + rnd(k, 4) * (X_MAX - X_MIN), s * 0.3, side * dist);
      o.rotation.set(rnd(k, 5) * 0.4, rnd(k, 6) * Math.PI * 2, rnd(k, 7) * 0.4);
      o.scale.set(s * (0.9 + rnd(k, 9) * 0.6), s * (0.8 + rnd(k, 14) * 0.5), s * (0.9 + rnd(k, 10) * 0.6));
      c.setHSL(0.07 + rnd(k, 11) * 0.08, 0.1 * rnd(k, 12), 0.82 + rnd(k, 13) * 0.18);
    }) as Place;
  const places = useMemo(() => [mk(0), mk(1), mk(2)], []);
  return (
    <>
      {ROCKS.map((g, v) => (
        <Instances key={v} count={COUNT} place={places[v]}>
          <primitive object={g} attach="geometry" />
          <meshStandardMaterial vertexColors flatShading map={rockMap} color={ROCK_GAIN} roughness={0.95} />
        </Instances>
      ))}
    </>
  );
}

// Low shrubs along the verge, round the houses and across the meadows.
function Bushes() {
  const COUNT = 320;
  // each bush: one wide dark base mound plus four lighter puffs piled on top
  const PUFF = [
    [-0.42, 0.34, 0.1, 0.62],
    [0.4, 0.3, -0.1, 0.66],
    [0.02, 0.52, 0.02, 0.6],
    [-0.05, 0.3, 0.3, 0.5],
  ];
  const info = (b: number) => {
    const side = rnd(b, 1) < 0.5 ? -1 : 1;
    const near = rnd(b, 2) < 0.55;
    return {
      x: X_MIN + rnd(b, 5) * (X_MAX - X_MIN),
      z: side * (near ? 5.8 + rnd(b, 3) * 4 : 11 + rnd(b, 3) * 55),
      sc: 0.55 + rnd(b, 4) * 0.9,
      rot: rnd(b, 6) * 6,
      sp: species(rnd(b, 7)),
    };
  };
  const base = useMemo<Place>(
    () => (i, o, c) => {
      const b = info(i);
      o.position.set(b.x, 0.12 * b.sc, b.z);
      o.rotation.y = b.rot;
      o.scale.set(b.sc * 1.25, b.sc * 0.62, b.sc * 1.0);
      c.setHSL(b.sp[0], b.sp[1] * 0.9, b.sp[2] * 0.62);
    },
    [],
  );
  const puff = useMemo<Place>(
    () => (i, o, c) => {
      const b = info(Math.floor(i / 4));
      const [dx, dy, dz, r] = PUFF[i % 4];
      const ca = Math.cos(b.rot);
      const sa = Math.sin(b.rot);
      o.position.set(b.x + (dx * ca - dz * sa) * b.sc * 1.25, dy * b.sc, b.z + (dx * sa + dz * ca) * b.sc);
      o.rotation.y = b.rot + i;
      o.scale.set(r * b.sc, r * b.sc * 0.82, r * b.sc);
      c.setHSL(b.sp[0] - 0.01, b.sp[1], Math.min(0.62, b.sp[2] * (1.0 + (i % 3) * 0.08)));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return (
    <>
      <Instances count={COUNT} place={base}>
        <primitive object={BLOB} attach="geometry" />
        {bushy()}
      </Instances>
      <Instances count={COUNT * 4} place={puff}>
        <primitive object={BLOB_SMALL} attach="geometry" />
        {bushy()}
      </Instances>
    </>
  );
}

// Wildflowers: tiny white, yellow, pink and violet dots scattered on the grass.
const FLOWER_COLORS = ["#f4f1e4", "#f2d34a", "#e98fb0", "#a58be0", "#f08a4b"];
function Flowers() {
  const COUNT = 700;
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

// ---- Dirt -----------------------------------------------------------------------------------
// A real soil photo (public/dirt.jpg, seamless) on the road verge and on bare patches in the
// meadow. Both fade out through an alpha map so they blend into the grass instead of ending in
// a hard edge.

function useDirtTexture(repeatX: number, repeatY: number) {
  const map = useMemo(() => {
    const t = new THREE.TextureLoader().load("/dirt.jpg");
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = 8;
    return t;
  }, [repeatX, repeatY]);
  useEffect(() => () => map.dispose(), [map]);
  return map;
}

function alphaTexture(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  draw(g, w, h);
  return new THREE.CanvasTexture(c);
}

const STRIP_X = 340; // strip length along the road
const STRIP_W = 4.3; // from the road edge outwards
const STRIP_Z0 = 4.05;

function DirtVerge() {
  const map = useDirtTexture(STRIP_X / 2.6, STRIP_W / 2.6);
  // opaque beside the asphalt, fading to nothing at the grass; v = 0 is the inner edge
  const alpha = useMemo(
    () =>
      alphaTexture(
        (g, w, h) => {
          const gr = g.createLinearGradient(0, h, 0, 0);
          gr.addColorStop(0, "#fff");
          gr.addColorStop(0.55, "#fff");
          gr.addColorStop(1, "#000");
          g.fillStyle = gr;
          g.fillRect(0, 0, w, h);
        },
        4,
        64,
      ),
    [],
  );
  useEffect(() => () => alpha.dispose(), [alpha]);
  return (
    <>
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          position={[100, 0.01, s * (STRIP_Z0 + STRIP_W / 2)]}
          rotation={[-Math.PI / 2, 0, s > 0 ? Math.PI : 0]}
          renderOrder={1}
        >
          <planeGeometry args={[STRIP_X, STRIP_W]} />
          <meshStandardMaterial map={map} alphaMap={alpha} transparent depthWrite={false} roughness={1} />
        </mesh>
      ))}
    </>
  );
}

// Bare earth showing through the meadow: soft-edged patches scattered beside the road.
function DirtPatches() {
  const COUNT = 90;
  const map = useDirtTexture(1, 1);
  const alpha = useMemo(
    () =>
      alphaTexture((g, w, h) => {
        const gr = g.createRadialGradient(w / 2, h / 2, w * 0.1, w / 2, h / 2, w / 2);
        gr.addColorStop(0, "#fff");
        gr.addColorStop(0.55, "#fff");
        gr.addColorStop(1, "#000");
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
        // ragged edge: knock out specks near the rim
        g.fillStyle = "#000";
        for (let i = 0; i < 220; i++) {
          const a = rnd(i, 91) * Math.PI * 2;
          const r = w * (0.26 + rnd(i, 92) * 0.22);
          g.beginPath();
          g.arc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 2 + rnd(i, 93) * 9, 0, Math.PI * 2);
          g.fill();
        }
      }, 256, 256),
    [],
  );
  useEffect(() => () => alpha.dispose(), [alpha]);
  const patch = useMemo<Place>(
    () => (i, o, c) => {
      const side = rnd(i, 1) < 0.5 ? -1 : 1;
      const sc = 1.6 + Math.pow(rnd(i, 2), 1.5) * 5;
      o.position.set(X_MIN + rnd(i, 3) * (X_MAX - X_MIN), 0.012 + rnd(i, 7) * 0.004, side * (7.5 + Math.pow(rnd(i, 4), 1.2) * 32));
      o.rotation.set(-Math.PI / 2, 0, rnd(i, 5) * 6.28);
      o.scale.set(sc * (1 + rnd(i, 6) * 0.6), sc * (0.6 + rnd(i, 8) * 0.4), 1);
      c.setHSL(0.07 + rnd(i, 9) * 0.03, 0.2, 0.7 + rnd(i, 10) * 0.3);
    },
    [],
  );
  return (
    <Instances count={COUNT} place={patch}>
      <planeGeometry args={[1, 1]} />
      <meshStandardMaterial map={map} alphaMap={alpha} transparent depthWrite={false} roughness={1} />
    </Instances>
  );
}

// `hideNearRight`: the side camera sits on the +z side, so trees there would block the view.
function Scenery({ hideNearRight, wet }: { hideNearRight: boolean; wet: boolean }) {
  return (
    <group>
      <Terrain />
      <Mountains wet={wet} />
      <Houses hideNearRight={hideNearRight} />
      <Poles />
      <DirtVerge />
      <DirtPatches />
      <Grass />
      <Bushes />
      <Flowers />
      <Rocks />
      {/* near left (-z) and far both sides: always visible */}
      <Pines count={14} seed={1} sign={-1} zMin={9.5} zMax={13} />
      <RoundTrees count={12} seed={2} sign={-1} zMin={9.5} zMax={13.5} />
      <RoundTrees count={10} seed={3} sign={-1} zMin={14} zMax={20} />
      <Pines count={50} seed={4} sign={1} zMin={46} zMax={120} />
      <Pines count={50} seed={5} sign={-1} zMin={46} zMax={120} />
      <RoundTrees count={40} seed={6} sign={1} zMin={44} zMax={110} />
      <RoundTrees count={40} seed={10} sign={-1} zMin={44} zMax={110} />
      {/* the old paddy belt is now woodland */}
      <RoundTrees count={34} seed={13} sign={-1} zMin={20} zMax={42} />
      <Pines count={22} seed={14} sign={-1} zMin={20} zMax={42} />
      <Pines count={60} seed={11} sign={1} zMin={120} zMax={200} />
      <Pines count={60} seed={12} sign={-1} zMin={120} zMax={200} />
      {/* near right (+z): hidden in the side view */}
      <group visible={!hideNearRight}>
        <Pines count={12} seed={7} sign={1} zMin={9.5} zMax={13} />
        <RoundTrees count={10} seed={8} sign={1} zMin={9.5} zMax={13.5} />
        <RoundTrees count={8} seed={9} sign={1} zMin={14} zMax={20} />
        <RoundTrees count={34} seed={15} sign={1} zMin={20} zMax={42} />
        <Pines count={22} seed={16} sign={1} zMin={20} zMax={42} />
      </group>
    </group>
  );
}

// Static scenery: only redraw the React tree when the weather or camera side changes.
export default memo(Scenery);
