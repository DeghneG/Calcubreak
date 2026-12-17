"use client";
import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useState } from "react";
import { Vehicle } from "@/components/Vehicles";
import { VEHICLES, type VehicleId } from "@/lib/physics";

export default function Page() {
  const [q, setQ] = useState<URLSearchParams | null>(null);
  useEffect(() => setQ(new URLSearchParams(window.location.search)), []);
  if (!q) return null;
  const t = (q.get("t") ?? "vios") as VehicleId;
  const a = (Number(q.get("a") ?? -95) * Math.PI) / 180;
  const e = (Number(q.get("e") ?? 5) * Math.PI) / 180;
  const d = Number(q.get("d") ?? 7);
  const len = VEHICLES[t].lengthM;
  const cx = -len / 2;
  return (
    <div style={{ width: "100vw", height: "100vh", background: "#9fb4c8" }}>
      <Canvas camera={{ fov: 35, position: [cx + Math.sin(a) * Math.cos(e) * d * -1 * -1, Math.sin(e) * d + 1, Math.cos(a) * Math.cos(e) * d], near: 0.1 }}
        onCreated={({ camera }) => camera.lookAt(cx, 0.9, 0)}>
        <ambientLight intensity={1.1} />
        <directionalLight position={[5, 8, 6]} intensity={2.2} />
        <Suspense fallback={null}>
          <Vehicle type={t} color={VEHICLES[t].color} />
        </Suspense>
      </Canvas>
    </div>
  );
}
