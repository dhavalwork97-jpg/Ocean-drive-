# Ocean Drive — Horizon

A procedural 3D retro-modern racing game built with **Vite + TypeScript + Three.js** using 100% code-generated 3D models, PBR textures, shaders, GPU particles, and Web Audio sound synthesis.

## Features
- **3 Tracks:** Ocean Coast, Sunset Canyon, and Alpine Pass — instant zero-reload switching via dynamic curvature/elevation/banking vertex shaders and synced road widths.
- **2 Race Modes:** **Sprint (100%)** and **2 Laps** with live progress bar, rival pips, Ghost Car playback, and local Top 5 leaderboards.
- **3 Playable Cars & Traffic:** Clearcoat **Wedge GT**, **Coastal Muscle**, and **Alpine Rally** with custom paint swatches, sculpted interiors, brake rotors/calipers, and AI rivals that dodge and collide with Coupe/SUV/Truck traffic.
- **Realistic Handling & Game Feel:** Dynamic bicycle steering model with weight transfer, slipstream drafting, drift-exit mini-turbo, Nitro boost pads, near-miss combos, hit-stop, and GPU collision sparks.
- **Graphics Pipeline:** Planar wet-road reflections, 100% GPU shader particles (tire spray, ballistic sparks, 3D rain), procedural `512×1024` highway textures, selectable **ACES Filmic / AgX / Uncharted 2** tone mapping, Exposure & Bloom sliders, chromatic selective emissive bloom, and continuous horizontal anamorphic lens flare.
- **Procedural Web Audio:** Distinct per-car engine harmonics with 6-speed gearbox, turbo blow-off valve, dry/wet tire screech, wind rush, boost pad sub-drop, Doppler near-miss whoosh, and optional **116 BPM synthwave radio** (`R` to toggle, `M` to mute).
- **`.GLB` Exporter:** Corner menu (`Export .GLB`) to download procedural car, palm, pine, and hill meshes via `GLTFExporter`.

## Run Locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
```

## Controls
- **Steer:** `A` / `D` or `←` / `→` (or touch joystick)
- **Gas / Brake:** `W` / `S` or `↑` / `↓` (or on-screen pedals)
- **Nitro:** `Shift` or `N`
- **Pause:** `Space`
- **Mute / Radio:** `M` / `R`
