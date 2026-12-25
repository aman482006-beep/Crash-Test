# Crash Test Lab

A browser-based 3D crash experiment game prototype for YouTube Playables.

## Current implementation

- Three.js 3D scene with six selectable arenas.
- Seven distinct procedurally modelled vehicle configurations.
- Arcade vehicle controls, impulse launch and rigidbody-style collision response via Rapier.
- Destructible obstacle props, impact scoring, replay and responsive HUD.
- Lightweight procedural geometry; no paid or unlicensed model assets.

## Run locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

This is a playable prototype foundation. Vehicle meshes are original procedural game models, not photogrammetric or manufacturer-accurate assets. Physics are arcade-oriented and should be tuned against target devices before release.
