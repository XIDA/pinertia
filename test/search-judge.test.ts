// Does the solver look again wherever something has changed? Small games that are hard for a search that remembers, and random ones, before the judge.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { RunningWorld } from '../src/world/running-world.ts'
import { blockMover } from '../src/solver/hold.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { createWorld, type Solid, type World, type XY, type XYZ } from '../src/index.ts'
import { MANY } from './pushed-shapes.ts'
import { randomGame } from './random-game.ts'
import { judgeSearch } from './search-judge.ts'
import { dice, flipper, open, R, sensor, solid, state, STILL, wall } from './support.ts'

/** Walls that take nothing from the speed of a ball. */
const plain = (id: string, path: readonly XY[], more: Partial<Solid> = {}): Solid =>
  solid(id, wall(path, 5, -20, 40), { bounce: 1, grip: 0, ...more })

/** Balls at [x, y], with their speed along x. Without gravity. */
function table(solids: Parameters<typeof open>[0], balls: readonly [x: number, y: number, vx: number][]): World {
  const world = open(solids, STILL, Math.max(4, balls.length))
  for (const [x, y, vx] of balls) world.add(state([x, y, 0], [vx, 0, 0]))
  return world
}

function step(world: World): void {
  const faults = judgeSearch(world)
  world.step()
  assert.deepEqual(faults, [])
}

const near = (real: number, right: number): void => assert.ok(Math.abs(real - right) < 1e-6, `${real} in place of ${right}`)

test('a ball that has passed the first wall of a gate meets the second one, also in the middle of a step with many motor ticks', () => {
  let asked = 0
  const paths = [0, 60].map((x) => wall([[x, -50], [x, 50]], 5, -20, 40)) // prettier-ignore
  const gate = solid('gate', paths, { bounce: 1, grip: 0, decide: () => (++asked === 1 ? 'pass' : 'bounce') })
  const motion = { is: 'hinge', at: [500, 500, 0], stops: [-25, 25], tipSpeed: { up: 9, down: 3 }, tipMass: 0.3 } as const
  const world = table([gate, plain('far', [[500, 500], [570, 500]], { motion })], [[-19, 0, 20]]) // prettier-ignore
  world.power('far', true)
  step(world)
  assert.equal(asked, 2)
  assert.equal(world.balls[0]!.vx, -20)
})

test('a load moves no ball, also after an error in the middle of a step', () => {
  let isWrong = false
  const decide = (): 'bounce' => {
    if (isWrong) throw new Error('the game itself is wrong')
    return 'bounce'
  }
  const world = table([plain('one', [[0, -20], [0, 20]], { decide })], [[-60, 0, 4]]) // prettier-ignore
  world.step()
  world.load(world.save())
  near(world.balls[0]!.x, -60 + 4000 / 240)
  world.place(1, state([-20.5, 0, 0], [4, 0, 0]))
  const saved = world.save()
  isWrong = true
  assert.throws(() => world.step(), /the game itself/)
  world.load(saved)
  assert.equal(world.balls[0]!.x, -20.5)
})

test('a step without a ball', () => step(table([], [])))

// A faster search may begin to work only when there are many balls, and then four alone show no mistake of it.
for (const others of [0, 21, 60])
  test(`a hit that changes the order from left to right hides no third ball, with ${others} balls far away`, () => {
    const kicker = plain('kicker', [[1.5, 80], [1.5, 120]], { kick: 70 }) // prettier-ignore
    const far = Array.from({ length: others }, (_, i) => [500 + 45 * i, 500, 0] as [number, number, number])
    const world = table([kicker], [[0, 0, 48], [60, 0, 36], [62, 100, 0], [32, 100, -4], ...far]) // prettier-ignore
    step(world)
    // The last one comes back from the kicker, and gives its speed to the third.
    near(world.balls[2]!.vx, 67.2)
    near(world.balls[3]!.vx, 2.8)
  })

test('a step of another world inside of `decide` hides no wall', () => {
  const other = table([], [[0, 0, 0], [100, 0, 0]]) // prettier-ignore
  const decide = (): 'bounce' => {
    other.step()
    return 'bounce'
  }
  const walls = [plain('one', [[0, -20], [0, 20]], { decide }), plain('two', [[0, 80], [0, 120]])] // prettier-ignore
  const world = table(walls, [[20.5, 0, -4], [28.5, 100, -16]]) // prettier-ignore
  step(world)
  assert.deepEqual(world.balls.map(({ vx }) => vx), [4, 16]) // prettier-ignore
})

test('of three hits at the same moment, the first ball is asked first', () => {
  const asked: number[] = []
  const decide: Solid['decide'] = (_, { id }) => {
    asked.push(id)
    return 'bounce'
  }
  const world = table(
    [
      plain('slide', [[0, -30], [0, 70]], { decide, motion: { is: 'slide', along: [1, 0, 0] } }), // prettier-ignore
      plain('two', [[0, 285], [0, 315]], { decide }), // prettier-ignore
      plain('three', [[0, 85], [0, 115]], { decide }), // prettier-ignore
    ],
    [[28.5, 0, -4], [28.5, 300, -4], [28.5, 100, -4]], // prettier-ignore
  )
  step(world)
  assert.deepEqual(asked, [1, 2, 3])
})

test('a ball looks only at the movers beside it, and lists them again only after one of them gets another box', () => {
  const slide = { motion: { is: 'slide', along: [1, 0, 0] } } as const
  const eye = sensor('eye', wall([[5, -50], [5, 50]]), slide) // prettier-ignore
  const bars = [0, 1, 2, 3].map((i) => plain(`bar${i}`, [[300, 500 * i], [400, 500 * i]], slide)) // prettier-ignore
  const world = table([eye, ...bars], [[300, 520, 0], [0, 0, 0]]) // prettier-ignore
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  const lists = (): number[][] => solver.balls.slice(0, 2).map(({ nearMovers }) => [...nearMovers])
  for (let i = 0; i < 3; i++) step(world)
  // A sensor stops nothing. It is mover 0.
  assert.deepEqual(lists(), [[2], []])
  assert.equal(solver.boxesOfMovers, bars.length)
  // Its first way gives it a box with some room around it, and a small way stays in there.
  for (const place of [-10, -20, -5]) {
    world.aim('bar1', place)
    step(world)
    assert.equal(solver.boxesOfMovers, bars.length + 1)
  }
  for (let i = 0; i < 20; i++) {
    world.aim('bar1', world.moved('bar1') - 15)
    step(world)
  }
  assert.ok(solver.boxesOfMovers < bars.length + 15, `${solver.boxesOfMovers} boxes`)
  assert.deepEqual(lists(), [[], []])
})

test('a ball looks at a mover again only if its speed changed, however often others touch it', () => {
  /** One ball flies to and fro between two walls of the solid, 10 times in each step. How often does the other one look? */
  const looksBeside = (motion: Solid['motion']): number => {
    const pair = plain('pair', [], { motion, shapes: [wall([[-20, 10], [-20, 50]], 5, -20, 40), wall([[20, 10], [20, 50]], 5, -20, 40)] }) // prettier-ignore
    const world = table([pair], [[0, 30, 10], [0, -40, 0]]) // prettier-ignore
    const [, other] = (world as RunningWorld as unknown as { solver: SolverWorld }).solver.balls
    let looks = 0
    let time = 0
    Object.defineProperty(other, 'moverTime', {
      get: () => time,
      set: (value: number) => {
        time = value
        looks++
      },
    })
    for (let i = 0; i < 10; i++) world.step()
    return looks
  }
  assert.equal(looksBeside({ is: 'turn', at: [0, 0, 0] }), 10)
  assert.ok(looksBeside({ is: 'hinge', at: [0, 0, 0], tipMass: 1, tipBrake: 0.01 }) > 50)
})

test('a mover that only turns keeps its box, but not after a jump or a load', () => {
  const lift = plain('lift', [[270, 0], [330, 0]], { motion: { is: 'carried', at: [300, 0, 0] } }) // prettier-ignore
  const world = table([lift], [[-60, 30, 0]]) // prettier-ignore
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  for (let i = 0; i < 3; i++) step(world)
  assert.equal(solver.boxesOfMovers, 1)
  const before = world.save()
  world.switch('lift', false)
  world.jump('lift', { at: [-60, 0], angle: 0 })
  world.switch('lift', true)
  world.place(1, state([-60, 30, 0], [0, -20, 0]))
  for (let i = 0; i < 2; i++) step(world)
  near(world.balls[0]!.vy, 20)
  const after = world.save()
  world.load(before)
  step(world)
  // Here is nothing, and there it is again.
  world.place(1, state([-60, 30, 0], [0, -20, 0]))
  for (let i = 0; i < 2; i++) step(world)
  near(world.balls[0]!.vy, -20)
  world.load(after)
  world.place(1, state([-60, 30, 0], [0, -20, 0]))
  for (let i = 0; i < 2; i++) step(world)
  near(world.balls[0]!.vy, 20)
})

test('a solid that jumps in each step gets no new box for a small way', () => {
  const lift = plain('lift', [[-30, 0], [30, 0]], { motion: { is: 'carried', at: [0, 0, 0] } }) // prettier-ignore
  const world = table([lift], [[0, 60, -5]]) // prettier-ignore
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  assert.equal(solver.boxesOfMovers, 1)
  for (let i = 0; i < 20; i++) {
    world.switch('lift', false)
    world.jump('lift', { at: [i % 2 ? 0 : 20, 0], angle: 0 })
    world.switch('lift', true)
    step(world)
    // The first jump gives it a box with some room around it.
    assert.equal(solver.boxesOfMovers, 2)
  }
})

/** One ball among so many figures. The game moves 27 of them in each step, and one jumps. Returns how often a step looks at a figure. */
function looksAtFigures(count: number): number {
  const figures = Array.from({ length: count }, (_, i): Solid => {
    const at = [100 * (i % 20), 100 * Math.floor(i / 20)] as const
    return plain(`figure${i}`, [at], { motion: { is: 'carried', at: [...at, 0] } })
  })
  const world = table(figures, [[-60, -60, 0.1]])
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  for (let i = 0; i < 3; i++) step(world)
  // The judge looks at all of them.
  solver.onMoved = null
  let looks = 0
  const { movers } = solver
  solver.movers = new Proxy(movers, {
    get(list, key) {
      if (/^\d/.test(String(key))) looks++
      return Reflect.get(list, key) as unknown
    },
  })
  for (let i = 0; i < 40; i++) {
    for (let k = 0; k < 27; k++) world.carry(`figure${k}`, { at: [100 * (k % 20) + i / 10, 100 * Math.floor(k / 20)], angle: i })
    world.switch('figure39', false)
    world.jump('figure39', { at: [1900 + i, 100], angle: 0 })
    world.switch('figure39', true)
    world.step()
  }
  return looks / 40
}

test('of many balls, a hit costs only those beside the two in the list', () => {
  const lane = [plain('left', [[-50, -20], [-50, 20]]), plain('right', [[50, -20], [50, 20]])] // prettier-ignore
  const world = open(lane, STILL, 400)
  world.add(state([0, 0, 0], [14, 0, 0]))
  for (let i = 0; i < 399; i++) world.add(state([(i % 20) * 40, 200 + 40 * Math.floor(i / 20), 0]))
  for (let i = 0; i < 20; i++) step(world)
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  solver.onMoved = null
  let looks = 0
  for (const ball of solver.balls) {
    let time = ball.partTime
    Object.defineProperty(ball, 'partTime', { get: () => (looks++, time), set: (value: number) => (time = value) })
  }
  const { events } = solver
  for (let i = 0; i < 20; i++) world.step()
  const hits = solver.events - events
  assert.ok(hits > 10, `${hits} hits`)
  // In each step, all of them look once.
  assert.ok(looks < 20 * 400 * 3 + hits * 100, `${looks} looks for ${hits} hits`)
})

/** So many balls are more than one row of them, see `Row` in world.ts. */
test('a hundred balls that roll and hit each other: the solver forgets nothing', () => {
  const d = dice(5)
  const room = plain('room', [[-20, -20], [420, -20], [420, 420], [-20, 420], [-20, -20]]) // prettier-ignore
  const world = open([room, plain('arm', [[150, 200], [250, 200]], { motion: { is: 'turn', at: [200, 200, 0] } })], STILL, 100) // prettier-ignore
  for (let i = 0; i < 100; i++) {
    const at = [(i % 10) * 40 + 10, Math.floor(i / 10) * 40 + 10, 0] as const
    if (world.isFree(at, R)) world.add(state(at, [d.between(-3, 3), d.between(-3, 3), 0]))
  }
  const faults = judgeSearch(world)
  for (let i = 0; i < 30; i++) {
    world.aim('arm', i)
    world.step()
  }
  assert.deepEqual(faults, [])
})

test('solids that stand still cost a step nothing, however many there are', () => {
  const few = looksAtFigures(40)
  assert.ok(few > 27, `${few} looks`)
  // Only the ball lists them all, each time that one of them gets a new box.
  const many = looksAtFigures(440)
  assert.ok(many < few + 400 / 10, `${many} looks with 440 of them, and ${few} with 40`)
})

test('a solid that stands waits for a ball that is jammed at it, and says so in this step only', () => {
  const world = table([plain('lift', [[-30, 0], [30, 0]], { motion: { is: 'carried', at: [0, 0, 0] } })], [[0, 40, 0]]) // prettier-ignore
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  for (let i = 0; i < 3; i++) step(world)
  assert.deepEqual(solver.awake, [])
  solver.onMoved = () => blockMover(solver, 0)
  world.step()
  assert.equal(world.blocked('lift'), true)
  solver.onMoved = null
  world.step()
  assert.equal(world.blocked('lift'), false)
  assert.equal(solver.movers[0]!.waiting, false)
  world.step()
  assert.deepEqual(solver.awake, [])
})

test('the height of a hinge does not make its box larger, and a lean one is as wide as its parts can reach', () => {
  const boxOf = (top: number, axis: XYZ): readonly number[] => {
    const world = open()
    const path = [[0, 0], [60, 0]] as const // prettier-ignore
    world.put(solid('hinge', wall(path, 5, 0, top), { motion: { is: 'hinge', at: [0, 0, 0], axis, tipBrake: 0.1 } }))
    const { midX, midY, halfX, halfY } = (world as RunningWorld as unknown as { solver: SolverWorld }).solver.movers[0]!
    return [midX, midY, halfX, halfY].map((value) => Math.round(value * 1000))
  }
  assert.deepEqual(boxOf(100, [0, 0, 1]), [0, 0, 65, 65])
  assert.deepEqual(boxOf(100_000, [0, 0, 1]), [0, 0, 65, 65])
  // Around the x axis, 50 mm high: from -5 to 65 along the axis, and 50 mm around it.
  assert.deepEqual(boxOf(50, [1, 0, 0]), [30, 0, 35, 50])
})

test('something that goes far in one step hits the ball on its way, in each direction', () => {
  for (const [x, y] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const) {
    const bar = plain('bar', [[0, 0]], { motion: { is: 'carried', at: [0, 0, 0] } }) // prettier-ignore
    const world = table([bar], [[62 * x, 62 * y, 0]])
    // The first step gives it a box with some room around the place where it rests.
    step(world)
    world.carry('bar', { at: [49 * x, 49 * y], angle: 0 })
    step(world)
    const [ball] = world.balls
    assert.ok(ball!.vx * x + ball!.vy * y > 10, `${x}, ${y}: the ball flies with ${ball!.vx}, ${ball!.vy}`)
  }
})

test('a solid that stood still when a ball looked at it, and starts in the middle of a step, hits the ball in that step', () => {
  /** The first ball rests beside the solid. In one step, `start` lets the solid go. Returns the speed of the ball after it. */
  const speedFrom = (
    solids: readonly Solid[],
    balls: Parameters<typeof table>[1],
    start: (world: World) => void,
    before = (_: World): void => {},
  ): number => {
    const world = table(solids, [[0, 300, 0], ...balls.slice(1)])
    before(world)
    for (let i = 0; i < 60; i++) step(world)
    const [[x, y]] = balls as [[number, number, number]]
    world.place(1, state([x, y, 15]))
    for (let i = 0; i < 3; i++) step(world)
    const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
    assert.ok(solver.movers[0]!.tight.isRight, 'the ball has looked at it')
    start(world)
    step(world)
    return Math.hypot(world.balls[0]!.vx, world.balls[0]!.vy)
  }
  const seesaw = plain('seesaw', [[-60, 0], [60, 0]], { motion: { is: 'hinge', at: [0, 0, 0], tipMass: 0.1, tipBrake: 0 } }) // prettier-ignore
  // The motor of another flipper already runs, so the hit begins no new motor tick, in which all balls look anyway.
  const byABall = speedFrom([seesaw, flipper('other', 0, -300, 1)], [[50, 19.5, 0], [-50, 60, 0]], (world) => {
    world.power('other', true)
    world.place(2, state([-50, 60, 0], [0, -20, 0]))
  }) // prettier-ignore
  /** Beside the flipper of 25 degrees, above it or below it, 40 mm from its axis. */
  const beside = (turn: 1 | -1, side: 1 | -1): [number, number, number] => {
    const [cos, sin] = [Math.cos((25 * Math.PI) / 180), Math.sin((25 * Math.PI) / 180) * turn]
    return [40 * cos - side * 22.51 * sin, 40 * sin + side * 22.51 * cos, 0]
  }
  const up = speedFrom([flipper('bat', 0, 0, 1)], [beside(-1, 1)], (world) => world.power('bat', true, 0.001))
  const down = speedFrom([flipper('bat', 0, 0, 1)], [beside(1, -1)], (world) => world.power('bat', false, 0.001), (world) => world.power('bat', true)) // prettier-ignore
  for (const speed of [byABall, up, down]) assert.ok(speed > 0, `${byABall}, ${up}, and ${down} m/s`)
})

test('a jammed ball that was put somewhere else sees the movers there', () => {
  const press = plain('press', [[300, -40], [300, 40]], { motion: { is: 'slide', along: [-1, 0, 0] } }) // prettier-ignore
  const world = table([press, flipper('bat', 300, 200, -1)], [[-300, 0, 0]])
  /** Something has jammed it before it could look for the first time in this step. */
  const jamAt = (x: number, y: number): void => {
    world.place(1, state([x, y, 15]))
    const [ball] = (world as RunningWorld as unknown as { solver: SolverWorld }).solver.balls
    ball!.justPlaced = false
    Object.defineProperty(ball, 'held', { get: () => true, set: () => {}, configurable: true })
  }
  step(world)
  jamAt(270, 0)
  world.aim('press', 20)
  world.step()
  near(world.moved('press'), 11.5)
  // The flipper gets faster at each motor tick, and touches it when it lies 22.5 mm beside the ball, 60 mm from its axis.
  jamAt(240, 200)
  world.power('bat', true)
  for (let i = 0; i < 24; i++) world.step()
  const angle = (-Math.asin(22.5 / 60) * 180) / Math.PI
  assert.ok(Math.abs(world.moved('bat') - angle) < 0.01, `the flipper is at ${world.moved('bat')} and not at ${angle}`)
})

test('a ball that rests on a hollow bend is found again before it is 0.008 mm deep, and a deeper one is a fault', () => {
  // A channel exactly as wide as the ball takes the hops away, so it rests on both walls.
  const arc = (radius: number) => solid(`r${radius}`, { is: 'arc', at: [0, 0], radius, start: -30, sweep: 120, thick: 2, bottom: -100, top: 200 }, { bounce: 0, grip: 0 }) // prettier-ignore
  let rests = 0
  for (const [radius, speed] of [
    [60, 1.5],
    [60, 3],
    [200, 3],
  ] as const) {
    const world = open([arc(radius), arc(radius - 22)], STILL, 1)
    world.add({ at: [radius - 11 - 1e-6, 0, 20], velocity: [0, speed, 0], radius: 10 })
    const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
    for (let i = 0; i < 20; i++) {
      step(world)
      const [ball] = solver.balls
      // The bend ends at 90 degrees.
      if (Math.atan2(ball!.y, ball!.x) > 1.4) break
      const deep = Math.hypot(ball!.x, ball!.y) - (radius - 11) / 1000
      assert.ok(deep < 8.1e-6, `${radius} mm, ${speed} m/s, step ${i}: ${deep * 1000} mm deep`)
      if (deep > 2e-6) rests++
    }
  }
  assert.ok(rests > 0, 'no ball was in a wall, so this has shown nothing')
  // The same place and speed, but the solver has forgotten the bend.
  const world = open([arc(60)], STILL, 1)
  world.add({ at: [48.9, 0, 20], velocity: [2, 0, 0], radius: 10 })
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  const faults = judgeSearch(world)
  const { onMoved } = solver
  solver.onMoved = (...told) => {
    const [ball] = solver.balls
    Object.assign(ball!, { partTime: 1e9, partHit: -1, search: false })
    onMoved?.(...told)
  }
  world.step()
  assert.match(faults.join(), /the solver knows 1000000000, -/)
})

/** The judged world and another one get the same calls, so this also shows that the judge changes no bit. */
for (let seed = 1; seed <= 6 * MANY; seed++)
  test(`random game ${seed}: the solver forgets nothing`, () => {
    const worlds = [createWorld(), createWorld()]
    const faults = judgeSearch(worlds[0]!)
    randomGame(seed, worlds)
    assert.deepEqual(faults, [])
  })
