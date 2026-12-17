"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { VEHICLES, type VehicleId } from "@/lib/physics";

// Mud thrown up by the tyres on a muddy road. Clods and droplets leave the wheels while the
// vehicle moves, fly out sideways and up, and fall back to the road under gravity. The rate and the
// push both scale with speed, so a fast vehicle throws a long rooster tail and a slow one only
// flicks a few lumps. One instanced mesh, no per-frame allocation.

const N = 720;
const G = 9.8;
const GROUND = 0.03;

const TRACK_HALF: Record<string, number> = { sedan: 0.8, suv: 0.82, pickup: 0.85, jeepney: 0.9, motorcycle: 0.02 };
const SHADES = ["#5a4128", "#4a3420", "#6b4d30", "#3d2b1a", "#74553a"];

export default function MudSplash({
  type,
  distRef,
  z,
  active,
}: {
  type: VehicleId;
  distRef: { current: number };
  z: number;
  active: boolean;
}) {
  const spec = VEHICLES[type];
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.IcosahedronGeometry(1, 0), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, flatShading: true }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );

  const s = useRef({
    pos: new Float32Array(N * 3),
    vel: new Float32Array(N * 3),
    life: new Float32Array(N),
    size: new Float32Array(N),
    cursor: 0,
    acc: 0,
    lastDist: 0,
    dummy: new THREE.Object3D(),
  });

  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      c.set(SHADES[i % SHADES.length]);
      m.setColorAt(i, c);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, []);

  useFrame((_, rawDelta) => {
    const m = mesh.current;
    if (!m) return;
    const st = s.current;
    const dt = Math.min(rawDelta, 0.05);
    const moved = distRef.current - st.lastDist;
    st.lastDist = distRef.current;
    const v = dt > 0 && moved > 0 && moved < 8 ? moved / Math.max(rawDelta, 1e-4) : 0; // m/s, ignores resets

    if (!active) {
      if (m.visible) {
        st.life.fill(0);
        m.visible = false;
      }
      return;
    }
    m.visible = true;

    // emit from the rear tyres (and a little from the front ones)
    const bike = spec.shape === "motorcycle";
    const rearX = bike ? -(spec.lengthM - 0.35) : spec.shape === "jeepney" ? -spec.lengthM * 0.8 : -(spec.lengthM - 1.0);
    const frontX = bike ? -0.5 : -0.95;
    const hw = TRACK_HALF[spec.shape] ?? 0.8;
    if (v > 0.8) {
      st.acc += Math.min(v * 22, 340) * dt;
      while (st.acc >= 1) {
        st.acc -= 1;
        const i = st.cursor;
        st.cursor = (st.cursor + 1) % N;
        const front = Math.random() < 0.22;
        const side = bike ? (Math.random() < 0.5 ? -1 : 1) : Math.random() < 0.5 ? -1 : 1;
        const k = i * 3;
        st.pos[k] = distRef.current + (front ? frontX : rearX) + (Math.random() - 0.5) * 0.3;
        st.pos[k + 1] = 0.08 + Math.random() * 0.2;
        st.pos[k + 2] = z + side * (hw + (Math.random() - 0.5) * 0.18);
        const power = 0.5 + Math.min(v / 20, 1.1);
        st.vel[k] = v * (0.12 + Math.random() * 0.45) * (front ? 0.5 : 1); // ground-frame: left behind by the vehicle
        st.vel[k + 1] = (1.4 + Math.random() * 3.4) * power;
        st.vel[k + 2] = side * (0.5 + Math.random() * 2.2) * power + (Math.random() - 0.5) * 0.8;
        st.life[i] = 1.6;
        const r = Math.random();
        st.size[i] = 0.011 + r * r * r * (front ? 0.04 : 0.065);
      }
    }

    const d = st.dummy;
    for (let i = 0; i < N; i++) {
      const k = i * 3;
      if (st.life[i] > 0) {
        st.vel[k + 1] -= G * dt;
        st.pos[k] += st.vel[k] * dt;
        st.pos[k + 1] += st.vel[k + 1] * dt;
        st.pos[k + 2] += st.vel[k + 2] * dt;
        st.life[i] -= dt;
        if (st.pos[k + 1] < GROUND) st.life[i] = 0;
      }
      if (st.life[i] > 0) {
        d.position.set(st.pos[k], st.pos[k + 1], st.pos[k + 2]);
        d.scale.setScalar(st.size[i]);
        d.rotation.set(i, i * 1.7, 0);
      } else {
        d.position.set(0, -10, 0);
        d.scale.setScalar(0);
      }
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geo, mat, N]} frustumCulled={false} />;
}
