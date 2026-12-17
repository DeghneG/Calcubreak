"use client";

import MudSplash from "./MudSplash";
import { Concrete } from "./concrete";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, PerformanceMonitor } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Vehicle } from "./Vehicles";
import Scenery from "./Scenery";
import Studio, { STUDIO_BG, StudioFloor } from "./Studio";
import Sky, { SUN_DIR } from "./Sky";
import {
  SURFACES,
  VEHICLES,
  brakeInputFor,
  CONDITIONS,
  positionAt,
  speedAtKmh,
  stoppingDistances,
  type BrakeInput,
  type ConditionId,
  type MudDepth,
  type SurfaceId,
  type VehicleId,
} from "@/lib/physics";

export type Pov = "chase" | "side" | "front" | "top" | "driver";

export type Phase = "idle" | "approach" | "reacting" | "braking" | "done";

export type MapId = "road" | "studio";

export type SceneProps = {
  mudDepth?: MudDepth; // how deep the mud is on a muddy road
  map?: MapId; // Map 1 is the country road, Map 2 is a photo studio
  vehicle: VehicleId;
  condition: ConditionId; // age and wear: tyres, brakes and paint
  surface: SurfaceId;
  compareSurface: SurfaceId; // the left lane's road when compare mode is on
  compareCondition: ConditionId; // the left lane vehicle's tyres and brakes when compare mode is on
  speedKmh: number;
  massKg: number; // total mass: kerb + payload
  passengers: number; // visible people (jeepney only)
  reactionS: number;
  pedal: number; // brake pedal pressure 0..1
  abs: boolean;
  gradePct: number;
  obstacleM: number; // fixed position of the obstacle, metres from the start line
  startM: number; // where on the road the driver reacts and brakes
  onPickStart: (m: number) => void;
  showGhost: boolean;
  slowMo: boolean;
  closeUp: boolean;
  pov: Pov;
  zoom?: number; // 1 = normal; above 1 moves the camera in, below 1 moves it out
  speedoRef?: React.RefObject<HTMLElement | null>; // live speed readout for the driver HUD
  gapHudRef?: React.RefObject<HTMLElement | null>; // live gap readout for the driver HUD
  runId: number; // 0 = idle, increments on every Start press
  onPhase: (p: Phase) => void;
};

const UP_NORMAL = new THREE.Vector3(0, 1, 0);
const UP_TOP = new THREE.Vector3(0, 0, -1);
const ROAD_W = 8;
const LANE_Z = 1.9;

// Photographed asphalt, tiled along the lane. The photo is grey, so each surface tints it
// (the values are multipliers: above 1 brightens).
const ROAD_TINT: Record<SurfaceId, [number, number, number]> = {
  dry: [1.9, 1.9, 1.95],
  wet: [1.0, 1.1, 1.3],
  muddy: [1.5, 1.35, 1.2], // the mud photo is already brown, so this only lifts it a little
};
// Mud looks lighter and drier when thin, and darker, wetter and glossier when deep.
const MUD_LOOK: Record<MudDepth, { tint: [number, number, number]; roughness: number }> = {
  thin: { tint: [1.8, 1.6, 1.45], roughness: 0.9 },
  medium: { tint: [1.5, 1.35, 1.2], roughness: 0.8 },
  deep: { tint: [1.0, 0.85, 0.7], roughness: 0.4 },
};
function useRoadTexture(src: string, tileM: number) {
  return useMemo(() => {
    const t = new THREE.TextureLoader().load(src);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    t.repeat.set(340 / tileM, ROAD_W / tileM);
    t.anisotropy = 8;
    return t;
  }, [src, tileM]);
}

// One half (or all) of the road surface. Halves are clipped at the centre line, so the left half
// can be dry while the right half is wet.
function RoadHalf({ surface, side, mudDepth = "medium" }: { surface: SurfaceId; side: -1 | 0 | 1; mudDepth?: MudDepth }) {
  const asphalt = useRoadTexture("/asphalt.jpg", 3.2);
  const mud = useRoadTexture("/mud.jpg", 1.8);
  const planes = useMemo(
    () => (side === 0 ? [] : [new THREE.Plane(new THREE.Vector3(0, 0, side), 0)]),
    [side],
  );
  return (
    <mesh position={[100, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[340, ROAD_W]} />
      <meshStandardMaterial
        map={surface === "muddy" ? mud : asphalt}
        color={surface === "muddy" ? MUD_LOOK[mudDepth].tint : ROAD_TINT[surface]}
        roughness={surface === "wet" ? 0.35 : surface === "muddy" ? MUD_LOOK[mudDepth].roughness : 0.95}
        clippingPlanes={planes}
      />
    </mesh>
  );
}

function Road({ surface, leftSurface, split, mudDepth }: { surface: SurfaceId; leftSurface: SurfaceId; split: boolean; mudDepth?: MudDepth }) {
  const dashes = Array.from({ length: 50 }, (_, i) => -50 + i * 6);
  const ticks = Array.from({ length: 22 }, (_, i) => i * 10);
  // Roadside reflector posts every 5 m: they streak past and make speed readable.
  const posts = Array.from({ length: 30 }, (_, i) => i * 5 - 10).flatMap(
    (x) => [[x, -(ROAD_W / 2 + 0.6)], [x, ROAD_W / 2 + 0.6]] as const,
  );
  return (
    <group>
      {split ? (
        <>
          <RoadHalf surface={leftSurface} side={-1} mudDepth={mudDepth} />
          <RoadHalf surface={surface} side={1} mudDepth={mudDepth} />
        </>
      ) : (
        <RoadHalf surface={surface} side={0} mudDepth={mudDepth} />
      )}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[100, 0.01, side * (ROAD_W / 2 - 0.2)]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[340, 0.12]} />
          <meshBasicMaterial color="#d9d9d9" />
        </mesh>
      ))}
      {dashes.map((x) => (
        <mesh key={x} position={[x, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[2.6, 0.14]} />
          <meshBasicMaterial color="#f2b33d" />
        </mesh>
      ))}
      {posts.map(([x, z]) => (
        <group key={`${x}${z}`} position={[x, 0, z]}>
          <mesh position={[0, 0.45, 0]}>
            <boxGeometry args={[0.1, 0.9, 0.1]} />
            <meshStandardMaterial color="#e8eaed" />
          </mesh>
          <mesh position={[0, 0.8, 0]}>
            <boxGeometry args={[0.12, 0.18, 0.12]} />
            <meshBasicMaterial color={z < 0 ? "#ff2a2a" : "#f2b33d"} />
          </mesh>
        </group>
      ))}
      {ticks.map((d) => (
        <group key={d}>
          <mesh position={[d, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[d % 50 === 0 ? 0.3 : 0.14, ROAD_W - 0.5]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={d % 50 === 0 ? 0.5 : 0.22} />
          </mesh>
          {d % 20 === 0 && d > 0 && d <= 100 && (
            <Html position={[d, 0.2, -ROAD_W / 2 - 0.8]} center style={{ pointerEvents: "none" }}>
              <span className="whitespace-nowrap rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white/80">
                {d} m
              </span>
            </Html>
          )}
        </group>
      ))}
    </group>
  );
}

// Falling rain: streaks live in world space and wrap around the camera, so they slip past
// as the camera moves (which is what makes speed read in the driver view).
function Rain({ side }: { side: "both" | "left" | "right" }) {
  const COUNT = 2600;
  const BOX = 70; // wrap width around the camera (m)
  const HEIGHT = 26;
  const geoRef = useRef<THREE.BufferGeometry>(null);
  const drops = useRef<{ x: number; y: number; z: number; v: number }[]>([]);

  useEffect(() => {
    drops.current = Array.from({ length: COUNT }, () => ({
      x: (Math.random() - 0.5) * BOX,
      y: Math.random() * HEIGHT,
      z: (Math.random() - 0.5) * BOX,
      v: 16 + Math.random() * 8,
    }));
    geoRef.current?.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3),
    );
  }, []);

  useFrame(({ camera }, delta) => {
    const geo = geoRef.current;
    const pos = geo?.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!pos || drops.current.length === 0) return;
    const dt = Math.min(delta, 0.05);
    const cx = camera.position.x;
    const cz = camera.position.z;
    const wrap = (v: number) => ((((v + BOX / 2) % BOX) + BOX) % BOX) - BOX / 2;
    for (let i = 0; i < COUNT; i++) {
      const d = drops.current[i];
      d.y -= d.v * dt;
      d.x -= 0.2 * d.v * dt; // light wind
      if (d.y < 0) d.y += HEIGHT;
      const x = cx + wrap(d.x - cx);
      const z = cz + wrap(d.z - cz);
      if ((side === "right" && z < 0) || (side === "left" && z > 0)) {
        pos.setXYZ(i * 2, x, d.y, z); // left (sunny) half: no rain, collapse the streak
        pos.setXYZ(i * 2 + 1, x, d.y, z);
        continue;
      }
      pos.setXYZ(i * 2, x, d.y, z);
      pos.setXYZ(i * 2 + 1, x + 0.18, d.y + 0.85, z);
    }
    pos.needsUpdate = true;
  });

  return (
    <lineSegments frustumCulled={false}>
      <bufferGeometry ref={geoRef} />
      <lineBasicMaterial color="#c4d8ff" transparent opacity={0.45} depthWrite={false} />
    </lineSegments>
  );
}

function Barrier({ x }: { x: number }) {
  const segs = [-2.8, -1.4, 0, 1.4, 2.8];
  return (
    <group position={[x + 0.25, 0, 0]}>
      {segs.map((z, i) => (
        <mesh key={z} position={[0, 0.55, z]}>
          <boxGeometry args={[0.35, 0.9, 1.4]} />
          <Concrete color={i % 2 ? "#f5f5f5" : "#c8452d"} rx={0.5} ry={0.5} />
        </mesh>
      ))}
      <Html position={[0, 1.7, 0]} center style={{ pointerEvents: "none" }}>
        <span className="whitespace-nowrap rounded bg-[#c8452d] px-2 py-0.5 text-xs font-semibold text-white">
          Obstacle
        </span>
      </Html>
    </group>
  );
}

const MAX_START = 100;

// Click anywhere on the road to choose where braking starts. Hover previews the spot.
function StartMarker({ startM, maxM, runId, onPick }: { startM: number; maxM: number; runId: number; onPick: (m: number) => void }) {
  const hover = useRef<THREE.Mesh>(null);
  const idle = runId === 0;
  const clampM = (x: number) => Math.min(Math.max(Math.round(x), 0), Math.max(maxM, 0));
  return (
    <>
      <mesh
        position={[130, 0.03, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(e) => {
          if (!idle || !hover.current) return;
          hover.current.visible = true;
          hover.current.position.x = clampM(e.point.x);
        }}
        onPointerOut={() => {
          if (hover.current) hover.current.visible = false;
        }}
        onClick={(e) => {
          if (!idle) return;
          e.stopPropagation();
          onPick(clampM(e.point.x));
        }}
      >
        <planeGeometry args={[260, ROAD_W]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh ref={hover} visible={false} position={[0, 0.05, 0]}>
        <boxGeometry args={[0.35, 0.02, ROAD_W - 0.4]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.45} />
      </mesh>
      <group position={[startM, 0, 0]}>
        <mesh position={[0, 0.045, 0]}>
          <boxGeometry args={[0.5, 0.02, ROAD_W]} />
          <meshBasicMaterial color="#ffc21a" />
        </mesh>
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[0, 0.9, sd * (ROAD_W / 2 + 0.3)]}>
            <boxGeometry args={[0.1, 1.8, 0.1]} />
            <meshBasicMaterial color="#ffc21a" />
          </mesh>
        ))}
        <Html position={[0, 2.2, -(ROAD_W / 2 + 0.3)]} center style={{ pointerEvents: "none" }}>
          <span className="whitespace-nowrap rounded bg-[#ffc21a] px-2 py-0.5 text-xs font-bold text-black shadow">
            BRAKE POINT · {Math.round(startM)} m
          </span>
        </Html>
      </group>
    </>
  );
}

// Paint ages: it fades, loses saturation and picks up a dusty, rust-brown cast.
function agedPaint(hex: string, condition: ConditionId): string {
  const w = CONDITIONS[condition].wear;
  if (w === 0) return hex;
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  const dull = new THREE.Color().setHSL(hsl.h, hsl.s * (1 - 0.55 * w), hsl.l * (1 - 0.18 * w) + 0.04 * w);
  return "#" + dull.lerp(new THREE.Color("#7a5a3e"), 0.3 * w).getHexString();
}

const RESULT_DELAY_S = 1; // pause between the vehicle stopping or crashing and the result appearing

function World(props: SceneProps) {
  const { vehicle, condition, surface, compareSurface, compareCondition,  speedKmh, massKg, passengers, reactionS, pedal, abs, gradePct, obstacleM: obstacleAbs, startM, onPickStart, showGhost, slowMo, closeUp, pov, zoom = 1, speedoRef, gapHudRef, runId, onPhase } = props;

  // Compare mode splits the scene down the centre line: a second road on the left, your road on the right.
  const split = showGhost && compareSurface !== surface; // two different road surfaces
  const twoLanes = showGhost && (split || compareCondition !== condition); // two vehicles side by side
  const mainZ = twoLanes ? LANE_Z : -LANE_Z;
  const ghostZ = -mainZ;
  // A wet road comes with rain and an overcast sky; dry and muddy roads sit under sun.
  const studio = props.map === "studio"; // indoors: no weather, no scenery
  const rightRain = !studio && surface === "wet";
  const leftRain = !studio && split && compareSurface === "wet";
  const lookWet = rightRain && !split; // overall lighting; in compare mode it stays sunny
  const obstacle = obstacleAbs; // fixed spot; moving the brake point changes the gap, not this
  const lead = startM / (speedKmh / 3.6); // seconds spent cruising up to the brake point
  const cond = { vehicle, surface, speedKmh, reactionS, pedal, massKg, condition, abs, gradePct, mudDepth: props.mudDepth };
  const main: BrakeInput = brakeInputFor(cond);
  const ghost: BrakeInput = brakeInputFor({ ...cond, condition: compareCondition }, compareSurface);
  const paint = useMemo(() => agedPaint(VEHICLES[vehicle].color, condition), [vehicle, condition]);
  const ghostPaint = useMemo(() => agedPaint(VEHICLES[vehicle].color, compareCondition), [vehicle, compareCondition]);
  const mainStop = stoppingDistances(main);
  const ghostStop = stoppingDistances(ghost);
  // The result is shown RESULT_DELAY_S after the vehicle itself stops or hits the obstacle. The scene
  // keeps playing (the faded dry-road copy may still be braking) until tEnd.
  const gapM = obstacle - startM;
  let tVehicleEnd = lead + reactionS + mainStop.brakingS;
  if (mainStop.totalM > gapM) {
    let lo = 0;
    let hi = reactionS + mainStop.brakingS;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (positionAt(main, mid) < gapM) lo = mid;
      else hi = mid;
    }
    tVehicleEnd = lead + hi; // moment of impact
  }
  const tShow = tVehicleEnd + RESULT_DELAY_S;
  const tEnd = Math.max(lead + reactionS + Math.max(mainStop.brakingS, showGhost ? ghostStop.brakingS : 0) + 0.8, tShow);

  const t = useRef(0);
  const done = useRef(false);
  const lastSpd = useRef<string | null>(null);
  const lastPhase = useRef<Phase>("idle");
  const mainRef = useRef<THREE.Group>(null);
  const ghostRef = useRef<THREE.Group>(null);
  const skidL = useRef<THREE.Mesh>(null);
  const skidR = useRef<THREE.Mesh>(null);
  const look = useRef(new THREE.Vector3(25, 0.6, 0));
  // The road, ground, scenery and vehicles sit in one group that tilts with the road slope.
  // The sky and rain stay level, so the road visibly climbs or drops against the horizon.
  const tilt = useRef<THREE.Group>(null);
  const slope = Math.atan(gradePct / 100);
  const mainDist = useRef(0);
  const ghostDist = useRef(0);
  const mainBrake = useRef(false);
  const ghostBrake = useRef(false);
  const mainWheels = useRef<{ x: number; z: number; r: number }[]>([]);
  const ghostWheels = useRef<{ x: number; z: number; r: number }[]>([]);
  const mainRig = useMemo(() => ({ distRef: mainDist, brakeRef: mainBrake, wheels: mainWheels }), []);
  const ghostRig = useMemo(() => ({ distRef: ghostDist, brakeRef: ghostBrake, wheels: ghostWheels }), []);
  const gapGroup = useRef<THREE.Group>(null);
  const gapBar = useRef<THREE.Mesh>(null);
  const poleA = useRef<THREE.Mesh>(null);
  const poleB = useRef<THREE.Mesh>(null);
  const gapText = useRef<HTMLSpanElement>(null);
  const dive = useRef(0); // 0..1 nose-down while braking (driver view)
  const crashAt = useRef<number | null>(null); // run time of the impact

  useEffect(() => {
    t.current = 0;
    done.current = false;
  }, [runId]);

  useFrame((state, delta) => {
    if (tilt.current) tilt.current.rotation.z += (slope - tilt.current.rotation.z) * (1 - Math.exp(-6 * delta));
    if (runId > 0 && !done.current) {
      t.current += delta * (slowMo ? 0.35 : 1);
      if (t.current > tEnd) done.current = true;
    }
    const time = runId === 0 ? 0 : t.current;
    const at = (inp: BrakeInput) =>
      time < lead ? time * (speedKmh / 3.6) : startM + positionAt(inp, time - lead);
    const pm = Math.min(at(main), obstacle);
    const pg = Math.min(at(ghost), obstacle);

    mainDist.current = pm;
    ghostDist.current = pg;
    mainBrake.current = ghostBrake.current = runId > 0 && time >= lead + reactionS;
    if (mainRef.current) {
      mainRef.current.position.x = pm;
      mainRef.current.visible = pov !== "driver"; // you are inside it
    }
    if (speedoRef?.current) {
      const crashed = pm >= obstacle;
      // only touch the DOM when the rounded speed changes (it restyles the whole cockpit)
      const spd = String(Math.round(runId === 0 ? 0 : crashed ? 0 : time < lead ? speedKmh : speedAtKmh(main, time - lead)));
      if (lastSpd.current !== spd) {
        lastSpd.current = spd;
        speedoRef.current.style.setProperty("--spd", spd);
      }
    }
    if (ghostRef.current) ghostRef.current.position.x = pg;

    const skidLen = Math.max(0, pm - startM - mainStop.reactionM);
    for (const [ref, z] of [
      [skidL, mainZ - 0.7],
      [skidR, mainZ + 0.7],
    ] as const) {
      if (ref.current) {
        ref.current.visible = skidLen > 0.05 && mainStop.limit === "locked";
        ref.current.scale.x = Math.max(skidLen, 0.001);
        ref.current.position.set(startM + mainStop.reactionM + skidLen / 2, 0.015, z);
      }
    }

    // Live gap between the vehicle's front bumper and the obstacle.
    const gap = Math.max(obstacle - pm, 0);
    if (gapGroup.current) {
      gapGroup.current.visible = gap > 0.05;
      gapGroup.current.position.set(pm + gap / 2, 0, mainZ);
    }
    if (gapBar.current) gapBar.current.scale.x = Math.max(gap, 0.001);
    if (poleA.current) poleA.current.position.x = -gap / 2;
    if (poleB.current) poleB.current.position.x = gap / 2;
    if (gapText.current) gapText.current.textContent = `Gap ${gap.toFixed(1)} m`;
    if (gapHudRef?.current) gapHudRef.current.textContent = gap.toFixed(1);

    const crashed = runId > 0 && pm >= obstacle - 1e-6;
    if (!crashed) crashAt.current = null;
    else if (crashAt.current === null) crashAt.current = time;
    const stillMoving = runId > 0 && !crashed && time > lead + reactionS && speedAtKmh(main, Math.max(time - lead, 0)) > 0;
    dive.current += ((stillMoving ? 1 : 0) - dive.current) * (1 - Math.exp(-6 * delta));

    const cam = state.camera;
    const aspect = state.size.width / state.size.height;
    const back = aspect < 1 ? 1.5 : 1;
    const focusGap = closeUp && pov === "chase" && runId > 0 && time > tShow;
    const carLen = VEHICLES[vehicle].lengthM;
    const ahead = Math.min(gap, 24);
    let want = new THREE.Vector3(pm - 18 * back, 6 * back, 0);
    let target = new THREE.Vector3(pm + 22, 0.4, 0);
    let up = UP_NORMAL;
    if (pov === "side") {
      // Roadside, following the vehicle and framing the stretch up to the obstacle.
      const width = carLen + ahead + 12;
      const cx = pm - carLen + (width / 2) - 3;
      const dist = Math.max(width / (2 * 0.52 * Math.max(aspect, 0.4)), 12);
      want = new THREE.Vector3(cx, 2 + dist * 0.22, dist);
      target = new THREE.Vector3(cx, 0.5, 0);
    } else if (pov === "front") {
      // Head-on, just in front of the barrier, looking back at the oncoming vehicle.
      const cx = Math.max(Math.min(pm + 13, obstacle - 0.5), pm + 3);
      want = new THREE.Vector3(cx, 2.6, 0);
      target = new THREE.Vector3(pm - 2, 1.0, 0);
    } else if (pov === "top") {
      // Straight down; road runs left to right on screen.
      const span = Math.max(gap, 6) + carLen + 10;
      const cx = pm - carLen / 2 + (Math.max(gap, 6) + 6) / 2;
      const h = Math.min(Math.max(span / (2 * 0.52 * Math.max(aspect, 0.4)), 14), 170);
      want = new THREE.Vector3(cx, h, 0);
      target = new THREE.Vector3(cx, 0, 0);
      up = UP_TOP;
    }
    if (pov === "driver") {
      // Eye point in the driver's seat, looking down the lane.
      const shape = VEHICLES[vehicle].shape;
      const eyeY =
        shape === "jeepney" ? 2.0 : shape === "motorcycle" ? 1.75 : shape === "pickup" ? 1.8 : shape === "suv" ? 1.4 : 1.25;
      const eyeX = pm - (shape === "motorcycle" ? 0.9 : 1.4);
      // Braking pitches the nose down (harder on grippy roads); an impact jolts the cabin.
      const pitch = dive.current * 2.2 * (SURFACES[surface].mu / 1.1);
      want = new THREE.Vector3(eyeX, eyeY - 0.12 * dive.current, mainZ);
      target = new THREE.Vector3(pm + 40, eyeY - 0.9 - pitch, mainZ);
      if (crashAt.current !== null) {
        const shake = Math.max(0, 1 - (time - crashAt.current) * 2.5);
        want.x -= shake * 0.5;
        want.y += (Math.random() - 0.5) * 0.35 * shake;
        want.z += (Math.random() - 0.5) * 0.35 * shake;
      }
    }
    const tq = tilt.current?.quaternion;
    cam.up.copy(up); // stays level, so the horizon stays level while the road tilts
    const driving = pov === "driver";
    const persp = cam as THREE.PerspectiveCamera;
    const fov = (driving ? 80 : 55) / (driving ? Math.sqrt(zoom) : 1);
    if (persp.fov !== fov) {
      persp.fov = fov;
      persp.updateProjectionMatrix();
    }
    if (focusGap) {
      // Close-up from the roadside, framed on the space between vehicle and obstacle.
      const g = Math.max(gap, 3);
      const cx = obstacle - g / 2;
      const dist = Math.min(g * 0.8 + 5, 45) * back;
      want = new THREE.Vector3(cx, 2.2 + g * 0.08, dist);
      target = new THREE.Vector3(cx, 0.5, mainZ);
    }
    // zoom: dolly towards or away from what the camera is looking at (the driver view narrows its lens instead)
    if (!driving) {
      // the chase camera zooms on the vehicle itself, the other views on whatever they look at
      const pivot = pov === "chase" && !focusGap ? new THREE.Vector3(pm, 0.8, mainZ) : target;
      want = pivot.clone().add(want.clone().sub(pivot).divideScalar(zoom));
    }
    // the views above are worked out on the road, so carry them up (or down) the slope
    if (tq) {
      // The chase camera only partly follows the slope, so the road is seen climbing or dropping ahead.
      const lookQ = pov === "chase" && !focusGap ? new THREE.Quaternion().slerp(tq, 0.35) : tq;
      const aim = target.clone().sub(want).applyQuaternion(lookQ);
      want.applyQuaternion(tq);
      target = want.clone().add(aim);
    }
    // Driver view is locked to the seat; the other views ease into place.
    const k = driving ? 1 : 1 - Math.exp(-3 * delta);
    cam.position.lerp(want, k);
    look.current.lerp(target, k);
    cam.lookAt(look.current);

    let phase: Phase = "idle";
    if (runId > 0) {
      if (done.current || time > tShow) phase = "done";
      else if (time < lead) phase = "approach";
      else if (time < lead + reactionS) phase = "reacting";
      else phase = "braking";
    }
    if (phase !== lastPhase.current) {
      lastPhase.current = phase;
      onPhase(phase);
    }
  });

  return (
    <>
      {studio ? (
        <>
          <color attach="background" args={[STUDIO_BG]} />
          <fog attach="fog" args={[STUDIO_BG, 60, 260]} />
          <Studio />
        </>
      ) : (
        <>
          <color attach="background" args={["#bcd9ee"]} />
          <fog attach="fog" args={["#aecbe0", 80, 300]} />
          <Sky wet={lookWet} split={split && leftRain !== rightRain} flip={leftRain} />
          <hemisphereLight args={["#cfe4ff", "#2a3a2a", lookWet ? 1.0 : 1.2]} />
          <directionalLight
            position={[SUN_DIR.x * 60, SUN_DIR.y * 60, SUN_DIR.z * 60]}
            color={lookWet ? "#cfd6dc" : "#fff1d6"}
            intensity={lookWet ? 0.9 : 2.2}
          />
          <directionalLight position={[-12, 10, 22]} intensity={0.9} />
        </>
      )}

      {(rightRain || leftRain) && <Rain side={!split ? "both" : leftRain && rightRain ? "both" : leftRain ? "left" : "right"} />}
      <group ref={tilt} rotation={[0, 0, slope]}>
      {studio && <StudioFloor />}
      <Road surface={surface} leftSurface={compareSurface} split={split} mudDepth={props.mudDepth} />
      {!studio && <Scenery hideNearRight={pov === "side"} wet={lookWet} />}
      <Barrier x={obstacle} />
      <StartMarker startM={startM} maxM={Math.min(MAX_START, obstacle - 5)} runId={runId} onPick={onPickStart} />

      <mesh ref={skidL} visible={false}>
        <boxGeometry args={[1, 0.02, 0.18]} />
        <meshBasicMaterial color="#0a0a0a" />
      </mesh>
      <mesh ref={skidR} visible={false}>
        <boxGeometry args={[1, 0.02, 0.18]} />
        <meshBasicMaterial color="#0a0a0a" />
      </mesh>

      <group ref={gapGroup} visible={false}>
        <mesh ref={gapBar} position={[0, 0.06, 0]}>
          <boxGeometry args={[1, 0.05, 0.22]} />
          <meshBasicMaterial color="#3ddc97" />
        </mesh>
        <mesh ref={poleA} position={[0, 0.5, 0]}>
          <boxGeometry args={[0.08, 1, 0.08]} />
          <meshBasicMaterial color="#3ddc97" />
        </mesh>
        <mesh ref={poleB} position={[0, 0.5, 0]}>
          <boxGeometry args={[0.08, 1, 0.08]} />
          <meshBasicMaterial color="#3ddc97" />
        </mesh>
        <Html position={[0, 1.4, 0]} center style={{ pointerEvents: "none" }}>
          <span
            ref={gapText}
            className="whitespace-nowrap rounded bg-[#1f9d6b] px-2 py-0.5 text-sm font-semibold text-white shadow"
          />
        </Html>
      </group>

      <group ref={mainRef} position={[0, 0, mainZ]}>
        <Vehicle type={vehicle} color={paint} rig={mainRig} passengers={passengers} />
      </group>
      <MudSplash wheelsRef={mainWheels} distRef={mainDist} z={mainZ} active={surface === "muddy"} />

      {twoLanes && (
        <group ref={ghostRef} position={[0, 0, ghostZ]}>
          <Vehicle type={vehicle} color={ghostPaint} rig={ghostRig} passengers={passengers} />
        </group>
      )}
      {twoLanes && (
        <MudSplash wheelsRef={ghostWheels} distRef={ghostDist} z={ghostZ} active={compareSurface === "muddy"} />
      )}
      </group>
    </>
  );
}

export default function Scene(props: SceneProps) {
  // Render resolution adapts: start at up to 1.5x, and drop to 1x if the frame rate sags.
  const [maxDpr, setMaxDpr] = useState(1.5);
  return (
    <Canvas
      camera={{ position: [-18, 6, 0], fov: 55 }}
      dpr={[1, maxDpr]}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true; // lets the road be split into dry and wet halves
      }}
    >
      <PerformanceMonitor onDecline={() => setMaxDpr(1)} onIncline={() => setMaxDpr(1.5)} flipflops={3} onFallback={() => setMaxDpr(1)} />
      <World {...props} />
    </Canvas>
  );
}
