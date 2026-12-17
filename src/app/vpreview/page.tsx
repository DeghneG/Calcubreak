"use client";
import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { Vehicle } from "@/components/Vehicles";
import MudSplash from "@/components/MudSplash";
import { VEHICLES, type VehicleId } from "@/lib/physics";

function Run({ v }: { v: VehicleId }) {
  const dist = useRef(0);
  const g = useRef<THREE.Group>(null);
  useFrame((_, d) => { dist.current += 17 * Math.min(d, 0.05); if (g.current) g.current.position.x = dist.current; });
  return (<>
    <group ref={g}><Vehicle type={v} color={VEHICLES[v].color} /></group>
    <MudSplash type={v} distRef={dist} z={0} active />
  </>);
}
export default function Page() {
  const q = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const v = (q.get("v") || "corolla") as VehicleId;
  return (
    <div style={{ width: "100vw", height: "100vh", background: "#9fb4c4" }}>
      <Canvas camera={{ position: [-9, 2.2, 5], fov: 45 }} onCreated={({ camera }) => camera.lookAt(0, 0.6, 0)}>
        <ambientLight intensity={1} />
        <directionalLight position={[5, 8, 4]} intensity={2.2} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[400, 40]} /><meshStandardMaterial color="#6a5238" /></mesh>
        <Run v={v} />
      </Canvas>
    </div>
  );
}
