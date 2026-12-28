// `Play` against a slow and simple version: it keeps every place and every turn of every step in lists, and is told what the game did. Random
// pictures, and balls that come, go, grow, are held, and are put elsewhere.
import assert from 'node:assert/strict'
import test from 'node:test'
import { Play } from '../src/play.ts'
import type { Solid, World, XYZ } from '../src/index.ts'
import { PinertiaError, STEPS_PER_SECOND } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, floor, near, open, R, solid, state, STEP, STILL, wall } from './support.ts'

const GAMES = process.env['LONG'] ? 400 : 40
const PICTURES = 120
const NEAR = 1e-9
type Matrix = readonly XYZ[]

/** Turned around this axis by so many degrees, by the formula of Rodrigues. */
function turnedBy(from: Matrix, spin: XYZ, degrees: number): Matrix {
  const length = Math.hypot(...spin)
  if (length === 0) return from
  const [x, y, z] = spin.map((s) => s / length) as unknown as XYZ
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]
  return from.map(([a, b, d]) => {
    const along = (x * a + y * b + z * d) * (1 - c)
    return [
      a * c + (y * d - z * b) * s + x * along,
      b * c + (z * a - x * d) * s + y * along,
      d * c + (x * b - y * a) * s + z * along,
    ]
  })
}
const SIDES: Matrix = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]
/** Where a quaternion brings the three axes. */
const sidesOf = ([x, y, z, w]: readonly [number, number, number, number]): Matrix => [
  [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
  [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
  [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
]

const MOVING = {
  hinge: { is: 'hinge', at: [-150, 100, 0], stops: [-30, 30], tipSpeed: { up: 6 } },
  turn: { is: 'turn', at: [150, 100, 0] },
  slide: { is: 'slide', along: [0, 0, 1] },
  carried: { is: 'carried', at: [0, 450, 0] },
} as const
const solids: Solid[] = [
  floor(-300, -100, 300, 700),
  solid('room', wall([...box(-250, 0, 250, 600), [-250, 0]], 5, 0, 200), { bounce: 0.9 }),
  solid('hinge', wall([[-150, 100], [-80, 100]], 6), { motion: MOVING.hinge }),
  solid('turn', wall([[120, 100], [180, 100]], 5), { motion: MOVING.turn }),
  solid('slide', wall([[-60, 300], [60, 300]], 5, 0, 20), { motion: MOVING.slide }),
  solid('carried', wall([[0, 450]], 15), { motion: MOVING.carried }),
  pushed('pushed', [0, 200], [...box(-15, -15, 15, 15)], { r: 2, mass: 1, brake: 0.05, within: box(-250, 0, 250, 600) }),
] // prettier-ignore

/** What the slow version knows about a world. */
interface Look {
  readonly balls: ReadonlyMap<number, XYZ>
  readonly spins: ReadonlyMap<number, XYZ>
  readonly solids: ReadonlyMap<string, readonly number[]>
}
const lookAt = (world: World): Look => ({
  balls: new Map(world.balls.map(({ id, x, y, z }) => [id, [x, y, z]])),
  spins: new Map(world.balls.map(({ id, sx, sy, sz, held }) => [id, held ? [0, 0, 0] : [sx, sy, sz]])),
  solids: new Map<string, readonly number[]>([
    ...['hinge', 'turn', 'slide'].map((id) => [id, [world.moved(id)]] as const),
    ...['carried', 'pushed'].map((id) => [id, [...world.where(id).at, world.where(id).angle]] as const),
  ]),
})

/** One random game. Returns how often something was drawn at once at its new place. */
function play(seed: number): number {
  const d = dice(seed)
  // The other one does the same calls without `Play`, which may not change a bit.
  const [world, plain] = [open(solids, [0, -1.11, -9.74], 8), open(solids, [0, -1.11, -9.74], 8)]
  const both = <T>(act: (one: World) => T): T => {
    const answers = [world, plain].map(act)
    assert.deepEqual(answers[0], answers[1])
    return answers[0]!
  }
  const game = new Play(world)
  const films: [before: Look, after: Look][] = []
  /** What was put elsewhere since the last step. */
  const elsewhere = new Set<number | string>()
  const spins = new Map<number, XYZ[]>()
  let [time, jumps] = [0, 0]
  let saved = both((one) => one.save())

  function act(): void {
    const what = d.next()
    const at: XYZ = [d.between(-220, 220), d.between(30, 570), R]
    const to = state(
      at,
      [d.between(-3, 3), d.between(-3, 3), 0],
      [d.between(-9000, 9000), d.between(-9000, 9000), d.between(-900, 900)],
    )
    const ball = world.balls.length ? d.pick(world.balls) : null
    if (what < 0.1) {
      if (world.isFree(at, R) && world.balls.length < 8) elsewhere.add(both((one) => one.add(to)))
    } else if (!ball) return
    else if (what < 0.2) {
      if (!world.isFree(at, ball.radius, ball.id)) return
      both((one) => one.place(ball.id, to))
      elsewhere.add(ball.id)
    } else if (what < 0.25) both((one) => one.remove(ball.id))
    else if (what < 0.35) both((one) => one.hold(ball.id, !ball.held))
    else if (what < 0.5) {
      const radius = d.between(6, 18)
      both((one) => one.change(ball.id, { radius }))
      const { x, y, z } = world.ball(ball.id)!
      if (Math.hypot(x - ball.x, y - ball.y, z - ball.z) > 1e-5) elsewhere.add(ball.id)
    } else if (what < 0.6) both((one) => one.push(ball.id, to.velocity))
    else if (what < 0.7) {
      const goal = [d.between(-200, 200), d.between(50, 550)] as const
      both((one) => (one.switch('carried', false), one.jump('carried', { at: goal, angle: 30 }), one.switch('carried', true)))
      elsewhere.add('carried')
    } else if (what < 0.73) saved = both((one) => one.save())
    else if (what < 0.76) {
      both((one) => one.load(saved))
      for (const id of [...world.balls.map(({ id: one }) => one), ...lookAt(world).solids.keys()]) elsewhere.add(id)
    }
  }
  const drive = (one: World, by: number): void => {
    one.aim('turn', one.moved('turn') + by)
    one.aim('slide', 10 + 10 * Math.sin(films.length / 40))
    const { at, angle } = one.where('carried')
    if (one.isOn('carried')) one.carry('carried', { at: [at[0] + by, at[1]], angle: angle + by })
    if (films.length % 50 === 0) one.power('hinge', !one.isPowered('hinge'), 0.001)
    if (films.length % 70 === 0) one.push('pushed', [by, 1, 0])
  }

  for (let picture = 0; picture < PICTURES; picture++) {
    const seconds = d.pick([0, d.between(0, 0.004), 1 / 240, 1 / 144, 1 / 60, 1 / 60, d.between(0, 0.2), -0.001])
    time += Math.max(0, seconds) * STEPS_PER_SECOND
    const rolled = Array.from({ length: 60 }, () => [d.next() < 0.03, d.next() < 0.03, d.between(-1, 1)] as const)
    let steps = 0
    game.go(seconds, (step) => {
      const [isBefore, isAfter, by] = rolled[steps++]!
      if (isBefore) act()
      both((one) => drive(one, by))
      const before = lookAt(world)
      step()
      plain.step()
      both((one) => [one.hits, one.crossings, one.balls])
      const after = lookAt(world)
      films.push([before, after])
      elsewhere.clear()
      if (isAfter) act()
    })
    if (steps > 0) {
      // It sees only the last of these steps, and lets a ball turn through the others as it did at their end.
      const [before, after] = films.at(-1)!
      for (const [id, spin] of after.spins) {
        const all = spins.get(id)
        const unseen = Array.from({ length: all ? steps - 1 : 0 }, () => before.spins.get(id)!)
        spins.set(id, [...(all ?? []), ...unseen, spin])
      }
      for (const id of spins.keys()) if (!after.spins.has(id)) spins.delete(id)
    }
    if (d.next() < 0.1) act()

    // From rounding, a step may come one picture later.
    const share = time - films.length
    assert.ok(share > -NEAR && share < 1 + NEAR, `seed ${seed}: ${films.length} steps in the time of ${time}`)
    const now = lookAt(world)
    const [before, after] = films.at(-1) ?? [now, now]
    const drawn = (id: number | string, get: (look: Look) => readonly number[] | undefined): readonly number[] => {
      const [from, to, there] = [get(before), get(after), get(now)!]
      // A save may put something exactly where it is already. Then it ends its way there.
      const isElsewhere = elsewhere.has(id) && there.some((x, i) => x !== to?.[i])
      if (isElsewhere || !from || !to) return there
      return to.map((x, i) => x * share + from[i]! * (1 - share))
    }
    const same = (what: string, is: readonly number[], wanted: readonly number[]): void =>
      assert.ok(
        is.length === wanted.length && is.every((x, i) => near(x, wanted[i]!, 1e-5)),
        `seed ${seed}, picture ${picture}, ${what}: ${is} is not ${wanted}`,
      )
    for (const id of now.balls.keys()) {
      const { at, turned } = game.ball(id)!
      same(
        `ball ${id}`,
        at,
        drawn(id, ({ balls }) => balls.get(id)),
      )
      const all = spins.get(id) ?? []
      const wanted = all.reduce((sides, spin, i) => {
        const part = i === all.length - 1 ? share : 1
        return turnedBy(sides, spin, (Math.hypot(...spin) * part) / STEPS_PER_SECOND)
      }, SIDES)
      same(`the turn of ball ${id}`, sidesOf(turned).flat(), wanted.flat())
    }
    for (const id of ['hinge', 'turn', 'slide'])
      same(
        id,
        [game.moved(id)],
        drawn(id, (look) => look.solids.get(id)),
      )
    for (const id of ['carried', 'pushed']) {
      const { at, angle } = game.pose(id)
      same(
        id,
        [...at, angle],
        drawn(id, (look) => look.solids.get(id)),
      )
    }
    assert.ok(near(game.after(0.01), 0.01 + share / STEPS_PER_SECOND, NEAR))
    jumps += elsewhere.size
  }
  assert.deepEqual(world.save(), plain.save())
  return jumps
}

test('a game with Play is the same to the last bit, and everything is drawn where the slow version says', () => {
  let jumps = 0
  for (let seed = 0; seed < GAMES; seed++) jumps += play(seed)
  assert.ok(jumps > 5 * GAMES, `only ${jumps} were drawn at once at their new place`)
})

test('whatever the pictures are, a ball that flies straight is drawn exactly where it was one step ago', () => {
  const d = dice(3)
  const world = open([], [0, 0, 0])
  const [speed, spin] = [2, 5000]
  const ball = world.add(state([0, 0, 50], [speed, 0, 0], [0, 0, spin]))
  const play = new Play(world)
  assert.deepEqual(play.ball(ball), { at: [0, 0, 50], turned: [0, 0, 0, 1] })
  // It turns from the first step on that `Play` sees.
  let time = 1 / STEPS_PER_SECOND
  play.go(time)
  for (let i = 0; i < 500; i++) {
    const seconds = d.between(0, 0.05)
    play.go(seconds)
    time += seconds
    const drawn = time - 1 / STEPS_PER_SECOND
    const { at, turned } = play.ball(ball)!
    assert.ok(near(at[0], 1000 * speed * drawn, 1e-6), `${at[0]} after ${time} s`)
    const angle = (spin * drawn * Math.PI) / 180
    assert.ok(near(sidesOf(turned)[0]![0], Math.cos(angle), 1e-6) && near(sidesOf(turned)[0]![1], Math.sin(angle), 1e-6))
  }
})

test('a press keeps its exact time, whatever the pictures are', () => {
  const pressed = 0.1234
  /** The angle at the end of each step. */
  function angles(pictures: () => number): number[] {
    const world = open(solids)
    const play = new Play(world)
    const seen: number[] = []
    let [time, isPressed] = [0, false]
    while (seen.length < 60) {
      const seconds = pictures()
      // The game hears of it after the picture before.
      if (!isPressed && time + seconds > pressed) {
        world.power('hinge', true, play.after(pressed - time))
        isPressed = true
      }
      play.go(seconds, (step) => (step(), seen.push(world.moved('hinge'))))
      time += seconds
    }
    return seen.slice(0, 60)
  }
  const d = dice(4)
  const wanted = angles(() => 1 / STEPS_PER_SECOND)
  assert.ok(wanted[28]! < -29.99 && wanted[29]! > -29.9, 'it starts in the step of the press')
  for (let i = 0; i < 30; i++)
    angles(() => d.between(0, 0.03)).forEach((angle, k) => assert.ok(near(angle, wanted[k]!, 1e-6), `step ${k}: ${angle}`))
})

test('what goes wrong is said', () => {
  const world = open(solids)
  const play = new Play(world)
  const isSaid = (error: unknown): boolean =>
    error instanceof PinertiaError && error.code === 'bad-input' && /Fix: /.test(error.message)
  assert.throws(() => new Play(undefined as never), isSaid)
  assert.throws(() => new Play({} as never), isSaid)
  assert.throws(() => play.go(NaN), isSaid)
  assert.throws(() => play.go(Infinity), isSaid)
  assert.throws(() => play.go(0.01, () => {}), isSaid)
  const ball = world.add(state([100, 500, 100], [1, 0, 0]))
  assert.throws(() => play.go(1 / STEPS_PER_SECOND, (step) => (step(), step())), isSaid)
  assert.ok(near(world.ball(ball)!.x, 100 + 1000 / STEPS_PER_SECOND, 1e-9), 'the second step did not happen')
  world.remove(ball)
  assert.equal(play.ball(5), null)
  assert.throws(() => play.moved('nobody'), { code: 'unknown-id' })
  assert.throws(() => play.pose('hinge'), { code: 'wrong-motion' })
})

test('a ball with the largest spin that it may have is drawn for as long as it turns', () => {
  const world = open([], [0, 0, 0])
  const id = world.add({ at: [0, 0, 0], spin: [1e77, 0, 0] })
  const play = new Play(world)
  play.go(STEP)
  play.go(3)
  const { turned } = play.ball(id)!
  assert.ok(near(Math.hypot(...turned), 1, 1e-6), `${turned}`)
})

test('a call that fails takes no time, so the next one does not make up for it', () => {
  const fails: Record<string, (step: () => void) => void> = {
    'no step': () => {},
    'no function': null as never,
    'an error of the game': () => {
      throw new Error('of the game')
    },
    'an error after its step': (step) => {
      step()
      throw new Error('of the game')
    },
  }
  for (const [name, each] of Object.entries(fails)) {
    const world = open([], STILL)
    const id = world.add(state(STILL, [1, 0, 0]))
    const play = new Play(world)
    play.go(0.5 * STEP)
    assert.throws(() => play.go(4 * STEP, each), name)
    const { x } = world.ball(id)!
    assert.ok(near(play.after(0), 0.5 * STEP, 1e-12), name)
    play.go(0.4 * STEP)
    assert.equal(world.ball(id)!.x, x, name)
    play.go(0.2 * STEP)
    assert.ok(near(world.ball(id)!.x - x, 1000 * STEP, 1e-9), name)
  }
})

test('a game with many balls that come and go does not grow', () => {
  const world = open([floor()], [0, 0, -9.81], 2)
  const play = new Play(world)
  for (let i = 0; i < 300; i++) {
    const ball = world.add(state([0, 0, R], [1, 0, 0]))
    play.go(0.01)
    world.remove(ball)
  }
  play.go(0.01)
  const kept = Object.values(play).map((field) => (field instanceof Map ? field.size : Array.isArray(field) ? field.length : 0))
  assert.ok(Math.max(...kept) < 3, `it keeps ${kept}`)
})
