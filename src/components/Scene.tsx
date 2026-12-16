"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  SURFACES,
  VEHICLES,
  loadFactor,
  positionAt,
  speedAtKmh,
  stoppingDistances,
  type BrakeInput,
  type SurfaceId,
  type VehicleId,
} from "@/lib/physics";

export type Pov = "chase" | "side" | "front" | "top" | "driver";

export type Phase = "idle" | "reacting" | "braking" | "done";

export type SceneProps = {
  vehicle: VehicleId;
  surface: SurfaceId;
  speedKmh: number;
  massKg: number; // total mass: kerb + payload
  reactionS: number;
  obstacleM: number;
  showGhost: boolean;
  slowMo: boolean;
  closeUp: boolean;
  pov: Pov;
  speedoRef?: React.RefObject<HTMLElement | null>; // live speed readout for the driver HUD
  gapHudRef?: React.RefObject<HTMLElement | null>; // live gap readout for the driver HUD
  runId: number; // 0 = idle, increments on every Brake press
  onPhase: (p: Phase) => void;
};

const UP_NORMAL = new THREE.Vector3(0, 1, 0);
const UP_TOP = new THREE.Vector3(0, 0, -1);
const ROAD_W = 8;
const MAIN_Z = -1.9;
const GHOST_Z = 1.9;

function Wheel({
  x,
  z,
  r,
  w = 0.3,
  mat,
}: {
  x: number;
  z: number;
  r: number;
  w?: number;
  mat: React.ReactNode;
}) {
  return (
    <mesh position={[x, r, z]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[r, r, w, 18]} />
      {mat}
    </mesh>
  );
}

// Origin of the vehicle group is its front bumper; the body extends toward -x.
function Vehicle({
  type,
  color,
  opacity = 1,
}: {
  type: VehicleId;
  color: string;
  opacity?: number;
}) {
  const { lengthM: len, shape } = VEHICLES[type];
  const t = opacity < 1;
  const m = (c: string) => (
    <meshStandardMaterial color={c} transparent={t} opacity={opacity} roughness={0.6} />
  );
  const tire = m("#15171a");
  const glass = m("#1b2733");

  return (
    <group>
      <mesh position={[-len / 2, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[len + 0.6, shape === "motorcycle" ? 0.9 : shape === "pickup" ? 2.4 : 2.3]} />
        <meshBasicMaterial color="#000" transparent opacity={0.28 * opacity} />
      </mesh>

      {shape !== "motorcycle" &&
        [-0.7, 0.7].map((z) => (
          <mesh
            key={z}
            position={[-len - 0.02, shape === "jeepney" ? 0.75 : shape === "pickup" ? 1.0 : 0.8, z]}
          >
            <boxGeometry args={[0.06, 0.2, 0.35]} />
            <meshBasicMaterial color="#ff2a2a" transparent={t} opacity={opacity} />
          </mesh>
        ))}
      {shape === "motorcycle" && (
        <mesh position={[-len - 0.02, 0.85, 0]}>
          <boxGeometry args={[0.06, 0.14, 0.2]} />
          <meshBasicMaterial color="#ff2a2a" transparent={t} opacity={opacity} />
        </mesh>
      )}

      {shape === "sedan" && (
        <>
          <mesh position={[-len / 2, 0.65, 0]}>
            <boxGeometry args={[len, 0.8, 1.8]} />
            {m(color)}
          </mesh>
          <mesh position={[-len * 0.55, 1.35, 0]}>
            <boxGeometry args={[len * 0.5, 0.7, 1.6]} />
            {glass}
          </mesh>
          {[-0.2, -0.8].map((f) =>
            [-0.95, 0.95].map((z) => (
              <Wheel key={`${f}${z}`} x={len * f} z={z} r={0.35} mat={tire} />
            )),
          )}
        </>
      )}

      {shape === "pickup" && (
        <>
          {/* hood */}
          <mesh position={[-0.75, 0.95, 0]}>
            <boxGeometry args={[1.5, 0.75, 1.9]} />
            {m(color)}
          </mesh>
          {/* cab */}
          <mesh position={[-2.2, 1.15, 0]}>
            <boxGeometry args={[1.5, 1.15, 1.9]} />
            {m(color)}
          </mesh>
          <mesh position={[-2.15, 1.95, 0]}>
            <boxGeometry args={[1.25, 0.6, 1.75]} />
            {glass}
          </mesh>
          {/* tray: floor and side walls */}
          <mesh position={[-len + 1.15, 0.8, 0]}>
            <boxGeometry args={[2.3, 0.3, 1.9]} />
            {m(color)}
          </mesh>
          {[-0.95, 0.95].map((z) => (
            <mesh key={z} position={[-len + 1.15, 1.15, z]}>
              <boxGeometry args={[2.3, 0.45, 0.08]} />
              {m(color)}
            </mesh>
          ))}
          <mesh position={[-len + 0.05, 1.15, 0]}>
            <boxGeometry args={[0.08, 0.45, 1.9]} />
            {m(color)}
          </mesh>
          {[-0.2, -0.8].map((f) =>
            [-1.0, 1.0].map((z) => (
              <Wheel key={`${f}${z}`} x={len * f} z={z} r={0.42} mat={tire} />
            )),
          )}
        </>
      )}

      {shape === "jeepney" && (
        <>
          <mesh position={[-len / 2, 1.0, 0]}>
            <boxGeometry args={[len, 1.3, 2.0]} />
            {m(color)}
          </mesh>
          <mesh position={[-len / 2, 0.62, 0]}>
            <boxGeometry args={[len + 0.02, 0.28, 2.04]} />
            {m("#f2b33d")}
          </mesh>
          <mesh position={[-len / 2, 1.72, 0]}>
            <boxGeometry args={[len * 1.02, 0.12, 2.1]} />
            {m("#c8452d")}
          </mesh>
          <mesh position={[-0.03, 1.25, 0]}>
            <boxGeometry args={[0.06, 0.6, 1.7]} />
            {glass}
          </mesh>
          {[-0.18, -0.8].map((f) =>
            [-1.0, 1.0].map((z) => (
              <Wheel key={`${f}${z}`} x={len * f} z={z} r={0.45} mat={tire} />
            )),
          )}
        </>
      )}

      {shape === "motorcycle" && (
        <>
          <mesh position={[-len * 0.5, 0.75, 0]}>
            <boxGeometry args={[len * 0.7, 0.35, 0.3]} />
            {m(color)}
          </mesh>
          <mesh position={[-len * 0.55, 1.35, 0]}>
            <boxGeometry args={[0.4, 0.9, 0.5]} />
            {m("#2f7f79")}
          </mesh>
          <mesh position={[-len * 0.5, 2.0, 0]}>
            <sphereGeometry args={[0.24, 14, 14]} />
            {m("#f2b33d")}
          </mesh>
          <Wheel x={-0.3} z={0} r={0.36} w={0.16} mat={tire} />
          <Wheel x={-len + 0.3} z={0} r={0.36} w={0.16} mat={tire} />
        </>
      )}
    </group>
  );
}

function Road({ surface }: { surface: SurfaceId }) {
  const s = SURFACES[surface];
  const dashes = Array.from({ length: 50 }, (_, i) => -50 + i * 6);
  const ticks = Array.from({ length: 22 }, (_, i) => i * 10);
  // Roadside reflector posts every 5 m: they streak past and make speed readable.
  const posts = Array.from({ length: 30 }, (_, i) => i * 5 - 10).flatMap(
    (x) => [[x, -(ROAD_W / 2 + 0.6)], [x, ROAD_W / 2 + 0.6]] as const,
  );
  return (
    <group>
      <mesh position={[0, -0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[900, 500]} />
        <meshStandardMaterial color="#17211b" roughness={1} />
      </mesh>
      <mesh position={[100, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[340, ROAD_W]} />
        <meshStandardMaterial
          color={s.color}
          roughness={surface === "wet" ? 0.35 : 0.95}
        />
      </mesh>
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

function Barrier({ x }: { x: number }) {
  const segs = [-2.8, -1.4, 0, 1.4, 2.8];
  return (
    <group position={[x + 0.25, 0, 0]}>
      {segs.map((z, i) => (
        <mesh key={z} position={[0, 0.55, z]}>
          <boxGeometry args={[0.35, 0.9, 1.4]} />
          <meshStandardMaterial color={i % 2 ? "#f5f5f5" : "#c8452d"} roughness={0.7} />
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

function World(props: SceneProps) {
  const { vehicle, surface, speedKmh, massKg, reactionS, obstacleM, showGhost, slowMo, closeUp, pov, speedoRef, gapHudRef, runId, onPhase } = props;

  const lf = loadFactor(massKg);
  const main: BrakeInput = { speedKmh, mu: SURFACES[surface].mu * lf, reactionS };
  const ghost: BrakeInput = { speedKmh, mu: SURFACES.dry.mu * lf, reactionS };
  const mainStop = stoppingDistances(main);
  const ghostStop = stoppingDistances(ghost);
  const tEnd = reactionS + Math.max(mainStop.brakingS, showGhost ? ghostStop.brakingS : 0) + 0.8;

  const t = useRef(0);
  const done = useRef(false);
  const lastPhase = useRef<Phase>("idle");
  const mainRef = useRef<THREE.Group>(null);
  const ghostRef = useRef<THREE.Group>(null);
  const skidL = useRef<THREE.Mesh>(null);
  const skidR = useRef<THREE.Mesh>(null);
  const look = useRef(new THREE.Vector3(25, 0.6, 0));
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
    if (runId > 0 && !done.current) {
      t.current += delta * (slowMo ? 0.35 : 1);
      if (t.current > tEnd) done.current = true;
    }
    const time = runId === 0 ? 0 : t.current;
    const pm = Math.min(positionAt(main, time), obstacleM);
    const pg = Math.min(positionAt(ghost, time), obstacleM);

    if (mainRef.current) {
      mainRef.current.position.x = pm;
      mainRef.current.visible = pov !== "driver"; // you are inside it
    }
    if (speedoRef?.current) {
      const crashed = pm >= obstacleM;
      speedoRef.current.textContent = String(
        Math.round(runId === 0 ? 0 : crashed ? 0 : speedAtKmh(main, time)),
      );
    }
    if (ghostRef.current) ghostRef.current.position.x = pg;

    const skidLen = Math.max(0, pm - mainStop.reactionM);
    for (const [ref, z] of [
      [skidL, MAIN_Z - 0.7],
      [skidR, MAIN_Z + 0.7],
    ] as const) {
      if (ref.current) {
        ref.current.visible = skidLen > 0.05;
        ref.current.scale.x = Math.max(skidLen, 0.001);
        ref.current.position.set(mainStop.reactionM + skidLen / 2, 0.015, z);
      }
    }

    // Live gap between the vehicle's front bumper and the obstacle.
    const gap = Math.max(obstacleM - pm, 0);
    if (gapGroup.current) {
      gapGroup.current.visible = gap > 0.05;
      gapGroup.current.position.set(pm + gap / 2, 0, MAIN_Z);
    }
    if (gapBar.current) gapBar.current.scale.x = Math.max(gap, 0.001);
    if (poleA.current) poleA.current.position.x = -gap / 2;
    if (poleB.current) poleB.current.position.x = gap / 2;
    if (gapText.current) gapText.current.textContent = `Gap ${gap.toFixed(1)} m`;
    if (gapHudRef?.current) gapHudRef.current.textContent = gap.toFixed(1);

    const crashed = runId > 0 && pm >= obstacleM - 1e-6;
    if (!crashed) crashAt.current = null;
    else if (crashAt.current === null) crashAt.current = time;
    const stillMoving = runId > 0 && !crashed && time > reactionS && speedAtKmh(main, time) > 0;
    dive.current += ((stillMoving ? 1 : 0) - dive.current) * (1 - Math.exp(-6 * delta));

    const cam = state.camera;
    const aspect = state.size.width / state.size.height;
    const back = aspect < 1 ? 1.5 : 1;
    const focusGap = closeUp && pov === "chase" && runId > 0 && done.current;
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
      const cx = Math.max(Math.min(pm + 13, obstacleM - 0.5), pm + 3);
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
        shape === "jeepney" ? 2.0 : shape === "motorcycle" ? 1.75 : shape === "pickup" ? 1.8 : 1.25;
      const eyeX = pm - (shape === "motorcycle" ? 0.9 : 1.4);
      // Braking pitches the nose down (harder on grippy roads); an impact jolts the cabin.
      const pitch = dive.current * 2.2 * (SURFACES[surface].mu / 0.7);
      want = new THREE.Vector3(eyeX, eyeY - 0.12 * dive.current, MAIN_Z);
      target = new THREE.Vector3(pm + 40, eyeY - 0.9 - pitch, MAIN_Z);
      if (crashAt.current !== null) {
        const shake = Math.max(0, 1 - (time - crashAt.current) * 2.5);
        want.x -= shake * 0.5;
        want.y += (Math.random() - 0.5) * 0.35 * shake;
        want.z += (Math.random() - 0.5) * 0.35 * shake;
      }
    }
    cam.up.copy(up);
    const driving = pov === "driver";
    const persp = cam as THREE.PerspectiveCamera;
    const fov = driving ? 70 : 55;
    if (persp.fov !== fov) {
      persp.fov = fov;
      persp.updateProjectionMatrix();
    }
    if (focusGap) {
      // Close-up from the roadside, framed on the space between vehicle and obstacle.
      const g = Math.max(gap, 3);
      const cx = obstacleM - g / 2;
      const dist = Math.min(g * 0.8 + 5, 45) * back;
      want = new THREE.Vector3(cx, 2.2 + g * 0.08, dist);
      target = new THREE.Vector3(cx, 0.5, MAIN_Z);
    }
    // Driver view is locked to the seat; the other views ease into place.
    const k = driving ? 1 : 1 - Math.exp(-3 * delta);
    cam.position.lerp(want, k);
    look.current.lerp(target, k);
    cam.lookAt(look.current);

    let phase: Phase = "idle";
    if (runId > 0) {
      if (done.current) phase = "done";
      else if (time < reactionS) phase = "reacting";
      else phase = "braking";
    }
    if (phase !== lastPhase.current) {
      lastPhase.current = phase;
      onPhase(phase);
    }
  });

  return (
    <>
      <color attach="background" args={["#0e1116"]} />
      <fog attach="fog" args={["#0e1116", 70, 230]} />
      <hemisphereLight args={["#bcd4ff", "#1a1f26", 1.1]} />
      <directionalLight position={[20, 30, 15]} intensity={1.8} />

      <Road surface={surface} />
      <Barrier x={obstacleM} />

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

      <group ref={mainRef} position={[0, 0, MAIN_Z]}>
        <Vehicle type={vehicle} color="#2f7f79" />
      </group>

      {showGhost && surface !== "dry" && (
        <group ref={ghostRef} position={[0, 0, GHOST_Z]}>
          <Vehicle type={vehicle} color="#9aa4ad" opacity={0.4} />
        </group>
      )}
    </>
  );
}

export default function Scene(props: SceneProps) {
  return (
    <Canvas camera={{ position: [-18, 6, 0], fov: 55 }} dpr={[1, 2]}>
      <World {...props} />
    </Canvas>
  );
}
