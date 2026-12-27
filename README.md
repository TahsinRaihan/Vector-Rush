# Vector Rush

Vector Rush is a 3D arcade racing game that runs in the browser. Pick one of five hypercars, choose a circuit, and race five AI opponents over three laps using drifts, slipstreams, and nitro.

The entire game is a single HTML file built with [Three.js](https://threejs.org/). There is no build step, and the car models, circuits, textures, and sound are all generated in code.

![Vector Rush garage screen showing vehicle selection](docs/garage.png)

## Contents

- [Features](#features)
- [Getting Started](#getting-started)
- [Controls](#controls)
- [Gameplay](#gameplay)
- [Vehicles](#vehicles)
- [Circuits](#circuits)
- [Technical Overview](#technical-overview)
- [Project Structure](#project-structure)
- [Disclaimer](#disclaimer)

## Features

- Five vehicles with individual ratings for top speed, acceleration, handling, and nitro
- Three circuits, each with its own layout, elevation, and scenery
- Six-car races with AI opponents that overtake and avoid obstacles
- Two-stage drift boost, slipstreaming, and rechargeable nitro
- Car-to-car collisions, spin-outs, jumps, and a regenerating shield
- Chase and hood cameras, a live minimap, and lap timing
- Best lap saved locally for each circuit
- Keyboard and on-screen touch controls

## Getting Started

### Requirements

- A modern desktop or mobile browser with WebGL 2 and import map support
- An internet connection, as Three.js is loaded from the jsDelivr CDN

### Run the game

```bash
git clone https://github.com/TahsinRaihan/Vector-Rush.git
cd Vector-Rush
```

Open `vector_rush.html` in your browser. No installation is needed.

To use a local web server instead, for example with Python:

```bash
python -m http.server 8000
```

Then visit <http://localhost:8000/vector_rush.html>.

## Controls

### Racing

| Action | Keys |
| --- | --- |
| Accelerate | `W` or `Up` |
| Brake | `S` or `Down` |
| Steer | `A` / `D` or `Left` / `Right` |
| Drift | `Space` or `Shift` while steering at speed |
| Nitro | `E` or `N` |
| Switch camera | `C` |
| Pause or resume | `Esc` or `P` |
| Toggle sound | `M` |

### Garage

| Action | Input |
| --- | --- |
| Change vehicle | `Left` / `Right`, or select a thumbnail |
| Change circuit | `T`, or select the circuit button |
| Rotate vehicle | Drag |
| Start race | `Enter`, or select **Start race** |

The race pauses automatically when the browser window loses focus.

## Gameplay

### Boosting

- **Drift boost:** Hold a drift, then release it for a boost. A drift longer than 0.35 seconds gives a Drift Turbo. One longer than 1.05 seconds gives a stronger Ultra Drift and restores some nitro.
- **Slipstream:** Follow closely behind a rival to gain speed and recharge nitro faster.
- **Nitro:** Drains while in use and recharges over time. Drifting recharges it fastest.

### Shield

Collisions and hazards drain the shield, which regenerates over time. If it is fully depleted, the car slows sharply and briefly loses engine power and nitro.

### Track elements

| Element | Effect |
| --- | --- |
| Turbo pad (cyan chevrons) | Temporary speed boost |
| Recharge zone (green) | Restores nitro and shield |
| Plasma barrier (red) | Damages the shield and can spin or launch the car |
| Hover drone (moving) | Similar to a barrier, with slightly less damage |

## Vehicles

| Vehicle | Top speed | Acceleration | Handling | Nitro |
| --- | ---: | ---: | ---: | ---: |
| Lamborghini Aventador SVJ | 358 km/h | 95 | 92 | 92 |
| Bugatti Chiron Super Sport | 390 km/h | 91 | 85 | 100 |
| Ferrari LaFerrari | 365 km/h | 97 | 94 | 94 |
| Porsche 911 GT3 RS | 344 km/h | 98 | 100 | 88 |
| McLaren P1 | 362 km/h | 96 | 96 | 93 |

These are in-game balance values, not manufacturer specifications. Two vehicles also have a hidden advantage: the Chiron accelerates harder while boosting, and the shield on the 911 GT3 RS regenerates faster.

## Circuits

| Circuit | Setting | Character |
| --- | --- | --- |
| Neon Circuit | Futuristic Tokyo skyline at night | Flowing corners with moderate elevation changes |
| Alpine Canyon | Mountain pass at sunset, with tunnels | Steep climbs and descents |
| Solaris Grand Prix | Floodlit racing stadium | Mostly flat, with a long opening straight |

## Technical Overview

| Area | Implementation |
| --- | --- |
| Rendering | Three.js 0.170.0 with bloom post-processing |
| Physics | Custom arcade model updated in steps of at most 1/120 second |
| Circuits | Closed Catmull-Rom splines with banked corners |
| Audio | Engine, tire, and nitro sounds synthesized with the Web Audio API |
| Performance | Merged and instanced geometry, with resolution that adapts to frame rate |
| Storage | Best laps kept in browser `localStorage` |

The code is organized into a few main classes inside `vector_rush.html`:

| Class | Responsibility |
| --- | --- |
| `Car` | Vehicle models and animation |
| `Display` | Renderer, garage scene, and post-processing |
| `Circuit` | Track geometry, scenery, and track elements |
| `Synth` | Sound synthesis |
| `Sparks` | Particles and skid marks |
| `Race` | Physics, AI, collisions, and race rules |
| `Game` | Input, menus, and the main loop |

To adjust the game, start with the `specs` array for vehicle ratings and colors, and `trackConfigs` for circuit layouts.

## Project Structure

```text
Vector-Rush/
├── docs/
│   └── garage.png
├── README.md
└── vector_rush.html
```

## Disclaimer

Vector Rush is an unofficial project and is not affiliated with or endorsed by any vehicle manufacturer. All vehicle names and trademarks belong to their respective owners.
