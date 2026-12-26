// A ball that has left a curve forgets it. On tables on which nothing moves but the ball, it never gets energy, and it stays nowhere where gravity
// pulls it on: it does not stand still on a slanting wall, and does not creep up there. LONG=1 plays many more tables.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Ball, type Shape, type Solid, type World, type World2D, type XY } from '../src/index.ts'
import { REMEMBER } from '../src/solver/constants.ts'
import { gapOfPart } from '../src/solver/contacts.ts'
import { surface } from '../src/solver/shapes.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { dice, floor, isPut, open, R, SLOPE, solid, STEP, wall } from './support.ts'

const TABLES = process.env['LONG'] ? 20_000 : 600
/**
 * So much energy may come back, in J/kg: a tenth of a millimeter of height. A ball that comes to a wall in the middle of a step gets up to 0.0002 at once,
 * and then no more.
 */
const ROOM = 1e-3
/** Slower than this, in m/s, a ball stands still. One that begins to roll is faster after 6 ms. */
const SLOW = 0.006
const PULL = -SLOPE[1]

type Dice = ReturnType<typeof dice>
type Engine = RunningWorld['solver']
/** Also of a 2D world, which stands before a 3D one. */
const engineOf = (world: World | World2D): Engine =>
  ((world.is2D ? (world as unknown as { world: World }).world : world) as RunningWorld)['solver']

/** Of the only ball, for each kilogram. `owed` is the time for which gravity has not pulled it yet. */
function energyOf(world: World | World2D): number {
  const { y, z, vx, vy, vz, wx, wy, wz, radius, owed } = engineOf(world).balls[0]!
  const [gy, gz] = world.is2D ? [-PULL, 0] : [SLOPE[1], SLOPE[2]]
  const moves = (vx * vx + vy * vy + vz * vz) / 2 + owed * (vy * gy + vz * gz)
  return moves + 0.2 * radius * radius * (wx * wx + wy * wy + wz * wz) - gy * y - gz * z
}

/** The upright sides that the ball touches: which way they push, and how much they grip. */
function wallsAt(world: World | World2D): { nx: number; ny: number; grip: number }[] {
  const engine = engineOf(world)
  return engine.contacts.flatMap((contact) => {
    if (gapOfPart(engine, engine.balls[0]!, contact) > REMEMBER || Math.abs(surface.nz) > 0.5) return []
    return [{ nx: surface.nx, ny: surface.ny, grip: engine.parts[contact.part]!.friction }]
  })
}

/**
 * May this ball lie still here, or does gravity pull it on, along a wall or away from all walls? Friction holds a ball between the table and a wall that
 * slants less than its grip, so only a pull that is clearly stronger counts.
 */
function mayRest(world: World | World2D): boolean {
  const walls = wallsAt(world)
  const held = walls.reduce((sum, { ny, grip }) => sum + grip * PULL * Math.max(0, ny), 0)
  const ways: XY[] = [[0, -1], ...walls.flatMap(({ nx, ny }): XY[] => [[ny, -nx], [-ny, nx]])] // prettier-ignore
  const isFree = ([x, y]: XY): boolean => walls.every(({ nx, ny }) => nx * x + ny * y >= -1e-6)
  return !ways.some((way) => isFree(way) && -way[1] * PULL > 1.5 * held + 0.05)
}

/**
 * Is it in a gap that is as wide as the ball, to some thousandths of a millimeter? Between two walls that push nearly exactly against each other, a
 * rounding error becomes a push of any size. That throws a ball up by some millimeters, in all versions, and has nothing to do with curves.
 */
function isClamped(world: World | World2D): boolean {
  if (engineOf(world).contacts.length < 2) return false
  const walls = wallsAt(world)
  return walls.some((one) => walls.some((other) => one.nx * other.nx + one.ny * other.ny < -0.99))
}

/** Look after each step. It tells the first fault. */
class Judge {
  private least = Infinity
  private steps = 0
  private isFree = true
  look(world: World | World2D): string | undefined {
    const { x, y, vx, vy, vz } = engineOf(world).balls[0]!
    const now = energyOf(world)
    const wasFree = this.isFree
    this.isFree = !isClamped(world)
    // The last push comes in the step in which it gets free.
    this.least = this.isFree && wasFree ? Math.min(this.least, now) : now
    const where = `at ${(x * 1000).toFixed(1)}, ${(y * 1000).toFixed(1)}`
    if (now > this.least + ROOM) return `it got ${(now - this.least).toExponential(1)} J/kg ${where}`
    this.steps = Math.hypot(vx, vy, vz) < SLOW ? this.steps + 1 : 0
    return this.steps * STEP > 1 && !mayRest(world) ? `it stands still ${where}` : undefined
  }
}

const quarter = (sweep = 90): Shape => ({ is: 'arc', at: [0, 0], radius: 50, start: 0, sweep, thick: 10, bottom: 0, top: 100 })
const arc = (more: Partial<Solid> = {}): Solid => solid('arc', quarter(), { bounce: 0.3, ...more })

/** What happens to the ball or to the arc while the ball follows it. `act` returns the world with which the game goes on, if that is another one. */
interface Way {
  readonly arc?: Partial<Solid>
  readonly act?: (world: World, ball: number) => unknown
  /** Before each step after that. */
  readonly each?: (world: World) => void
}
const WAYS: Record<string, Way> = {
  'it rolls over the open end': {},
  'the arc is removed': { act: (world) => world.remove('arc') },
  'the arc is switched off': { act: (world) => world.switch('arc', false) },
  'the arc gets shorter': { act: (world) => (world.remove('arc'), world.put(solid('arc', quarter(30)))) },
  'the arc slides away': {
    arc: { motion: { is: 'slide', along: [0, 0, 1] } },
    each: (world) => world.aim('arc', Math.min(200, world.moved('arc') + 8)),
  },
  'the ball is put somewhere else': { act: (world, ball) => world.place(ball, { at: [0, -280, R] }) },
  'the ball is held for a moment': { act: (world, ball) => (world.hold(ball, true), world.step(), world.hold(ball, false)) },
  'the ball gets another mass': { act: (world, ball) => world.change(ball, { mass: 2 }) },
  'the game is saved and loaded': {
    act(world) {
      const other = open(world.solids as readonly Solid[], SLOPE)
      other.load(JSON.parse(JSON.stringify(world.save())) as ReturnType<World['save']>)
      return other
    },
  },
}

for (const [name, { arc: more, act, each }] of Object.entries(WAYS))
  test(`a ball leaves a curve and rolls down a slanting wall: ${name}`, () => {
    const slanting = solid('slanting', wall([[-600, -150], [600, -450]], 5, 0, 50), { bounce: 0.4 }) // prettier-ignore
    for (let v = 0.4; v < 2.4; v += 0.04) {
      let world = open([floor(-900, -900, 900, 900), arc(more), slanting], SLOPE)
      const id = world.add({ at: [31, -30, R], velocity: [0, v, 0] })
      const ballNow = (): Ball => world.ball(id)!
      const isHalfway = (): boolean => ballNow().y > 5 && ballNow().x < 28
      for (let i = 0; i < 240 && !isHalfway(); i++) world.step()
      assert.ok(isHalfway(), `${v} m/s: it does not follow the arc`)
      const other = act?.(world, id)
      if (typeof other === 'object') world = other as World
      const judge = new Judge()
      let isGone = false
      for (let i = 0; i < 8 / STEP && !isGone; i++) {
        each?.(world)
        world.step()
        assert.equal(judge.look(world), undefined, `${v.toFixed(2)} m/s, ${(i * STEP).toFixed(2)} s later`)
        isGone = Math.abs(ballNow().x) > 500
      }
      assert.ok(isGone, `${v.toFixed(2)} m/s: it is still there`)
    }
  })

const H = 200
const materialOf = (d: Dice) => ({ bounce: d.pick([0, 0.3, 0.6]), grip: d.pick([0, 0.2, 0.8]) })

/** Arcs and walls anywhere in a room with a slanting bottom. In a 2D world, without the floor. */
function randomTable(d: Dice, is2D: boolean): World | World2D | undefined {
  const world = is2D ? createWorld({ gravity: [0, -PULL] }) : open([{ ...floor(-900, -900, 900, 900), ...materialOf(d) }], SLOPE)
  const height = is2D ? {} : { bottom: 0, top: 80 }
  const put = (id: string, shape: object): boolean =>
    isPut(world as World, solid(id, { ...shape, thick: 8, ...height } as Shape, materialOf(d)))
  put('room', { is: 'wall', path: [[-H, H], [H, H], [H, -H], [0, -H - 60], [-H, -H], [-H, H]] }) // prettier-ignore
  for (let i = 0, count = d.between(1, 9); i < count; i++) {
    const at: XY = [d.between(-H, H), d.between(-H, H)]
    if (d.next() < 0.4) put(`wall${i}`, { is: 'wall', path: [at, [at[0] + d.between(-150, 150), at[1] + d.between(-60, 60)]] })
    else
      put(`arc${i}`, { is: 'arc', at, radius: d.between(22, 120), start: d.between(0, 360), sweep: d.pick([60, 90, 180, 270]) })
  }
  for (let tries = 0; tries < 50; tries++) {
    const at = [d.between(-H, H), d.between(-H, H), ...(is2D ? [] : [R])] as unknown as XY
    if (!(world as World2D).isFree(at, R)) continue
    ;(world as World2D).add({ at, velocity: [d.between(-3, 3), d.between(-3, 3), ...(is2D ? [] : [0])] as unknown as XY })
    return world
  }
  return undefined
}

/** The faults on so many tables. `before` each step, a test can do something to the engine. */
function play(tables: number, before: (engine: Engine) => void = () => {}): string[] {
  const faults: string[] = []
  for (let seed = 0; seed < tables; seed++) {
    const world = randomTable(dice(77_900 + seed), seed % 4 === 3)
    if (!world) continue
    const judge = new Judge()
    for (let i = 0; i < 4 / STEP; i++) {
      before(engineOf(world))
      world.step()
      const fault = judge.look(world)
      if (!fault) continue
      faults.push(`table ${seed}, step ${i}: ${fault}`)
      break
    }
  }
  return faults
}

test('on a table on which nothing else moves, a ball gets no energy, and stays nowhere where gravity pulls it on', () => {
  const faults = play(TABLES)
  assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${TABLES} tables`)
})

test('the judge sees a ball that never forgets a curve', () => {
  const faults = play(100, ({ balls }) => {
    for (const { hopsOff } of balls) for (const hop of hopsOff) hop.age = 0
  })
  assert.ok(faults.length > 0)
})
