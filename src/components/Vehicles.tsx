"use client";

import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { VEHICLES, type VehicleId } from "@/lib/physics";

// Origin of each vehicle group is its front bumper; the body extends toward -x, y is up,
// and z is across the vehicle. Bodies are extruded side profiles, so they have a real
// silhouette (sloped hood and windshield, roofline, trunk) instead of stacked boxes.

// Live state shared with every part of one vehicle: distance travelled (drives wheel
// spin) and whether the brake pedal is down (drives the brake lights).
export type VehicleRig = {
  distRef: { current: number };
  brakeRef: { current: boolean };
  /** every tyre registers its position here (vehicle-local x and z, radius) so effects can emit from it */
  wheels?: { current: { x: number; z: number; r: number }[] };
};
const RigContext = createContext<VehicleRig | null>(null);

type Pt = [number, number];

function extrude(points: Pt[], depth: number, bevel = 0.05): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

type Mats = {
  paint: React.ReactElement;
  glass: React.ReactElement;
  dark: React.ReactElement;
  chrome: React.ReactElement;
  tire: React.ReactElement;
  rim: React.ReactElement;
  red: React.ReactElement;
  lamp: React.ReactElement;
  white: React.ReactElement;
  blue: React.ReactElement;
  base: { transparent: boolean; opacity: number };
  paintOf: (c: string) => React.ReactElement;
};

const TAIL_DIM = 0x5a0d0d;
const TAIL_BRIGHT = 0xff3030;

function Wheel({
  x,
  z,
  r,
  w,
  mats,
  alloy = false,
  truck = false,
  dark = false,
}: {
  x: number;
  z: number;
  r: number;
  w: number;
  mats: Mats;
  alloy?: boolean;
  truck?: boolean;
  /** black / gunmetal alloy with a machined lip (CR-V, Model Y) */
  dark?: boolean;
}) {
  const rig = useContext(RigContext);
  useEffect(() => {
    const list = rig?.wheels;
    if (!list) return;
    const w = { x, z, r };
    list.current.push(w);
    return () => {
      list.current = list.current.filter((q) => q !== w);
    };
  }, [rig, x, z, r]);
  const gun = useMemo(() => new THREE.MeshStandardMaterial({ color: "#34373d", metalness: 0.85, roughness: 0.3 }), []);
  useEffect(() => () => gun.dispose(), [gun]);
  const spin = useRef<THREE.Group>(null);
  // Rolling without slipping: rotation = distance / radius (top of the tire moves forward).
  useFrame(() => {
    if (spin.current && rig) spin.current.rotation.y = -rig.distRef.current / r;
  });
  return (
    <group position={[x, r, z]} rotation={[Math.PI / 2, 0, 0]}>
      <group ref={spin}>
        <mesh>
          <cylinderGeometry args={[r, r, w, 28]} />
          {mats.tire}
        </mesh>
        <mesh>
          <cylinderGeometry args={[r * 0.64, r * 0.64, w + 0.02, 24]} />
          {alloy || truck ? mats.dark : mats.rim}
        </mesh>
        {truck ? (
          <>
            {/* five broad machined spokes on a black wheel */}
            {[0, 1, 2, 3, 4].map((i) => (
              <mesh key={i} position={[0, 0, 0]} rotation={[0, (i * Math.PI * 2) / 5, 0]}>
                <group position={[r * 0.36, 0, 0]}>
                  <mesh>
                    <boxGeometry args={[r * 0.66, w + 0.04, r * 0.36]} />
                    {mats.rim}
                  </mesh>
                </group>
              </mesh>
            ))}
            <mesh>
              <cylinderGeometry args={[r * 0.15, r * 0.15, w + 0.06, 14]} />
              {mats.chrome}
            </mesh>
          </>
        ) : alloy ? (
          <>
            {/* machined split-spoke alloy: ten spokes in pairs, a bright lip and a centre cap */}
            {[0, 1, 2, 3, 4].flatMap((i) =>
              [-0.11, 0.11].map((d) => (
                <mesh key={`${i}${d}`} rotation={[0, (i * Math.PI) / 5 + d, 0]}>
                  <boxGeometry args={[r * 1.2, w + 0.04, dark ? 0.04 : 0.034]} />
                  {dark ? <primitive object={gun} attach="material" /> : mats.rim}
                </mesh>
              )),
            )}
            {[-1, 1].map((sd) => (
              <mesh key={sd} position={[0, sd * (w / 2 + 0.005), 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[r * 0.64, 0.022, 8, 32]} />
                {dark ? <primitive object={gun} attach="material" /> : mats.chrome}
              </mesh>
            ))}
            <mesh>
              <cylinderGeometry args={[r * 0.15, r * 0.15, w + 0.06, 14]} />
              {mats.chrome}
            </mesh>
          </>
        ) : (
          [0, 1, 2, 3, 4].map((i) => (
            <mesh key={i} rotation={[0, (i * Math.PI) / 5, 0]}>
              <boxGeometry args={[r * 1.2, w + 0.035, 0.045]} />
              {mats.rim}
            </mesh>
          ))
        )}
        <mesh>
          <cylinderGeometry args={[r * 0.2, r * 0.2, w + 0.05, 12]} />
          {mats.dark}
        </mesh>
        {/* tread block so the spin reads on the black tire */}
        <mesh position={[0, 0, r - 0.01]}>
          <boxGeometry args={[0.05, w + 0.01, 0.06]} />
          {mats.rim}
        </mesh>
      </group>
    </group>
  );
}

// Dark wheel-arch disc that sits in the body side so the tire appears to tuck inside.
function WheelWell({ x, r, width, mats }: { x: number; r: number; width: number; mats: Mats }) {
  return (
    <mesh position={[x, r, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[r + 0.07, r + 0.07, width + 0.02, 24]} />
      {mats.dark}
    </mesh>
  );
}

function Mirrors({ x, y, half, mats }: { x: number; y: number; half: number; mats: Mats }) {
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s} position={[x, y, s * half]}>
          <mesh position={[0, 0, s * 0.06]}>
            <boxGeometry args={[0.1, 0.05, 0.12]} />
            {mats.dark}
          </mesh>
          <mesh position={[0, 0.02, s * 0.15]}>
            <boxGeometry args={[0.07, 0.14, 0.16]} />
            {mats.paint}
          </mesh>
        </group>
      ))}
    </>
  );
}

function Sedan({ len, id, mats }: { len: number; id: VehicleId; mats: Mats }) {
  const camry = id === "camry";
  const W = camry ? 1.84 : 1.8;
  const roofY = camry ? 1.42 : 1.45;
  const { lower, cabin } = useMemo(
    () => ({
      lower: extrude(
        [
          [0, 0.34],
          [0, 0.6],
          [-0.2, 0.8],
          [-1.3, 0.93],
          [-len + 0.95, 0.97],
          [-len + 0.25, 0.97],
          [-len, 0.86],
          [-len, 0.34],
        ],
        W - 0.1,
        0.05,
      ),
      cabin: extrude(
        [
          [-1.25, 0.9],
          [-2.05, roofY - 0.02],
          [-len + 1.3, roofY - 0.02],
          [-len + 0.7, 0.9],
        ],
        W - 0.28,
        0.03,
      ),
    }),
    [len, roofY, W],
  );
  useEffect(() => () => (lower.dispose(), cabin.dispose()), [lower, cabin]);
  const roofLen = len - 1.3 - 2.05;
  const wx = [-0.95, -(len - 0.95)];
  const tx = W / 2 - 0.28;

  return (
    <>
      <mesh geometry={lower}>{mats.paint}</mesh>
      <mesh geometry={cabin}>{mats.glass}</mesh>
      {/* roof panel and pillars */}
      <mesh position={[-2.05 - roofLen / 2, roofY + 0.015, 0]}>
        <boxGeometry args={[roofLen + 0.1, 0.05, W - 0.3]} />
        {mats.paint}
      </mesh>
      <mesh position={[-len * 0.5 - 0.1, (roofY + 0.92) / 2, 0]}>
        <boxGeometry args={[0.09, roofY - 0.92, W - 0.26]} />
        {mats.paint}
      </mesh>
      {/* underbody, bumpers, grille */}
      <mesh position={[-len / 2, 0.3, 0]}>
        <boxGeometry args={[len - 0.4, 0.12, W - 0.3]} />
        {mats.dark}
      </mesh>
      <mesh position={[-0.06, 0.42, 0]}>
        <boxGeometry args={[0.2, 0.22, W - 0.08]} />
        {mats.dark}
      </mesh>
      <mesh position={[-len + 0.06, 0.42, 0]}>
        <boxGeometry args={[0.2, 0.22, W - 0.08]} />
        {mats.dark}
      </mesh>
      <mesh position={[-0.05, 0.62, 0]}>
        <boxGeometry args={[0.06, 0.16, 0.75]} />
        {mats.dark}
      </mesh>
      <mesh position={[-0.07, 0.62, 0]}>
        <boxGeometry args={[0.03, 0.03, 0.8]} />
        {mats.chrome}
      </mesh>
      {/* lamps and plate */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[-0.05, 0.74, s * tx * 0.95]}>
            <boxGeometry args={[0.1, 0.1, 0.4]} />
            {mats.lamp}
          </mesh>
          <mesh position={[-len - 0.02, 0.85, s * tx]}>
            <boxGeometry args={[0.07, 0.12, 0.4]} />
            {mats.red}
          </mesh>
        </group>
      ))}
      <mesh position={[-len - 0.04, 0.6, 0]}>
        <boxGeometry args={[0.02, 0.15, 0.42]} />
        {mats.white}
      </mesh>
      <Mirrors x={-1.45} y={1.0} half={W / 2 - 0.02} mats={mats} />
      {wx.map((x) => (
        <WheelWell key={`w${x}`} x={x} r={0.33} width={W - 0.1} mats={mats} />
      ))}
      {wx.map((x) =>
        [-1, 1].map((s) => (
          <Wheel key={`${x}${s}`} x={x} z={s * (W / 2 - 0.12)} r={0.33} w={0.23} mats={mats} />
        )),
      )}
    </>
  );
}

// Toyota sedans (Corolla Altis Hybrid and Vios), built from photographs. Each model has its own
// proportions, roofline, front end and wheels; everything else is shared.

function Strip({ a, b, z, t = 0.04, d = 0.04, children }: { a: Pt; b: Pt; z: number; t?: number; d?: number; children: React.ReactNode }) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  return (
    <mesh position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z]} rotation={[0, 0, ang]}>
      <boxGeometry args={[len, t, d]} />
      {children}
    </mesh>
  );
}

type ToyotaModel = "corolla" | "vios" | "camry" | "crv" | "modelY";

type ToyotaSpec = {
  W: number;
  wheelR: number;
  wheelW: number;
  wx: (len: number) => number[];
  lower: (len: number) => Pt[];
  glass: (len: number) => Pt[];
  roof: (len: number) => Pt[];
  aPillar: [Pt, Pt];
  cPillar: (len: number) => [Pt, Pt];
  bX: number;
  beltY: number;
  doors: number[];
  handles: number[];
  handleY: number;
  mirrorX: number;
  mirrorY: number;
  plateText: string;
  grille: "diamond" | "slats" | "hex" | "none";
  gw: number;
  gridPlane: number;
  barH: number;
  barW: number;
  chromeBar: boolean;
  beltChrome: boolean;
  emblem: "blue" | "white" | "chrome";
  lamp: { h: number; w: number; z: number; inH: number; inW: number };
  blueLine: boolean;
  fog: "chromeC" | "garnish" | "slit" | "none";
  tailY: number;
  wrapY: number;
  rearBarY: number;
  /** Touring Sports wagon: long roof, roof rails, tailgate with spoiler */
  wagon?: boolean;
  /** x of the black D-pillar behind the rear door (wagon) */
  dX?: number;
  /** raise the whole front end (bar, lamps, grille, plate) on taller bodies */
  noseDY?: number;
  /** Tesla-style glass roof */
  glassRoof?: boolean;
  /** rear details: spoiler / antenna / roof rail heights (omit a key to leave it off), badge and board heights */
  rear?: { spoilerY?: number; finY?: number; railY?: number; emblemY: number; plateY?: number };
};

const TOYOTA: Record<ToyotaModel, ToyotaSpec> = {
  // Corolla Altis sedan: 2.7 m wheelbase, a clear three-box shape with a short boot deck behind a
  // sloping rear window (not a wagon roofline).
  corolla: {
    W: 1.78,
    wheelR: 0.33,
    wheelW: 0.22,
    wx: () => [-0.85, -3.55],
    lower: (len) => [
      [0, 0.34], [0, 0.6], [-0.1, 0.76], [-0.55, 0.88], [-1.2, 0.95], [-2.6, 0.97], [-len + 0.5, 0.99],
      [-len + 0.1, 0.97], [-len, 0.9], [-len, 0.5], [-len + 0.1, 0.36], [-len + 0.5, 0.28], [-0.6, 0.28], [-0.05, 0.34],
    ],
    glass: (len) => [
      [-1.15, 0.99], [-1.75, 1.37], [-2.4, 1.42], [-3.0, 1.405], [-3.5, 1.27], [-len + 0.8, 1.03], [-len + 0.8, 0.99],
    ],
    roof: () => [
      [-1.75, 1.39], [-2.4, 1.435], [-3.0, 1.42], [-3.25, 1.385], [-3.25, 1.32], [-3.0, 1.36], [-2.4, 1.37], [-1.75, 1.325],
    ],
    aPillar: [[-1.15, 1.0], [-1.75, 1.38]],
    cPillar: (len) => [[-3.5, 1.28], [-len + 0.8, 1.04]],
    bX: -2.4,
    beltY: 0.99,
    doors: [-1.33, -2.4, -3.45],
    handles: [-2.2, -3.2],
    handleY: 0.9,
    mirrorX: -1.55,
    mirrorY: 0.99,
    plateText: "COROLLA\nALTIS",
    grille: "diamond",
    gw: 0.66,
    gridPlane: 1.08,
    barH: 0.05,
    barW: 1.0,
    chromeBar: true,
    beltChrome: true,
    emblem: "blue",
    lamp: { h: 0.085, w: 0.56, z: 0.62, inH: 0.05, inW: 0.5 },
    blueLine: true,
    fog: "chromeC",
    tailY: 0.93,
    wrapY: 0.94,
    rearBarY: 0.9,
  },
  // Vios: shorter and tauter, with a tall rounded tail, black window frames and 15-inch swirl alloys.
  vios: {
    W: 1.73,
    wheelR: 0.3,
    wheelW: 0.19,
    wx: () => [-0.8, -3.4],
    lower: (len) => [
      [0, 0.33], [0, 0.6], [-0.1, 0.76], [-0.5, 0.88], [-1.15, 0.95], [-2.4, 0.97], [-len + 0.4, 0.99],
      [-len + 0.1, 0.94], [-len, 0.85], [-len, 0.5], [-len + 0.1, 0.34], [-len + 0.45, 0.27], [-0.6, 0.27], [-0.05, 0.33],
    ],
    glass: () => [[-1.15, 0.97], [-1.6, 1.38], [-2.4, 1.44], [-2.95, 1.4], [-3.4, 1.03], [-3.4, 0.97]],
    roof: () => [
      [-1.6, 1.4], [-2.4, 1.455], [-2.95, 1.42], [-3.05, 1.395], [-3.05, 1.33], [-2.95, 1.36], [-2.4, 1.385], [-1.6, 1.335],
    ],
    aPillar: [[-1.15, 0.98], [-1.6, 1.39]],
    cPillar: () => [[-3.15, 1.3], [-3.4, 1.03]],
    bX: -2.43,
    beltY: 0.99,
    doors: [-1.23, -2.43, -3.43],
    handles: [-2.25, -3.2],
    handleY: 0.88,
    mirrorX: -1.44,
    mirrorY: 0.98,
    plateText: "VIOS",
    grille: "hex",
    gw: 0.7,
    gridPlane: 1.2,
    barH: 0.07,
    barW: 0.9,
    chromeBar: true,
    beltChrome: false,
    emblem: "white",
    lamp: { h: 0.11, w: 0.6, z: 0.6, inH: 0.08, inW: 0.56 },
    blueLine: false,
    fog: "garnish",
    tailY: 0.9,
    wrapY: 0.92,
    rearBarY: 0.93,
  },
  // Camry: long and low with a fast roofline, thin hammerhead lamps and a big diamond-mesh grille.
  camry: {
    W: 1.84,
    wheelR: 0.34,
    wheelW: 0.235,
    wx: () => [-0.95, -3.77],
    lower: (len) => [
      [0, 0.34], [0, 0.58], [-0.1, 0.74], [-0.6, 0.86], [-1.35, 0.96], [-2.8, 0.99], [-len + 0.55, 1.01],
      [-len + 0.15, 0.97], [-len, 0.9], [-len, 0.5], [-len + 0.1, 0.36], [-len + 0.55, 0.28], [-0.65, 0.28], [-0.05, 0.34],
    ],
    glass: () => [[-1.3, 0.98], [-2.0, 1.37], [-2.75, 1.44], [-3.3, 1.42], [-3.85, 1.05], [-3.85, 0.99]],
    roof: () => [
      [-2.0, 1.4], [-2.75, 1.465], [-3.3, 1.44], [-3.45, 1.4], [-3.45, 1.33], [-3.3, 1.37], [-2.75, 1.395], [-2.0, 1.335],
    ],
    aPillar: [[-1.3, 0.99], [-2.0, 1.38]],
    cPillar: () => [[-3.5, 1.3], [-3.85, 1.05]],
    bX: -2.67,
    beltY: 0.99,
    doors: [-1.38, -2.67, -3.79],
    handles: [-2.52, -3.57],
    handleY: 0.9,
    mirrorX: -1.65,
    mirrorY: 1.0,
    plateText: "CAMRY",
    grille: "diamond",
    gw: 0.72,
    gridPlane: 1.2,
    barH: 0.05,
    barW: 1.1,
    chromeBar: true,
    beltChrome: true,
    emblem: "chrome",
    lamp: { h: 0.06, w: 0.7, z: 0.64, inH: 0.03, inW: 0.64 },
    blueLine: false,
    fog: "slit",
    tailY: 0.95,
    wrapY: 0.98,
    rearBarY: 0.97,
  },
  // Honda CR-V: tall compact SUV, near-vertical tailgate, big chrome-barred grille, roof rails.
  crv: {
    W: 1.86,
    wheelR: 0.36,
    wheelW: 0.235,
    wx: () => [-0.93, -3.59],
    lower: (len) => [
      [0, 0.4], [0, 0.7], [-0.08, 0.88], [-0.55, 1.03], [-1.25, 1.1], [-2.7, 1.12], [-len + 0.5, 1.14],
      [-len + 0.1, 1.16], [-len, 1.1], [-len, 0.55], [-len + 0.1, 0.42], [-len + 0.5, 0.34], [-0.6, 0.34], [-0.05, 0.4],
    ],
    glass: (len) => [
      [-1.2, 1.15], [-1.85, 1.6], [-2.5, 1.665], [-3.6, 1.655], [-4.25, 1.62], [-4.5, 1.45], [-len + 0.1, 1.2], [-len + 0.1, 1.15],
    ],
    roof: (len) => [
      [-1.85, 1.62], [-2.5, 1.685], [-3.6, 1.675], [-4.3, 1.645], [-len + 0.1, 1.59], [-len + 0.1, 1.53],
      [-4.3, 1.585], [-3.6, 1.615], [-2.5, 1.615], [-1.85, 1.56],
    ],
    aPillar: [[-1.2, 1.16], [-1.85, 1.6]],
    cPillar: (len) => [[-4.25, 1.62], [-len + 0.1, 1.2]],
    bX: -2.45,
    beltY: 1.15,
    doors: [-1.4, -2.45, -3.5],
    handles: [-2.25, -3.25],
    handleY: 1.05,
    mirrorX: -1.65,
    mirrorY: 1.12,
    plateText: "CR-V",
    grille: "slats",
    gw: 0.7,
    gridPlane: 1.2,
    barH: 0.07,
    barW: 1.15,
    chromeBar: true,
    beltChrome: true,
    emblem: "chrome",
    lamp: { h: 0.1, w: 0.52, z: 0.66, inH: 0.06, inW: 0.46 },
    blueLine: false,
    fog: "garnish",
    tailY: 1.02,
    wrapY: 1.02,
    rearBarY: 0.95,
    wagon: true,
    dX: -3.7,
    noseDY: 0.12,
    rear: { spoilerY: 1.6, finY: 1.64, railY: 1.69, emblemY: 1.1 },
  },
  // Tesla Model Y: smooth closed nose, long glass roof falling to a short fastback tail.
  modelY: {
    W: 1.92,
    wheelR: 0.36,
    wheelW: 0.235,
    wx: () => [-0.87, -3.76],
    lower: (len) => [
      [0, 0.42], [0, 0.68], [-0.08, 0.82], [-0.7, 0.94], [-1.4, 1.0], [-2.8, 1.05], [-len + 0.4, 1.12],
      [-len + 0.05, 1.12], [-len, 1.04], [-len, 0.55], [-len + 0.1, 0.42], [-len + 0.5, 0.34], [-0.6, 0.34], [-0.05, 0.4],
    ],
    glass: (len) => [
      [-1.3, 1.0], [-2.0, 1.52], [-2.7, 1.6], [-3.4, 1.56], [-4.0, 1.42], [-4.4, 1.25], [-len + 0.08, 1.14], [-len + 0.08, 1.05],
    ],
    roof: () => [
      [-2.0, 1.53], [-2.7, 1.61], [-3.4, 1.57], [-4.0, 1.43], [-4.0, 1.41], [-3.4, 1.55], [-2.7, 1.59], [-2.0, 1.51],
    ],
    aPillar: [[-1.3, 1.01], [-2.0, 1.52]],
    cPillar: (len) => [[-4.0, 1.42], [-len + 0.08, 1.14]],
    bX: -2.45,
    beltY: 1.05,
    doors: [-1.45, -2.45, -3.55],
    handles: [-2.25, -3.25],
    handleY: 0.98,
    mirrorX: -1.6,
    mirrorY: 1.04,
    plateText: "",
    grille: "none",
    gw: 0.6,
    gridPlane: 0.9,
    barH: 0.02,
    barW: 0.2,
    chromeBar: false,
    beltChrome: false,
    emblem: "chrome",
    lamp: { h: 0.06, w: 0.5, z: 0.68, inH: 0.035, inW: 0.46 },
    blueLine: false,
    fog: "none",
    tailY: 1.07,
    wrapY: 1.06,
    rearBarY: 0.95,
    wagon: true,
    glassRoof: true,
    rear: { spoilerY: 1.17, emblemY: 1.0 },
  },
};

// The Toyota side profiles end in the same way: [..., rear lower corner, sill rear, sill front, nose].
// Replace the flat sill between them with real wheel arches so the tyres sit in the body instead of
// being buried in a solid slab.
function withArches(pts: Pt[], wx: number[], wheelR: number): Pt[] {
  const head = pts.slice(0, -3);
  const by = pts[pts.length - 3][1];
  const tail = pts[pts.length - 1];
  const R = wheelR + 0.1;
  const th0 = Math.asin((by - wheelR) / R);
  const out: Pt[] = [...head];
  for (const x of [...wx].sort((a, b) => a - b)) {
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const th = Math.PI - th0 - ((Math.PI - 2 * th0) * i) / steps;
      out.push([x + R * Math.cos(th), wheelR + R * Math.sin(th)]);
    }
  }
  out.push(tail);
  return out;
}

function ToyotaSedan({ model, len, mats }: { model: ToyotaModel; len: number; mats: Mats }) {
  const S = TOYOTA[model];
  const W = S.W;
  const { lower, glass, roof, grille, grilleTex, plateTex } = useMemo(() => {
    const lowerG = extrude(withArches(S.lower(len), S.wx(len), S.wheelR), W - 0.1, 0.05);
    const glassG = extrude(S.glass(len), W - 0.3, 0.03);
    const roofG = extrude(S.roof(len), W - 0.34, 0.02);
    // lower grille: a trapezoid in the z-y plane, extruded forward and turned to face +x
    const sh = new THREE.Shape();
    const gw = S.gw;
    sh.moveTo(-gw, 0.62);
    sh.lineTo(gw, 0.62);
    sh.lineTo(gw - 0.14, 0.37);
    sh.lineTo(-gw + 0.14, 0.37);
    sh.closePath();
    const grilleG = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false });
    grilleG.rotateY(-Math.PI / 2);

    const mk = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      draw(c.getContext("2d")!);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const gt = mk(256, 64, (g) => {
      g.fillStyle = "#0b0c0e";
      g.fillRect(0, 0, 256, 64);
      g.strokeStyle = "#3a3f46";
      g.lineWidth = 1.5;
      if (S.grille === "diamond") {
        for (let i = -64; i < 320; i += 12) {
          g.beginPath();
          g.moveTo(i, 0);
          g.lineTo(i + 64, 64);
          g.moveTo(i + 64, 0);
          g.lineTo(i, 64);
          g.stroke();
        }
      } else if (S.grille === "hex") {
        // honeycomb mesh of the Vios lower grille
        g.lineWidth = 1.6;
        const hr = 6.5;
        for (let row = 0, y = 4; y < 72; row++, y += hr * 1.5) {
          for (let x = (row % 2) * hr * 0.87; x < 270; x += hr * 1.74) {
            g.beginPath();
            for (let k = 0; k < 6; k++) {
              const a = (Math.PI / 3) * k + Math.PI / 6;
              const px = x + hr * Math.cos(a);
              const py = y + hr * Math.sin(a);
              if (k === 0) g.moveTo(px, py);
              else g.lineTo(px, py);
            }
            g.closePath();
            g.stroke();
          }
        }
      } else {
        g.lineWidth = 3;
        for (let y = 5; y < 64; y += 9) {
          g.beginPath();
          g.moveTo(0, y);
          g.lineTo(256, y);
          g.stroke();
        }
      }
    });
    const pt = mk(256, 64, (g) => {
      g.fillStyle = "#0d0d0f";
      g.fillRect(0, 0, 256, 64);
      g.strokeStyle = "#555a60";
      g.lineWidth = 3;
      g.strokeRect(2, 2, 252, 60);
      g.fillStyle = "#f1f1f1";
      const lines = S.plateText.split("\n");
      g.font = `bold ${lines.length > 1 ? 21 : 24}px sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      lines.forEach((t, i) => g.fillText(t, 128, 32 + (i - (lines.length - 1) / 2) * 24));
    });
    return { lower: lowerG, glass: glassG, roof: roofG, grille: grilleG, grilleTex: gt, plateTex: pt };
  }, [len, S, W]);
  useEffect(
    () => () => {
      lower.dispose();
      glass.dispose();
      roof.dispose();
      grille.dispose();
      grilleTex.dispose();
      plateTex.dispose();
    },
    [lower, glass, roof, grille, grilleTex, plateTex],
  );

  const sideZ = W / 2 + 0.003;
  const wx = S.wx(len);
  const bz = W / 2 - 0.16; // B-pillar / window-frame depth
  const [a0, a1] = S.aPillar;
  const [c0, c1] = S.cPillar(len);
  const beltLen = len - 1.3;

  return (
    <>
      <mesh geometry={lower}>{mats.paint}</mesh>
      <mesh geometry={glass}>
        {model === "vios" || model === "crv" || model === "modelY" ? (
          <meshPhysicalMaterial color={model === "vios" ? "#7a8896" : model === "crv" ? "#46525e" : "#3b4651"} roughness={0.12} metalness={0.2} clearcoat={1} clearcoatRoughness={0.05} {...mats.base} />
        ) : (
          mats.glass
        )}
      </mesh>
      <mesh geometry={roof}>{S.glassRoof ? mats.glass : mats.paint}</mesh>

      {/* black B-pillar, A- and C-pillars, window surround */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[S.bX, S.beltY + 0.2, s * bz]}>
            <boxGeometry args={[0.1, 0.4, 0.05]} />
            {mats.dark}
          </mesh>
          <Strip a={a0} b={a1} z={s * (bz + 0.01)} t={0.05} d={0.05}>
            {mats.dark}
          </Strip>
          <Strip a={c0} b={c1} z={s * (bz + 0.01)} t={0.045} d={0.05}>
            {mats.dark}
          </Strip>
          {S.wagon && S.dX !== undefined && (
            <mesh position={[S.dX, S.beltY + 0.2, s * bz]}>
              <boxGeometry args={[0.09, 0.4, 0.05]} />
              {mats.dark}
            </mesh>
          )}
          {S.rear?.railY !== undefined && (
            <mesh position={[-3.15, S.rear.railY, s * 0.66]}>
              <boxGeometry args={[2.2, 0.028, 0.035]} />
              {mats.chrome}
            </mesh>
          )}
          <mesh position={[-1.15 - beltLen / 2 + 0.2, S.beltY, s * (bz + 0.02)]}>
            <boxGeometry args={[beltLen - 0.9, 0.018, 0.03]} />
            {S.beltChrome ? mats.chrome : mats.dark}
          </mesh>
          {/* door shut lines, handles, black sill */}
          {S.doors.map((x) => (
            <mesh key={x} position={[x, 0.66, s * sideZ]}>
              <boxGeometry args={[0.012, 0.74, 0.01]} />
              {mats.dark}
            </mesh>
          ))}
          {S.handles.map((x) => (
            <mesh key={x} position={[x, S.handleY, s * (sideZ + 0.01)]}>
              <boxGeometry args={[0.15, 0.028, 0.035]} />
              {mats.chrome}
            </mesh>
          ))}
          <mesh position={[-2.3, 0.3, s * (W / 2 - 0.02)]}>
            <boxGeometry args={[2.0, 0.09, 0.05]} />
            {mats.dark}
          </mesh>
        </group>
      ))}

      {/* underbody and bumper lips */}
      <mesh position={[-len / 2, 0.3, 0]}>
        <boxGeometry args={[len - 0.4, 0.12, W - 0.3]} />
        {mats.dark}
      </mesh>
      <mesh position={[-len + 0.05, 0.42, 0]}>
        <boxGeometry args={[0.12, 0.16, 1.2]} />
        {mats.dark}
      </mesh>

      {/* front end: bar between the lamps, emblem, grille, plate board */}
      <group position={[0, S.noseDY ?? 0, 0]}>
      <mesh position={[-0.03, 0.765, 0]}>
        <boxGeometry args={[0.07, S.barH, S.barW]} />
        {mats.dark}
      </mesh>
      {S.chromeBar && (
        <mesh position={[-0.035, 0.8, 0]}>
          <boxGeometry args={[0.07, 0.014, S.barW - 0.02]} />
          {mats.chrome}
        </mesh>
      )}
      <mesh position={[0.012, 0.74, 0]} rotation={[0, Math.PI / 2, 0]} scale={[1.25, 0.8, 1]}>
        <circleGeometry args={[0.065, 24]} />
        {S.emblem === "blue" ? mats.blue : S.emblem === "white" ? mats.white : mats.chrome}
      </mesh>
      {S.grille === "none" ? (
        <mesh position={[0.02, 0.43, 0]}>
          <boxGeometry args={[0.05, 0.07, 0.9]} />
          {mats.dark}
        </mesh>
      ) : (
        <>
          <mesh position={[0.065, 0, 0]} geometry={grille}>
            {mats.dark}
          </mesh>
          <mesh position={[0.067, 0.495, 0]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[S.gridPlane, 0.2]} />
            <meshBasicMaterial map={grilleTex} {...mats.base} />
          </mesh>
          <mesh position={[0.069, 0.505, 0]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[0.46, 0.115]} />
            <meshBasicMaterial map={plateTex} {...mats.base} />
          </mesh>
        </>
      )}
      {[-1, 1].map((s) => (
        <group key={s}>
          {/* swept headlamp; the Corolla's has a blue accent line under it */}
          <group position={[-0.07, 0.745, s * S.lamp.z]} rotation={[0, s * -0.32, 0]}>
            <mesh>
              <boxGeometry args={[0.1, S.lamp.h, S.lamp.w]} />
              {mats.dark}
            </mesh>
            <mesh position={[0.045, 0.006, 0]}>
              <boxGeometry args={[0.02, S.lamp.inH, S.lamp.inW]} />
              {mats.lamp}
            </mesh>
            {model === "vios" && (
              <>
                <mesh position={[0.052, -0.012, s * 0.1]} rotation={[0, Math.PI / 2, 0]}>
                  <circleGeometry args={[0.042, 20]} />
                  {mats.chrome}
                </mesh>
                <mesh position={[0.054, -0.012, s * 0.1]} rotation={[0, Math.PI / 2, 0]}>
                  <circleGeometry args={[0.028, 20]} />
                  {mats.lamp}
                </mesh>
              </>
            )}
            {S.blueLine && (
              <mesh position={[0.05, -0.04, -s * 0.02]}>
                <boxGeometry args={[0.012, 0.012, 0.44]} />
                {mats.blue}
              </mesh>
            )}
          </group>
          {/* fog lamp: chrome C surround (Corolla) or black triangular garnish (Vios) */}
          {S.fog !== "none" && (
            <mesh position={[0.07, 0.45, s * 0.69]} rotation={[0, Math.PI / 2, 0]}>
              <circleGeometry args={[0.045, 14]} />
              {mats.dark}
            </mesh>
          )}
          {S.fog === "none" ? null : S.fog === "garnish" ? (
            <mesh position={[0.07, 0.5, s * 0.73]} rotation={[0, Math.PI / 2, 0]}>
              <planeGeometry args={[0.2, 0.2]} />
              {mats.dark}
            </mesh>
          ) : S.fog === "slit" ? (
            <mesh position={[0.07, 0.5, s * 0.82]} rotation={[0, 0, s * 0.18]}>
              <boxGeometry args={[0.016, 0.26, 0.04]} />
              {mats.dark}
            </mesh>
          ) : (
            <>
              <mesh position={[0.07, 0.5, s * 0.8]}>
                <boxGeometry args={[0.016, 0.26, 0.018]} />
                {mats.chrome}
              </mesh>
              <mesh position={[0.07, 0.625, s * 0.7]}>
                <boxGeometry args={[0.016, 0.018, 0.22]} />
                {mats.chrome}
              </mesh>
              <mesh position={[0.07, 0.375, s * 0.7]}>
                <boxGeometry args={[0.016, 0.018, 0.2]} />
                {mats.chrome}
              </mesh>
            </>
          )}
          {/* rear lamps: one on the tail, one wrapping the quarter panel */}
          {model === "vios" ? (
            <>
              {/* big wrap-around cluster: dark housing, red lens, lit strip, and the part on the quarter panel */}
              <mesh position={[-len - 0.035, 0.89, s * 0.6]}>
                <boxGeometry args={[0.05, 0.16, 0.5]} />
                {mats.dark}
              </mesh>
              <mesh position={[-len - 0.065, 0.9, s * 0.62]}>
                <boxGeometry args={[0.02, 0.14, 0.48]} />
                {mats.red}
              </mesh>
              <mesh position={[-len - 0.067, 0.84, s * 0.55]}>
                <boxGeometry args={[0.012, 0.02, 0.3]} />
                {mats.chrome}
              </mesh>
              <mesh position={[-len + 0.2, 0.9, s * (W / 2 - 0.01)]}>
                <boxGeometry args={[0.4, 0.13, 0.03]} />
                {mats.red}
              </mesh>
              {/* red reflector in the black lower bumper */}
              <mesh position={[-len - 0.03, 0.46, s * 0.62]}>
                <boxGeometry args={[0.03, 0.045, 0.2]} />
                {mats.red}
              </mesh>
            </>
          ) : (
            <>
              <mesh position={[-len - 0.045, S.tailY - (S.noseDY ?? 0), s * 0.6]}>
                <boxGeometry args={[0.03, 0.1, 0.46]} />
                {mats.red}
              </mesh>
              <mesh position={[-len + 0.18, S.wrapY - (S.noseDY ?? 0), s * (W / 2 - 0.01)]}>
                <boxGeometry args={[0.34, 0.075, 0.03]} />
                {mats.red}
              </mesh>
            </>
          )}
        </group>
      ))}
      </group>
      {!S.wagon && (
        <mesh position={[-len - 0.055, model === "vios" ? 0.66 : 0.74, 0]}>
          <boxGeometry args={[0.02, 0.15, 0.42]} />
          {mats.white}
        </mesh>
      )}
      {model === "vios" && (
        <>
          {/* Toyota emblem and VIOS badge on the boot lid, black lower bumper, exhaust, high-mount stop lamp */}
          <mesh position={[-len - 0.058, 0.82, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[1.25, 0.8, 1]}>
            <circleGeometry args={[0.055, 24]} />
            {mats.chrome}
          </mesh>
          <mesh position={[-len - 0.056, 0.82, 0.3]}>
            <boxGeometry args={[0.01, 0.028, 0.16]} />
            {mats.chrome}
          </mesh>
          <mesh position={[-len - 0.02, 0.4, 0]}>
            <boxGeometry args={[0.1, 0.1, W - 0.5]} />
            {mats.dark}
          </mesh>
          <mesh position={[-len - 0.06, 0.34, 0.55]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.035, 0.035, 0.12, 14]} />
            {mats.chrome}
          </mesh>
          <mesh position={[-len + 0.72, 1.03, 0]}>
            <boxGeometry args={[0.02, 0.03, 0.5]} />
            {mats.red}
          </mesh>
        </>
      )}
      <mesh position={[-len - 0.05, S.rearBarY, 0]}>
        <boxGeometry args={[0.02, 0.022, 0.5]} />
        {mats.chrome}
      </mesh>

      {S.rear && (
        <>
          {S.rear.spoilerY !== undefined && (
            <>
              {/* roof spoiler with high-mounted brake light */}
              <mesh position={[-len + 0.0, S.rear.spoilerY, 0]}>
                <boxGeometry args={[0.24, 0.05, W - 0.46]} />
                {mats.paint}
              </mesh>
              <mesh position={[-len - 0.115, S.rear.spoilerY - 0.015, 0]}>
                <boxGeometry args={[0.02, 0.025, 0.8]} />
                {mats.red}
              </mesh>
            </>
          )}
          {S.rear.finY !== undefined && (
            <mesh position={[-4.0, S.rear.finY, 0]}>
              <boxGeometry args={[0.2, 0.05, 0.07]} />
              {mats.paint}
            </mesh>
          )}
          {/* tailgate emblem and lettered board */}
          <mesh position={[-len - 0.058, S.rear.emblemY, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[1.25, 0.8, 1]}>
            <circleGeometry args={[0.06, 24]} />
            {model === "modelY" ? mats.chrome : mats.blue}
          </mesh>
          {S.rear.plateY !== undefined && (
            <mesh position={[-len - 0.07, S.rear.plateY, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[0.5, 0.125]} />
              <meshBasicMaterial map={plateTex} {...mats.base} />
            </mesh>
          )}
        </>
      )}
      {model === "crv" && (
        <>
          {/* black body cladding: sill strips and wheel-arch flares, black lower bumper */}
          {[-1, 1].map((sd) => (
            <group key={sd}>
              <mesh position={[(wx[0] + wx[1]) / 2, 0.47, sd * (W / 2 - 0.045)]}>
                <boxGeometry args={[Math.abs(wx[1] - wx[0]) - 0.7, 0.15, 0.04]} />
                {mats.dark}
              </mesh>
              {wx.map((x) => (
                <mesh key={x} position={[x, S.wheelR, sd * (W / 2 - 0.05)]}>
                  <torusGeometry args={[S.wheelR + 0.09, 0.035, 6, 24, Math.PI]} />
                  {mats.dark}
                </mesh>
              ))}
            </group>
          ))}
          <mesh position={[-0.02, 0.5, 0]}>
            <boxGeometry args={[0.08, 0.16, W - 0.35]} />
            {mats.dark}
          </mesh>
          <mesh position={[-len + 0.02, 0.5, 0]}>
            <boxGeometry args={[0.08, 0.2, W - 0.3]} />
            {mats.dark}
          </mesh>
        </>
      )}
      {model === "modelY" && (
        <>
          {/* full-width tail-lamp bar, black lower bumper and diffuser, black front lip */}
          <mesh position={[-len - 0.04, 1.07, 0]}>
            <boxGeometry args={[0.02, 0.035, W - 0.4]} />
            {mats.red}
          </mesh>
          <mesh position={[-len + 0.02, 0.5, 0]}>
            <boxGeometry args={[0.08, 0.22, W - 0.3]} />
            {mats.dark}
          </mesh>
          <mesh position={[-0.02, 0.47, 0]}>
            <boxGeometry args={[0.08, 0.1, W - 0.5]} />
            {mats.dark}
          </mesh>
          {[-1, 1].map((sd) => (
            <mesh key={sd} position={[(wx[0] + wx[1]) / 2, 0.45, sd * (W / 2 - 0.045)]}>
              <boxGeometry args={[Math.abs(wx[1] - wx[0]) - 0.6, 0.07, 0.03]} />
              {mats.dark}
            </mesh>
          ))}
        </>
      )}
      <Mirrors x={S.mirrorX} y={S.mirrorY} half={W / 2} mats={mats} />
      {wx.map((x) => (
        <WheelWell key={`w${x}`} x={x} r={S.wheelR} width={W - 0.1} mats={mats} />
      ))}
      {wx.map((x) =>
        [-1, 1].map((s) => (
          <Wheel key={`${x}${s}`} x={x} z={s * (W / 2 - 0.13)} r={S.wheelR} w={S.wheelW} mats={mats} alloy dark={model === "crv" || model === "modelY"} />
        )),
      )}
    </>
  );
}

// Toyota Hilux double cab, built from photographs: tall square fascia with a black lettered bar,
// hex-patterned upper panel, black bumper with a silver skid plate, black running boards.

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function Hilux({ len, mats }: { len: number; mats: Mats }) {
  const W = 1.9;
  const cabEnd = 3.5;
  const bedLen = len - cabEnd;
  const R = 0.38;
  const { lower, cabin, hexTex, barTex, plateTex, gateTex } = useMemo(() => {
    const lowerG = extrude(
      [[0, 0.42], [0, 1.12], [-0.06, 1.2], [-0.35, 1.25], [-1.3, 1.32], [-cabEnd, 1.32], [-cabEnd, 0.42]],
      W - 0.1,
      0.05,
    );
    const cabinG = extrude([[-1.3, 1.31], [-1.9, 1.78], [-cabEnd + 0.02, 1.8], [-cabEnd + 0.02, 1.31]], W - 0.3, 0.03);
    const hex = canvasTex(256, 64, (g) => {
      g.fillStyle = "#c9cfd4";
      g.fillRect(0, 0, 256, 64);
      g.strokeStyle = "#8f989f";
      g.lineWidth = 2;
      for (let row = 0; row < 4; row++) {
        for (let col = -1; col < 9; col++) {
          const cx = col * 32 + (row % 2) * 16;
          const cy = row * 18 + 8;
          g.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 3) * k + Math.PI / 6;
            g.lineTo(cx + 16 * Math.cos(a), cy + 10 * Math.sin(a));
          }
          g.closePath();
          g.stroke();
        }
      }
    });
    const bar = canvasTex(256, 32, (g) => {
      g.fillStyle = "#0d0e10";
      g.fillRect(0, 0, 256, 32);
      g.fillStyle = "#e3e6e9";
      g.font = "bold 20px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("T O Y O T A", 128, 17);
    });
    const plate = canvasTex(256, 64, (g) => {
      g.fillStyle = "#0d0d0f";
      g.fillRect(0, 0, 256, 64);
      g.fillStyle = "#f1f1f1";
      g.font = "bold 34px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("HILUX", 128, 34);
    });
    const gate = canvasTex(256, 64, (g) => {
      g.fillStyle = "rgba(255,255,255,0.28)";
      g.font = "bold 54px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("TOYOTA", 128, 34);
    });
    return { lower: lowerG, cabin: cabinG, hexTex: hex, barTex: bar, plateTex: plate, gateTex: gate };
  }, []);
  useEffect(
    () => () => {
      lower.dispose();
      cabin.dispose();
      hexTex.dispose();
      barTex.dispose();
      plateTex.dispose();
      gateTex.dispose();
    },
    [lower, cabin, hexTex, barTex, plateTex, gateTex],
  );
  const wx = [-0.86, -4.06];
  const bedC = -(cabEnd + bedLen / 2);
  const bz = W / 2 - 0.16;
  const sideZ = W / 2 + 0.003;
  const FX = 0.056; // front face of the fascia

  return (
    <>
      <mesh geometry={lower}>{mats.paint}</mesh>
      <mesh geometry={cabin}>{mats.glass}</mesh>
      <mesh position={[-2.75, 1.82, 0]}>
        <boxGeometry args={[1.7, 0.07, W - 0.32]} />
        {mats.paint}
      </mesh>

      {/* pillars, door shut lines, black handles, running boards */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[-2.48, 1.56, s * bz]}>
            <boxGeometry args={[0.12, 0.5, 0.06]} />
            {mats.dark}
          </mesh>
          <Strip a={[-1.3, 1.32]} b={[-1.9, 1.79]} z={s * (bz + 0.01)} t={0.06} d={0.06}>
            {mats.dark}
          </Strip>
          {[-1.36, -2.48, -3.43].map((x) => (
            <mesh key={x} position={[x, 0.82, s * sideZ]}>
              <boxGeometry args={[0.012, 0.86, 0.01]} />
              {mats.dark}
            </mesh>
          ))}
          {[-2.28, -3.23].map((x) => (
            <mesh key={x} position={[x, 1.17, s * (sideZ + 0.012)]}>
              <boxGeometry args={[0.17, 0.04, 0.04]} />
              {mats.dark}
            </mesh>
          ))}
          <mesh position={[-2.47, 0.43, s * (W / 2 - 0.1)]}>
            <boxGeometry args={[2.2, 0.08, 0.2]} />
            {mats.dark}
          </mesh>
          {/* black mirror */}
          <mesh position={[-1.5, 1.4, s * (W / 2 + 0.1)]}>
            <boxGeometry args={[0.12, 0.16, 0.18]} />
            {mats.dark}
          </mesh>
        </group>
      ))}

      {/* chassis, bed floor, bed sides, bulkhead, tailgate */}
      <mesh position={[-len / 2, 0.5, 0]}>
        <boxGeometry args={[len - 0.5, 0.2, W - 0.5]} />
        {mats.dark}
      </mesh>
      <mesh position={[bedC, 0.86, 0]}>
        <boxGeometry args={[bedLen, 0.1, W - 0.1]} />
        {mats.dark}
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[bedC, 1.09, s * (W / 2 - 0.07)]}>
          <boxGeometry args={[bedLen, 0.48, 0.1]} />
          {mats.paint}
        </mesh>
      ))}
      <mesh position={[-cabEnd - 0.06, 1.09, 0]}>
        <boxGeometry args={[0.1, 0.48, W - 0.1]} />
        {mats.paint}
      </mesh>
      <mesh position={[-len + 0.05, 1.09, 0]}>
        <boxGeometry args={[0.1, 0.48, W - 0.1]} />
        {mats.paint}
      </mesh>
      <mesh position={[-len - 0.004, 1.06, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[1.0, 0.25]} />
        <meshBasicMaterial map={gateTex} transparent opacity={mats.base.opacity} depthWrite={false} />
      </mesh>
      {/* tall vertical tail lamps and a black step bumper */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[-len - 0.01, 1.12, s * (W / 2 - 0.11)]}>
          <boxGeometry args={[0.06, 0.36, 0.1]} />
          {mats.red}
        </mesh>
      ))}
      <mesh position={[-len + 0.04, 0.62, 0]}>
        <boxGeometry args={[0.3, 0.3, W + 0.02]} />
        {mats.dark}
      </mesh>
      <mesh position={[-len - 0.076, 0.7, 0]}>
        <boxGeometry args={[0.02, 0.15, 0.42]} />
        {mats.white}
      </mesh>

      {/* front: black bar with lettering, hex panel, intake, skid plate */}
      <mesh position={[-0.02, 1.15, 0]}>
        <boxGeometry args={[0.06, 0.08, 1.18]} />
        {mats.dark}
      </mesh>
      <mesh position={[0.012, 1.15, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[1.0, 0.075]} />
        <meshBasicMaterial map={barTex} transparent={mats.base.transparent} opacity={mats.base.opacity} />
      </mesh>
      <mesh position={[FX, 0.96, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[1.32, 0.26]} />
        <meshBasicMaterial map={hexTex} transparent={mats.base.transparent} opacity={mats.base.opacity} />
      </mesh>
      <mesh position={[FX, 0.805, 0]}>
        <boxGeometry args={[0.012, 0.04, 1.3]} />
        {mats.dark}
      </mesh>
      <mesh position={[FX, 0.64, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[1.36, 0.27]} />
        {mats.dark}
      </mesh>
      <mesh position={[FX + 0.01, 0.46, 0]}>
        <boxGeometry args={[0.03, 0.14, 1.1]} />
        {mats.paintOf("#a3a9ae")}
      </mesh>
      <mesh position={[FX + 0.012, 0.6, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[0.46, 0.115]} />
        <meshBasicMaterial map={plateTex} transparent={mats.base.transparent} opacity={mats.base.opacity} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <group position={[-0.05, 1.15, s * 0.64]} rotation={[0, s * -0.25, 0]}>
            <mesh>
              <boxGeometry args={[0.08, 0.09, 0.5]} />
              {mats.dark}
            </mesh>
            <mesh position={[0.04, 0.012, 0]}>
              <boxGeometry args={[0.02, 0.035, 0.46]} />
              {mats.lamp}
            </mesh>
          </group>
          {/* black angular air curtain and fog lamp */}
          <mesh position={[FX + 0.002, 0.98, s * 0.8]} rotation={[0, Math.PI / 2, s * Math.PI * 0.5]}>
            <circleGeometry args={[0.12, 3]} />
            {mats.dark}
          </mesh>
          <mesh position={[FX + 0.004, 0.55, s * 0.74]} rotation={[0, Math.PI / 2, 0]}>
            <circleGeometry args={[0.05, 14]} />
            {mats.dark}
          </mesh>
        </group>
      ))}

      {wx.map((x) => (
        <mesh key={`w${x}`} position={[x, R, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.5, 0.5, W + 0.02, 24]} />
          {mats.dark}
        </mesh>
      ))}
      {wx.map((x) =>
        [-1, 1].map((s) => (
          <Wheel key={`${x}${s}`} x={x} z={s * (W / 2 - 0.14)} r={R} w={0.27} mats={mats} truck />
        )),
      )}
    </>
  );
}

// Ford F-150 Raptor (2021+), built from photographs: tall black mesh grille with block FORD letters,
// amber marker lights, C-shaped headlamps, black fender flares, silver skid plate with red tow hooks.
function Raptor({ len, mats }: { len: number; mats: Mats }) {
  const W = 2.05;
  const cabEnd = 3.95;
  const bedLen = len - cabEnd;
  const R = 0.47;
  const { lower, cabin, gridTex, wordTex, gateTex } = useMemo(() => {
    const lowerG = extrude(
      [[0, 0.64], [0, 1.36], [-0.08, 1.47], [-0.4, 1.53], [-1.5, 1.58], [-cabEnd, 1.58], [-cabEnd, 0.64]],
      W - 0.1,
      0.05,
    );
    const cabinG = extrude([[-1.5, 1.57], [-2.2, 2.02], [-cabEnd + 0.02, 2.04], [-cabEnd + 0.02, 1.57]], W - 0.34, 0.03);
    const grid = canvasTex(256, 128, (g) => {
      g.fillStyle = "#0b0c0e";
      g.fillRect(0, 0, 256, 128);
      g.strokeStyle = "#2c3036";
      g.lineWidth = 2;
      for (let row = 0; row < 8; row++) {
        for (let col = -1; col < 12; col++) {
          const cx = col * 24 + (row % 2) * 12;
          const cy = row * 17 + 8;
          g.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 3) * k;
            g.lineTo(cx + 12 * Math.cos(a), cy + 9 * Math.sin(a));
          }
          g.closePath();
          g.stroke();
        }
      }
    });
    const word = canvasTex(256, 64, (g) => {
      g.fillStyle = "rgba(0,0,0,0)";
      g.clearRect(0, 0, 256, 64);
      g.fillStyle = "#3a3d42";
      g.strokeStyle = "#cfd3d7";
      g.lineWidth = 3;
      g.font = "900 58px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.strokeText("FORD", 128, 34);
      g.fillText("FORD", 128, 34);
    });
    const gate = canvasTex(256, 64, (g) => {
      g.fillStyle = "#0d0d0f";
      g.font = "900 50px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("FORD", 128, 34);
    });
    return { lower: lowerG, cabin: cabinG, gridTex: grid, wordTex: word, gateTex: gate };
  }, []);
  useEffect(
    () => () => {
      lower.dispose();
      cabin.dispose();
      gridTex.dispose();
      wordTex.dispose();
      gateTex.dispose();
    },
    [lower, cabin, gridTex, wordTex, gateTex],
  );
  const wx = [-1.02, -4.72];
  const bedC = -(cabEnd + bedLen / 2);
  const bz = W / 2 - 0.17;
  const sideZ = W / 2 + 0.003;
  const FX = 0.056;

  return (
    <>
      <mesh geometry={lower}>{mats.paint}</mesh>
      <mesh geometry={cabin}>{mats.glass}</mesh>
      <mesh position={[-3.0, 2.06, 0]}>
        <boxGeometry args={[1.75, 0.07, W - 0.36]} />
        {mats.paint}
      </mesh>
      {/* matte black hood centre with vents, antenna */}
      <mesh position={[-0.85, 1.59, 0]}>
        <boxGeometry args={[1.1, 0.02, 0.9]} />
        {mats.dark}
      </mesh>
      <mesh position={[-0.15, 1.5, 0]}>
        <boxGeometry args={[0.1, 0.05, 1.3]} />
        {mats.dark}
      </mesh>
      <mesh position={[-0.75, 1.95, -(W / 2 - 0.3)]}>
        <cylinderGeometry args={[0.008, 0.008, 0.8, 6]} />
        {mats.dark}
      </mesh>

      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[-2.62, 1.74, s * bz]}>
            <boxGeometry args={[0.12, 0.55, 0.06]} />
            {mats.dark}
          </mesh>
          <Strip a={[-1.5, 1.58]} b={[-2.2, 2.03]} z={s * (bz + 0.01)} t={0.06} d={0.06}>
            {mats.dark}
          </Strip>
          {[-1.55, -2.68, -3.8].map((x) => (
            <mesh key={x} position={[x, 1.1, s * sideZ]}>
              <boxGeometry args={[0.012, 0.9, 0.01]} />
              {mats.dark}
            </mesh>
          ))}
          {[-2.4, -3.5].map((x) => (
            <mesh key={x} position={[x, 1.42, s * (sideZ + 0.014)]}>
              <boxGeometry args={[0.17, 0.04, 0.04]} />
              {mats.paint}
            </mesh>
          ))}
          {/* tall body-colour mirror and black running board */}
          <mesh position={[-1.72, 1.7, s * (W / 2 + 0.11)]}>
            <boxGeometry args={[0.14, 0.2, 0.2]} />
            {mats.paint}
          </mesh>
          <mesh position={[-2.7, 0.68, s * (W / 2 - 0.1)]}>
            <boxGeometry args={[2.5, 0.08, 0.2]} />
            {mats.dark}
          </mesh>
        </group>
      ))}

      {/* chassis, bed floor, bed sides, bulkhead, tailgate */}
      <mesh position={[-len / 2, 0.7, 0]}>
        <boxGeometry args={[len - 0.5, 0.22, W - 0.6]} />
        {mats.dark}
      </mesh>
      <mesh position={[bedC, 1.02, 0]}>
        <boxGeometry args={[bedLen, 0.1, W - 0.1]} />
        {mats.dark}
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[bedC, 1.3, s * (W / 2 - 0.07)]}>
          <boxGeometry args={[bedLen, 0.56, 0.1]} />
          {mats.paint}
        </mesh>
      ))}
      <mesh position={[-cabEnd - 0.06, 1.3, 0]}>
        <boxGeometry args={[0.1, 0.56, W - 0.1]} />
        {mats.paint}
      </mesh>
      <mesh position={[-len + 0.05, 1.3, 0]}>
        <boxGeometry args={[0.1, 0.56, W - 0.1]} />
        {mats.paint}
      </mesh>
      <mesh position={[-len - 0.004, 1.34, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.8, 0.2]} />
        <meshBasicMaterial map={gateTex} transparent opacity={0.9 * mats.base.opacity} depthWrite={false} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[-len - 0.01, 1.32, s * (W / 2 - 0.12)]}>
          <boxGeometry args={[0.06, 0.3, 0.1]} />
          {mats.red}
        </mesh>
      ))}
      <mesh position={[-len + 0.04, 0.8, 0]}>
        <boxGeometry args={[0.26, 0.26, W - 0.2]} />
        {mats.dark}
      </mesh>
      <mesh position={[-len - 0.076, 0.9, 0]}>
        <boxGeometry args={[0.02, 0.15, 0.42]} />
        {mats.white}
      </mesh>

      {/* front: grille, FORD letters, amber markers, C-lamps, bumper, skid plate, tow hooks */}
      <mesh position={[FX, 1.2, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[1.28, 0.56]} />
        <meshBasicMaterial map={gridTex} transparent={mats.base.transparent} opacity={mats.base.opacity} />
      </mesh>
      <mesh position={[FX + 0.012, 1.2, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[1.0, 0.25]} />
        <meshBasicMaterial map={wordTex} transparent opacity={mats.base.opacity} depthWrite={false} />
      </mesh>
      {[-0.28, 0, 0.28].map((z) => (
        <mesh key={z} position={[FX + 0.004, 1.5, z]}>
          <boxGeometry args={[0.02, 0.03, 0.16]} />
          <meshBasicMaterial color="#ffb02e" />
        </mesh>
      ))}
      <mesh position={[FX + 0.005, 1.5, 0]}>
        <boxGeometry args={[0.016, 0.035, 1.3]} />
        {mats.dark}
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <group position={[-0.05, 1.28, s * 0.86]} rotation={[0, s * -0.2, 0]}>
            <mesh>
              <boxGeometry args={[0.08, 0.34, 0.34]} />
              {mats.dark}
            </mesh>
            <mesh position={[0.04, 0.14, 0]}>
              <boxGeometry args={[0.02, 0.035, 0.34]} />
              {mats.lamp}
            </mesh>
            <mesh position={[0.045, -0.02, 0]}>
              <boxGeometry args={[0.02, 0.13, 0.25]} />
              {mats.lamp}
            </mesh>
          </group>
          <mesh position={[FX + 0.006, 0.82, s * 0.76]}>
            <boxGeometry args={[0.02, 0.1, 0.18]} />
            {mats.dark}
          </mesh>
          <mesh position={[FX + 0.03, 0.68, s * 0.42]}>
            <boxGeometry args={[0.06, 0.05, 0.1]} />
            {mats.red}
          </mesh>
        </group>
      ))}
      <mesh position={[FX - 0.01, 0.96, 0]}>
        <boxGeometry args={[0.1, 0.34, W - 0.1]} />
        {mats.dark}
      </mesh>
      <mesh position={[FX + 0.02, 0.74, 0]}>
        <boxGeometry args={[0.1, 0.16, 1.2]} />
        {mats.paintOf("#aeb3b8")}
      </mesh>

      {/* black fender flares over both axles */}
      {wx.map((x) => (
        <mesh key={`w${x}`} position={[x, R, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.6, 0.6, W + 0.14, 24]} />
          {mats.dark}
        </mesh>
      ))}
      {wx.map((x) =>
        [-1, 1].map((s) => (
          <Wheel key={`${x}${s}`} x={x} z={s * (W / 2 - 0.02)} r={R} w={0.33} mats={mats} truck />
        )),
      )}
    </>
  );
}

function Pickup({ len, mats }: { len: number; mats: Mats }) {
  const W = 1.9;
  const cabEnd = 3.4;
  const bedLen = len - cabEnd;
  const { lower, cabin } = useMemo(
    () => ({
      lower: extrude(
        [
          [0, 0.5],
          [0, 0.9],
          [-0.3, 1.12],
          [-1.5, 1.2],
          [-cabEnd, 1.2],
          [-cabEnd, 0.5],
        ],
        W - 0.1,
        0.05,
      ),
      cabin: extrude(
        [
          [-1.45, 1.15],
          [-2.15, 1.9],
          [-3.2, 1.9],
          [-cabEnd + 0.05, 1.15],
        ],
        W - 0.3,
        0.03,
      ),
    }),
    [],
  );
  useEffect(() => () => (lower.dispose(), cabin.dispose()), [lower, cabin]);
  const wx = [-1.0, -(len - 1.05)];
  const bedC = -(cabEnd + bedLen / 2);

  return (
    <>
      <mesh geometry={lower}>{mats.paint}</mesh>
      <mesh geometry={cabin}>{mats.glass}</mesh>
      <mesh position={[-2.7, 1.92, 0]}>
        <boxGeometry args={[1.15, 0.06, W - 0.32]} />
        {mats.paint}
      </mesh>
      <mesh position={[-2.65, 1.55, 0]}>
        <boxGeometry args={[0.09, 0.75, W - 0.26]} />
        {mats.paint}
      </mesh>
      {/* chassis, tray floor with liner, walls, tailgate */}
      <mesh position={[-len / 2, 0.55, 0]}>
        <boxGeometry args={[len - 0.5, 0.18, W - 0.5]} />
        {mats.dark}
      </mesh>
      <mesh position={[bedC, 0.9, 0]}>
        <boxGeometry args={[bedLen, 0.14, W - 0.1]} />
        {mats.dark}
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[bedC, 1.22, s * (W / 2 - 0.09)]}>
          <boxGeometry args={[bedLen, 0.5, 0.09]} />
          {mats.paint}
        </mesh>
      ))}
      <mesh position={[-cabEnd - 0.05, 1.22, 0]}>
        <boxGeometry args={[0.09, 0.5, W - 0.1]} />
        {mats.paint}
      </mesh>
      <mesh position={[-len + 0.04, 1.2, 0]}>
        <boxGeometry args={[0.09, 0.46, W - 0.1]} />
        {mats.paint}
      </mesh>
      {/* bumpers, grille */}
      <mesh position={[-0.08, 0.55, 0]}>
        <boxGeometry args={[0.24, 0.3, W - 0.04]} />
        {mats.dark}
      </mesh>
      <mesh position={[-len + 0.08, 0.6, 0]}>
        <boxGeometry args={[0.22, 0.22, W - 0.04]} />
        {mats.chrome}
      </mesh>
      <mesh position={[-0.04, 0.92, 0]}>
        <boxGeometry args={[0.07, 0.3, 0.95]} />
        {mats.dark}
      </mesh>
      <mesh position={[-0.07, 0.95, 0]}>
        <boxGeometry args={[0.03, 0.05, 1.0]} />
        {mats.chrome}
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[-0.04, 0.98, s * 0.82]}>
            <boxGeometry args={[0.1, 0.14, 0.34]} />
            {mats.lamp}
          </mesh>
          <mesh position={[-len - 0.01, 1.2, s * (W / 2 - 0.1)]}>
            <boxGeometry args={[0.06, 0.3, 0.12]} />
            {mats.red}
          </mesh>
        </group>
      ))}
      <mesh position={[-len - 0.02, 0.62, 0]}>
        <boxGeometry args={[0.02, 0.15, 0.42]} />
        {mats.white}
      </mesh>
      <Mirrors x={-1.6} y={1.35} half={W / 2 - 0.05} mats={mats} />
      {wx.map((x) => (
        <WheelWell key={`w${x}`} x={x} r={0.42} width={W - 0.1} mats={mats} />
      ))}
      {wx.map((x) =>
        [-1, 1].map((s) => (
          <Wheel key={`${x}${s}`} x={x} z={s * (W / 2 - 0.12)} r={0.42} w={0.28} mats={mats} />
        )),
      )}
    </>
  );
}

const CLOTHES = ["#c8452d", "#2f7f79", "#f2b33d", "#4a6fa5", "#8e4a8a", "#e8e8ec", "#5d8a3c", "#d9772b"];
const SKIN = ["#e8bf9b", "#d9a577", "#c68a5c", "#a96c43", "#8a5434"];
const HAIR = ["#15110e", "#241812", "#3a2a1c", "#0e0e10"];

function Person({
  x,
  y,
  z,
  i,
  mats,
  full = false,
}: {
  x: number;
  y: number;
  z: number;
  i: number;
  mats: Mats;
  full?: boolean;
}) {
  const cloth = CLOTHES[(i * 5 + 3) % CLOTHES.length];
  const skin = SKIN[(i * 3 + 1) % SKIN.length];
  const hair = HAIR[(i * 7) % HAIR.length];
  const lean = ((i * 37) % 7) / 7 - 0.5; // slight variety in posture
  return (
    <group position={[x, y, z]} rotation={[0, 0, lean * 0.12]}>
      {full && (
        <mesh position={[0, 0.4, 0]}>
          <boxGeometry args={[0.2, 0.8, 0.3]} />
          {mats.paintOf("#27303b")}
        </mesh>
      )}
      <mesh position={[0, full ? 1.08 : 0.28, 0]}>
        <boxGeometry args={[0.42, 0.52, 0.26]} />
        {mats.paintOf(cloth)}
      </mesh>
      <mesh position={[0, full ? 1.5 : 0.7, 0]}>
        <sphereGeometry args={[0.115, 14, 12]} />
        {mats.paintOf(skin)}
      </mesh>
      <mesh position={[0, full ? 1.54 : 0.74, -0.012]} scale={[1, 0.75, 1]}>
        <sphereGeometry args={[0.122, 14, 10]} />
        {mats.paintOf(hair)}
      </mesh>
    </group>
  );
}

// Seated along both benches (front to back, alternating sides), then the overflow hangs on the
// rear step and stands in the aisle. Count comes from payload kg / average person weight.
function Passengers({ count, cabinLen, mats, len }: { count: number; cabinLen: number; mats: Mats; len: number }) {
  const pitch = 0.46;
  const perSide = Math.max(1, Math.floor((cabinLen - 0.9) / pitch));
  const seats = perSide * 2;
  const people: React.ReactNode[] = [];
  for (let n = 0; n < count; n++) {
    if (n < seats) {
      const k = Math.floor(n / 2);
      const side = n % 2 ? 1 : -1;
      const x = -(1.7 + 0.5) - k * pitch;
      people.push(<Person key={n} i={n} x={x} y={1.05} z={side * 0.64} mats={mats} />);
    } else {
      const e = n - seats;
      if (e < 3) {
        people.push(<Person key={n} i={n} full x={-len - 0.16} y={0.47} z={(e - 1) * 0.55} mats={mats} />);
      } else {
        const a = e - 3;
        people.push(
          <Person key={n} i={n} x={-(2.4 + (a % 8) * 0.55)} y={1.0} z={a % 2 ? 0.2 : -0.2} mats={mats} />,
        );
      }
    }
  }
  return <>{people}</>;
}

// Arch cut-out points for a side profile walked left-to-right along its bottom edge.
function archPts(cx: number, cy: number, R: number, yb: number, steps = 14): Pt[] {
  const pts: Pt[] = [[cx - R, yb], [cx - R, cy]];
  for (let i = 1; i < steps; i++) {
    const t = Math.PI - (i * Math.PI) / steps;
    pts.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]);
  }
  pts.push([cx + R, cy], [cx + R, yb]);
  return pts;
}

// Modern jeepney (PUV minibus), after the photographs: a boxy white coach with a short snub nose and a
// steeply raked windshield, a wide window band with black pillars, a front passenger door on the
// right, an air-conditioner box on the roof, tall rectangular mirrors, green and red livery
// stripes, and rows of forward-facing seats (people sit two plus two with a centre aisle).
function ModernJeepney({ len, mats, passengers }: { len: number; mats: Mats; passengers: number }) {
  const W = 2.15;
  const R = 0.42;
  const wx = [-1.15, -(len - 2.55)];
  const pillars = [-1.5, -2.4, -3.5, -4.6, -5.7, -(len - 0.45)];
  const sideZ = W / 2 - 0.045;

  const { shell, roof, stripeTex, signTex, plateTex, frontTex } = useMemo(() => {
    const shellG = extrude(
      [
        [0, 0.45],
        [0, 1.05],
        [-0.05, 1.24],
        [-0.18, 1.38],
        [-len + 0.12, 1.4],
        [-len, 1.3],
        [-len, 0.45],
        ...archPts(-(len - 2.55), 0.45, 0.56, 0.45),
        ...archPts(-1.15, 0.45, 0.56, 0.45),
      ],
      W - 0.1,
      0.04,
    );
    const roofG = extrude(
      [[-0.5, 2.4], [-0.72, 2.62], [-len + 0.35, 2.64], [-len + 0.08, 2.52], [-len + 0.08, 2.4]],
      W - 0.12,
      0.03,
    );
    const stripe = canvasTex(2048, 256, (g) => {
      g.clearRect(0, 0, 2048, 256);
      // livery: a green band over a red band, kicking up at the rear (left end)
      const band = (y: number, h: number, col: string) => {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(2048, y);
        g.lineTo(520, y);
        g.bezierCurveTo(300, y, 260, y - 120, 0, y - 150);
        g.lineTo(0, y - 150 + h);
        g.bezierCurveTo(260, y - 120 + h, 300, y + h, 520, y + h);
        g.lineTo(2048, y + h);
        g.closePath();
        g.fill();
      };
      band(150, 42, "#2f9a4a");
      band(200, 22, "#cf2b2b");
      g.fillStyle = "#1c2733";
      g.font = "bold 34px sans-serif";
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.fillText("MODERN JEEPNEY  ·  ILOILO CITY", 640, 92);
      g.fillStyle = "#cf2b2b";
      g.font = "900 120px sans-serif";
      g.textAlign = "right";
      g.fillText("26", 2010, 90);
    });
    const sign = canvasTex(256, 64, (g) => {
      g.fillStyle = "#cfe9f2";
      g.fillRect(0, 0, 256, 64);
      g.fillStyle = "#1c2733";
      g.font = "bold 22px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("ILOILO CITY - LA PAZ", 128, 34);
    });
    const plate = canvasTex(256, 64, (g) => {
      g.fillStyle = "#f4f4f2";
      g.fillRect(0, 0, 256, 64);
      g.fillStyle = "#1a1a1a";
      g.font = "bold 40px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("NDA 2468", 128, 34);
    });
    const front = canvasTex(256, 64, (g) => {
      g.fillStyle = "#cf2b2b";
      g.font = "900 54px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("26", 128, 34);
    });
    return { shell: shellG, roof: roofG, stripeTex: stripe, signTex: sign, plateTex: plate, frontTex: front };
  }, [len]);
  useEffect(
    () => () => {
      shell.dispose();
      roof.dispose();
      stripeTex.dispose();
      signTex.dispose();
      plateTex.dispose();
      frontTex.dispose();
    },
    [shell, roof, stripeTex, signTex, plateTex, frontTex],
  );

  // seats: rows of 2 + 2 behind the door, the rest stand in the aisle
  const rowPitch = 0.78;
  const rows = Math.floor((len - 0.8 - 2.7) / rowPitch) + 1;
  const rowX = (r: number) => -(2.7 + r * rowPitch);
  const seats = rows * 4;
  const riders: React.ReactNode[] = [];
  for (let n = 0; n < passengers; n++) {
    if (n < seats) {
      const r = Math.floor(n / 4);
      const c = n % 4; // 0,1 left pair, 2,3 right pair
      const z = (c < 2 ? -1 : 1) * (c % 2 ? 0.4 : 0.8);
      riders.push(<Person key={n} i={n} x={rowX(r)} y={0.99} z={z} mats={mats} />);
    } else {
      const e = n - seats;
      riders.push(
        <Person key={n} i={n} full x={-(2.6 + (e % 7) * 0.55)} y={0.64} z={e % 2 ? 0.12 : -0.12} mats={mats} />,
      );
    }
  }

  return (
    <>
      <mesh geometry={shell}>{mats.paint}</mesh>
      <mesh geometry={roof}>{mats.paint}</mesh>

      {/* chassis, floor, dash */}
      <mesh position={[-len / 2, 0.4, 0]}>
        <boxGeometry args={[len - 0.5, 0.14, W - 0.6]} />
        {mats.dark}
      </mesh>
      <mesh position={[-len / 2 - 0.1, 0.64, 0]}>
        <boxGeometry args={[len - 0.4, 0.06, W - 0.3]} />
        {mats.dark}
      </mesh>
      <mesh position={[-0.45, 1.34, 0]}>
        <boxGeometry args={[0.55, 0.16, W - 0.35]} />
        {mats.dark}
      </mesh>

      {/* raked windshield, black surround, placard */}
      <mesh position={[-0.34, 1.89, 0]} rotation={[0, 0, 0.328]}>
        <boxGeometry args={[0.04, 1.12, W - 0.5]} />
        {mats.glass}
      </mesh>
      <mesh position={[-0.355, 1.89, 0]} rotation={[0, 0, 0.328]}>
        <boxGeometry args={[0.03, 1.2, W - 0.34]} />
        {mats.dark}
      </mesh>
      <mesh position={[-0.2, 1.58, 0.45]} rotation={[0, Math.PI / 2 + 0.0, 0.328]}>
        <planeGeometry args={[0.7, 0.18]} />
        <meshBasicMaterial map={signTex} transparent={mats.base.transparent} opacity={mats.base.opacity} />
      </mesh>
      <mesh position={[-0.58, 2.46, 0]}>
        <boxGeometry args={[0.12, 0.06, W - 0.3]} />
        {mats.dark}
      </mesh>

      {/* sides: window band, black pillars, door on the right */}
      {[-1, 1].map((sd) => (
        <group key={sd}>
          {pillars.slice(0, -1).map((x0, i) => {
            const x1 = pillars[i + 1];
            const door = sd === 1 && i === 0;
            return (
              <mesh key={i} position={[(x0 + x1) / 2, door ? 1.5 : 1.92, sd * (door ? sideZ - 0.1 : sideZ)]}>
                <boxGeometry args={[Math.abs(x1 - x0) - 0.09, door ? 1.9 : 0.98, 0.03]} />
                {door ? mats.dark : mats.glass}
              </mesh>
            );
          })}
          {pillars.map((x) => (
            <mesh key={x} position={[x, 1.92, sd * sideZ]}>
              <boxGeometry args={[0.1, 1.04, 0.06]} />
              {mats.dark}
            </mesh>
          ))}
          <mesh position={[-len / 2 - 0.1, 1.42, sd * sideZ]}>
            <boxGeometry args={[len - 0.7, 0.05, 0.05]} />
            {mats.dark}
          </mesh>
          <mesh position={[-len / 2 - 0.1, 2.42, sd * sideZ]}>
            <boxGeometry args={[len - 0.7, 0.05, 0.05]} />
            {mats.dark}
          </mesh>
          {/* livery */}
          <mesh position={[-(1.0 + (len - 1.4) / 2), 0.94, sd * (W / 2 + 0.002)]} rotation={[0, sd === 1 ? 0 : Math.PI, 0]}>
            <planeGeometry args={[len - 1.4, 0.8]} />
            <meshBasicMaterial map={stripeTex} transparent opacity={mats.base.opacity} depthWrite={false} />
          </mesh>
          {/* tall mirror on an arm */}
          <mesh position={[-0.5, 1.7, sd * (W / 2 + 0.1)]}>
            <boxGeometry args={[0.06, 0.4, 0.2]} />
            {mats.dark}
          </mesh>
          <mesh position={[-0.5, 1.9, sd * (W / 2 + 0.04)]}>
            <boxGeometry args={[0.03, 0.03, 0.12]} />
            {mats.dark}
          </mesh>
        </group>
      ))}
      {/* door: glazed panel down to the step, yellow rail and step */}
      <mesh position={[-1.95, 1.5, W / 2 + 0.012]}>
        <boxGeometry args={[0.82, 1.84, 0.012]} />
        {mats.dark}
      </mesh>
      <mesh position={[-1.55, 1.45, W / 2 + 0.05]}>
        <cylinderGeometry args={[0.025, 0.025, 1.5, 8]} />
        {mats.paintOf("#f0b323")}
      </mesh>
      <mesh position={[-1.95, 0.52, W / 2 - 0.04]}>
        <boxGeometry args={[0.8, 0.07, 0.34]} />
        {mats.dark}
      </mesh>

      {/* roof: air-conditioner box and vent hatch */}
      <mesh position={[-3.0, 2.76, 0]}>
        <boxGeometry args={[1.9, 0.24, 1.1]} />
        {mats.paintOf("#f6f6f3")}
      </mesh>
      <mesh position={[-4.9, 2.7, 0]}>
        <boxGeometry args={[0.7, 0.07, 0.6]} />
        {mats.paintOf("#e4e4e0")}
      </mesh>

      {/* front: grille, lamps, bumper, plate, number */}
      <mesh position={[0.012, 0.98, 0]}>
        <boxGeometry args={[0.03, 0.24, 1.0]} />
        {mats.dark}
      </mesh>
      <mesh position={[0.03, 0.98, 0]} rotation={[0, Math.PI / 2, 0]}>
        <circleGeometry args={[0.07, 20]} />
        {mats.chrome}
      </mesh>
      {[-1, 1].map((sd) => (
        <group key={sd}>
          <mesh position={[0.012, 0.92, sd * 0.78]}>
            <boxGeometry args={[0.04, 0.2, 0.4]} />
            {mats.lamp}
          </mesh>
          <mesh position={[0.012, 0.72, sd * 0.88]}>
            <boxGeometry args={[0.04, 0.08, 0.14]} />
            <meshBasicMaterial color="#ffb02e" />
          </mesh>
        </group>
      ))}
      <mesh position={[0.02, 0.58, 0]}>
        <boxGeometry args={[0.14, 0.26, W - 0.04]} />
        {mats.paint}
      </mesh>
      <mesh position={[0.045, 0.43, 0]}>
        <boxGeometry args={[0.1, 0.14, 1.3]} />
        {mats.dark}
      </mesh>
      <mesh position={[0.095, 0.58, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[0.44, 0.11]} />
        <meshBasicMaterial map={plateTex} transparent={mats.base.transparent} opacity={mats.base.opacity} />
      </mesh>
      <mesh position={[0.016, 1.12, 0.62]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[0.36, 0.09]} />
        <meshBasicMaterial map={frontTex} transparent opacity={mats.base.opacity} depthWrite={false} />
      </mesh>

      {/* rear: window, tall tail lamps, bumper, plate */}
      <mesh position={[-len - 0.004, 1.95, 0]}>
        <boxGeometry args={[0.03, 0.8, W - 0.45]} />
        {mats.glass}
      </mesh>
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[-len - 0.01, 1.05, sd * (W / 2 - 0.12)]}>
          <boxGeometry args={[0.06, 0.55, 0.12]} />
          {mats.red}
        </mesh>
      ))}
      <mesh position={[-len + 0.02, 0.58, 0]}>
        <boxGeometry args={[0.14, 0.24, W - 0.04]} />
        {mats.paint}
      </mesh>
      <mesh position={[-len - 0.06, 0.95, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.44, 0.11]} />
        <meshBasicMaterial map={plateTex} transparent={mats.base.transparent} opacity={mats.base.opacity} />
      </mesh>

      {/* seats, driver and passengers */}
      {Array.from({ length: rows }, (_, r) => (
        <group key={r}>
          {[-1, 1].map((sd) => (
            <group key={sd}>
              <mesh position={[rowX(r), 0.9, sd * 0.6]}>
                <boxGeometry args={[0.46, 0.1, 0.84]} />
                {mats.paintOf("#34507d")}
              </mesh>
              <mesh position={[rowX(r) - 0.2, 1.22, sd * 0.6]}>
                <boxGeometry args={[0.07, 0.58, 0.84]} />
                {mats.paintOf("#34507d")}
              </mesh>
            </group>
          ))}
        </group>
      ))}
      <Person i={97} x={-1.0} y={0.99} z={-0.5} mats={mats} />
      {riders}

      {/* wheel arches and wheels */}
      {wx.map((x) => (
        <mesh key={`a${x}`} position={[x, R + 0.04, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.52, 0.52, W - 0.35, 24]} />
          {mats.dark}
        </mesh>
      ))}
      {wx.map((x) =>
        [-1, 1].map((sd) => <Wheel key={`${x}${sd}`} x={x} z={sd * (W / 2 - 0.16)} r={R} w={0.28} mats={mats} truck />),
      )}
    </>
  );
}

// Traditional Philippine jeepney, after the photographs: long flat-topped hood between two
// rounded fenders, round chrome-rimmed lamps, slatted grille and a chunky chrome push-bar; an
// upright windshield under a sloping name board; an open passenger body with a waist panel,
// painted route banner, chrome rails, rolled curtains, a crowned roof and a rear step.
function Jeepney({ len, mats, passengers }: { len: number; mats: Mats; passengers: number }) {
  const W = 2.0;
  const cabinLen = len - 1.7;
  const cabinC = -(1.7 + cabinLen / 2);
  const wx = [-1.05, -(len - 1.95)];
  const roofLen = len - 1.6;
  const roofC = -(len + 1.5) / 2;
  const bannerLen = cabinLen - 0.5;
  const bannerC = cabinC - 0.05;

  const { fender, hood, panel, roof, bannerTex, signTex } = useMemo(() => {
    const fenderG = extrude(
      [
        [-0.08, 0.5],
        [-0.08, 0.96],
        [-0.18, 1.08],
        [-1.75, 1.08],
        [-1.75, 0.42],
        ...archPts(wx[0], 0.45, 0.6, 0.42),
        [-0.08, 0.42],
      ],
      W - 0.1,
      0.03,
    );
    const hoodG = extrude(
      [
        [-0.14, 1.04],
        [-0.22, 1.27],
        [-1.75, 1.32],
        [-1.75, 1.04],
      ],
      1.0,
      0.035,
    );
    const panelG = extrude(
      [
        [-1.75, 1.12],
        [-len + 0.05, 1.12],
        [-len + 0.05, 0.42],
        ...archPts(wx[1], 0.45, 0.58, 0.42),
        [-1.75, 0.42],
      ],
      0.08,
      0,
    );
    // crowned roof: cross-section in (z, y), extruded along the vehicle
    const hw = (W + 0.14) / 2;
    const sh = new THREE.Shape();
    sh.moveTo(-hw, 0);
    sh.lineTo(hw, 0);
    sh.lineTo(hw, 0.07);
    sh.quadraticCurveTo(0, 0.3, -hw, 0.07);
    sh.closePath();
    const roofG = new THREE.ExtrudeGeometry(sh, { depth: roofLen, bevelEnabled: false, curveSegments: 10 });
    roofG.translate(0, 0, -roofLen / 2);
    roofG.rotateY(-Math.PI / 2);

    const bt = canvasTex(2048, 96, (g) => {
      g.fillStyle = "#f2c230";
      g.fillRect(0, 0, 2048, 96);
      g.strokeStyle = "#a31f1f";
      g.lineWidth = 6;
      g.strokeRect(5, 5, 2038, 86);
      g.fillStyle = "#16120c";
      g.font = "bold 62px Impact, 'Arial Black', sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("FAIRVIEW  •  DAHLIA  •  QUIAPO  •  PIER 15", 1024, 52);
    });
    bt.anisotropy = 4;
    const st = canvasTex(512, 128, (g) => {
      g.fillStyle = "#b32626";
      g.fillRect(0, 0, 512, 128);
      g.strokeStyle = "#f2c230";
      g.lineWidth = 8;
      g.strokeRect(6, 6, 500, 116);
      g.fillStyle = "#fff4c8";
      g.font = "bold 66px Impact, 'Arial Black', sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("CALCUBREAK", 256, 68);
    });
    return { fender: fenderG, hood: hoodG, panel: panelG, roof: roofG, bannerTex: bt, signTex: st };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [len]);
  useEffect(
    () => () => {
      fender.dispose();
      hood.dispose();
      panel.dispose();
      roof.dispose();
      bannerTex.dispose();
      signTex.dispose();
    },
    [fender, hood, panel, roof, bannerTex, signTex],
  );

  const gold = mats.paintOf("#f2b33d");
  const cream = mats.paintOf("#efe6cf");
  const sz = W / 2 - 0.04; // side-panel centre
  const winX = Array.from({ length: 6 }, (_, i) => -(1.95 + (i * (cabinLen - 0.55)) / 5));

  return (
    <>
      {/* ---- front clip ---- */}
      <mesh geometry={fender}>{mats.paint}</mesh>
      <mesh geometry={hood}>{mats.paint}</mesh>
      {/* hood louvres and a chrome horse ornament */}
      {[-1, 1].map((s) =>
        [0, 1, 2, 3].map((k) => (
          <mesh key={`${s}${k}`} position={[-0.95 - k * 0.13, 1.215, s * 0.51]}>
            <boxGeometry args={[0.05, 0.1, 0.02]} />
            {mats.dark}
          </mesh>
        )),
      )}
      <mesh position={[-0.2, 1.36, 0]}>
        <boxGeometry args={[0.18, 0.1, 0.05]} />
        {mats.chrome}
      </mesh>
      {/* grille: dark recess, chrome slats and surround */}
      <mesh position={[-0.06, 0.78, 0]}>
        <boxGeometry args={[0.06, 0.4, 0.92]} />
        {mats.dark}
      </mesh>
      {[0.64, 0.72, 0.8, 0.88, 0.96].map((y) => (
        <mesh key={y} position={[-0.025, y, 0]}>
          <boxGeometry args={[0.03, 0.03, 0.84]} />
          {mats.chrome}
        </mesh>
      ))}
      <mesh position={[-0.04, 1.0, 0]}>
        <boxGeometry args={[0.04, 0.05, 0.98]} />
        {mats.chrome}
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          {/* round headlamps with chrome rims */}
          <mesh position={[-0.05, 0.97, s * 0.68]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.17, 0.17, 0.1, 20]} />
            {mats.chrome}
          </mesh>
          <mesh position={[0.0, 0.97, s * 0.68]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.125, 0.125, 0.06, 20]} />
            {mats.lamp}
          </mesh>
          {/* push-bar bumper posts */}
          <mesh position={[0.04, 0.66, s * 0.5]}>
            <boxGeometry args={[0.05, 0.3, 0.06]} />
            {mats.chrome}
          </mesh>
          {/* fender trim and wheel-arch lips */}
          <mesh position={[wx[0], 0.45, s * (W / 2 - 0.03)]}>
            <torusGeometry args={[0.6, 0.02, 6, 24, Math.PI]} />
            {mats.chrome}
          </mesh>
          <mesh position={[wx[1], 0.45, s * (W / 2 + 0.01)]}>
            <torusGeometry args={[0.58, 0.02, 6, 24, Math.PI]} />
            {mats.chrome}
          </mesh>
          {/* rear mud flap */}
          <mesh position={[wx[1] - 0.66, 0.3, s * (W / 2 - 0.2)]}>
            <boxGeometry args={[0.03, 0.34, 0.42]} />
            {mats.dark}
          </mesh>
        </group>
      ))}
      <mesh position={[-0.02, 0.52, 0]}>
        <boxGeometry args={[0.16, 0.2, W + 0.06]} />
        {mats.chrome}
      </mesh>
      <mesh position={[0.07, 0.74, 0]}>
        <boxGeometry args={[0.05, 0.06, W - 0.3]} />
        {mats.chrome}
      </mesh>

      {/* ---- passenger body: waist panels, trim, route banners ---- */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh geometry={panel} position={[0, 0, s * sz]}>
            {mats.paint}
          </mesh>
          <mesh position={[cabinC - 0.02, 1.135, s * (W / 2 + 0.005)]}>
            <boxGeometry args={[cabinLen - 0.1, 0.035, 0.05]} />
            {mats.chrome}
          </mesh>
          {/* painted stripes along the lower panel */}
          <mesh position={[cabinC, 0.86, s * (W / 2 + 0.006)]}>
            <boxGeometry args={[cabinLen - 0.2, 0.07, 0.012]} />
            {gold}
          </mesh>
          <mesh position={[cabinC, 0.77, s * (W / 2 + 0.006)]}>
            <boxGeometry args={[cabinLen - 0.2, 0.025, 0.012]} />
            {cream}
          </mesh>
          <mesh position={[cabinC - 0.05, 0.5, s * (W / 2 + 0.01)]}>
            <boxGeometry args={[cabinLen - 0.4, 0.07, 0.04]} />
            {mats.chrome}
          </mesh>
          {/* route banner under the windows */}
          <mesh position={[bannerC, 1.27, s * (W / 2 + 0.012)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
            <planeGeometry args={[bannerLen, 0.23]} />
            <meshStandardMaterial map={bannerTex} roughness={0.6} {...mats.base} />
          </mesh>
          <mesh position={[bannerC, 1.4, s * (W / 2 - 0.04)]}>
            <boxGeometry args={[bannerLen + 0.06, 0.035, 0.1]} />
            {mats.chrome}
          </mesh>
          {/* window rail, rolled curtain, fascia */}
          <mesh position={[cabinC, 1.66, s * (W / 2 - 0.06)]}>
            <boxGeometry args={[cabinLen - 0.3, 0.03, 0.03]} />
            {mats.chrome}
          </mesh>
          <mesh position={[cabinC, 1.94, s * (W / 2 - 0.06)]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.055, 0.055, cabinLen - 0.4, 10]} />
            {mats.paintOf("#d8c9a0")}
          </mesh>
          <mesh position={[cabinC, 2.03, s * (W / 2 - 0.05)]}>
            <boxGeometry args={[cabinLen, 0.1, 0.1]} />
            {mats.paint}
          </mesh>
          {/* window posts */}
          {winX.map((x) => (
            <mesh key={x} position={[x, 1.72, s * (W / 2 - 0.05)]}>
              <boxGeometry args={[0.07, 0.66, 0.07]} />
              {mats.paint}
            </mesh>
          ))}
        </group>
      ))}

      {/* benches and backrests */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[cabinC, 0.98, s * 0.66]}>
            <boxGeometry args={[cabinLen - 0.5, 0.08, 0.44]} />
            {mats.paintOf("#7b5a3a")}
          </mesh>
          <mesh position={[cabinC, 1.27, s * 0.88]}>
            <boxGeometry args={[cabinLen - 0.5, 0.42, 0.05]} />
            {mats.paintOf("#6a4c30")}
          </mesh>
        </group>
      ))}
      <mesh position={[cabinC, 0.64, 0]}>
        <boxGeometry args={[cabinLen, 0.08, W - 0.1]} />
        {mats.dark}
      </mesh>
      <mesh position={[-len / 2, 0.38, 0]}>
        <boxGeometry args={[len - 0.5, 0.14, W - 0.5]} />
        {mats.dark}
      </mesh>
      <Passengers count={passengers} cabinLen={cabinLen} mats={mats} len={len} />

      {/* ---- cab: windshield, A-pillars, name board ---- */}
      <mesh position={[-1.74, 1.7, 0]} rotation={[0, 0, 0.1]}>
        <boxGeometry args={[0.035, 0.62, W - 0.48]} />
        {mats.glass}
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[-1.74, 1.7, s * (W / 2 - 0.2)]} rotation={[0, 0, 0.1]}>
          <boxGeometry args={[0.09, 0.7, 0.09]} />
          {mats.paint}
        </mesh>
      ))}
      <mesh position={[-1.74, 1.31, 0]}>
        <boxGeometry args={[0.1, 0.08, W - 0.1]} />
        {mats.paint}
      </mesh>
      <mesh position={[-1.74, 2.04, 0]}>
        <boxGeometry args={[0.16, 0.1, W]} />
        {mats.paint}
      </mesh>
      {/* sloping name board above the windshield */}
      <group position={[-1.6, 2.33, 0]} rotation={[0, 0, 0.28]}>
        <mesh>
          <boxGeometry args={[0.1, 0.42, W - 0.3]} />
          {mats.paint}
        </mesh>
        <mesh position={[0.056, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[W - 0.4, 0.34]} />
          <meshStandardMaterial map={signTex} roughness={0.55} {...mats.base} />
        </mesh>
      </group>

      {/* ---- roof ---- */}
      <mesh geometry={roof} position={[roofC, 2.07, 0]}>
        {mats.paintOf("#e9e3d2")}
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[roofC, 2.09, s * (W / 2 + 0.07)]}>
          <boxGeometry args={[roofLen, 0.035, 0.03]} />
          {mats.chrome}
        </mesh>
      ))}
      {[-0.55, 0, 0.55].map((z) => (
        <mesh key={z} position={[roofC, 2.36, z]}>
          <boxGeometry args={[roofLen - 0.4, 0.025, 0.025]} />
          {mats.chrome}
        </mesh>
      ))}

      {/* ---- rear: open doorway between two painted posts, step, plate, chrome bumper ---- */}
      {[-1, 1].map((s) => (
        <group key={s}>
          {/* rear post: body panel with a stripe and two stacked tail lamps */}
          <mesh position={[-len + 0.06, 1.25, s * (W / 2 - 0.17)]}>
            <boxGeometry args={[0.16, 1.5, 0.3]} />
            {mats.paint}
          </mesh>
          <mesh position={[-len - 0.025, 1.0, s * (W / 2 - 0.17)]}>
            <boxGeometry args={[0.012, 0.06, 0.3]} />
            {gold}
          </mesh>
          <mesh position={[-len - 0.03, 0.8, s * (W / 2 - 0.17)]}>
            <boxGeometry args={[0.04, 0.2, 0.13]} />
            {mats.red}
          </mesh>
          <mesh position={[-len - 0.03, 1.14, s * (W / 2 - 0.17)]}>
            <boxGeometry args={[0.04, 0.2, 0.13]} />
            {mats.red}
          </mesh>
          <mesh position={[-len - 0.03, 1.4, s * (W / 2 - 0.17)]}>
            <boxGeometry args={[0.04, 0.1, 0.13]} />
            {mats.paintOf("#d98a2b")}
          </mesh>
          {/* chrome grab rails flanking the doorway */}
          {[0.6, 0.72].map((z) => (
            <mesh key={z} position={[-len - 0.02, 1.3, s * z]}>
              <cylinderGeometry args={[0.022, 0.022, 1.7, 8]} />
              {mats.chrome}
            </mesh>
          ))}
        </group>
      ))}
      {/* lintel over the doorway, and the rail along it */}
      <mesh position={[-len + 0.06, 2.02, 0]}>
        <boxGeometry args={[0.16, 0.12, W - 0.1]} />
        {mats.paint}
      </mesh>
      <mesh position={[-len - 0.02, 1.9, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.02, 0.02, W - 0.7, 8]} />
        {mats.chrome}
      </mesh>
      {/* lower rear panel with the plate */}
      <mesh position={[-len + 0.04, 0.62, 0]}>
        <boxGeometry args={[0.1, 0.34, W - 0.5]} />
        {mats.dark}
      </mesh>
      <mesh position={[-len - 0.015, 0.62, 0]}>
        <boxGeometry args={[0.02, 0.16, 0.5]} />
        {mats.paintOf("#f2c230")}
      </mesh>
      {/* diamond-plate step */}
      <mesh position={[-len - 0.17, 0.44, 0]}>
        <boxGeometry args={[0.34, 0.05, W - 0.5]} />
        {mats.paintOf("#8d9299")}
      </mesh>
      {/* triple chrome bumper tubes */}
      {[0.22, 0.31, 0.4].map((y, k) => (
        <mesh key={y} position={[-len - 0.2 - (k === 1 ? 0.02 : 0), y, 0]}>
          <boxGeometry args={[0.05, 0.05, W + 0.02]} />
          {mats.chrome}
        </mesh>
      ))}

      <Mirrors x={-1.75} y={1.6} half={W / 2 + 0.02} mats={mats} />
      {wx.map((x) => (
        <WheelWell key={`w${x}`} x={x} r={0.45} width={W - 0.06} mats={mats} />
      ))}
      {wx.map((x) =>
        [-1, 1].map((s) => (
          <Wheel key={`${x}${s}`} x={x} z={s * (W / 2 - 0.1)} r={0.45} w={0.3} mats={mats} />
        )),
      )}
    </>
  );
}

// Rider on a motorcycle, in the bike's x-y side plane. All points are [x, y].
function Rider({
  hip,
  sh,
  head,
  knee,
  foot,
  grip,
  helmet,
  jacket,
  mats,
}: {
  hip: Pt;
  sh: Pt;
  head: Pt;
  knee: Pt;
  foot: Pt;
  grip: Pt;
  helmet: string;
  jacket: string;
  mats: Mats;
}) {
  const jk = mats.paintOf(jacket);
  const jn = mats.paintOf("#1c2733");
  return (
    <>
      <Strip a={hip} b={sh} z={0} t={0.3} d={0.4}>
        {jk}
      </Strip>
      {/* shoulders and neck */}
      <mesh position={[sh[0], sh[1] - 0.02, 0]}>
        <boxGeometry args={[0.2, 0.14, 0.46]} />
        {jk}
      </mesh>
      <mesh position={[(sh[0] + head[0]) / 2, (sh[1] + head[1]) / 2 - 0.02, 0]}>
        <cylinderGeometry args={[0.07, 0.08, 0.2, 10]} />
        {mats.paintOf("#d9a577")}
      </mesh>
      {/* helmet with a dark visor on the front */}
      <mesh position={[head[0], head[1], 0]} scale={[1.05, 1.08, 0.95]}>
        <sphereGeometry args={[0.2, 18, 14]} />
        {mats.paintOf(helmet)}
      </mesh>
      <mesh position={[head[0] + 0.15, head[1] + 0.01, 0]} scale={[0.55, 0.7, 1.15]}>
        <sphereGeometry args={[0.16, 14, 12]} />
        {mats.glass}
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Strip a={[sh[0], sh[1] - 0.06]} b={[(sh[0] + grip[0]) / 2 + 0.02, (sh[1] + grip[1]) / 2 - 0.1]} z={s * 0.27} t={0.095} d={0.095}>
            {jk}
          </Strip>
          <Strip a={[(sh[0] + grip[0]) / 2 + 0.02, (sh[1] + grip[1]) / 2 - 0.1]} b={grip} z={s * 0.285} t={0.085} d={0.085}>
            {jk}
          </Strip>
          <mesh position={[grip[0], grip[1], s * 0.28]}>
            <sphereGeometry args={[0.05, 8, 8]} />
            {mats.dark}
          </mesh>
          <Strip a={[hip[0], hip[1] - 0.03]} b={knee} z={s * 0.17} t={0.16} d={0.15}>
            {jn}
          </Strip>
          <Strip a={knee} b={foot} z={s * 0.18} t={0.13} d={0.13}>
            {jn}
          </Strip>
          <mesh position={[foot[0] + 0.07, foot[1] - 0.02, s * 0.18]}>
            <boxGeometry args={[0.26, 0.1, 0.12]} />
            {mats.dark}
          </mesh>
        </group>
      ))}
    </>
  );
}

// Underbone (step-through) and sport motorcycles. The front end is built to read head-on: a
// proper nose with lamp, turn signals, fork, fender and wheel, with the rider sitting well back.
function Motorcycle({ len, color, mats, sport = false }: { len: number; color: string; mats: Mats; sport?: boolean }) {
  const fr = sport ? 0.31 : 0.3;
  const fx = sport ? -0.42 : -0.38;
  const rx = -(len - (sport ? 0.42 : 0.4));
  const rr = fr;
  const { frontFender, rearFender, nose } = useMemo(() => {
    const noseG = extrude(
      [
        [0.06, 0.8],
        [-0.06, 0.96],
        [-0.3, 1.06],
        [-0.52, 1.0],
        [-0.5, 0.5],
        [-0.12, 0.56],
        [0.04, 0.68],
      ],
      0.34,
      0.04,
    );
    return {
      frontFender: sector(fr + 0.03, fr + 0.055, 0.3, 2.4, 0.13),
      rearFender: sector(rr + 0.035, rr + 0.06, 0.1, 1.9, 0.16),
      nose: noseG,
    };
  }, [fr, rr]);
  useEffect(
    () => () => {
      frontFender.dispose();
      rearFender.dispose();
      nose.dispose();
    },
    [frontFender, rearFender, nose],
  );
  const paint = mats.paintOf(color);
  const amber = <meshBasicMaterial color="#ff9a1f" {...mats.base} />;
  const head: Pt = [fx - 0.2, 1.0];
  const hip: Pt = sport ? [-1.2, 0.86] : [-1.28, 0.9];

  return (
    <>
      <Wheel x={fx} z={0} r={fr} w={sport ? 0.12 : 0.1} mats={mats} alloy />
      <Wheel x={rx} z={0} r={rr} w={sport ? 0.19 : 0.12} mats={mats} alloy />
      <mesh position={[fx, fr, 0]} geometry={frontFender}>
        {paint}
      </mesh>
      <mesh position={[rx, rr, 0]} geometry={rearFender}>
        {paint}
      </mesh>

      {/* fork: chrome sliders under black tubes, steering head, bar */}
      {[-0.075, 0.075].map((z) => (
        <group key={z}>
          <Strip a={[fx, fr]} b={[fx - 0.09, 0.62]} z={z} t={0.045} d={0.045}>
            {mats.chrome}
          </Strip>
          <Strip a={[fx - 0.09, 0.62]} b={head} z={z} t={0.05} d={0.05}>
            {mats.dark}
          </Strip>
        </group>
      ))}
      <mesh position={[head[0] - 0.02, head[1] + 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.028, 0.028, sport ? 0.5 : 0.62, 10]} />
        {mats.dark}
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[head[0] - 0.02, head[1] + 0.02, s * (sport ? 0.27 : 0.33)]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.024, 0.024, 0.12, 8]} />
            {mats.dark}
          </mesh>
          {/* mirror on a stalk */}
          <Strip a={[head[0] - 0.02, head[1] + 0.04]} b={[head[0] - 0.12, head[1] + 0.3]} z={s * 0.3} t={0.012} d={0.012}>
            {mats.dark}
          </Strip>
          <mesh position={[head[0] - 0.12, head[1] + 0.32, s * 0.3]}>
            <boxGeometry args={[0.03, 0.09, 0.13]} />
            {mats.dark}
          </mesh>
          {/* amber turn signals */}
          <mesh position={[fx - (sport ? 0.2 : 0.1), sport ? 0.86 : 0.98, s * 0.2]}>
            <sphereGeometry args={[0.035, 8, 8]} />
            {amber}
          </mesh>
        </group>
      ))}

      {sport ? (
        <>
          {/* full fairing nose with twin lamps and a screen */}
          <mesh geometry={nose} position={[fx + 0.0, 0, 0]}>
            {paint}
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[fx + 0.065, 0.86, s * 0.1]} rotation={[0, 0, 0.6]}>
              <boxGeometry args={[0.05, 0.075, 0.14]} />
              {mats.lamp}
            </mesh>
          ))}
          <Strip a={[fx - 0.3, 1.05]} b={[fx - 0.52, 1.3]} z={0} t={0.015} d={0.3}>
            {mats.glass}
          </Strip>
          {/* tank, belly pan, tail cowl */}
          <mesh position={[-0.98, 1.0, 0]} scale={[0.36, 0.13, 0.17]}>
            <sphereGeometry args={[1, 18, 12]} />
            {paint}
          </mesh>
          <mesh position={[-0.9, 0.4, 0]}>
            <boxGeometry args={[0.7, 0.26, 0.3]} />
            {mats.dark}
          </mesh>
          <mesh position={[-1.7, 0.7, 0]}>
            <boxGeometry args={[0.6, 0.18, 0.14]} />
            {mats.dark}
          </mesh>
          <Strip a={[-1.4, 0.84]} b={[-len + 0.1, 0.93]} z={0} t={0.13} d={0.22}>
            {paint}
          </Strip>
          <mesh position={[-len + 0.06, 0.96, 0]}>
            <boxGeometry args={[0.04, 0.06, 0.16]} />
            {mats.red}
          </mesh>
          <mesh position={[-1.25, 0.82, 0]}>
            <boxGeometry args={[0.5, 0.08, 0.26]} />
            {mats.dark}
          </mesh>
          {/* under-seat exhaust, swingarm and shock */}
          <mesh position={[-1.65, 0.55, 0.15]} rotation={[0, 0, 0.35]}>
            <cylinderGeometry args={[0.055, 0.045, 0.5, 10]} />
            {mats.chrome}
          </mesh>
          <Strip a={[rx, rr]} b={[-1.1, 0.38]} z={0.1} t={0.08} d={0.06}>
            {mats.dark}
          </Strip>
        </>
      ) : (
        <>
          {/* round headlight in a body-coloured cowl, leg shield behind the front wheel */}
          <mesh position={[fx - 0.17, 0.95, 0]} scale={[0.95, 1.15, 1.45]}>
            <sphereGeometry args={[0.14, 16, 12]} />
            {paint}
          </mesh>
          <mesh position={[fx - 0.04, 0.95, 0]} scale={[0.5, 1, 1]}>
            <sphereGeometry args={[0.11, 14, 12]} />
            {mats.lamp}
          </mesh>
          <mesh position={[fx - 0.3, 0.65, 0]} rotation={[0, 0, -0.26]}>
            <boxGeometry args={[0.07, 0.62, 0.4]} />
            {paint}
          </mesh>
          {/* floor, engine and chain cover, body side covers, seat, tail */}
          <mesh position={[-0.95, 0.27, 0]}>
            <boxGeometry args={[0.55, 0.04, 0.34]} />
            {mats.dark}
          </mesh>
          <mesh position={[-1.1, 0.4, 0]}>
            <boxGeometry args={[0.34, 0.3, 0.26]} />
            {mats.dark}
          </mesh>
          <mesh position={[-1.02, 0.6, 0]} rotation={[0, 0, -0.35]}>
            <boxGeometry args={[0.14, 0.3, 0.22]} />
            {mats.dark}
          </mesh>
          <mesh position={[-1.35, 0.62, 0]}>
            <boxGeometry args={[0.6, 0.3, 0.3]} />
            {paint}
          </mesh>
          <mesh position={[-1.32, 0.82, 0]}>
            <boxGeometry args={[0.66, 0.1, 0.28]} />
            {mats.dark}
          </mesh>
          <mesh position={[rx - 0.08, 0.66, 0]} rotation={[0, 0, -0.12]}>
            <boxGeometry args={[0.5, 0.05, 0.2]} />
            {paint}
          </mesh>
          <mesh position={[-len + 0.1, 0.72, 0]}>
            <boxGeometry args={[0.05, 0.07, 0.16]} />
            {mats.red}
          </mesh>
          <Strip a={[-1.5, 0.94]} b={[-1.8, 0.9]} z={0.15} t={0.025} d={0.025}>
            {mats.chrome}
          </Strip>
          <Strip a={[-1.5, 0.94]} b={[-1.8, 0.9]} z={-0.15} t={0.025} d={0.025}>
            {mats.chrome}
          </Strip>
          <Strip a={[rx, rr]} b={[-1.15, 0.36]} z={0.11} t={0.07} d={0.05}>
            {mats.dark}
          </Strip>
          <Strip a={[rx + 0.12, 0.3]} b={[-1.4, 0.74]} z={0.16} t={0.05} d={0.05}>
            {mats.chrome}
          </Strip>
          <mesh position={[-1.55, 0.26, 0.17]} rotation={[0, 0, Math.PI / 2 + 0.06]}>
            <cylinderGeometry args={[0.055, 0.045, 0.6, 12]} />
            {mats.chrome}
          </mesh>
        </>
      )}
      <mesh position={[-len + (sport ? 0.1 : 0.14), 0.58, 0]}>
        <boxGeometry args={[0.02, 0.12, 0.2]} />
        {mats.white}
      </mesh>

      {sport ? (
        <Rider
          hip={hip}
          sh={[-0.98, 1.3]}
          head={[-0.84, 1.45]}
          knee={[-0.88, 0.8]}
          foot={[-1.06, 0.36]}
          grip={[head[0] - 0.02, head[1] + 0.02]}
          helmet="#e8e8ec"
          jacket="#c8452d"
          mats={mats}
        />
      ) : (
        <Rider
          hip={hip}
          sh={[-1.14, 1.36]}
          head={[-1.04, 1.62]}
          knee={[-0.98, 0.8]}
          foot={[-0.9, 0.32]}
          grip={[head[0] - 0.02, head[1] + 0.02]}
          helmet="#f2b33d"
          jacket="#d9772b"
          mats={mats}
        />
      )}
    </>
  );
}

// Harley-Davidson Sportster Iron 1200 style cruiser, built from a photograph: long low stance,
// raked fork, teardrop tank with blue stripes, exposed V-twin with a round air cleaner, black
// shotgun exhausts, solo seat, bikini fairing and black spoked wheels.

function sector(r0: number, r1: number, a0: number, a1: number, depth: number) {
  const sh = new THREE.Shape();
  sh.absarc(0, 0, r1, a0, a1, false);
  sh.absarc(0, 0, r0, a1, a0, true);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

function Cruiser({ len, color, mats }: { len: number; color: string; mats: Mats }) {
  const fr = 0.34;
  const rr = 0.32;
  const fx = -0.5;
  const rx = -2.02;
  const { frontFender, rearFender, stripes } = useMemo(() => {
    const st = canvasTex(256, 64, (g) => {
      g.clearRect(0, 0, 256, 64);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? "#59a8ff" : "#2b6fe0";
        g.beginPath();
        g.moveTo(0, 8 + i * 7);
        g.lineTo(256, 2 + i * 6);
        g.lineTo(256, 5 + i * 6);
        g.lineTo(0, 12 + i * 7);
        g.fill();
      }
    });
    return {
      frontFender: sector(fr + 0.035, fr + 0.06, 0.35, 2.55, 0.15),
      rearFender: sector(rr + 0.04, rr + 0.065, 0.1, 1.95, 0.22),
      stripes: st,
    };
  }, []);
  useEffect(
    () => () => {
      frontFender.dispose();
      rearFender.dispose();
      stripes.dispose();
    },
    [frontFender, rearFender, stripes],
  );
  const black = mats.paintOf(color);
  const wheelMats: Mats = { ...mats, rim: mats.paintOf("#3a3e44"), chrome: mats.paintOf("#3a3e44") };
  const amber = <meshBasicMaterial color="#ff9a1f" {...mats.base} />;
  const forkTop: Pt = [fx - 0.34, 1.02];

  return (
    <>
      <Wheel x={fx} z={0} r={fr} w={0.12} mats={wheelMats} alloy />
      <Wheel x={rx} z={0} r={rr} w={0.18} mats={wheelMats} alloy />
      {/* brake discs */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[fx, fr, s * 0.075]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.008, 20]} />
          {mats.chrome}
        </mesh>
      ))}
      <mesh position={[fx, fr, 0]} geometry={frontFender}>
        {black}
      </mesh>
      <mesh position={[rx, rr, 0]} geometry={rearFender}>
        {black}
      </mesh>

      {/* raked fork with rubber gaiters, triple clamp, risers and bar */}
      {[-0.1, 0.1].map((z) => (
        <group key={z}>
          <Strip a={[fx, fr]} b={[fx - 0.17, 0.68]} z={z} t={0.05} d={0.05}>
            {mats.dark}
          </Strip>
          <Strip a={[fx - 0.17, 0.68]} b={forkTop} z={z} t={0.04} d={0.04}>
            {mats.chrome}
          </Strip>
          <Strip a={[fx - 0.08, 0.5]} b={[fx - 0.15, 0.66]} z={z} t={0.07} d={0.07}>
            {mats.dark}
          </Strip>
        </group>
      ))}
      <mesh position={[forkTop[0], forkTop[1], 0]}>
        <boxGeometry args={[0.07, 0.05, 0.3]} />
        {mats.dark}
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[forkTop[0] - 0.04, 1.08, s * 0.14]}>
            <cylinderGeometry args={[0.02, 0.02, 0.14, 8]} />
            {mats.chrome}
          </mesh>
          <mesh position={[forkTop[0] - 0.12, 1.13, s * 0.34]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 0.14, 10]} />
            {mats.dark}
          </mesh>
          {/* mirror on a stalk, amber indicator */}
          <Strip a={[forkTop[0] - 0.1, 1.16]} b={[forkTop[0] - 0.2, 1.4]} z={s * 0.4} t={0.012} d={0.012}>
            {mats.dark}
          </Strip>
          <mesh position={[forkTop[0] - 0.2, 1.42, s * 0.4]}>
            <boxGeometry args={[0.03, 0.09, 0.12]} />
            {mats.dark}
          </mesh>
          <mesh position={[forkTop[0] + 0.0, 1.0, s * 0.2]}>
            <sphereGeometry args={[0.03, 8, 8]} />
            {amber}
          </mesh>
        </group>
      ))}
      <mesh position={[forkTop[0] - 0.12, 1.13, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 0.74, 8]} />
        {mats.dark}
      </mesh>
      {/* headlight with a bikini fairing */}
      <mesh position={[fx - 0.1, 0.98, 0]} scale={[1.1, 1, 1]}>
        <sphereGeometry args={[0.15, 14, 12]} />
        {mats.dark}
      </mesh>
      <mesh position={[fx - 0.03, 0.98, 0]} scale={[0.35, 1, 1]}>
        <sphereGeometry args={[0.125, 16, 12]} />
        {mats.lamp}
      </mesh>
      <mesh position={[fx - 0.005, 0.98, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.135, 0.016, 8, 24]} />
        {mats.chrome}
      </mesh>
      <mesh position={[fx - 0.12, 1.1, 0]} rotation={[0, 0, -0.5]} scale={[0.45, 1, 1.2]}>
        <sphereGeometry args={[0.17, 14, 12]} />
        {black}
      </mesh>
      {/* instrument pod */}
      <mesh position={[forkTop[0] - 0.05, 1.13, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.05, 12]} />
        {mats.dark}
      </mesh>

      {/* teardrop tank with the blue stripes */}
      <mesh position={[-1.02, 1.0, 0]} scale={[0.34, 0.17, 0.18]}>
        <sphereGeometry args={[1, 20, 14]} />
        {black}
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[-1.0, 1.0, s * 0.182]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}>
          <planeGeometry args={[0.46, 0.115]} />
          <meshBasicMaterial map={stripes} transparent opacity={mats.base.opacity} depthWrite={false} />
        </mesh>
      ))}

      {/* V-twin: crankcase, two finned cylinders, pushrod tubes, round air cleaner */}
      <mesh position={[-1.05, 0.46, 0]}>
        <boxGeometry args={[0.44, 0.3, 0.34]} />
        {mats.dark}
      </mesh>
      {[[-0.93, 0.34], [-1.18, -0.34]].map(([x, tilt]) => (
        <group key={x} position={[x, 0.66, 0]} rotation={[0, 0, tilt]}>
          <mesh>
            <boxGeometry args={[0.15, 0.34, 0.3]} />
            {mats.dark}
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[0.05, 0.02, s * 0.1]}>
              <cylinderGeometry args={[0.012, 0.012, 0.36, 6]} />
              {mats.chrome}
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[-1.05, 0.82, 0.2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.1, 0.1, 0.07, 20]} />
        {mats.dark}
      </mesh>
      <mesh position={[-1.05, 0.82, 0.238]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.095, 0.01, 6, 20]} />
        {mats.chrome}
      </mesh>

      {/* black shotgun exhausts: header, pipe and long muffler */}
      {[0.15, 0.2].map((z, i) => (
        <group key={z}>
          <mesh position={[-0.88 - i * 0.2, 0.46, z]}>
            <cylinderGeometry args={[0.035, 0.035, 0.3, 8]} />
            {mats.dark}
          </mesh>
          <mesh position={[-1.5 - i * 0.2, 0.3 + i * 0.03, z]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[i ? 0.065 : 0.045, i ? 0.065 : 0.045, 1.2 - i * 0.2, 12]} />
            {mats.dark}
          </mesh>
        </group>
      ))}

      {/* frame, rear coil-over shocks, battery cover, solo seat, tail */}
      <mesh position={[-1.5, 0.55, 0]}>
        <boxGeometry args={[0.7, 0.12, 0.2]} />
        {mats.dark}
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Strip a={[rx + 0.04, 0.32]} b={[rx + 0.2, 0.66]} z={s * 0.2} t={0.06} d={0.06}>
            {mats.dark}
          </Strip>
          <Strip a={[rx + 0.06, 0.36]} b={[rx + 0.17, 0.6]} z={s * 0.2} t={0.075} d={0.075}>
            {mats.chrome}
          </Strip>
          <mesh position={[-1.55, 0.6, s * 0.15]}>
            <boxGeometry args={[0.32, 0.2, 0.05]} />
            {black}
          </mesh>
        </group>
      ))}
      <mesh position={[-1.45, 0.8, 0]}>
        <boxGeometry args={[0.52, 0.08, 0.3]} />
        {mats.dark}
      </mesh>
      <mesh position={[-1.27, 0.86, 0]}>
        <boxGeometry args={[0.12, 0.08, 0.26]} />
        {mats.dark}
      </mesh>
      <mesh position={[-len + 0.1, 0.66, 0]}>
        <boxGeometry args={[0.05, 0.05, 0.12]} />
        {mats.red}
      </mesh>

      {/* rider: upright in a leather jacket, arms to the bar, legs forward to the pegs */}
      <Rider
        hip={[-1.45, 0.9]}
        sh={[-1.38, 1.42]}
        head={[-1.3, 1.68]}
        knee={[-1.0, 0.8]}
        foot={[-0.95, 0.34]}
        grip={[forkTop[0] - 0.12, 1.13]}
        helmet="#d8d2c0"
        jacket="#5a3d2b"
        mats={mats}
      />
    </>
  );
}

export function Vehicle({
  type,
  color,
  opacity = 1,
  rig,
  passengers = 0,
}: {
  type: VehicleId;
  color: string;
  opacity?: number;
  rig?: VehicleRig;
  passengers?: number;
}) {
  const { lengthM: len, shape } = VEHICLES[type];
  const t = opacity < 1;
  const base = { transparent: t, opacity } as const;

  // Tail-lamp material is shared by every lamp and recoloured when the brakes are applied.
  const redMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: TAIL_DIM, transparent: t, opacity }),
    [t, opacity],
  );
  useEffect(() => () => redMat.dispose(), [redMat]);
  // Soft red pool of light on the road behind the vehicle (a cheap stand-in for a light).
  const glowMat = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c),
      color: 0xff2a2a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }, []);
  useEffect(
    () => () => {
      glowMat.map?.dispose();
      glowMat.dispose();
    },
    [glowMat],
  );
  useFrame(() => {
    const on = !!rig?.brakeRef.current;
    redMat.color.setHex(on ? TAIL_BRIGHT : TAIL_DIM);
    glowMat.setValues({ opacity: on ? 0.85 * opacity : 0 });
  });

  const mats = useMemo<Mats>(() => {
    const paintOf = (c: string) => (
      <meshPhysicalMaterial
        color={c}
        metalness={0.05}
        roughness={0.42}
        clearcoat={1}
        clearcoatRoughness={0.15}
        {...base}
      />
    );
    const plain = (c: string, roughness = 0.7, metalness = 0.1) => (
      <meshStandardMaterial color={c} roughness={roughness} metalness={metalness} {...base} />
    );
    return {
      paint: paintOf(color),
      paintOf,
      glass: (
        <meshStandardMaterial color="#1c2a3a" roughness={0.1} metalness={0.3} {...base} />
      ),
      dark: plain("#121416", 0.85),
      chrome: plain("#b9c0c8", 0.3, 0.7),
      tire: plain("#0e0f11", 0.95, 0),
      rim: plain("#9ea6af", 0.35, 0.7),
      red: <primitive object={redMat} attach="material" />,
      lamp: <meshBasicMaterial color="#fff3cf" {...base} />,
      white: plain("#f2f2f2", 0.6),
      blue: <meshBasicMaterial color="#5ab6ff" {...base} />,
      base,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, t, opacity, redMat]);

  return (
    <RigContext.Provider value={rig ?? null}>
    <group>
      <mesh position={[-len - 1.1, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[4.2, 3.4]} />
        <primitive object={glowMat} attach="material" />
      </mesh>
      {/* soft contact shadow */}
      <mesh position={[-len / 2, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[len + 0.6, shape === "motorcycle" ? 0.9 : 2.4]} />
        <meshBasicMaterial color="#000" transparent opacity={0.3 * opacity} />
      </mesh>
      {(type === "corolla" || type === "vios" || type === "camry" || type === "crv" || type === "modelY") && (
        <ToyotaSedan model={type} len={len} mats={mats} />
      )}
      {shape === "sedan" && type !== "corolla" && type !== "vios" && type !== "camry" && (
        <Sedan len={len} id={type} mats={mats} />
      )}
      {shape === "pickup" && type === "hilux" && <Hilux len={len} mats={mats} />}
      {shape === "pickup" && type === "raptor" && <Raptor len={len} mats={mats} />}
      {shape === "pickup" && type !== "hilux" && type !== "raptor" && <Pickup len={len} mats={mats} />}
      {shape === "jeepney" && type !== "modernJeepney" && <Jeepney len={len} mats={mats} passengers={passengers} />}
      {shape === "jeepney" && type === "modernJeepney" && <ModernJeepney len={len} mats={mats} passengers={passengers} />}
      {shape === "motorcycle" && type === "cruiser" && <Cruiser len={len} color={color} mats={mats} />}
      {shape === "motorcycle" && type !== "cruiser" && <Motorcycle len={len} color={color} mats={mats} sport={type === "sportbike"} />}
    </group>
    </RigContext.Provider>
  );
}
