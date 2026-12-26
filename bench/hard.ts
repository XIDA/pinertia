// The hardest scenes for the engine: many balls, piles, and much that moves. How long does a step take, how much work is in it, and how does it grow?
// npm run bench:hard [-- scene,scene | group] : a group is the first word of a name, such as `upright`, and takes any number of balls: `level-1000`.
// All of them take one to one and a half minutes. Scenes with many balls have few steps, and there `1 of 100` is the second slowest one.
// Trust the counted work more than the times: it is the same in each run, also on a busy computer. Each scene runs in a process of its own. Of all
// plays of a step only the shortest time counts. Three scenes run at once, or one with ALONE=1, for a quiet computer.
// `noise` says how far the middle step of the odd plays is from that of the even ones.
// docs/many-balls.md quotes `mean µs` and `1 of 100`.
// Another world with the same interface: WORLD=path/to/index.ts npm run bench:hard. Then nothing is counted.
import { execFile } from 'node:child_process'
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import type { Shape, Solid, World, XY, XYZ } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { box, pushed } from '../test/pushed-shapes.ts'
import { dice, flipper, floor, post, R, SLOPE, sensor, solid, state, wall } from '../test/support.ts'
import { at, Bits, timeOf } from './play.ts'
import type { Create } from './scenes.ts'

export interface HardScene {
  readonly build: (create: Create) => World
  /** Steps before the first one that counts. A save keeps what comes out of them, and each play begins with it. */
  readonly before: number
  /** Steps that count. */
  readonly steps: number
  /** What the game does before each step. It may only depend on the step and on the world. Its time is the column `calls`. Before the first step that counts, `step` is below 0. */
  readonly play?: (world: World, step: number) => void
}

const LEVEL: XYZ = [0, 0, -9.81]
/** The table stands upright: nothing pulls or stops a ball along z, so a pile is one layer. */
const UPRIGHT: XYZ = [0, -9.81, 0]
const RUBBER = { bounce: { slow: 0.8, fast: 0.5 }, grip: 0.4 } as const

function open(create: Create, gravity: XYZ, solids: readonly Parameters<World['put']>[0][]): World {
  const world = create()
  world.gravity = gravity
  for (const one of solids) world.put(one)
  return world
}

const closed = (left: number, low: number, right: number, high: number): Shape =>
  wall([...box(left, low, right, high), [left, low]], 5, -40, 80)

/** `count` places in rows from the lower left corner on, `width` wide, each one a little off. */
function rows(count: number, width: number, [left, low]: XY, apart: number, seed = 1, radius = R): XY[] {
  const d = dice(seed)
  const across = Math.max(1, Math.floor(width / apart))
  const off = apart / 2 - radius - 0.1
  return Array.from({ length: count }, (_, i): XY => {
    const x = left + apart * ((i % across) + 0.5)
    const y = low + apart * (Math.floor(i / across) + 0.5)
    return [x + d.between(-off, off), y + d.between(-off, off)]
  })
}

/** All balls get a push now and then, so that they never come to rest. */
function stir(world: World, step: number, every: number, speed: number): void {
  if (step % every !== 0) return
  const d = dice(step + 1000)
  for (const { id } of world.balls) world.push(id, [d.between(-speed, speed), d.between(-speed, speed), 0])
}

/** Fewer steps with many balls, or the longest scenes would take half a minute. */
const stepsFor = (balls: number): number => (balls > 100 ? 80 : 240)

/** They roll and hit each other. The table grows with the number of balls, so each ball always has as much room. */
function level(balls: number): HardScene {
  const side = 65 * Math.ceil(Math.sqrt(balls)) + 40
  return {
    before: 60,
    steps: stepsFor(balls),
    build(create) {
      const world = open(create, LEVEL, [
        floor(-20, -20, side + 20, side + 20),
        solid('room', closed(0, 0, side, side), { bounce: 0.8 }),
      ])
      for (const [x, y] of rows(balls, side - 20, [10, 10], 65)) world.add(state([x, y, R]))
      return world
    },
    play: (world, step) => stir(world, step, 60, 1),
  }
}

/** They come down a leaning table between bumpers, and pile up at its lower end. */
function table(balls: number): HardScene {
  const wide = 45 * Math.ceil(Math.sqrt(balls)) + 150
  const high = 3 * wide
  return {
    before: 360,
    steps: stepsFor(balls),
    build(create) {
      const bumpers = Array.from({ length: Math.ceil(wide / 60) }, (_, i) => {
        const x = 40 + ((i * 97) % (wide - 80))
        return solid(`bumper${i}`, post(x, 60 + ((i * 61) % 180), 20), { ...RUBBER, kick: 1 })
      })
      const world = open(create, SLOPE, [
        floor(-20, -20, wide + 20, high + 20),
        solid('room', closed(0, 0, wide, high)),
        ...bumpers,
      ])
      for (const [x, y] of rows(balls, wide - 20, [10, 290], 34)) world.add(state([x, y, R]))
      return world
    },
  }
}

/** Another start than `starts.ts` gives. Chosen. */
const SEED = 3
/** The balls of an upright box, above each other. `sizes` are radii, and a ball of 13.5 has the mass 1. */
function drop(world: World, balls: number, width: number, from: number, sizes: readonly number[] = [R], seed = SEED): void {
  const largest = Math.max(...sizes)
  const d = dice(7)
  for (const [x, y] of rows(balls, width - 10, [5, from], 2 * largest + 3, seed, largest)) {
    const radius = d.pick(sizes)
    world.add({ at: [x, y, 0], radius, mass: (radius / R) ** 3 })
  }
}
const widthFor = (balls: number): number => 32 * Math.ceil(Math.sqrt(balls)) + 20
const cup = (width: number): Solid => solid('cup', wall([[0, 6000], [0, 0], [width, 0], [width, 6000]], 5, -40, 40), { bounce: 0.3 }) // prettier-ignore

/** One pile in an upright cup. It falls together first, or it lies already. */
function upright(balls: number, before: number, sizes?: readonly number[], steps = stepsFor(balls), seed?: number): HardScene {
  const width = sizes ? 2.2 * Math.max(...sizes) * Math.ceil(Math.sqrt(balls) * 0.6) : widthFor(balls)
  return {
    before,
    steps,
    build(create) {
      const world = open(create, UPRIGHT, [cup(width)])
      drop(world, balls, width, 10, sizes, seed)
      return world
    },
  }
}

/** One very heavy ball on sixty very light ones: 4,600 to 1. */
const heavy: HardScene = {
  before: 480,
  steps: 120,
  build(create) {
    const world = open(create, UPRIGHT, [cup(120)])
    drop(world, 60, 120, 10, [3])
    world.add({ at: [60, 200, 0], radius: 50, mass: (50 / R) ** 3 })
    return world
  },
}

/** A pile on two flippers that shoot it up again and again. */
const flipperPile: HardScene = {
  before: 240,
  steps: 240,
  build(create) {
    const world = open(create, SLOPE, [
      floor(-250, -120, 250, 1020),
      solid('sides', wall([[-90, 100], [-200, 190], [-200, 1000], [200, 1000], [200, 190], [90, 100]], 5, 0, 80)), // prettier-ignore
      solid('stop', wall([[-30, 40], [30, 40]], 5, 0, 80)), // prettier-ignore
      flipper('left', -85, 95, 1),
      flipper('right', 85, 95, -1),
    ])
    for (const [x, y] of rows(40, 280, [-140, 200], 34)) world.add(state([x, y, R]))
    return world
  },
  play(world, step) {
    if (step < 0 || step % 60 > 30) return
    if (step % 60 === 0) for (const side of ['left', 'right']) world.power(side, true, 0.0011)
    if (step % 60 === 30) for (const side of ['left', 'right']) world.power(side, false)
  },
}

/** A disc turns under a hundred balls, and its bars push them. */
const disc: HardScene = {
  before: 120,
  steps: 80,
  build(create) {
    const outline = Array.from({ length: 24 }, (_, i): XY => {
      const angle = (i * Math.PI) / 12
      return [300 * Math.cos(angle), 300 * Math.sin(angle)]
    })
    const bar = (x: number, y: number): Shape => wall([[x, y], [x * 1.9, y * 1.9]], 4, 0, 30) // prettier-ignore
    const world = open(create, LEVEL, [
      { ...floor(-400, -400, 400, 400), shapes: [{ is: 'floor', z: -5, outline: box(-400, -400, 400, 400) }] },
      solid('ring', { is: 'arc', at: [0, 0], radius: 280, start: 0, sweep: 360, thick: 10, bottom: 0, top: 60 }),
      solid('disc', [{ is: 'floor', z: 0, outline }, bar(110, 0), bar(-55, 95), bar(-55, -95)], {
        motion: { is: 'turn', at: [0, 0, 0] },
      }),
    ])
    let left = 100
    for (const [x, y] of rows(400, 560, [-280, -280], 36)) {
      if (left === 0 || !world.isFree([x, y, R], R) || Math.hypot(x, y) > 258) continue
      world.add(state([x, y, R]))
      left--
    }
    return world
  },
  play: (world) => world.aim('disc', world.moved('disc') + 0.6),
}

/** Blocks that balls push, balls between them, and balls that lie on them. */
const blocks: HardScene = {
  before: 60,
  steps: 240,
  build(create) {
    const within = box(12, 12, 488, 488)
    const solids = Array.from(
      { length: 36 },
      (_, i) =>
      pushed(`block${i}`, [60 + (i % 6) * 76, 60 + Math.floor(i / 6) * 76], i % 2 ? box(-15, -10, 15, 10) : [[0, 0]], { r: i % 2 ? 6 : 18, mass: 0.8, brake: 0.1, within }), // prettier-ignore
    )
    const world = open(create, LEVEL, [floor(-20, -20, 520, 520), solid('room', closed(0, 0, 500, 500)), ...solids])
    for (let i = 0; i < 49; i++) {
      const place: XYZ = [22 + (i % 7) * 76, 22 + Math.floor(i / 7) * 76, R]
      if (world.isFree(place, R)) world.add(state(place))
    }
    for (let i = 0; i < 11; i++) world.add(state([60 + (i % 6) * 76, 60 + Math.floor(i / 6) * 152, 40 + R]))
    return world
  },
  play: (world, step) => stir(world, step, 40, 1.5),
}

/** The floor under a pile opens, and it falls between posts. */
const opens: HardScene = {
  before: 360,
  steps: 80,
  build(create) {
    const width = widthFor(200)
    const pegs = Array.from({ length: 40 }, (_, i) => solid(`peg${i}`, wall([[(i % 8) * 65 + (i % 16 < 8 ? 20 : 50), -120 - Math.floor(i / 8) * 90]], 8, -40, 40))) // prettier-ignore
    const world = open(create, UPRIGHT, [
      solid('sides', wall([[0, 6000], [0, -700], [width, -700], [width, 6000]], 5, -40, 40), { bounce: 0.3 }), // prettier-ignore
      solid('trap', wall([[0, 0], [width, 0]], 5, -40, 40)), // prettier-ignore
      ...pegs,
    ])
    drop(world, 200, width, 10)
    return world
  },
  play(world, step) {
    if (step === 0) world.switch('trap', false)
  },
}

/** A hundred balls appear in a tight place: the game asks for a free place and adds one. */
const appear: HardScene = {
  before: 1,
  steps: 200,
  build: (create) =>
    open(create, LEVEL, [
      floor(-20, -20, 500, 500),
      solid('room', closed(0, 0, 480, 480)),
      ...Array.from({ length: 36 }, (_, i) => solid(`post${i}`, post(40 + (i % 6) * 80, 40 + Math.floor(i / 6) * 80, 4))),
    ]),
  play(world, step) {
    if (step < 0 || world.balls.length === 100) return
    const d = dice(step)
    for (let tries = 0; tries < 20; tries++) {
      const place: XYZ = [d.between(20, 460), d.between(20, 460), R]
      if (!world.isFree(place, R)) continue
      world.add(state(place, [d.between(-0.5, 0.5), d.between(-0.5, 0.5), 0]))
      return
    }
    // No room: how much is there around a ball?
    world.room([d.between(20, 460), d.between(20, 460), R], R)
  },
}

/** Thirty flippers in rows, all of them pressed in turns, and balls between them. The table grows with the number of balls, and the flippers do not. */
const flippers = (balls: number, seed?: number): HardScene => ({
  before: 60,
  steps: stepsFor(balls),
  build(create) {
    const side = Math.max(800, 57 * Math.ceil(Math.sqrt(balls)))
    const all = Array.from({ length: 30 }, (_, i) =>
      flipper(`flipper${i}`, 60 + (i % 5) * 150 + (i % 2) * 80, 80 + Math.floor(i / 5) * 120, i % 2 ? -1 : 1),
    )
    const world = open(create, SLOPE, [floor(-20, -20, side + 20, side + 20), solid('room', closed(0, 0, side, side)), ...all])
    let left = balls
    for (const [x, y] of rows(4 * Math.max(100, balls), side - 40, [20, 40], 38, seed)) {
      if (left === 0 || !world.isFree([x, y, R], R)) continue
      world.add(state([x, y, R]))
      left--
    }
    return world
  },
  play(world, step) {
    for (let i = 0; i < 30; i++) if ((step + i * 7 + 480) % 48 === 0) world.power(`flipper${i}`, (step + i * 7 + 480) % 96 === 0)
  },
})

/** A hundred sensors, and balls that roll through them. */
const sensors: HardScene = {
  ...level(100),
  build(create) {
    const world = level(100).build(create)
    for (let i = 0; i < 100; i++) world.put(sensor(`light${i}`, post(40 + (i % 10) * 68, 40 + Math.floor(i / 10) * 68, 12)))
    return world
  },
}

/** A table of 8 m with 400 solids, and balls all over it. */
const long: HardScene = {
  before: 60,
  steps: 240,
  build(create) {
    const posts = Array.from({ length: 400 }, (_, i) =>
      solid(`post${i}`, post(60 + (i % 5) * 95, 60 + Math.floor(i / 5) * 98, 8), { bounce: 0.7 }),
    )
    const world = open(create, SLOPE, [floor(-20, -20, 520, 8020), solid('room', closed(0, 0, 500, 8000)), ...posts])
    for (let i = 0; i < 40; i++) world.add(state([110 + (i % 4) * 95, 500 + i * 180, R], [0.5, 2, 0]))
    return world
  },
  play: (world, step) => stir(world, step, 80, 2),
}

/** Sixty solids that the game puts somewhere else in each step, and six balls. */
const jumps: HardScene = {
  before: 60,
  steps: 240,
  build(create) {
    const bars = Array.from({ length: 60 }, (_, i) => {
      const [x, y] = [40 + (i % 10) * 52, 60 + Math.floor(i / 10) * 90]
      return solid(`bar${i}`, wall([[x - 12, y], [x + 12, y]], 3, 0, 30), { motion: { is: 'carried', at: [x, y, 0] } }) // prettier-ignore
    })
    const world = open(create, LEVEL, [floor(-20, -20, 620, 720), solid('room', closed(0, 0, 600, 700)), ...bars])
    for (let i = 0; i < 6; i++) world.add(state([60 + i * 90, 105, R], [1, 2, 0]))
    return world
  },
  play(world, step) {
    stir(world, step, 60, 2)
    for (let i = 0; i < 60; i++) {
      const angle = ((step + i * 5) * Math.PI) / 60
      const to = {
        at: [40 + (i % 10) * 52 + 8 * Math.cos(angle), 60 + Math.floor(i / 10) * 90 + 8 * Math.sin(angle)],
        angle: 0,
      } as const
      // It may only jump while it is off. If a ball is there now, it stays off until the next step.
      world.switch(`bar${i}`, false)
      world.jump(`bar${i}`, to)
      world.switch(`bar${i}`, true)
    }
  },
}

/** One ball on a flipper that goes up and down under it. */
const flipperBall: HardScene = {
  before: 120,
  steps: 240,
  build(create) {
    const world = open(create, SLOPE, [
      floor(-250, -120, 250, 1020),
      solid('lane', wall([[-200, 190], [-85, 118]], 5, 0, 80)), // prettier-ignore
      solid('hood', closed(-210, 60, 60, 300)),
      flipper('left', -80, 100, 1, { tipSpeed: { up: 1.5, down: 1.5 } }),
    ])
    world.add(state([-60, 125, R]))
    return world
  },
  play(world, step) {
    if (step >= 0 && step % 24 === 0) world.power('left', step % 48 === 0)
  },
}

/** Groups with any number of balls. */
export const GROUPS: Readonly<Record<string, (balls: number, seed?: number) => HardScene>> = {
  upright: (balls, seed) => upright(balls, 48, undefined, balls > 200 ? 12 : balls > 100 ? 32 : 240, seed),
  level,
  table,
  lies: (balls, seed) => upright(balls, 720, undefined, undefined, seed),
  flippers,
}
const COUNTS = [1, 6, 40, 100, 200, 400]
const each = (name: string, counts: readonly number[]): [string, HardScene][] =>
  counts.map((balls) => [`${name}-${balls}`, GROUPS[name]!(balls)])

export const hard = new Map<string, HardScene>([
  // The longest ones come first, so that nobody waits for them at the end.
  ...each('upright', COUNTS.toReversed()),
  ...each('level', COUNTS),
  ...each('table', COUNTS),
  ...each('lies', [100, 200]),
  ...each('flippers', [100]),
  ['sizes-100', upright(100, 48, [5, 8, 13.5, 20, 30], 60)],
  ['heavy', heavy],
  ['flipper-pile', flipperPile],
  ['flipper-ball', flipperBall],
  ['disc', disc],
  ['blocks', blocks],
  ['opens', opens],
  ['appear', appear],
  ['sensors', sensors],
  ['long', long],
  ['jumps', jumps],
])

function sceneOf(name: string): HardScene {
  const [group = '', balls] = name.split('-')
  const scene = hard.get(name) ?? (Number(balls) > 0 ? GROUPS[group]?.(Number(balls)) : undefined)
  if (!scene) throw new Error(`There is no scene "${name}". Use: ${[...hard.keys()].join(', ')}`)
  return scene
}

/** After each load, a ball lists again what is near. So the first steps do not count. */
const LEAD_IN = 4
/** Milliseconds of plays for each scene, and the fewest and most plays. */
const LASTS = 400
const [LEAST_PLAYS, MOST_PLAYS] = [4, 60]
/** After so many milliseconds, two plays are enough: such a step is long beside what other programs take. */
const LONG = 2000

/** Loads the save, and plays the steps that count. The lead-in is a part of the game, so all plays are the same. */
function replay(
  { play, steps }: HardScene,
  world: World,
  saved: ReturnType<World['save']>,
  took: (step: number, time: number, calls: number) => void,
): void {
  world.load(saved)
  for (let step = -LEAD_IN; step < steps; step++) {
    const calls = play ? timeOf(() => play(world, step)) : 0
    const time = timeOf(() => world.step())
    if (step >= 0) took(step, time, calls)
  }
}

/** Scenes that run at the same time. */
const AT_ONCE = 3

/** What the counted copy of the engine counts, and the text after which it does. */
export type Counted = Record<'rounds' | 'visits' | 'looks', number>
const COUNTERS: readonly (readonly [file: string, after: RegExp, what: keyof Counted])[] = [
  ['solver/joint-solve.ts', /\n {4}round\.change = 0\n/, 'rounds'],
  ['solver/joint-solve.ts', /\n(?:export )?function improve\(.*\{\n/, 'visits'],
  // One look at a contact in a crowd is as much work.
  ['solver/crowd-solve.ts', /\n {4}visits\+\+\n/, 'visits'],
  ['solver/contact-time.ts', /\nexport function timeToPart\(.*\{\n/, 'looks'],
  ['solver/contact-time.ts', /\nexport function timeToMeet\([^{]*\{\n/, 'looks'],
  ['solver/contact-time-moving.ts', /\nexport function timeToCarried\(.*\{\n/, 'looks'],
  ['solver/shape-time.ts', /\nexport function timeToPartFrom\(.*\{\n/, 'looks'],
  ['solver/shape-time.ts', /\nexport function timeOfPair\(.*\{\n/, 'looks'],
]

const ROOT = join(import.meta.dirname, '..')

/** A copy of the source in `from` that counts in `globalThis.counted`. The engine itself counts only what costs nothing. */
export function copyThatCounts(from: string, folder: string): void {
  cpSync(from, join(folder, 'src'), { recursive: true })
  for (const [name, after, what] of COUNTERS) {
    const file = join(folder, 'src', name)
    // Before 0.17.0, there were no crowds.
    if (name.includes('crowd') && !existsSync(file)) continue
    const text = readFileSync(file, 'utf8')
    if (!after.test(text)) throw new Error(`${name} has no ${after} any more, so nobody counts the ${what}.`)
    writeFileSync(
      file,
      text.replace(after, (found) => `${found};(globalThis as any).counted.${what}++;\n`),
    )
  }
}

/** Plays once with a copy of the engine that counts. */
async function count(
  scene: HardScene,
  saved: ReturnType<World['save']>,
): Promise<{ work: Record<string, number>; bits: number }> {
  const folder = join(ROOT, 'bench/versions', `counted-${process.pid}`)
  const counted: Counted = { rounds: 0, visits: 0, looks: 0 }
  Object.assign(globalThis, { counted })
  try {
    copyThatCounts(join(ROOT, 'src'), folder)
    const { createWorld } = (await import(pathToFileURL(join(folder, 'src/index.ts')).href)) as { createWorld: Create }
    const world = scene.build(createWorld)
    const { solver } = world as unknown as { solver: RunningWorld['solver'] }
    const bits = new Bits()
    let pairs = 0
    let most = 0
    let last = { events: 0, solves: 0 }
    replay(scene, world, saved, (step) => {
      if (step === 0) Object.assign(counted, { rounds: 0, visits: 0, looks: 0 })
      if (step === 0) last = { events: solver.events, solves: solver.jointSolves }
      pairs += solver.contacts.length
      most = Math.max(most, solver.contacts.length)
      bits.look(world)
    })
    const steps = scene.steps - 1
    const work = {
      pairs: pairs / scene.steps,
      events: (solver.events - last.events) / steps,
      solves: (solver.jointSolves - last.solves) / steps,
      rounds: counted.rounds / steps,
      visits: counted.visits / steps,
      looks: counted.looks / steps,
    }
    return { work, bits: bits.value }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

/** Bytes that a step leaves behind, without what the game asks for. */
function garbageOf({ play, steps }: HardScene, world: World, saved: ReturnType<World['save']>): number {
  const COUNT = Math.min(steps, 40)
  world.load(saved)
  let sum = 0
  for (let step = -LEAD_IN; step < COUNT; step++) {
    play?.(world, step)
    if (step % 20 === 0) globalThis.gc!()
    const before = process.memoryUsage().heapUsed
    world.step()
    if (step >= 0) sum += process.memoryUsage().heapUsed - before
  }
  return sum / COUNT
}

const isEnough = (plays: number, time: number): boolean =>
  time > LONG ? plays >= 2 : plays >= LEAST_PLAYS && (time > LASTS || plays >= MOST_PLAYS)

async function measure(name: string): Promise<Record<string, number | string>> {
  const scene = sceneOf(name)
  const own = process.env['WORLD']
  const { createWorld } = (await import(own ? pathToFileURL(resolve(own)).href : '../src/index.ts')) as { createWorld: Create }
  const world = scene.build(createWorld)
  for (let step = -scene.before; step < 0; step++) {
    scene.play?.(world, step)
    world.step()
  }
  const saved = world.save()

  const bits = new Bits()
  const both: number[][] = [[], []]
  const calls: number[] = []
  const start = performance.now()
  for (let i = 0; !isEnough(i, performance.now() - start); i++) {
    const times = both[i % 2]!
    replay(scene, world, saved, (step, time, asked) => {
      times[step] = Math.min(times[step] ?? Infinity, time * 1000)
      calls[step] = Math.min(calls[step] ?? Infinity, asked * 1000)
      if (i === 0) bits.look(world)
    })
  }
  const [odd, even] = both as [number[], number[]]
  const times = odd.map((time, step) => Math.min(time, even[step]!))
  const balls = world.balls.length
  const garbage = garbageOf(scene, world, saved)
  const counted = own ? null : await count(scene, saved)
  if (counted && counted.bits !== bits.value) throw new Error(`${name}: the counted game is another one.`)
  return {
    name,
    balls,
    ...counted?.work,
    middle: at(times, 0.5),
    mean: times.reduce((sum, time) => sum + time, 0) / times.length,
    slow: at(times, 0.99),
    noise: 100 * Math.abs(at(odd, 0.5) / at(even, 0.5) - 1),
    calls: at(calls, 0.5),
    garbage: garbage / 1000,
  }
}

const COLUMNS: readonly (readonly [key: string, title: string, digits: number])[] = [
  ['balls', 'balls', 0],
  ['pairs', 'pairs', 0],
  ['events', 'events', 1],
  ['solves', 'solves', 1],
  ['rounds', 'rounds', 0],
  ['visits', 'visits', 0],
  ['looks', 'looks', 0],
  ['middle', 'step µs', 1],
  ['mean', 'mean µs', 1],
  ['slow', '1 of 100', 0],
  ['noise', 'noise %', 0],
  ['calls', 'calls µs', 1],
  ['garbage', 'kB a step', 1],
]

async function main([chosen = '', name = '']: readonly string[]): Promise<void> {
  if (chosen === '--one') return console.log(JSON.stringify(await measure(name)))
  const inGroup = (group: string): string[] => [...hard.keys()].filter((one) => one.startsWith(`${group}-`))
  const names = chosen ? chosen.split(',').flatMap((one) => (one in GROUPS ? inGroup(one) : [one])) : [...hard.keys()]
  for (const one of names) sceneOf(one)
  const line = (cells: readonly string[]): void =>
    console.log(cells.map((cell, i) => (i ? cell.padStart(10) : cell.padEnd(14))).join(''))
  line(['scene', ...COLUMNS.map(([, title]) => title)])
  const run = promisify(execFile)
  const rows: string[] = []
  let [next, shown] = [0, 0]
  const show = (text: string): void => {
    const row = JSON.parse(text) as Record<string, number>
    line([String(row['name']), ...COLUMNS.map(([key, , digits]) => row[key]?.toFixed(digits) ?? '-')])
  }
  // Each lane takes the next scene when its last one has ended, and the table keeps the order of the names.
  const lane = async (): Promise<void> => {
    while (next < names.length) {
      const i = next++
      const { stdout } = await run(process.execPath, ['--expose-gc', import.meta.filename, '--one', names[i]!], { cwd: ROOT })
      rows[i] = stdout.trim()
      while (rows[shown]) show(rows[shown++]!)
    }
  }
  await Promise.all(Array.from({ length: process.env['ALONE'] ? 1 : AT_ONCE }, lane))
}

if (process.argv[1] === import.meta.filename) await main(process.argv.slice(2))
