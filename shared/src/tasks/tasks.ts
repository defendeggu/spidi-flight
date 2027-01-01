import { isBig, type AircraftSpec } from '../aircraft/spec';
import type { FlightMode, StartPlace } from '../sim/sim';
import { DEG, vec3, type Vec3 } from '../math';
import type { Runway } from '../terrain/runway';
import { TOWER } from '../terrain/landuse';
import { GLIDE, GLIDE_END } from '../flight/assist';
import type { RescuePlan } from './rescue';
import { ringsAlong, type Ring } from './rings';
import type { Sight } from './sights';
import type { DropPlan } from './drop';
import type { RefuelPlan } from './refuel';
import type { SoarPlan } from './soar';
import { weatherById, type Weather } from '../flight/weather';
import { aircraftById, GLIDER, HELICOPTER, HORNET, PORTER, RACER, TRAINER } from '../aircraft/index';

export type TaskKind = 'lesson' | 'rings' | 'landing' | 'rescue' | 'soar' | 'tour' | 'drop' | 'refuel';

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
  /** only for the glider */
  soar?: SoarPlan;
  /** only for aircraft with parachutists on board */
  drop?: DropPlan;
  /** only for aircraft with a probe */
  refuel?: RefuelPlan;
  /** a course between pylons, only for the most agile ones */
  pylons?: boolean;
  /** length of the runway if the task needs it (m) */
  length?: number;
  /** sights to photograph, without a clock */
  tour?: readonly Sight[];
  /** moving air of the whole landscape instead of the wind across the runway */
  weather?: Weather['id'];
  /** wind from the left across the runway (m/s) */
  crosswind: number;
  hint: Record<FlightMode, string>;
}

type Point = readonly [number, number, number];
const BOTH: readonly FlightMode[] = ['easy', 'pilot'];

/** Is this aircraft made for the task? Helicopters fly rescues, rings and tours, gliders only their own tasks, the big ones only landings and tours. */
export function fits(t: Task, s: AircraftSpec) {
  if (t.pylons) return !s.rotor && s.rollRate > 3.5;
  if (t.drop) return s.jumpers !== undefined;
  if (t.refuel) return s.probe !== undefined;
  if (s.glider) return t.kind === 'soar';
  if (s.rotor) return ['rescue', 'rings', 'tour'].includes(t.kind);
  return !['rescue', 'soar', ...(isBig(s) ? ['lesson', 'rings'] : [])].includes(t.kind) && (t.length ?? Infinity) >= (s.needs ?? 0);
}
/** Some tasks come with their aircraft, whatever is chosen in the menu. */
export const ownAircraft = (t: Task): AircraftSpec | null => (t.kind === 'rescue' ? HELICOPTER : t.kind === 'soar' ? GLIDER : null);
/** What is really flown: the aircraft of the task, the chosen one, or one that is made for it. */
export function aircraftFor(t: Task | null, chosen: string): AircraftSpec {
  const s = aircraftById(chosen) ?? TRAINER;
  return t ? ownAircraft(t) ?? (fits(t, s) ? s : t.pylons ? RACER : t.drop ? PORTER : t.refuel ? HORNET : TRAINER) : s;
}
/** The time counts, and the ghost of the best flight comes along. */
export const timed = (t: Task) => t.kind === 'rings' || t.kind === 'rescue' || t.soar?.climb !== undefined;

/** All tasks (in Alpnach a hill stands in the approach: it begins behind it). The heights are fixed numbers, so that they do not depend on tiles that are loaded. */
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

  // course of Emmen: metres along the runway and to the right of it; the pylons are 34 m high
  const emmen = field('emmen'), low = 26, race: Point[] = ([[-700, 90], [-350, 130], [0, 80], [350, 130], [700, 80], [905, -110], [700, -300], [350, -180], [0, -130], [-350, -180], [-700, -110], [-1000, -110]] as const).map(([along, across]) => {
    const p = emmen.world(along, across);
    return [p.x, emmen.surface(along) + low, p.z];
  });
  const line = emmen.world(-1350, 90), before: Point = [line.x, emmen.surface(-1100) + 60, line.z];
  const course = path(before, race, 18), pylons = { ...course, rings: course.rings.map((g) => ({ ...g, gate: { half: 18, low: -16, high: 14 } })) };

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
      hint: { easy: 'Ziehen (Pfeil nach unten) steigt, drücken (Pfeil nach oben) sinkt.', pilot: 'Zum Steigen Gas geben und sanft ziehen, zum Sinken Gas wegnehmen.' },
    },
    {
      ...base, id: 'rings', kind: 'lesson', name: 'Ringe', info: 'Kurven und Höhe zusammen, die Ringe sind kleiner',
      ...path(lakeStart, lake([[700, 60, 600], [1400, 200, 630], [2100, 60, 660], [2800, -160, 620], [3500, -60, 580], [4200, 100, 560]]), 32),
      hint: { easy: 'Schau schon zum übernächsten Ring. Der Pfeil oben zeigt den nächsten.', pilot: 'Schau schon zum übernächsten Ring. Der Pfeil oben zeigt den nächsten.' },
    },
    {
      ...base, id: 'takeoff', kind: 'lesson', name: 'Start', info: 'Von der Piste Buttwil in die Luft',
      start: 'runway', length: buttwil.spec.length, rings: ringsAlong(vec3(...out(0, 0, 0)), [out(800, 0, 105), out(1600, 0, 170), out(2400, -200, 215)], 45),
      hint: { easy: 'Gas halten: Das Flugzeug hebt von selbst ab. Dann durch die Ringe.', pilot: 'Vollgas, mit dem Seitenruder in der Mitte bleiben, dann sanft ziehen.' },
    },
    {
      ...base, id: 'approach', kind: 'lesson', name: 'Anflug', info: 'Auf dem Gleitweg zur Piste sinken',
      start: approach(buttwil, 3000, 0, 0), rings: gates(buttwil, [[2400, 40], [1800, 36], [1200, 32], [700, 26], [400, 20]]),
      hint: { easy: 'Langsamer werden und leicht sinken, immer durch die Mitte der Ringe.', pilot: 'Gas zurück, Klappen ausfahren, die Ringe zeigen den Gleitweg.' },
    },
    {
      ...base, id: 'landing', kind: 'lesson', name: 'Landung', info: 'Aufsetzen, bremsen, stehen bleiben', land: true, length: buttwil.spec.length,
      start: approach(buttwil, 1900, 0, 0), rings: gates(buttwil, [[1300, 34], [700, 26]]),
      hint: { easy: 'Langsamer halten bis zum Stillstand und auf die Piste zielen.', pilot: 'Über dem Boden Gas weg, Nase sanft anheben, aufsetzen, bremsen.' },
    },
    {
      ...base, id: 'crosswind', kind: 'lesson', name: 'Landen bei Seitenwind', info: 'Der Wind bläst von links quer über die Piste', land: true, length: buttwil.spec.length, modes: ['pilot'], crosswind: 4.5,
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
    {
      ...base, id: 'pylons', kind: 'rings', name: 'Air Race Emmen', info: 'Zwischen den Pylonen hindurch, tief und schnell', runway: 'emmen', pylons: true, ...pylons,
      hint: { easy: 'Immer zwischen den beiden Pylonen hindurch, nicht darüber. Berühren kostet 3 Sekunden.', pilot: 'Zwischen den Pylonen hindurch, nicht darüber. Berühren kostet 3 Sekunden.' },
    },
    ...runways.filter((r) => !r.pad).map((r) => ({ r, far: r.spec.id === 'alpnach' ? 1200 : 3000 })).map(({ r, far }): Task => ({
      ...base, id: `land-${r.spec.id}`, kind: 'landing', name: r.spec.name.replace('Flugplatz ', ''), runway: r.spec.id, land: true, rings: [], length: r.spec.length,
      info: `Anflug aus ${(far / 1000).toFixed(far % 1000 ? 1 : 0).replace('.', ',')} km, ${r.spec.length} m ${r.spec.surface === 'grass' ? 'Gras' : 'Asphalt'}`, start: approach(r, far, far * -0.06, 15),
      hint: { easy: 'Auf die Piste zielen, langsamer halten bis zum Stillstand.', pilot: 'Zwei weisse und zwei rote Lichter: Der Gleitweg stimmt.' },
    })),
    ...rescues(buttwil),
    ...soaring(out),
    ...tours(),
    ...drops(field),
    refuelling(),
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

/** Flights without an engine: behind the tow plane, and in the wind that rises on the north side of the Pilatus. */
function soaring(out: (far: number, side: number, up: number) => Point): Task[] {
  const base = { kind: 'soar' as const, modes: BOTH, land: false, crosswind: 0, runway: 'buttwil' };
  const wind = { ...base, rings: [], weather: 'northwest' as const };
  return [
    {
      ...base, id: 'soar-tow', name: 'Schleppstart', info: 'Am Seil hinauf, dann allein durch die letzten Ringe',
      start: 'runway', rings: ringsAlong(vec3(...out(0, 0, 0)), [out(900, 0, 190), out(1900, 0, 325), out(2900, -150, 465), out(4300, -700, 480), out(5400, -1700, 435)], 60),
      hint: { easy: 'Gas halten: Das Schleppflugzeug zieht dich hinauf und klinkt oben aus.', pilot: 'Gas gibt dem Schleppflugzeug das Zeichen. Die Bremse klinkt früher aus.' },
    },
    {
      ...wind, id: 'soar-ridge', name: 'Hangaufwind', info: 'Pilatus: ohne Motor auf 2300 m steigen',
      start: { x: 100, y: 1900, z: 16450, heading: 4.35 }, soar: { climb: 2300, good: [420, 280] },
      hint: { easy: 'Flieg nahe am Hang entlang. Dort drückt der Wind die Luft nach oben.', pilot: 'Flieg nahe am Hang entlang und wende immer vom Berg weg.' },
    },
    {
      ...wind, id: 'soar-far', name: 'Weit hinaus', info: 'Vom Pilatus aus in 6 Minuten so weit weg wie möglich',
      start: { x: 100, y: 2250, z: 16450, heading: 4.35 }, soar: { seconds: 360, good: [90, 120] },
      hint: { easy: 'Zuerst am Hang Höhe holen oder gleich los? Nase runter macht schneller, kostet aber Höhe.', pilot: 'Zuerst am Hang Höhe holen oder gleich los? Tempo kostet Höhe.' },
    },
  ];
}

/** Parachutists for a target beside a runway. */
function drops(field: (id: string) => Runway): Task[] {
  const one = (id: string, name: string, info: string, r: Runway, side: number, up: number, crosswind: number): Task => {
    const p = r.world(0, side), from = r.world(-4000, side);
    return {
      id, kind: 'drop', name, info, modes: BOTH, runway: r.spec.id, rings: [], land: false, crosswind, drop: { target: vec3(p.x, r.surface(0), p.z), jumpers: 5 },
      start: { x: from.x, y: r.surface(0) + up, z: from.z, heading: r.spec.heading },
      hint: { easy: 'Bring den gelben Kreis auf den roten: Dort landet, wer jetzt springt. B halten, dann springt einer nach dem anderen.', pilot: 'Springen lassen mit B, vor dem Ziel: Der Schwung und der Wind tragen alle weiter.' },
    };
  };
  return [
    one('drop-buttwil', 'Absprung Buttwil', 'Fünf Springer auf das Ziel neben der Piste', field('buttwil'), -50, 850, 1.5),
    one('drop-emmen', 'Absprung im Wind', 'Emmen: höher hinauf, und der Wind schiebt mit', field('emmen'), -110, 1150, 5),
  ];
}

/** Behind the tanker over the Seetal: straight on to the south, back in the north, 2000 m high. */
function refuelling(): Task {
  const refuel: RefuelPlan = { from: vec3(-3500, 2000, -23500), heading: 176 * DEG, speed: 125, straight: 14000, radius: 3500 }, { from, heading } = refuel;
  // behind it, a little lower and to the side
  const back = 1500, side = 120;
  return {
    id: 'refuel', kind: 'refuel', name: 'Luftbetankung', info: 'Hinter der A400M auf 2000 m: mit dem Tankstutzen in den Korb am rechten Flügel', modes: BOTH, runway: 'emmen', rings: [], land: false, crosswind: 0, refuel,
    start: { x: from.x - Math.sin(heading) * back + Math.cos(heading) * side, y: from.y - 70, z: from.z + Math.cos(heading) * back + Math.sin(heading) * side, heading },
    hint: { easy: 'Folge dem Pfeil zur A400M, das Tempo passt sich an. Dahinter mit dem Stick sanft zum Korb rücken.', pilot: 'Von hinten langsam an den Korb: höchstens 25 km/h schneller als der Tanker.' },
  };
}

/** Sights to find and photograph, as long as it takes. */
function tours(): Task[] {
  const base = { kind: 'tour' as const, modes: BOTH, land: false, crosswind: 0, runway: 'buttwil', rings: [] };
  const hint = { easy: 'Der Pfeil zeigt zum nächsten Motiv. Nahe heran, Nase darauf, dann B für das Foto.', pilot: 'Der Pfeil zeigt zum nächsten Motiv. Nahe heran, Nase darauf, dann B für das Foto.' };
  const see = (id: string, name: string, x: number, y: number, z: number, near: number): Sight => ({ id, name, at: vec3(x, y, z), near });
  return [
    {
      ...base, id: 'tour-luzern', name: 'Luzern', info: 'Kapellbrücke, Museggmauer, Hofkirche und der Raddampfer', hint, start: { x: 9000, y: 720, z: 10600, heading: -1.25 },
      tour: [see('kapell', 'Kapellbrücke', 4003, 445, 8997, 350), see('musegg', 'Museggmauer', 3750, 490, 8670, 400), see('hof', 'Hofkirche', 4514, 465, 8507, 350), { id: 'steamer', name: 'Raddampfer', at: null, near: 400 }],
    },
    {
      ...base, id: 'tour-seetal', name: 'Seetal', info: 'Drei Schlösser und Klöster, ein Stift und der Sendeturm', hint, start: { x: -3650, y: 750, z: -23500, heading: 3.3 },
      tour: [see('hallwyl', 'Schloss Hallwyl', -4910, 455, -21150, 400), see('heidegg', 'Schloss Heidegg', 1212, 560, -9369, 400), see('hohenrain', 'Kommende Hohenrain', 4707, 615, -5286, 400), see('stift', 'Stiftskirche Beromünster', -5076, 655, -8103, 400), see('sender', 'Landessender', TOWER.x, 880, TOWER.z, 600)],
    },
    {
      ...base, id: 'tour-berge', name: 'Berge am See', info: 'Pilatus, Bürgenstock und Rigi', hint, start: { x: 3500, y: 1900, z: 13500, heading: -2.3 },
      tour: [see('esel', 'Pilatus Kulm', 150, 2090, 17010, 800), see('tomlis', 'Tomlishorn', -929, 2115, 17650, 700), see('buergen', 'Bürgenstock', 10989, 1110, 14581, 900), see('rigi', 'Rigi Kulm', 17517, 1790, 8231, 1000)],
    },
  ];
}

/** Wind of a task: that of its weather, or from the left across its runway. */
export const taskWind = (t: Task, r: Runway) => t.weather ? weatherById(t.weather).wind : vec3(-r.dz * t.crosswind, 0, r.dx * t.crosswind);
