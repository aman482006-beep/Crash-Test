# Crash Test Lab

A mobile-friendly, browser-based 3D crash experiment game built with Three.js and Rapier 3D physics.

## Game content

- **7 vehicle variants:** city hatch, sport coupe, muscle V8, rally buggy, delivery van, monster truck and city bus.
- **6 arenas:** Crash Lab, Downtown, Dust Bowl, Frost Track, The Foundry and Neon Grid.
- **Destructible target wall:** built from individual rigid-body blocks that react to collisions.
- **Physics props:** stacks, cylinders and ramps use Rapier rigid-body/static colliders.
- **Impact loop:** choose a car and arena, adjust launch power, launch, watch the collision, get a score and replay.
- **Vehicle damage:** hood and front bumper panels detach on high-energy impacts.
- **Progression:** impact credits and best score are saved locally where browser storage is available.
- **Controls:** keyboard, mouse/touch UI, launch slider and on-screen steering buttons.
- **Responsive UI:** desktop, tablet and mobile layouts.

## Run locally

Requires Node.js 20 or newer.

    npm install
    npm run dev

## Production build

    npm run build

The production build is generated in dist/.

## Playables upload package

Every push to main runs the GitHub Actions workflow:

1. Installs dependencies.
2. Runs TypeScript checking and Vite production build.
3. Checks the uncompressed and ZIP package against a 30 MiB budget.
4. Produces Crash-Test-Lab-Playables.zip as a downloadable workflow artifact.

Open the repository's Actions tab, open the latest successful run, and download the Crash-Test-Lab-Playables artifact. Extracting the ZIP should show index.html at the package root.

## Technical notes and honest scope

- The game uses **real 3D rigid-body collision simulation** through Rapier. The target wall, obstacle props, debris and vehicle chassis participate in the physics world.
- Vehicle meshes are original procedural low-poly game models built from Three.js geometry, not externally sourced manufacturer models.
- Vehicle movement is arcade-style impulse launching with steering assistance. It is **not** a full simulation of suspension, tire contact patches, drivetrain, or soft-body chassis deformation.
- Damage is represented by detachable panels and rigid-body debris, not per-vertex/crumple-zone deformation.
- Six arenas use distinct visual themes and different floor-friction settings.
- No third-party runtime API, account login, online multiplayer or remote game server is required.
- Before platform submission, test touch controls, audio permissions, performance and the target platform SDK requirements on real devices. The GitHub build workflow proves compilation/package generation; it does not prove publisher approval.

## Stack

- Three.js
- Rapier 3D (@dimforge/rapier3d-compat)
- TypeScript
- Vite
