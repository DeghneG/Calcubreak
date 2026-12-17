"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

// Map 2: a photo studio. A dark floor that melts into a soft grey cyclorama, lit by a key light,
// a cool rim light and a fill, like the press photos of a car on a plain backdrop.
export const STUDIO_BG = "#585c63";

const vert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const frag = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  void main() {
    float h = clamp(vDir.y, 0.0, 1.0);
    // soft pool of light low on the backdrop, darker towards the top
    vec3 c = mix(uHorizon, uTop, pow(h, 0.85));
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

// The floor is drawn separately so it can tilt together with the road.
export function StudioFloor() {
  return (
    <mesh position={[100, -0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[1400, 1400]} />
      <meshStandardMaterial color="#2a2c30" roughness={0.85} metalness={0} />
    </mesh>
  );
}

export default function Studio() {
  const dome = useRef<THREE.Group>(null);
  const uniforms = useMemo(
    () => ({
      uTop: { value: new THREE.Color("#25272b") },
      uHorizon: { value: new THREE.Color(STUDIO_BG) },
    }),
    [],
  );
  useFrame(({ camera }) => dome.current?.position.copy(camera.position));
  return (
    <>
      <group ref={dome}>
        <mesh>
          <sphereGeometry args={[450, 32, 16]} />
          <shaderMaterial vertexShader={vert} fragmentShader={frag} uniforms={uniforms} side={THREE.BackSide} depthWrite={false} fog={false} />
        </mesh>
      </group>
      <hemisphereLight args={["#e9edf3", "#0e0f11", 0.9]} />
      <directionalLight position={[22, 16, 18]} intensity={2.4} color="#ffffff" />
      <directionalLight position={[-24, 10, -26]} intensity={1.3} color="#b9d0ff" />
      <directionalLight position={[-12, 6, 22]} intensity={0.7} />
    </>
  );
}
