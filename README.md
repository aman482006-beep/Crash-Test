# Crash Test Lab

A self-contained, browser-based 3D crash experiment game built with Three.js, Rapier 3D and the official Playgama Bridge SDK.

## Game content

- **7 original procedural 3D vehicle models:** city hatch, sport coupe, muscle V8, rally buggy, delivery van, monster truck and city bus.
- **6 arenas:** Crash Lab, Downtown, Dust Bowl, Frost Track, The Foundry and Neon Grid.
- **Rigid-body destruction:** a modular target wall, physics props, barrels and debris react to crashes.
- **Arcade crash loop:** choose a car and arena, set launch power, launch, see impact slow-motion, get a damage/impact report and replay.
- **Vehicle damage:** detachable hood and bumper panels with independent rigid-body debris.
- **Progression:** impact credits and best impact are persisted via Bridge storage (with local fallback).
- **Audio:** generated impact/start sounds, master sound toggle and pause/mute lifecycle handling.
- **Platform compatibility:** Playgama Bridge initialization, game-ready/lifecycle messages, pause/audio state events, local/cloud progress storage and interstitial support.
- **Controls:** desktop keyboard controls and mobile/tablet touch steering, selected by the platform device type.
- **Responsive presentation:** mobile, tablet, desktop and square-ish embed layouts.

## Run locally

Requires Node.js 20 or newer.

    npm install
    npm run dev

The official Bridge SDK provides a mock platform for local development. The automated browser test opens the game with the supported platform_id=mock query parameter, so it tests Bridge lifecycle and storage without a Playgama account or platform upload.

## Production build

    npm run build

The production build is generated in dist/. It includes index.html, the bundled Bridge SDK, Bridge configuration and third-party notices.

## Playables upload package

Every push to main runs GitHub Actions:

1. Installs dependencies and runs TypeScript checking.
2. Builds the production Vite bundle.
3. Installs headless Chromium and runs a browser gameplay smoke test.
4. Verifies 7 vehicles, 6 arenas, Bridge initialization, desktop control visibility, selector interactions and a crash that displaces destructible props.
5. Repeats a portrait mobile pass to verify device detection, touch controls and a complete crash result.
6. Checks the package budget and creates Crash-Test-Lab-Playables.zip.
7. Uploads the ZIP as a downloadable GitHub Actions artifact.

Open the repository's Actions tab, open the latest successful Build and package Playables game run, and download the Crash-Test-Lab-Playables artifact. Extracting the ZIP should show index.html at the package root.

## Technical scope and limitations

- The game uses real 3D rigid-body simulation for the chassis, wall blocks, props and debris. The crash impact includes a physics impulse assist to make the target wall react consistently in the arcade test format.
- Cars are original procedural low-poly game meshes, not imported manufacturer-accurate models.
- Vehicle motion is arcade launch/steering physics; this is not a full drivetrain, suspension, tire-contact or soft-body vehicle simulator.
- Damage uses detachable panels and separate physics debris, not per-vertex crumple-zone deformation.
- Game art and sound are generated locally; there are no remote model, texture or music downloads. The Playgama Bridge core runtime is bundled locally. On a publishing host, its platform adapter may communicate with that platform's SDK/services as required by the host.

## Before publisher submission

Run the game through Playgama's current QA tool on target mobile and desktop devices. Check all supported aspect ratios/orientations, touch gestures, mute/pause behavior and any configured ad placements. A successful CI run proves the local production build and smoke test, but does not guarantee publisher moderation or partner-platform approval.

## Third-party notices

The official Playgama Bridge SDK is licensed under LGPL-3.0-or-later. The notice is shipped in the production archive as THIRD_PARTY_NOTICES.txt.
