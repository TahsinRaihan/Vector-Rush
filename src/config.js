// Vehicle and circuit definitions. All balance values live here.

// id: model files in assets/cars. mu: tire grip. aero: downforce. slide: how readily the rear steps out.
// exhaust: [side offset, height, distance forward from the rear bumper].
export const CARS = [
  { id: 'veyron', make: 'Bugatti', name: 'Veyron Super Sport', tag: 'Top speed specialist', top: 408, accel: 95, grip: 87, nitro: 97, power: 930, mu: 1.9, aero: 1, slide: 0.95, boost: 1.05, tune: 0.8, paint: 0x0a2f8f, exhaust: [0.16, 0.33, 0.06] },
  { id: 'sesto', make: 'Lamborghini', name: 'Sesto Elemento', tag: 'Featherweight V10', top: 350, accel: 99, grip: 97, nitro: 92, power: 880, mu: 2.08, aero: 1.1, slide: 1.05, boost: 1, tune: 1.12, paint: 0x3b3f45, exhaust: [0.12, 0.42, 0.1] },
  { id: 'huracan', make: 'Lamborghini', name: 'Huracán', tag: 'Balanced all-rounder', top: 342, accel: 95, grip: 95, nitro: 94, power: 850, mu: 2.04, aero: 1, slide: 1, boost: 1.02, tune: 1.1, paint: 0xf07a00, exhaust: [0.42, 0.26, 0.02] },
  { id: 'r8', make: 'Audi', name: 'R8', tag: 'All-wheel-drive stability', top: 330, accel: 92, grip: 96, nitro: 95, power: 820, mu: 2.06, aero: 0.95, slide: 0.88, boost: 1.04, tune: 1.05, paint: 0xd9dde2, exhaust: [0.62, 0.3, 0.03] },
  { id: 'p959', make: 'Porsche', name: '959', tag: 'Rear-engined legend', top: 324, accel: 90, grip: 92, nitro: 100, power: 800, mu: 1.98, aero: 0.85, slide: 1.18, boost: 1.1, tune: 0.92, paint: 0xb0141a, exhaust: [0.5, 0.24, 0.05] },
  { id: 'corvette', make: 'Chevrolet', name: 'Corvette Stingray', tag: 'Front-engined drifter', top: 328, accel: 91, grip: 90, nitro: 96, power: 815, mu: 1.95, aero: 0.85, slide: 1.25, boost: 1.05, tune: 0.72, paint: 0x7a0608, exhaust: [0.14, 0.32, 0.02] },
  { id: 'gemera', make: 'Koenigsegg', name: 'Gemera', tag: 'Hybrid megacar', top: 396, accel: 98, grip: 89, nitro: 96, power: 940, mu: 1.93, aero: 0.95, slide: 0.98, boost: 1.04, tune: 0.88, paint: 0x5c6672, exhaust: [0.3, 0.36, 0.05] },
  { id: 'formula', make: 'Formula 1', name: 'Grand Prix', tag: 'Open-wheel downforce', top: 372, accel: 100, grip: 100, nitro: 88, power: 960, mu: 2.2, aero: 1.7, slide: 0.8, boost: 0.98, tune: 1.5, paint: 0x0a55c4, open: true, lamp: [0.02, 0.36], exhaust: [0.05, 0.42, 0.45] },
];

export const RIVALS = ['Nova', 'Kairo', 'Vega', 'Axel', 'Lyra', 'Orion', 'Juno'];
export const RIVAL_PAINTS = [0x0b1c3f, 0xd8b400, 0x0f6b45, 0x4a1691, 0xe9ecef, 0x0a7fa0, 0x1a1b1e];

// pts: closed centerline control points [x, y, z] in meters.
// ramps: [position 0..1, lateral offset, type], placed on near-straight road so they can be lined up. bottles: [position 0..1, lateral offset].
export const TRACKS = [
  {
    id: 'neon', name: 'Neon Circuit', sub: 'City highway at night', laps: 2, width: 21, theme: 'city',
    pts: [[0, 10, -120], [0, 10, 330], [150, 22, 610], [480, 34, 640], [700, 20, 430], [650, 12, 150], [800, 14, -110], [1080, 32, -260], [1070, 26, -620], [740, 12, -720], [440, 16, -500], [130, 18, -460]],
    ramps: [[0.1, 0, 'jump'], [0.46, 2, 'barrel'], [0.608, 0, 'jump'], [0.79, -2, 'barrel']],
  },
  {
    id: 'alpine', name: 'Alpine Canyon', sub: 'Mountain pass at sunset', laps: 2, width: 19, theme: 'mountain',
    pts: [[0, 10, -100], [0, 16, 380], [190, 44, 690], [540, 78, 720], [790, 96, 480], [640, 88, 230], [860, 66, 10], [1130, 38, -230], [950, 20, -560], [620, 14, -470], [420, 26, -720], [110, 18, -480]],
    ramps: [[0.13, 0, 'jump'], [0.298, -2, 'barrel'], [0.615, 0, 'jump'], [0.875, 2, 'barrel']],
  },
  {
    id: 'solaris', name: 'Solaris Grand Prix', sub: 'Coastal autodrome by day', laps: 2, width: 23, theme: 'coast',
    pts: [[0, 4, -150], [0, 4, 540], [110, 6, 790], [370, 9, 800], [470, 8, 560], [420, 5, 330], [640, 7, 210], [930, 11, 170], [1070, 9, -110], [900, 6, -440], [590, 5, -390], [450, 5, -640], [150, 4, -630]],
    ramps: [[0.115, 0, 'jump'], [0.44, 0, 'barrel'], [0.62, 0, 'jump']],
  },
];
