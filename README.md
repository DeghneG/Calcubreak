# CalcuBreak

A 3D braking-distance simulator. Pick a vehicle, road, speed, and reaction time, then hit Brake and see how far you really need to stop.

## Run it

```bash
npm install --legacy-peer-deps
npm run dev      # http://localhost:3000
npm test         # physics tests
npm run build
```

## The physics

- braking distance = v² / (2 · μ · g)
- reaction distance = v · t
- v in m/s, μ = tire-road friction, g = 9.81 m/s²

Friction values are typical textbook numbers and vehicle lengths are approximate. This is an educational estimate, not a safety guarantee.

## Structure

- `src/lib/physics.ts`: the model (tested in `physics.test.ts`)
- `src/components/Scene.tsx`: the Three.js scene (React Three Fiber)
- `src/components/CalcuBreak.tsx`: controls and results panel

## Built with

Next.js, React, Tailwind, three.js, React Three Fiber, drei, Vitest.
