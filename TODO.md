# Rebuild Status

Goal: turn Vector Rush into an Asphalt 8 style arcade racer with realistic cars, believable physics, and polished animation, playable on desktop and mobile, and ready to deploy as a static site.

Working agreement: commit and push after each small edit.

## Current state

The rebuild is not playable yet. There is no `index.html`, and nothing connects the new modules into a game. The original game in `vector_rush.html` is unchanged and still works, and `README.md` still describes that version.

| File | Contents | Status |
| --- | --- | --- |
| `src/config.js` | Five cars, rivals, three circuits | Done |
| `src/track.js` | Spline, banking, ramps, nitro bottles, racing line | Done, covered by simulation |
| `src/physics.js` | Tires, load transfer, gears, drift, nitro, jumps, wrecks, collisions | Done, covered by simulation, not yet tuned by hand |
| `src/race.js` | Laps, positions, rival drivers, pickups, slipstream, takedowns | Done, covered by simulation |
| `src/assets.js` | Texture and car model loading | Done |
| `src/carModel.js` | Car reshaping, aero kits, materials, animation | Renders correctly when still; animation in motion is untested |
| `src/showroom.js` | Garage scene | Renders; contact shadow needs fixing |
| `src/sky.js` | HDR sky dome and environment lighting | Written, never run |
| `tests/sim.mjs` | Headless races on all circuits and vehicle checks | Passing (`npm test`) |

`assets/` and `vendor/three/` are complete. Sources and licenses are in `CREDITS.md`.

## Remaining work

1. **Garage fix:** the floor in `showroom.js` is transparent and covers the contact shadow, so cars look slightly afloat. Make the floor opaque. Soften the bright blue streak from the rear light.
2. **World (`src/world.js`):** road with asphalt texture, lane markings and kerbs; barriers; ramps; nitro bottles; start gantry; sun shadows that follow the player. Themes: `city` (night, `dusk` sky darkened, buildings, street lights), `mountain` (`sunset` sky, terrain, pines, rock), `coast` (`day` sky, grandstands, trees, sand). `assets/tex/trees.webp` is a four-column atlas: three pines, then one broadleaf tree.
3. **Effects (`src/fx.js`):** tire smoke, skid marks, sparks, nitro trails, bloom, tone mapping, speed blur, vignette.
4. **Camera:** chase view with lag, shake and speed-based field of view; hood view; intro sweep; slow motion for wrecks; finish orbit.
5. **Audio:** engine sound driven by `rpm` and `gear`, plus turbo, tires, wind, nitro, impacts, and nearby rivals.
6. **Input:** keyboard, touch (steering, drift, nitro, optional tilt, automatic throttle), and gamepad.
7. **Interface:** loading screen, garage with car, paint and circuit selection, race display, pause, results, settings, saved best laps.
8. **Main loop (`src/main.js`, `index.html`, styles):** connect everything, with quality levels that adapt to the device.
9. **Verification:** play full races in a browser, check phone-sized screens, and measure frame rate on real phones.
10. **Release:** decide what to do with `vector_rush.html`, rewrite `README.md` with new screenshots and controls, add a web app manifest, then deploy. GitHub Pages suits the project because there is no build step.

## Notes

- The new version uses JavaScript modules, so it needs a web server for local testing: `npm start`, which requires Python.
- Use the import map entries `three` -> `./vendor/three/three.module.min.js` and `three/addons/` -> `./vendor/three/addons/`.
- Axes: Y is up and cars face +Z at heading 0. Positive lateral offset, steering, and curvature all mean right.
- `Race.update(dt, input)` runs physics at 120 Hz and returns the interpolation factor for `CarModel.update`. Read `race.events` each frame, then clear it.
- Car names are fictional because all five cars share one reshaped CC BY 4.0 model. Real branded models would need a license that allows redistribution. The Ferrari model in the Three.js examples was rejected because its license could not be verified.
