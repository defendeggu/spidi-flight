import type { AircraftSpec } from '../aircraft/spec';
import type { FlightMode, StartPlace } from '../sim/sim';
import { DEG, vec3, type Vec3 } from '../math';
import type { Runway } from '../terrain/runway';
import { TOWER } from '../terrain/landuse';
import { GLIDE, GLIDE_END } from '../flight/assist';
import type { RescuePlan } from './rescue';
import { ringsAlong, type Ring } from './rings';

export type TaskKind = 'lesson' | 'rings' | 'landing' | 'rescue';

export interface Task {
  id: string;
  kind: TaskKind;
  name: string;
  info: string;
  modes: readonly FlightMode[];
  start: StartPlace;
  /** the one of the start or of the landing */
  runway: string;
  rings: Ring[];
  /** ends with a landing on `runway`; the rings before it only show the way */
  land: boolean;
  /** only for the helicopter */
  rescue?: RescuePlan;
  /** wind from the left across the runway (m/s) */
  crosswind: number;
  hint: Record<FlightMode, string>;
}

type Point = readonly [number, number, number];
const BOTH: readonly FlightMode[] = ['easy', 'pilot'];

/** Is this aircraft made for the task? Helicopters fly rescues and rings, all others everything else. */
export const fits = (t: Task, s: AircraftSpec) => (s.rotor ? t.kind === 'rescue' || t.kind === 'rings' : t.kind !== 'rescue');
/** The time counts, and the ghost of the best flight comes along. */
export const timed = (t: Task) => t.kind === 'rings' || t.kind === 'rescue';

/** All tasks. The heights are fixed numbers, so that they do not depend on tiles that are loaded. */
export function createTasks(runways: readonly Runway[]): Task[] {
  const field = (id: string) => runways.find((r) => r.spec.id === id)!, buttwil = field('buttwil');
  const base = { modes: BOTH, runway: 'buttwil', land: false, crosswind: 0 };
  const path = (from: Point, points: Point[], r: number) => {
    const at = vec3(...from), first = points[0];
    return { start: { ...at, heading: Math.atan2(first[0] - at.x, -(first[2] - at.z)) }, rings: ringsAlong(at, points, r) };
  };
  /** a place on the approach, `far` m before the end of the glide path */
  const glide = (r: Runway, far: number, across = 0, more = 0): Vec3 => {
    const along = -r.spec.length / 2 + GLIDE_END, p = r.world(along - far, across);
    return vec3(p.x, r.surface(along) + far * Math.tan(GLIDE) + more, p.z);
  };
  const approach = (r: Runway, far: number, across: number, more: number) => ({ ...glide(r, far, across, more), heading: r.spec.heading });
  const gates = (r: Runway, list: [number, number][]): Ring[] => list.map(([far, size]) => ({ ...glide(r, far), r: size, heading: r.spec.heading }));

  // points along the Hallwilersee: metres from its northern part, to the side (right positive), height
  const lake = (list: [number, number, number][]): Point[] => list.map(([far, side, y]) => [-3780 + far * 0.2217 - side * 0.9751, y, -19700 + far * 0.9751 + side * 0.2217]);
  const out = (far: number, side: number, up: number): Point => {
    const half = buttwil.spec.length / 2, p = buttwil.world(half + far, side);
    return [p.x, buttwil.surface(half) + up, p.z];
  };
  /** around the transmitter: angle clockwise from north, distance, height */
  const around = (deg: number, r: number, y: number): Point => [TOWER.x + Math.sin(deg * DEG) * r, y, TOWER.z - Math.cos(deg * DEG) * r];

  const [lakeStart] = lake([[0, 0, 600]]), [lowStart] = lake([[-500, 0, 560]]);
  return [
    {
      ...base, id: 'straight', kind: 'lesson', name: 'Geradeaus', info: 'Ruhig bleiben und durch vier grosse Ringe fliegen',
      ...path(lakeStart, lake([[800, 0, 600], [1500, 0, 600], [2200, 0, 600], [2900, 25, 600]]), 45),
      hint: { easy: 'Lass den Stick los: Das Flugzeug fliegt von selbst geradeaus.', pilot: 'Halte Flügel und Nase am Horizont, mit kleinen Bewegungen.' },
    },
    {
      ...base, id: 'turns', kind: 'lesson', name: 'Kurven', info: 'Links, rechts, links über dem Hallwilersee',
      ...path(lakeStart, lake([[700, 0, 600], [1400, 220, 600], [2100, 220, 600], [2850, -150, 600], [3550, -150, 600]]), 42),
      hint: { easy: 'Links oder rechts drücken, bis die Nase zum Ring zeigt, dann loslassen.', pilot: 'Schräglage geben, leicht ziehen, vor dem Ring wieder gerade richten.' },
    },
    {
      ...base, id: 'climb', kind: 'lesson', name: 'Steigen und Sinken', info: 'Hinauf und hinunter, Ring für Ring',
      ...path(lakeStart, lake([[700, 0, 600], [1450, 0, 650], [2200, 0, 700], [2950, 0, 640], [3700, 0, 580]]), 42),
      hint: { easy: 'Pfeil nach oben steigt, Pfeil nach unten sinkt.', pilot: 'Zum Steigen Gas geben und sanft ziehen, zum Sinken Gas wegnehmen.' },
    },
    {
      ...base, id: 'rings', kind: 'lesson', name: 'Ringe', info: 'Kurven und Höhe zusammen, die Ringe sind kleiner',
      ...path(lakeStart, lake([[700, 60, 600], [1400, 200, 630], [2100, 60, 660], [2800, -160, 620], [3500, -60, 580], [4200, 100, 560]]), 32),
      hint: { easy: 'Schau schon zum übernächsten Ring. Der Pfeil oben zeigt den nächsten.', pilot: 'Schau schon zum übernächsten Ring. Der Pfeil oben zeigt den nächsten.' },
    },
    {
      ...base, id: 'takeoff', kind: 'lesson', name: 'Start', info: 'Von der Piste Buttwil in die Luft',
      start: 'runway', rings: ringsAlong(vec3(...out(0, 0, 0)), [out(800, 0, 105), out(1600, 0, 170), out(2400, -200, 215)], 45),
      hint: { easy: 'Gas halten: Das Flugzeug hebt von selbst ab. Dann durch die Ringe.', pilot: 'Vollgas, mit dem Seitenruder in der Mitte bleiben, dann sanft ziehen.' },
    },
    {
      ...base, id: 'approach', kind: 'lesson', name: 'Anflug', info: 'Auf dem Gleitweg zur Piste sinken',
      start: approach(buttwil, 3000, 0, 0), rings: gates(buttwil, [[2400, 40], [1800, 36], [1200, 32], [700, 26], [400, 20]]),
      hint: { easy: 'Langsamer werden und leicht sinken, immer durch die Mitte der Ringe.', pilot: 'Gas zurück, Klappen ausfahren, die Ringe zeigen den Gleitweg.' },
    },
    {
      ...base, id: 'landing', kind: 'lesson', name: 'Landung', info: 'Aufsetzen, bremsen, stehen bleiben', land: true,
      start: approach(buttwil, 1900, 0, 0), rings: gates(buttwil, [[1300, 34], [700, 26]]),
      hint: { easy: 'Langsamer halten bis zum Stillstand und auf die Piste zielen.', pilot: 'Über dem Boden Gas weg, Nase sanft anheben, aufsetzen, bremsen.' },
    },
    {
      ...base, id: 'crosswind', kind: 'lesson', name: 'Landen bei Seitenwind', info: 'Der Wind bläst von links quer über die Piste', land: true, modes: ['pilot'], crosswind: 4.5,
      start: approach(buttwil, 2200, 0, 0), rings: gates(buttwil, [[1500, 34], [800, 26]]),
      hint: { easy: '', pilot: 'Halte die Nase in den Wind. Kurz vor dem Aufsetzen mit dem Seitenruder gerade richten.' },
    },
    {
      ...base, id: 'lake', kind: 'rings', name: 'Hallwilersee', info: 'Im Slalom tief über den See',
      ...path(lowStart, lake([[300, 0, 520], [1050, 80, 500], [1800, -30, 495], [2550, 90, 495], [3300, 0, 495], [4050, 130, 500], [4800, 50, 495], [5550, 150, 500], [6300, 80, 520]]), 28),
      hint: { easy: 'Boost gibt mehr Tempo, dafür werden die Kurven weiter.', pilot: 'Tief und schnell, aber der See ist hart.' },
    },
    {
      ...base, id: 'ridge', kind: 'rings', name: 'Lindenberg', info: 'Über den Grat und hinunter zum Baldeggersee',
      ...path([3000, 900, -16200], [[3250, 890, -15400], [3300, 890, -14500], [3550, 920, -13700], [4050, 920, -13000], [4450, 920, -12250], [4600, 920, -11450], [4200, 925, -10700], [3500, 865, -10200], [2700, 790, -9800], [1900, 710, -9300], [1150, 630, -8750], [400, 560, -8250], [100, 540, -7450]], 30),
      hint: { easy: 'Auf dem Grat Tempo sammeln, dann geht es bergab.', pilot: 'Auf dem Grat Tempo sammeln, dann geht es bergab.' },
    },
    {
      ...base, id: 'tower', kind: 'rings', name: 'Landessender', info: 'Eine Runde um den Sendeturm Beromünster', runway: 'beromuenster',
      ...path(around(55, 1500, 860), [around(88, 1020, 870), around(122, 840, 890), around(158, 780, 905), around(194, 760, 915), around(230, 760, 925), around(266, 760, 935), around(302, 760, 935), around(338, 770, 925), around(14, 800, 910), [-5250, 870, -6890], [-4450, 815, -6640]], 30),
      hint: { easy: 'Der Turm bleibt immer rechts von dir.', pilot: 'Der Turm bleibt immer rechts von dir.' },
    },
    ...(['buttwil', 'beromuenster'] as const).map((id): Task => ({
      ...base, id: `land-${id}`, kind: 'landing', name: field(id).spec.name.replace('Flugplatz ', ''), runway: id, land: true, rings: [],
      info: `Anflug aus 3 km, ${field(id).spec.length} m Gras`, start: approach(field(id), 3000, -180, 15),
      hint: { easy: 'Auf die Piste zielen, langsamer halten bis zum Stillstand.', pilot: 'Zwei weisse und zwei rote Lichter: Der Gleitweg stimmt.' },
    })),
    ...rescues(buttwil),
  ];
}

/** Five rescues at the Lindenberg and the Pilatus. Nobody is hurt: people are tired, late or stuck. */
function rescues(buttwil: Runway): Task[] {
  const beside = buttwil.world(0, 45), field = vec3(beside.x, buttwil.surface(0), beside.z), alp = vec3(1200, 1193, 16400);
  const one = (id: string, name: string, info: string, pad: Vec3, people: Vec3[], easy: string): Task => ({
    id, kind: 'rescue', name, info, modes: BOTH, runway: 'buttwil', rings: [], land: false, crosswind: 0, rescue: { people, pad },
    start: { x: pad.x, y: pad.y + 16, z: pad.z, heading: Math.atan2(people[0].x - pad.x, -(people[0].z - pad.z)) },
    hint: { easy, pilot: 'Winde (Enter oder ✕) halten lässt das Seil hinunter, loslassen zieht es ein.' },
  });
  return [
    one('rescue-hike', 'Müde Beine', 'Lindenberg: Jemand mag nicht mehr zurücklaufen', field, [vec3(4600, 822, -11450)], 'Hinfliegen, daneben landen und kurz warten. Dann zurück zum Landeplatz.'),
    one('rescue-wood', 'Lichtung im Wald', 'Lindenberg: vom Weg abgekommen, landen geht nicht', field, [vec3(4146, 815, -12444)], 'Über der Person schweben und die Winde halten (Enter oder ✕), bis jemand angehängt ist.'),
    one('rescue-esel', 'Letzte Bahn verpasst', 'Pilatus: Auf dem Esel wartet jemand am Gipfel', alp, [vec3(200, 2115, 17050)], 'Zuerst hoch hinauf, dann über dem Gipfel das Seil hinunterlassen.'),
    one('rescue-ridge', 'Nebel am Grat', 'Pilatus: je eine Person auf Tomlishorn und Widderfeld', alp, [vec3(-925, 2123, 17650), vec3(-1875, 2071, 18100)], 'Zwei Gipfel, zwei Personen. Der Pfeil zeigt immer zur nächsten.'),
    one('rescue-alps', 'Gewitter im Anzug', 'Pilatus: drei Alpen, drei Personen', alp, [vec3(-650, 1422, 16200), vec3(-200, 1848, 17650), vec3(650, 1969, 16975)], 'Auf den Alpen kannst du landen, am Steilhang hilft die Winde.'),
  ];
}

/** Wind of a task: from the left across its runway. */
export const taskWind = (t: Task, r: Runway) => vec3(-r.dz * t.crosswind, 0, r.dx * t.crosswind);
