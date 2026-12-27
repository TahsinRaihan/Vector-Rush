# Vector Rush

Vector Rush is a 3D arcade racing game that runs in the browser on desktop and mobile. Race seven rivals across three circuits with drifts, ramps, takedowns, and three levels of nitro.

**[Play Vector Rush](https://tahsinraihan.github.io/Vector-Rush/)**

![A red car wrecking a rival at Solaris Grand Prix](docs/solaris.webp)

| Garage | Neon Circuit | Alpine Canyon |
| --- | --- | --- |
| ![Garage with an orange car on a turntable](docs/garage.webp) | ![Night race through a lit city](docs/neon.webp) | ![Mountain race at sunset](docs/alpine.webp) |

## Contents

- [Features](#features)
- [Controls](#controls)
- [Gameplay](#gameplay)
- [Cars](#cars)
- [Circuits](#circuits)
- [Run locally](#run-locally)
- [Test](#test)
- [Deploy](#deploy)
- [Project structure](#project-structure)
- [Credits](#credits)

## Features

- **Physics:** tire slip curves, weight transfer, downforce, gears, slipstream, and assisted drifting, simulated at 120 steps per second
- **Stunts:** ramp jumps, barrel rolls, and flat spins
- **Contact:** barrier crashes, car-to-car collisions, and takedowns
- **Rivals:** seven opponents with three difficulty levels
- **Graphics:** image-based lighting, dynamic shadows, reflective paint, wet asphalt, motion blur, bloom, smoke, sparks, and tire marks
- **Performance:** automatic quality selection, with resolution that adapts to keep the frame rate steady
- **Input:** keyboard, touch, tilt, and gamepad
- **Garage:** five cars and ten paint colors
- **Saved progress:** settings and best laps are stored in the browser

## Controls

### Keyboard

| Action | Keys |
| --- | --- |
| Steer | `A` / `D` or `Left` / `Right` |
| Accelerate | `W` or `Up` |
| Brake | `S` or `Down` |
| Drift | `Space` while steering |
| Nitro | `Shift`, `E`, or `N` |
| Change camera | `C` |
| Reset car | `R` |
| Pause | `Esc` or `P` |
| Sound on or off | `M` |

### Touch

The car accelerates automatically. Steer with the pad on the left, and use the **Drift** and **Nitro** buttons on the right. Holding **Drift** while driving straight brakes. Tilt steering and the automatic throttle can be changed in **Settings**.

### Gamepad

| Action | Xbox layout |
| --- | --- |
| Steer | Left stick |
| Accelerate / brake | Right trigger / left trigger |
| Nitro | `A` |
| Drift | `X` or right bumper |
| Change camera | `Y` |
| Pause | Menu |

## Gameplay

### Nitro

| Level | How to trigger it |
| --- | --- |
| Nitro | Press nitro once |
| Perfect Nitro | Press again while the bar is inside the highlighted zone |
| Shockwave | Press twice quickly with a full bar |

A second press outside the highlighted zone switches nitro off and saves what is left.

Refill the bar by drifting, following closely behind a rival, landing jumps and stunts, wrecking rivals, and collecting blue bottles.

### Ramps

- **Orange ramps** launch the car into a jump. Steer hard at takeoff to add a flat spin.
- **Purple ramps** launch the car into a barrel roll if it is moving fast enough.

### Takedowns

Hit a rival hard, or while using nitro, to wreck them and gain nitro. A fast, direct hit on a barrier wrecks your own car, which then returns to the track.

## Cars

| Car | Character | Top speed | Acceleration | Handling | Nitro |
| --- | --- | ---: | ---: | ---: | ---: |
| Aurelia GT-R7 | Balanced grand tourer | 356 km/h | 94 | 92 | 92 |
| Kestrel V16 Longtail | Top speed specialist | 392 km/h | 90 | 86 | 97 |
| Vortex RS Track | Maximum cornering grip | 338 km/h | 97 | 100 | 88 |
| Solenne P-One | Hybrid acceleration | 364 km/h | 99 | 94 | 95 |
| Nocturne Prototype LM | Endurance prototype | 378 km/h | 96 | 98 | 100 |

Top speeds are without nitro. All cars, manufacturers, and sponsors in the game are fictional.

## Circuits

Every race is two laps.

| Circuit | Setting | Length |
| --- | --- | ---: |
| Neon Circuit | City highway at night | 4.1 km |
| Alpine Canyon | Mountain pass at sunset | 4.4 km |
| Solaris Grand Prix | Coastal autodrome by day | 4.4 km |

## Run locally

You need a current browser with WebGL 2, and Python 3 or any other static web server. There is nothing to install or build.

```bash
git clone https://github.com/TahsinRaihan/Vector-Rush.git
cd Vector-Rush
python -m http.server 8000
```

Open <http://localhost:8000>. Opening `index.html` directly from disk does not work, because browsers block JavaScript modules on `file://` pages.

Add `?touch` to the address to show the touch controls on a desktop computer.

## Test

The simulation has no browser dependencies, so it can be tested with Node.js:

```bash
npm test
```

| Suite | What it checks |
| --- | --- |
| `tests/sim.mjs` | Vehicle physics and complete races on every circuit |
| `tests/human.mjs` | Races driven with delayed, on/off keyboard-style input, to confirm that they can be finished without excessive crashes |

## Deploy

The game is a static site with relative paths, so any static host can serve the repository as it is. The public version is served by GitHub Pages from the `gh-pages` branch. To publish the current `main` branch:

```bash
npm run deploy
```

## Project structure

```text
index.html          Page, interface markup, and import map
css/                Interface styles
src/
  main.js           Application flow, interface, settings, and quality
  config.js         Cars, circuits, and balance values
  track.js          Circuit geometry, ramps, and racing line
  physics.js        Vehicle dynamics, drift, stunts, and nitro
  race.js           Race rules, rivals, and collisions
  world.js, sky.js  Circuit scenery, terrain, and sky
  carModel.js       Car shapes, paint, and animation
  showroom.js       Garage scene
  post.js, fx.js    Post-processing, smoke, sparks, and tire marks
  camera.js         Race cameras
  audio.js          Synthesized sound
  input.js          Keyboard, touch, tilt, and gamepad input
  assets.js         Asset loading
assets/             Car model, skies, textures, and fonts
vendor/three/       Three.js r170
tests/              Simulation tests
legacy/             The original single-file version of the game
```

## Credits

The car model is based on [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) by Eric Chadwick, Darmstadt Graphics Group GmbH, licensed under CC BY 4.0. Skies, textures, and trees are from [Poly Haven](https://polyhaven.com). See [CREDITS.md](CREDITS.md) for all sources, licenses, and changes.
