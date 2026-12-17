"use client";

import * as THREE from "three";

// Concrete photo (public/concrete.jpg + concrete_n.jpg). Each repeat setting gets its own texture
// pair so boxes of different sizes can tile the surface at roughly the same scale.
const cache: Record<string, { map: THREE.Texture; normal: THREE.Texture }> = {};

function maps(rx: number, ry: number) {
  const key = `${rx}x${ry}`;
  if (cache[key]) return cache[key];
  const load = (url: string, srgb: boolean) => {
    const t = new THREE.TextureLoader().load(url);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 8;
    return t;
  };
  return (cache[key] = { map: load("/concrete.jpg", true), normal: load("/concrete_n.jpg", false) });
}

/** Concrete material; `color` tints the grey photo (paint, markings), `gain` brightens it. */
export function Concrete({
  color = "#ffffff",
  rx = 1,
  ry = 1,
  gain = 1.15,
}: {
  color?: string;
  rx?: number;
  ry?: number;
  gain?: number;
}) {
  const m = maps(rx, ry);
  const c = new THREE.Color(color).multiplyScalar(gain);
  return <meshStandardMaterial map={m.map} normalMap={m.normal} color={c} roughness={0.95} />;
}
