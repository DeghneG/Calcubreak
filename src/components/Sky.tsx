"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

/** Direction toward the sun. Low enough to sit in the chase-camera view. */
export const SUN_DIR = new THREE.Vector3(1, 0.34, 0.42).normalize();

const CLEAR = {
  zenith: new THREE.Color("#2f6fbf"),
  horizon: new THREE.Color("#bcd9ee"),
  sun: 1,
  cloud: new THREE.Color("#ffffff"),
};
const OVERCAST = {
  zenith: new THREE.Color("#5b6672"),
  horizon: new THREE.Color("#9aa4ad"),
  sun: 0.12,
  cloud: new THREE.Color("#8d96a0"),
};

const vert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const frag = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform float uSun;
  uniform vec3 uZenithW;
  uniform vec3 uHorizonW;
  uniform float uSunW;
  uniform float uSplit;
  uniform float uFlip;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    // split view: sunny on one side of the road, overcast on the other (uFlip = -1 puts the overcast side on -z)
    float w = uSplit * smoothstep(-0.2, 0.2, d.z * uFlip);
    vec3 horizon = mix(uHorizon, uHorizonW, w);
    vec3 zenith = mix(uZenith, uZenithW, w);
    float sunK = mix(uSun, uSunW, w);
    vec3 col = mix(horizon, zenith, pow(h, 0.55));
    // below the horizon: fade into haze so the ground edge blends away
    col = mix(col, horizon * 0.85, smoothstep(0.0, -0.25, d.y));

    float s = max(dot(d, normalize(uSunDir)), 0.0);
    vec3 sunCol = vec3(1.0, 0.93, 0.74);
    col += sunCol * pow(s, 8.0) * 0.28 * sunK;      // wide warm haze
    col += sunCol * pow(s, 120.0) * 0.7 * sunK;     // inner glow
    float disc = smoothstep(0.99935, 0.99965, s);   // the sun itself
    col = mix(col, vec3(1.0, 0.98, 0.9), disc * sunK);
    gl_FragColor = vec4(col, 1.0);
  }
`;

type Puff = { x: number; y: number; z: number; w: number; h: number };

/** Clusters of soft puffs on a ring around the scene, laid out deterministically. */
function makeClouds(): Puff[][] {
  const out: Puff[][] = [];
  const N = 11;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.25;
    const r = 300 + ((i * 37) % 5) * 12;
    const base = 70 + ((i * 53) % 7) * 11;
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const puffs: Puff[] = [];
    const n = 4 + (i % 3);
    for (let j = 0; j < n; j++) {
      const t = j - (n - 1) / 2;
      const w = 90 - Math.abs(t) * 14 + ((i * 7 + j * 11) % 5) * 6;
      puffs.push({
        x: cx + -Math.sin(a) * t * 48,
        y: base + Math.cos(j * 2.3 + i) * 5 - Math.abs(t) * 2,
        z: cz + Math.cos(a) * t * 48,
        w,
        h: w * 0.42,
      });
    }
    out.push(puffs);
  }
  return out;
}

function cloudTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function Sky({ wet, split = false, flip = false }: { wet: boolean; split?: boolean; flip?: boolean }) {
  const dome = useRef<THREE.Group>(null);
  const clouds = useRef<THREE.Group>(null);
  const mat = useRef<THREE.ShaderMaterial>(null);
  const cloudMat = useRef<THREE.SpriteMaterial[]>([]);
  const fogCol = useRef(new THREE.Color());
  const fwd = useRef(new THREE.Vector3());
  const { scene } = useThree();

  const uniforms = useMemo(
    () => ({
      uZenith: { value: new THREE.Color(CLEAR.zenith) },
      uHorizon: { value: new THREE.Color(CLEAR.horizon) },
      uSunDir: { value: SUN_DIR.clone() },
      uSun: { value: 1 },
      uZenithW: { value: new THREE.Color(OVERCAST.zenith) },
      uHorizonW: { value: new THREE.Color(OVERCAST.horizon) },
      uSunW: { value: OVERCAST.sun },
      uSplit: { value: 0 },
      uFlip: { value: 1 },
    }),
    [],
  );
  const puffs = useMemo(() => makeClouds(), []);
  const tex = useMemo(() => cloudTexture(), []);
  const flatPuffs = useMemo(() => puffs.flat(), [puffs]);

  useFrame(({ camera }, delta) => {
    // keep the dome centred on the camera so the horizon never moves
    dome.current?.position.copy(camera.position);
    if (clouds.current) {
      clouds.current.position.copy(camera.position);
      clouds.current.rotation.y += delta * 0.004; // slow drift
    }

    const u = mat.current?.uniforms;
    if (!u) return;
    const to = wet ? OVERCAST : CLEAR;
    const k = 1 - Math.exp(-2 * delta);
    u.uSplit.value += ((split ? 1 : 0) - u.uSplit.value) * k;
    u.uFlip.value = flip ? -1 : 1;
    u.uZenith.value.lerp(to.zenith, k);
    u.uHorizon.value.lerp(to.horizon, k);
    u.uSun.value += (to.sun - u.uSun.value) * k;
    // clouds: in split view each cloud takes the weather of the side of the road it hangs over
    const th = clouds.current?.rotation.y ?? 0;
    const sn = Math.sin(th);
    const cs = Math.cos(th);
    cloudMat.current.forEach((m, i) => {
      if (!m) return;
      const p = flatPuffs[i];
      const worldZ = p ? -p.x * sn + p.z * cs : 0;
      const rainy = split ? (flip ? worldZ < 0 : worldZ > 0) : wet;
      m.color.lerp(rainy ? OVERCAST.cloud : CLEAR.cloud, k);
      m.opacity += ((rainy ? 1 : 0.9) - m.opacity) * k;
    });
    // distance fog takes the horizon colour so the ground melts into the sky
    // (in split view it blends from sunny to overcast according to where the camera looks)
    camera.getWorldDirection(fwd.current);
    const wMix = u.uSplit.value * Math.min(Math.max((flip ? -fwd.current.z : fwd.current.z) * 2.5 + 0.5, 0), 1);
    fogCol.current.copy(u.uHorizon.value).lerp(u.uHorizonW.value, wMix).multiplyScalar(0.92);
    if (scene.fog) scene.fog.color.copy(fogCol.current);
  });

  return (
    <>
      <group ref={dome}>
        <mesh renderOrder={-10} frustumCulled={false}>
          <sphereGeometry args={[900, 32, 16]} />
          <shaderMaterial
            ref={mat}
            uniforms={uniforms}
            vertexShader={vert}
            fragmentShader={frag}
            side={THREE.BackSide}
            depthWrite={false}
            fog={false}
          />
        </mesh>
      </group>
      <group ref={clouds}>
        {flatPuffs.map((p, i) => (
          <sprite key={i} position={[p.x, p.y, p.z]} scale={[p.w, p.h, 1]} renderOrder={-9}>
            <spriteMaterial
              ref={(m) => {
                if (m) cloudMat.current[i] = m;
              }}
              map={tex}
              transparent
              opacity={0.9}
              depthWrite={false}
              fog={false}
            />
          </sprite>
        ))}
      </group>
    </>
  );
}
