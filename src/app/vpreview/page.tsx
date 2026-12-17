"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { Vehicle } from "@/components/Vehicles";
import MudSplash from "@/components/MudSplash";
import { VEHICLES, type VehicleId } from "@/lib/physics";

function Stepper(){ const adv=useThree((st)=>st.advance); useEffect(()=>{ let t=0; const id=setInterval(()=>{ for(let i=0;i<6;i++){ t+=1/60; adv(t);} },10); return ()=>clearInterval(id); },[adv]); return null; }
function Run({ v }: { v: VehicleId }) {
  const cam = useThree((st) => st.camera);
  const dist = useRef(0);
  const g = useRef<THREE.Group>(null);
  useFrame((_, d) => { const el=document.getElementById('fc'); if(el) el.textContent=String((parseInt(el.textContent||'0')||0)+1)+' d='+d.toFixed(3)+' x='+dist.current.toFixed(1); dist.current += 17 * Math.min(d, 0.05); if (g.current) g.current.position.x = dist.current; cam.position.set(dist.current - 7, 1.6, 4.2); cam.lookAt(dist.current - 3, 0.5, 0); });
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
      <div id="fc" style={{position:"absolute",zIndex:9,color:"#000",fontSize:20}}>0</div><Canvas frameloop="never" camera={{ position: [-9, 2.2, 5], fov: 45 }} onCreated={({ camera }) => camera.lookAt(0, 0.6, 0)}>
        <ambientLight intensity={1} />
        <directionalLight position={[5, 8, 4]} intensity={2.2} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[400, 40]} /><meshStandardMaterial color="#a9b0a0" /></mesh>
        <Stepper /><Run v={v} />
      </Canvas>
    </div>
  );
}
