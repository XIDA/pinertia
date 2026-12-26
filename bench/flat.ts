// What does each part of a flat table cost? One table seen from above, always the same, with one thing more in each row. docs/2d.md quotes what this prints.
// node bench/flat.ts                       this version alone
// node bench/flat.ts <commit> [commit]     and older ones beside it, in turns
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createWorld, version } from '../src/index.ts'
import type { Mm, Sensor, Shape, Solid, World, XY, XYZ } from '../src/index.ts'
import { dice, solid } from '../test/support.ts'
import { at, timeOf } from './play.ts'
import { ROOT, unpack } from './report.ts'
import type { Create } from './scenes.ts'

const [WIDTH, LENGTH, RADIUS, BARS] = [500, 1000, 12, 32]
/** One turn has so many steps, and then each ball gets a new speed. */
const STEPS = 120
/** So many turns, and before them some that warm up. */
const TURNS = new Map([[1, 300], [100, 30]]) // prettier-ignore
const WARM = 10

interface Row {
  readonly title: string
  /** How far a wall reaches past the middle of the balls, up and down. */
  readonly reach?: Mm
  readonly heights?: readonly Mm[]
  readonly more?: (shapes: (path: readonly XY[], thick: Mm) => Shape[]) => readonly (Solid | Sensor)[]
  readonly gravity?: XYZ
  readonly hasAir?: boolean
  /** The same air as a number of the world. Versions before 0.15.0 do not have it, and get no number in this row. */
  readonly hasDrag?: boolean
  readonly reads?: boolean
  readonly presses?: boolean
  /** The balls take another way than in the first row. In all others, their way is the same to the last bit, and this is checked. */
  readonly isOther?: boolean
}

/** Lines of 40 mm at random places. */
const lanes: Row['more'] = (shapes) => {
  const d = dice(3)
  return Array.from({ length: 40 }, (_, i) => {
    const [x, y] = [d.between(30, 430), d.between(30, 950)]
    return { id: `lane${i}`, sensor: true, shapes: shapes([[x, y], [x + 40, y]], 10) } // prettier-ignore
  })
}
/** The whole table as one sensor, filled with thick lines beside each other. */
const wide =
  (lines: number): Row['more'] =>
  (shapes) => [
    {
      id: 'wide',
      sensor: true,
      shapes: Array.from({ length: lines }, (_, i) => ((i + 0.5) * WIDTH) / lines).flatMap((x) => shapes([[x, 0], [x, LENGTH]], WIDTH / lines + 1)), // prettier-ignore
    },
  ]
const FLIPPERS = [-1, 1].map(
  (side) =>
  solid(`flipper${side}`, { is: 'wall', path: [[250 + side * 100, 900], [250 + side * 30, 900]], thick: 18, thickEnd: 12, bottom: -20, top: 20 }, { motion: { is: 'hinge', at: [250 + side * 100, 900, 0], stops: [-25 * side, 25 * side], tipSpeed: { up: 4 } } }), // prettier-ignore
)
const ROWS: readonly Row[] = [
  { title: 'outline, 40 posts' },
  { title: 'walls 160 mm high, not 4', reach: 80 },
  { title: 'a second layer', heights: [0, 200] },
  { title: 'reads world.balls', reads: true },
  { title: 'force as air', hasAir: true, isOther: true },
  { title: 'world.drag as air', hasDrag: true, isOther: true },
  { title: '2 flippers at rest', more: () => FLIPPERS, isOther: true },
  { title: '2 flippers that play', more: () => FLIPPERS, presses: true, isOther: true },
  { title: '40 small sensors', more: lanes },
  { title: 'all from the layer on', heights: [0, 200], reads: true, hasAir: true, presses: true, more: (shapes) => [...FLIPPERS, ...lanes!(shapes)], isOther: true }, // prettier-ignore
  { title: 'inside 1 sensor, 1 line', more: wide(1) },
  { title: `inside 1 sensor, ${BARS} lines`, more: wide(BARS) },
  { title: 'on a floor', reach: 200, more: () => [solid('floor', { is: 'floor', z: -RADIUS, outline: [[-50, -50], [WIDTH + 50, -50], [WIDTH + 50, LENGTH + 50], [-50, LENGTH + 50]] })], gravity: [0, 1, -9.81], isOther: true }, // prettier-ignore
]

function build(
  create: Create,
  { reach = 2, heights = [0], more, gravity = [0, 1, 0], hasAir, hasDrag }: Row,
  balls: number,
): World {
  const shapes = (path: readonly XY[], thick: Mm): Shape[] =>
    heights.map((height) => ({ is: 'wall', path, thick, bottom: height - reach, top: height + reach }))
  const world = create()
  world.gravity = gravity
  world.put(solid('outline', shapes([[0, 0], [WIDTH, 0], [WIDTH, LENGTH], [0, LENGTH], [0, 0]], 10), { bounce: 0.8 })) // prettier-ignore
  for (let i = 0; i < 40; i++) world.put(solid(`post${i}`, shapes([[50 + (i % 5) * 100, 100 + Math.floor(i / 5) * 100]], 20), { bounce: 0.8 })) // prettier-ignore
  for (const one of more?.(shapes) ?? []) world.put(one)
  if (hasAir) world.force = ({ vx, vy }) => [-0.3 * vx, -0.3 * vy, 0]
  if (hasDrag) world.drag = 0.3
  for (let i = 0; i < balls; i++) world.add({ at: [25 + (i % 10) * 50, 50 + Math.floor(i / 10) * 100, 0], radius: RADIUS })
  return world
}

const engines: { name: string; create: Create }[] = []
for (const commit of process.argv.slice(2)) {
  const old = (await import(pathToFileURL(join(ROOT, unpack(commit)!, 'src/index.ts')).href)) as typeof import('../src/index.ts')
  engines.push({ name: old.version, create: old.createWorld })
}
engines.push({ name: version, create: createWorld })

console.log(`Microseconds for one step: the middle one of many turns of ${STEPS} steps.`)
console.log(`${''.padEnd(30)}${engines.map(({ name }) => name.padStart(9)).join('')}`)
/** Uses what it reads, or the compiler could leave the reading out. */
let read = 0
for (const [balls, turns] of TURNS) {
  console.log(balls === 1 ? '1 ball' : `${balls} balls`)
  const runs = ROWS.flatMap((row) =>
    engines
      .filter(({ create }) => !row.hasDrag || 'drag' in create())
      .map(({ create }) => ({ row, create, world: build(create, row, balls), times: [] as number[], speeds: dice(balls) })),
  )
  for (let round = 0; round < WARM + turns; round++)
    // Each turn begins with another one, so none always comes after the same.
    for (let k = 0; k < runs.length; k++) {
      const { row, world, times, speeds } = runs[(k + round) % runs.length]!
      for (const { id, vx, vy } of world.balls) world.push(id, [speeds.between(-3, 3) - vx, speeds.between(-3, 3) - vy, 0])
      const time = timeOf(() => {
        for (let step = 0; step < STEPS; step++) {
          if (row.presses && step % 30 === 0) for (const { id } of FLIPPERS) world.power(id, step % 60 === 0)
          world.step()
          if (row.reads) for (const { x } of world.balls) read += x
        }
      })
      if (round >= WARM) times.push((1000 * time) / STEPS)
    }
  for (const row of ROWS) {
    const own = runs.filter((run) => run.row === row)
    const told = engines
      .map(({ create }) => own.find((run) => run.create === create)?.times)
      .map((times) => (times ? at(times, 0.5).toFixed(2) : '').padStart(9))
    console.log(`  ${row.title.padEnd(28)}${told.join('')}`)
    for (const { world } of own)
      for (const { id, x, y } of world.balls)
        if (!(x > 0 && x < WIDTH && y > 0 && y < LENGTH)) throw new Error(`"${row.title}": ball ${id} left the table.`)
    if (row.isOther) continue
    for (const { world, create } of own) {
      const first = runs.find((run) => run.row === ROWS[0] && run.create === create)!
      if (JSON.stringify(world.balls) !== JSON.stringify(first.world.balls)) throw new Error(`"${row.title}" plays another game.`)
    }
  }
}
if (!Number.isFinite(read)) throw new Error('A place is no number.')
