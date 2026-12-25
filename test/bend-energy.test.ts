// Balls fly into arcs and bends of roads, often with a wall or another ball in their way, or into a wedge between the bend and a wall. Nobody gives them energy there, so they never have more than before. LONG=1 plays more games.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, Shape, Solid, World, XY, XYZ } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { dice, energyOfAll, isPut, open, solid, STEP, wall } from './support.ts'

const GAMES = process.env['LONG'] ? 20_000 : 2000
/**
 * This share of the energy at the start may come back: two parts that press a ball between them overlap with it by some rounding, and push it apart. A
 * joint solve ends before its last digit. That is a tiny speed, and it counts most for a slow ball in a narrow wedge: the most in 40,000 games of each
 * kind was 0.2%.
 */
const ROOM = 3e-3

type Dice = ReturnType<typeof dice>
interface Scene {
  world: World
  /** Something else moves the bend, and no ball can: this long before each step. */
  turn: (step: number) => void
}
const nothing = (): void => {}
const RUBBER = { slow: 0.9, fast: 0.18 } as const
const materialOf = (d: Dice) => ({ bounce: d.pick([0, 0.5, 1, 1, RUBBER]), grip: d.pick([0, 0, 0.2, 0.8]) })
const arc = (radius: number, start: number, sweep: number, thick: number): Shape => ({
  is: 'arc',
  at: [0, 0],
  radius,
  start,
  sweep,
  thick,
  bottom: -100,
  top: 200,
})

/** The bend stands, hangs on a hinge, is the end of a flipper at rest, or turns around its own middle, which moves no ball without grip. */
function putBend(d: Dice, world: World, radius: number, sweep: number, thick: number): Scene['turn'] {
  const kind = d.pick(['stands', 'stands', 'stands', 'hinge', 'flipper', 'turns'])
  const material = materialOf(d)
  const shape = arc(radius, -30, kind === 'turns' ? 360 : sweep + 30, thick)
  const at: XYZ = [d.pick([0, d.between(-1, 1) * radius]), 0, 0]
  const tipMass = 10 ** d.between(-2, 1)
  if (kind === 'turns') {
    world.put(solid('bend', shape, { ...material, grip: 0, motion: { is: 'turn', at: [0, 0, 0] } }))
    const speed = d.between(-700, 700)
    return (step) => world.aim('bend', speed * (step + 1) * STEP)
  }
  const hinge = (): Motion => ({ is: 'hinge', at, tipMass, ...(d.next() < 0.5 ? { stops: [0, 40] } : {}) })
  const coil = (): Motion => ({ is: 'hinge', at, tipMass, stops: d.pick([[0, 40], [0, -40]]), tipSpeed: { up: 5 } }) // prettier-ignore
  const motion = kind === 'hinge' ? hinge() : kind === 'flipper' ? coil() : null
  world.put(solid('bend', shape, { ...material, ...(motion && { motion }) }))
  return nothing
}

/** Turned by this angle around the middle of the bend. */
const around = (angle: number, far: number): XY => [Math.cos(angle) * far, Math.sin(angle) * far]

/** A wall through a point, `lean` tells where it looks. */
function putWall(world: World, [x, y]: XY, lean: number, more: Partial<Solid>): void {
  const [ax, ay] = around(lean + Math.PI / 2, 60)
  isPut(world, solid('stop', wall([[x - ax, y - ay], [x + ax, y + ay]], 1, -100, 200), more)) // prettier-ignore
}

/** A ball glides at a flat angle into a bend, and something waits where it follows it. */
function shot(d: Dice): Scene {
  const world = open([], undefined, 4)
  const radius = 10 ** d.between(1.6, 2.6)
  const r = d.pick([10, 13.5, 5])
  const thick = d.pick([1, 4, 20])
  const speed = 10 ** d.between(-0.5, 1.2)
  const flat = d.pick([0, d.between(0, 0.15), d.between(0, 0.02), d.between(0, 1.5)])
  const spin = d.pick<XYZ>([[0, 0, 0], [0, 0, d.between(-3000, 3000)], [d.between(-3000, 3000), 0, 0]]) // prettier-ignore
  const sweep = d.between(5, 90)
  const turn = putBend(d, world, radius, sweep, thick)
  if (d.next() < 0.2) isPut(world, solid('next', arc(radius, sweep, 60, thick), materialOf(d)))
  const inside = radius - thick / 2 - r
  const at: XYZ = [inside - d.pick([1e-6, d.between(0.001, 1)]), 0, 20]
  world.add({ at, velocity: [speed * Math.sin(flat), speed * Math.cos(flat), d.pick([0, 0, speed * 0.2])], radius: r, spin })
  const there = around(d.between(0.02, 1), inside)
  const lean = d.between(0, 3.2)
  const [x, y] = around(lean, r * d.pick([1.01, 1.5]) + 1)
  const middle: XY = [there[0] + x, there[1] + y]
  const what = d.pick(['wall', 'wall', 'post', 'ball', 'nothing'])
  if (what === 'wall') putWall(world, middle, lean, materialOf(d))
  if (what === 'post') isPut(world, solid('stop', wall([middle], 1, -100, 200), materialOf(d)))
  if (what === 'ball' && world.isFree([...there, 20], r)) world.add({ at: [...there, 20], radius: r, mass: d.pick([1, 5, 0.2]) })
  return { world, turn }
}

/** A ball glides down into a bend of a road, below a roof or toward a post. */
function road(d: Dice): Scene {
  const world = open([], undefined, 1)
  const radius = 60 + 10 ** d.between(1.6, 2.6)
  const r = d.pick([10, 13.5, 5])
  const pieces = [{ go: 50 }, { up: d.pick([60, 150]), radius }, { go: 50 }]
  world.put(solid('bend', { is: 'road', at: [0, 0, 0], angle: 0, width: 60, side: d.pick([0, 20]), pieces }, materialOf(d)))
  const angle = d.between(0.02, 1)
  const far = radius - 2 * r - d.between(0, 3)
  const x = 50 + Math.sin(angle) * far
  const z = radius - Math.cos(angle) * far + 2 * r
  if (d.next() < 0.7) isPut(world, solid('stop', wall([[x, 200], [x, 201]], 1, -1000, 1000), materialOf(d))) // prettier-ignore
  const outline: XY[] = [[-500, -500], [500, -500], [500, 500], [-500, 500]] // prettier-ignore
  if (d.next() < 0.7) isPut(world, solid('roof', { is: 'floor', outline, z }, materialOf(d)))
  const speed = 10 ** d.between(-0.5, 1.2)
  const flat = d.between(0, 0.3)
  const at: XYZ = [d.between(20, 70), d.between(-10, 10), r + d.between(5, 6)]
  world.add({ at, velocity: [speed * Math.cos(flat), 0, -speed * Math.sin(flat)], radius: r })
  return { world, turn: nothing }
}

/** A ball runs into a narrow wedge between the bend and a wall, or a heavy ball. */
function wedge(d: Dice): Scene {
  const world = open([], undefined, 2)
  const radius = d.pick([20, 40, 62, 150])
  const r = 10
  const turn = putBend(d, world, radius, 60, 4)
  const lean = 10 ** d.between(-2.5, -0.1)
  const speed = 10 ** d.between(-0.5, 1.4)
  const flat = d.pick([0, d.between(0, 0.2)])
  const inside = radius - 2 - r
  const gap = d.pick([2e-7, d.between(0, 0.05)])
  const other = r + d.pick([5, 100])
  if (d.next() < 0.8) {
    const [x, y] = around(-lean, r + 1 + gap)
    putWall(world, [inside - x, -y], -lean, materialOf(d))
  } else {
    const [x, y] = around(-lean, other + gap)
    if (world.isFree([inside - x, -y, 20], other - r)) world.add({ at: [inside - x, -y, 20], radius: other - r, mass: 1000 })
  }
  const at: XYZ = [inside - 1e-7, 0, 20]
  if (world.isFree(at, r)) world.add({ at, velocity: [speed * Math.sin(flat), speed * Math.cos(flat), 0], radius: r })
  return { world, turn }
}

function play(name: string, make: (d: Dice) => Scene): void {
  test(`balls get no energy from a bend: ${name}`, () => {
    for (let game = 0; game < GAMES; game++) {
      const { world, turn } = make(dice(game))
      const start = energyOfAll(world)
      // A coil takes energy when a ball presses the flipper back, and gives it again. So only the energy at the start is the limit there.
      const hasCoil = (world as RunningWorld)['solver'].movers.some(({ pushOn }) => pushOn !== 0)
      let least = start
      for (let step = 0; step < 0.2 / STEP; step++) {
        turn(step)
        world.step()
        const now = energyOfAll(world)
        assert.ok(now - least < ROOM * start, `game ${game}, step ${step}: ${(100 * (now - least)) / start}% more`)
        if (!hasCoil) least = Math.min(least, now)
      }
    }
  })
}

play('something is in the way', shot)
play('of a road', road)
play('in a wedge', wedge)

test('a wall ends the hop off a bend', () => {
  const bend = arc(62, -10, 90, 4)
  const world = open([
    solid('bend', bend, { bounce: 1, grip: 0 }),
    solid('stop', wall([[0, 45], [80, 45]], 1, 0, 50), { bounce: 1, grip: 0 }), // prettier-ignore
  ])
  world.add({ at: [49.95, -1, 20], velocity: [0.5, 10, 0], radius: 10 })
  const start = energyOfAll(world)
  for (let i = 0; i < 10; i++) world.step()
  assert.ok(Math.abs(energyOfAll(world) / start - 1) < 1e-9)
})
