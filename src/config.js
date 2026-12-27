// Vehicle and circuit definitions. All balance values live here.

// body: [length, tail length, width, roof height, nose drop, ride height] multipliers used to reshape the base model.
// kit: aero parts added by carModel.js.
export const CARS = [
  {
    id: 'aurelia', make: 'Aurelia', name: 'GT-R7', tag: 'Balanced grand tourer',
    top: 356, accel: 94, grip: 92, nitro: 92, power: 850, mu: 1.98, boost: 1.0,
    paint: 0xb80a0e, paint2: 0x0b0c0f, accent: 0x7a0606, rim: 0x16181c, caliper: 0xffb400,
    body: { len: 1, tail: 1, wide: 1, roof: 1, nose: 0 }, kit: { wing: 'low', splitter: 1, canard: 0 },
  },
  {
    id: 'kestrel', make: 'Kestrel', name: 'V16 Longtail', tag: 'Top speed specialist',
    top: 392, accel: 90, grip: 86, nitro: 97, power: 900, mu: 1.88, boost: 1.06,
    paint: 0x0a2f8f, paint2: 0x05070d, accent: 0x9aa4b5, rim: 0xb9c0ca, caliper: 0x2aa8ff,
    body: { len: 1.03, tail: 1.2, wide: 1.0, roof: 0.96, nose: -0.02 }, kit: { wing: 'tail', splitter: 0, canard: 0 },
  },
  {
    id: 'vortex', make: 'Vortex', name: 'RS Track', tag: 'Maximum cornering grip',
    top: 338, accel: 97, grip: 100, nitro: 88, power: 840, mu: 2.14, boost: 0.98,
    paint: 0x5fbf0a, paint2: 0x0a0b0c, accent: 0x111214, rim: 0x0d0e10, caliper: 0xf4f4f4,
    body: { len: 0.96, tail: 0.95, wide: 1.05, roof: 1.05, nose: 0 }, kit: { wing: 'gt', splitter: 1, canard: 1 },
  },
  {
    id: 'solenne', make: 'Solenne', name: 'P-One', tag: 'Hybrid acceleration',
    top: 364, accel: 99, grip: 94, nitro: 95, power: 910, mu: 2.0, boost: 1.03,
    paint: 0xe06a00, paint2: 0x0b0b0d, accent: 0x2a2a2e, rim: 0x2b2f36, caliper: 0xff5a00,
    body: { len: 1.0, tail: 1.06, wide: 1.03, roof: 0.93, nose: -0.03 }, kit: { wing: 'mid', splitter: 1, canard: 0 },
  },
  {
    id: 'nocturne', make: 'Nocturne', name: 'Prototype LM', tag: 'Endurance prototype',
    top: 378, accel: 96, grip: 98, nitro: 100, power: 900, mu: 2.08, boost: 1.05,
    paint: 0x9aa0a8, paint2: 0x08090b, accent: 0x36e0ff, rim: 0x08090b, caliper: 0x36e0ff,
    body: { len: 1.05, tail: 1.14, wide: 1.07, roof: 0.9, nose: -0.04 }, kit: { wing: 'gt', splitter: 1, canard: 1, fin: 1, scoop: 1 },
  },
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
