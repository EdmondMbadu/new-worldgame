import type { Mission } from '../missions';

export type Track = { id: string; name: string; place: string; line: string; mission: Mission; laps: 1 };
const base = { tagline: '', briefing: '', outcome: '', seconds: 9999, lives: 0, night: 0.8, bend: 1, sky: '#172b40', sun: '#ffe1a3', mud: [] as [number, number][], radio: [], sections: [], detours: [] as [number, number][] };
/**
 * Three roads built for speed: wide decks, corners that reward a slide, crests
 * that throw the truck, and one longer ridge track each with extra sunlight.
 * They borrow the look and plants of the chapter whose number they carry.
 */
export const TRACKS: Track[] = [
  {
    id: 'savanna', name: 'Savanna Sprint', place: 'Tshela grasslands · morning', line: 'Fast sweepers and three big jumps', laps: 1,
    mission: {
      ...base, id: 0, title: 'Savanna Sprint', place: 'Ndingi', region: 'Open savanna', signature: '', length: 2050, rain: 0, seed: 317, width: 6.7,
      curve: [[25, 0.0152, 0.35], [13, 0.0231, 1.9], [30, 0.0049, 0.9]], hills: [[4.2, 0.0121, 0.2], [2.4, 0.0262, 1.1]], grade: -0.006,
      fork: [760, 1010], ridges: [], cliff: 54, vista: { drop: 70, rise: 30, roll: 0.0031 }, villages: [70, 1130, 1880],
      race: { jumps: [{ z: 455, height: 2.1, run: 26 }, { z: 1240, height: 2.6, run: 30 }, { z: 1655, height: 2.0, run: 24 }], look: { from: 24, to: 15, azimuth: 1.05, cloud: 0.3, storm: 0.02, haze: 0.85, mist: 0.25 } },
    },
  },
  {
    id: 'forest', name: 'Mayombe Run', place: 'Mayombe rainforest · after rain', line: 'Narrow, wet and always turning', laps: 1,
    mission: {
      ...base, id: 1, title: 'Mayombe Run', place: 'Nganga Tsanga', region: 'Rain forest', signature: '', length: 1960, rain: 0.35, seed: 541, width: 5.9, mud: [[610, 690], [1380, 1450]],
      curve: [[17, 0.0212, 0.9], [9, 0.0365, 2.1], [16, 0.0078, 0.3]], hills: [[4.4, 0.0136, 0.3], [2.1, 0.0291, 1.4]], grade: 0.004,
      fork: [860, 1100], ridges: [], cliff: 54, vista: { drop: 34, rise: 62, roll: 0.0057 }, villages: [70, 1210, 1800],
      race: { jumps: [{ z: 520, height: 1.7, run: 22 }, { z: 1590, height: 2.1, run: 25 }], look: { from: 21, to: 13, azimuth: 0.75, cloud: 0.56, storm: 0.2, haze: 1.15, mist: 0.9 } },
    },
  },
  {
    id: 'escarpment', name: 'Escarpment', place: 'Highland road · last light', line: 'Two hairpins above the drop, into the dark', laps: 1,
    mission: {
      ...base, id: 3, title: 'Escarpment', place: 'Kiobo Kwimba', region: 'Highland escarpment', signature: '', length: 2120, rain: 0, seed: 733, width: 6.0,
      curve: [[21, 0.0142, 0.5], [11, 0.0261, 2.2], [14, 0.0063, 1.3]], hills: [[3.4, 0.0134, 1], [2.2, 0.0252, 0.2]], grade: 0.013,
      fork: [1190, 1420], ridges: [560, 960], cliff: 82, vista: { drop: 96, rise: 72, roll: 0.0039 }, villages: [70, 1090, 1960],
      race: { jumps: [{ z: 330, height: 1.9, run: 24 }, { z: 1560, height: 2.4, run: 28 }, { z: 1800, height: 1.8, run: 23 }], look: { from: 8.5, to: -4.5, azimuth: 0.5, cloud: 0.42, storm: 0.12, haze: 1.05, mist: 0.8 } },
    },
  },
];
export const trackById = (id: string) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
/** Stations of the start line and the finish: room to line up, and room to stop in the clinic yard. */
export const START_Z = 26;
export const finishZ = (m: Mission) => m.length - 62;
