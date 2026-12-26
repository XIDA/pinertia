// Crowds that fly at each other hit as without crowds, and none goes through another one. The judge looks at all pairs on their whole way.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { World, XYZ } from '../src/index.ts'
import { Lists } from '../src/solver/crowd-lists.ts'
import type { Ball } from '../src/solver/world.ts'
import { deepestCrossing } from './crossing-judge.ts'
import { cup, fill, make, membersOf, solverOf } from './crowd-scenes.ts'
import { dice, solid, wall } from './support.ts'

/** As a share of the way until the middles meet. Balls of 2 mm are up to 0.02 mm deep in each other, also without crowds. */
const DEEP = 0.02
const STEPS_IN_A_SECOND = 240

interface Column {
  readonly radius: number
  /** Where its middle ball is, and how fast it flies, in m/s. */
  readonly at: XYZ
  readonly velocity: XYZ
  /** The direction of the column in the plane, in radians. */
  readonly lies: number
  readonly balls?: number
}
/** Balls that touch in one line. They press together a little, because only what touches is a crowd in the next step. */
function column(world: World, { radius, at, velocity, lies, balls = 21 }: Column): number[] {
  const [x, y] = [Math.cos(lies), Math.sin(lies)]
  return Array.from({ length: balls }, (_, n) => {
    const i = n - (balls - 1) / 2
    return world.add({
      at: [at[0] + 2 * radius * i * x, at[1] + 2 * radius * i * y, at[2]],
      radius,
      velocity: [velocity[0] - 0.001 * i * x, velocity[1] - 0.001 * i * y, velocity[2]],
    })
  })
}

interface Meeting {
  readonly radius: number
  readonly speed: number
  /** Where the first column comes from, in radians, and how far the way of the second one is beside it, in radii. */
  readonly from: number
  readonly beside?: number
  /** When they meet, in steps. In the second one, both are crowds. */
  readonly after?: number
}
interface Played {
  readonly deepest: number
  readonly crowd: number
  /** How many balls of the first column have hit one of the second one. */
  readonly hit: number
  /** How fast the slowest ball of both still flies the old way, in m/s. */
  readonly goesOn: number
}
/** Two columns fly at each other, each one across its way. */
function meet(withCrowds: boolean, { radius, speed, from, beside = 0, after = 1.85 }: Meeting): Played {
  const world = make(withCrowds)
  world.gravity = [0, 0, 0]
  const [x, y] = [Math.cos(from), Math.sin(from)]
  const far = radius + (speed * 1000 * after) / STEPS_IN_A_SECOND
  const sides = [1, -1].map((side) =>
    column(world, {
      radius,
      at: [far * x * side, far * y * side, side === 1 ? 0 : beside * radius],
      velocity: [-speed * x * side, -speed * y * side, 0],
      lies: from + Math.PI / 2,
    }),
  )
  const first = new Set(sides[0])
  const hit = new Set<number>()
  let [deepest, crowd] = [0, 0]
  for (let i = 0; i < 4; i++) {
    deepest = Math.max(deepest, deepestCrossing(world))
    crowd = Math.max(crowd, membersOf(world))
    for (const { ball, other } of world.ballHits)
      if (first.has(ball) !== first.has(other)) hit.add(first.has(ball) ? ball : other)
  }
  const goesOn = sides.flatMap((ids, k) => ids.map((id) => world.ball(id)!).map(({ vx, vy }) => (k ? 1 : -1) * (vx * x + vy * y)))
  return { deepest, crowd, hit: hit.size, goesOn: Math.min(...goesOn) }
}

const DIRECTIONS = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6 + 0.02)

for (const radius of [2, 6, 13.5])
  for (const speed of [2, 4, 12, 30, 100])
    test(`two columns of balls of ${radius} mm that fly at each other with ${speed} m/s each hit, from each side`, () => {
      for (const from of DIRECTIONS)
        for (const after of [1.3, 1.6, 1.85, 1.99, 2.4]) {
          const game = { radius, speed, from, after }
          const played = meet(true, game)
          assert.equal(played.hit, 21, `the hits of ${JSON.stringify(game)}`)
          assert.ok(played.deepest < DEEP, `${played.deepest} deep: ${JSON.stringify(game)}`)
        }
    })

test('columns that fly past each other without a touch hear no hit and keep their speed', () => {
  for (const radius of [2, 13.5])
    for (const speed of [2, 8, 30])
      for (const from of DIRECTIONS) {
        const played = meet(true, { radius, speed, from, beside: 2.02 })
        assert.equal(played.crowd, 42, 'they are crowds')
        assert.equal(played.hit, 0, `${radius} mm, ${speed} m/s, from ${from}`)
        assert.ok(Math.abs(played.goesOn - speed) < 1e-3, `one still has ${played.goesOn} of ${speed} m/s`)
      }
})

test('a glancing hit throws them as far aside as without crowds', () => {
  for (const speed of [4, 30]) {
    const [on, off] = [true, false].map((withCrowds) => meet(withCrowds, { radius: 6, speed, from: 0.02, beside: 1.5 }))
    assert.equal(on!.hit, 21)
    assert.ok(Math.abs(on!.goesOn - off!.goesOn) < 0.02 * speed, `${on!.goesOn} and ${off!.goesOn} m/s`)
  }
})

test('a crowd hits another one, which hardly moves, from the side', () => {
  for (const speed of [8, 24, 60])
    for (const from of DIRECTIONS)
      for (const lies of [from + Math.PI / 2, from + 1.2]) {
        const world = make(true)
        world.gravity = [0, 0, 0]
        const far = 8 + (speed * 1000 * 1.9) / STEPS_IN_A_SECOND
        const [x, y] = [Math.cos(from), Math.sin(from)]
        const still = new Set(
          column(world, { radius: 4, at: [0, 0, 0], velocity: [0.03, 0, 0], lies: from + Math.PI / 2, balls: 31 }),
        )
        column(world, { radius: 4, at: [far * x, far * y, 0], velocity: [-speed * x, -speed * y, 0], lies })
        const hit = new Set<number>()
        for (let i = 0; i < 4; i++) {
          const deepest = deepestCrossing(world)
          assert.ok(deepest < DEEP, `${deepest} deep in step ${i} with ${speed} m/s from ${from}, turned by ${lies - from}`)
          for (const { ball, other } of world.ballHits) if (still.has(ball) !== still.has(other)) hit.add(ball)
        }
        assert.ok(hit.size > 0, 'they hit each other')
      }
})

test('two crowds hit each other just above a pile that lies, and fall on it', () => {
  for (const speed of [5, 20, 60]) {
    const world = cup(true, 170, 300)
    fill(world, 60, 170)
    for (let i = 0; i < 100; i++) world.step()
    const top = Math.max(...world.balls.map(({ y }) => y)) + 13.5
    const far = 5 + (speed * 1000 * 1.85) / STEPS_IN_A_SECOND
    for (const side of [-1, 1])
      column(world, { radius: 5, at: [85 + side * far, Math.max(top, 300) + 130, 0], velocity: [-side * speed, -2, 0], lies: Math.PI / 2, balls: 25 }) // prettier-ignore
    let crowd = 0
    for (let i = 0; i < 24; i++) {
      const deepest = deepestCrossing(world)
      crowd = Math.max(crowd, membersOf(world))
      assert.ok(deepest < 0.05, `${deepest} deep in step ${i} with ${speed} m/s`)
    }
    assert.ok(crowd >= 50, `${crowd} balls are in crowds`)
  }
})

test('a pile that flies apart meets itself again', () => {
  for (const speed of [4, 12, 40]) {
    const world = make(true)
    world.gravity = [0, 0, 0]
    world.ballBounce = 0.9
    // The two halves go against hard walls and come back. Each half is a crowd.
    const wide = (speed * 1000 * 0.92) / STEPS_IN_A_SECOND + 8
    world.put(solid('sides', [wall([[-wide, -300], [-wide, 300]], 1, -50, 50), wall([[wide, -300], [wide, 300]], 1, -50, 50)], { bounce: 1 })) // prettier-ignore
    const left = column(world, { radius: 3, at: [-3.001, 0, 0], velocity: [-speed, 0, 0], lies: Math.PI / 2, balls: 25 })
    column(world, { radius: 3, at: [3.001, 0, 0], velocity: [speed, 0, 0], lies: Math.PI / 2, balls: 25 })
    const hit = new Set<number>()
    for (let i = 0; i < 6; i++) {
      const deepest = deepestCrossing(world)
      assert.ok(deepest < DEEP, `${deepest} deep in step ${i} with ${speed} m/s`)
      for (const { ball, other } of world.ballHits) if (left.includes(ball) !== left.includes(other)) hit.add(ball)
    }
    assert.ok(hit.size >= 25, `${hit.size} balls hit the other half`)
  }
})

test('a ball that joins a crowd in the middle of a step stops no hit of two crowds', () => {
  for (const speed of [6, 25])
    for (const from of [0.02, 1, 2.5]) {
      const world = make(true)
      world.gravity = [0, 0, 0]
      const [x, y] = [Math.cos(from), Math.sin(from)]
      const perStep = (speed * 1000) / STEPS_IN_A_SECOND
      const far = 4 + 1.9 * perStep
      for (const side of [1, -1])
        column(world, { radius: 4, at: [far * x * side, far * y * side, 0], velocity: [-speed * x * side, -speed * y * side, 0], lies: from + Math.PI / 2 }) // prettier-ignore
      // At the start of the second step, it flies down and away from both. Then the ground sends it back, and it hits the first column before the two meet.
      const down = -(0.975 * perStep + 8)
      world.put(solid('ground', { is: 'floor', outline: [[-900, -900], [900, -900], [900, 900], [-900, 900]], z: down }, { bounce: 1, grip: 0 })) // prettier-ignore
      const near = 4 + 0.35 * perStep
      const ball = world.add({ at: [near * x, near * y, 2.7 * perStep], radius: 4, velocity: [0, 0, -3 * speed] })
      world.step()
      assert.equal(membersOf(world), 0)
      assert.ok(deepestCrossing(world) < DEEP, `with ${speed} m/s from ${from}`)
      assert.equal(membersOf(world), 43, 'it is a member now')
      assert.ok(
        world.hits.some(({ solid }) => solid === 'ground'),
        'and came from the ground',
      )
      assert.ok(
        world.ballHits.some((hit) => hit.ball === ball || hit.other === ball),
        'and has hit one',
      )
      assert.ok(world.ballHits.length >= 21, 'and all others of the two crowds have hit each other')
    }
})

test('the lists hold each pair whose ways come near each other, also beside one that a jam holds', () => {
  const d = dice(5)
  for (let round = 0; round < 300; round++) {
    const world = make(false)
    const fast = d.pick([0.1, 3, 50, 1000])
    for (let i = 0; i < 40; i++) {
      const at = [d.between(-80, 80), d.between(-80, 80), d.between(-20, 20)] as const
      if (world.isFree(at, 4)) world.add({ at, radius: d.between(1, 4), velocity: [d.between(-fast, fast), d.between(-fast, fast), d.between(-fast, fast)] }) // prettier-ignore
    }
    const solver = solverOf(world)
    const ids = solver.balls.map((_, id) => id)
    for (const ball of solver.balls) ball.held = d.next() < 0.1
    const lists = new Lists()
    const time = d.pick([1 / 240, 1 / 960, 1e-5])
    lists.sweep(solver, ids, time)
    const listed = new Set(Array.from({ length: lists.pairs }, (_, i) => `${lists.one[i]} ${lists.two[i]}`))
    for (const a of ids)
      for (let b = 0; b < a; b++) {
        const gap = nearest(solver.balls[a]!, solver.balls[b]!, time)
        // Each may leave its way by half of the 3 mm of room.
        if (gap < 0.003) assert.ok(listed.has(`${a} ${b}`), `${gap} m between ${a} and ${b} in round ${round}`)
      }
  }
})

test('the lists see that a jam holds a ball that flew', () => {
  const world = make(false)
  column(world, { radius: 4, at: [0, 0, 0], velocity: [3, 0, 0], lies: 1, balls: 3 })
  const solver = solverOf(world)
  const lists = new Lists()
  lists.members = solver.balls.flatMap(({ active }, id) => (active ? [id] : []))
  assert.equal(lists.members.length, 3)
  lists.sweep(solver, lists.members, 1 / STEPS_IN_A_SECOND)
  lists.listParts(solver, 1 / STEPS_IN_A_SECOND)
  assert.ok(lists.areRight(solver, 1 / STEPS_IN_A_SECOND))
  solver.balls[lists.members[1]!]!.held = true
  assert.ok(!lists.areRight(solver, 1 / STEPS_IN_A_SECOND))
})

test('a crowd whose lists stay wrong is solved for a shorter time, until they are right', () => {
  const world = make(true)
  world.gravity = [0, 0, 0]
  for (const side of [1, -1]) column(world, { radius: 4, at: [side * 75, 0, 0], velocity: [-side * 10, 0, 0], lies: Math.PI / 2 })
  world.step()
  const crowds = solverOf(world).crowds as unknown as { lists: Lists; nextTick: number; tick(world: unknown): void }
  const { lists } = crowds
  const areRight = lists.areRight.bind(lists)
  const tick = crowds.tick.bind(crowds)
  const lengths: number[] = []
  // As if the balls left their ways again and again, unless there is hardly any time for it.
  lists.areRight = (solver, time) => time - solver.now < 3e-4 && areRight(solver, time)
  crowds.tick = (solver) => {
    tick(solver)
    lengths.push(crowds.nextTick - solverOf(world).now)
  }
  const deepest = deepestCrossing(world)
  assert.ok(lengths.length > 8 && Math.max(...lengths) < 3e-4, `${lengths}`)
  assert.ok(Math.abs(lengths.reduce((a, b) => a + b) - 1 / STEPS_IN_A_SECOND) < 1e-9, 'the step is as long as ever')
  assert.ok(deepest < DEEP, `${deepest} deep`)
  assert.ok(world.ballHits.length >= 21, 'they have hit each other')
})

/** How near two balls come on straight ways, in m. */
function nearest(a: Ball, b: Ball, time: number): number {
  const way = (['x', 'y', 'z'] as const).map((k) => a[k] - b[k])
  const speed = (['vx', 'vy', 'vz'] as const).map((k) => (a.held ? 0 : a[k]) - (b.held ? 0 : b[k]))
  const dot = (one: number[], two: number[]): number => one.reduce((sum, n, i) => sum + n * two[i]!, 0)
  const at = Math.max(0, Math.min(time, -dot(way, speed) / (dot(speed, speed) || 1)))
  return Math.hypot(...way.map((n, i) => n + at * speed[i]!)) - a.radius - b.radius
}

test('a hit goes on through many columns within one step, and no ball goes through one that it has just woken', () => {
  // Each solve moves only the next column, and what it hits is on no list yet. Five tries reach five of them.
  for (const speed of [24, 40, 60])
    for (const gap of [3.1, 3.5, 4.2])
      for (const slip of [0, 0.3]) {
        const world = make(true)
        world.gravity = [0, 0, 0]
        world.ballBounce = 1
        const radius = 2
        for (let k = 0; k < 12; k++) {
          // All drift a little, because what rests is no crowd. In the second step, the fast column arrives.
          const x = k === 0 ? (-1.4 * speed * 1000) / STEPS_IN_A_SECOND : 2 * radius + (k - 1) * (2 * radius + gap)
          column(world, { radius, at: [x, k % 2 ? slip * radius : 0, 0], velocity: [k ? 0 : speed, 0.5, 0], lies: Math.PI / 2 })
        }
        let crowd = 0
        for (let i = 0; i < 4; i++) {
          const deepest = deepestCrossing(world)
          assert.ok(deepest < DEEP, `${deepest} deep in step ${i} with ${speed} m/s, ${gap} mm apart, and ${slip} beside`)
          crowd = Math.max(crowd, membersOf(world))
        }
        assert.equal(crowd, 252, 'they are crowds')
      }
})
