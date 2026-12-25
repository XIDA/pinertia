// More than six balls that touch each other are a pile, and it is solved only as exactly as it needs, see src/solver/groups.ts. That may change
// nothing for a ball far away, no first touch may be lost, and the pile must need much less work.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import * as now from '../src/index.ts'
import type { World } from '../src/index.ts'
import { RunningWorld } from '../src/world/running-world.ts'
import { dice, flipper, floor, post, R, SLOPE, solid, state, wall } from './support.ts'

const MARK = '?piles=none'
registerHooks({
  resolve(name, context, next) {
    const found = next(name, context)
    return context.parentURL?.endsWith(MARK) && found.url.includes('/src/') ? { ...found, url: found.url + MARK } : found
  },
  load(url, context, next) {
    const loaded = next(url, context)
    if (!url.endsWith(`/solver/groups.ts${MARK}`)) return loaded
    const [source, own] = [String(loaded.source), 'MOST_BALLS_IN_PLAY = 6\n']
    assert.ok(source.includes(own), 'the limit has another form now. Fix: change this test')
    return { ...loaded, source: source.replace(own, 'MOST_BALLS_IN_PLAY = 9999\n') }
  },
})
/** The same engine, but it solves a pile as exactly as a few balls. */
const exact = (await import(`../src/index.ts${MARK}`)) as typeof now

const BALLS = 40
const [WIDE, HIGH] = [300, 600]
/** Balls fall into a box, one after the other. Returns the world, and what drops the next ball. */
function box({ createWorld }: typeof now, seed: number, sizes: readonly number[]): [World, (step: number) => void] {
  const world = createWorld()
  world.gravity = [0, -9.81, 0]
  world.ballBounce = 0.3
  world.put(solid('box', wall([[0, HIGH + 200], [0, 0], [WIDE, 0], [WIDE, HIGH + 200]], 2, -40, 40), { bounce: 0.3 })) // prettier-ignore
  const d = dice(seed)
  return [
    world,
    (step) => {
      if (step % 60 !== 0 || step >= 60 * BALLS) return
      const radius = d.pick([...sizes])
      const at = [d.between(30, WIDE - 30), HIGH, 0] as const
      if (world.isFree(at, radius)) world.add({ at, radius, mass: 0.08 * (radius / R) ** 2 })
    },
  ]
}

test('a pile in the far corner changes no bit for a ball that plays', () => {
  function play(hasPile: boolean): number[] {
    const world = now.createWorld()
    world.gravity = SLOPE
    const room = [[-200, -200], [200, -200], [200, 500], [-200, 500], [-200, -200]] as const // prettier-ignore
    const corner = [[700, 900], [700, 0], [900, 0], [900, 900]] as const // prettier-ignore
    const posts = [post(-60, 200, 12), post(50, 260, 12), post(0, 330, 12)]
    for (const one of [
      floor(-500, -500, 1000, 1000),
      solid('room', wall(room, 5, 0, 60), { bounce: 0.7 }),
      solid('posts', posts, { bounce: 0.9 }),
      solid('corner', wall(corner, 5, 0, 60)),
      flipper('bat', -80, 0, 1),
    ])
      world.put(one)
    const id = world.add(state([-20, 420, R], [0.3, 0.2, 0]))
    if (hasPile) for (let i = 0; i < 30; i++) world.add(state([725 + (i % 5) * 36 + (i % 2), 60 + Math.floor(i / 5) * 40, R]))
    const all: number[] = []
    let wasPile = false
    for (let step = 0; step < 1440; step++) {
      world.power('bat', step % 90 < 30)
      world.step()
      assert.ok(world instanceof RunningWorld)
      wasPile ||= world['solver'].balls.some(({ inPile }) => inPile)
      const { x, y, z, vx, vy, vz, sx, sy, sz } = world.balls.find((ball) => ball.id === id)!
      all.push(x, y, z, vx, vy, vz, sx, sy, sz, world.moved('bat'))
      for (const { ball, after, speed } of world.hits) if (ball === id) all.push(after, speed)
    }
    assert.equal(wasPile, hasPile)
    return all
  }
  assert.deepEqual(play(true), play(false))
})

test('a pile in the far corner changes no bit for balls that come back to a corner', () => {
  function play(seed: number, hasPile: boolean): number[] {
    const world = now.createWorld()
    world.gravity = SLOPE
    const d = dice(seed)
    const room = [[-200, -200], [200, -200], [200, 500], [-200, 500], [-200, -200]] as const // prettier-ignore
    for (const one of [
      floor(-500, -500, 1000, 1000),
      solid('room', wall(room, 5, 0, 60), { bounce: 0.7 }),
      solid('vee', wall([[-150, 60], [0, -90], [150, 60]]), { bounce: d.pick([0, 0.3, 0.8]) }), // prettier-ignore
      solid('corner', wall([[700, 900], [700, 0], [900, 0], [900, 900]], 5, 0, 60)), // prettier-ignore
    ])
      world.put(one)
    const ids: number[] = []
    while (ids.length < 1 + (seed % 4)) {
      const at = [d.between(-150, 150), d.between(90, 450), R] as const
      if (world.isFree(at, R)) ids.push(world.add(state(at, [d.between(-2, 2), d.between(-2, 2), 0])))
    }
    if (hasPile) for (let i = 0; i < 12; i++) world.add(state([725 + (i % 5) * 36 + (i % 2), 60 + Math.floor(i / 5) * 40, R]))
    const all: number[] = []
    for (let step = 0; step < 720; step++) {
      world.step()
      for (const { id, x, y, z, vx, vy, vz, sx, sy, sz } of world.balls)
        if (ids.includes(id)) all.push(x, y, z, vx, vy, vz, sx, sy, sz)
    }
    return all
  }
  const differ = Array.from({ length: 24 }, (_, seed) => seed).filter((seed) => {
    const [own, other] = [play(seed, true), play(seed, false)]
    return own.some((value, i) => value !== other[i])
  })
  assert.deepEqual(differ, [], 'these games differ')
})

/** How far two balls are in each other, in mm. */
function deepest({ balls }: World): number {
  let deep = 0
  for (const a of balls)
    for (const b of balls)
      if (a.id < b.id) deep = Math.max(deep, a.radius + b.radius - Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z))
  return deep
}

type Touch = readonly [name: string, speed: number]
const touchesOf = (world: World): Touch[] => [
  ...world.ballHits.map(({ ball, other, speed }): Touch => [`${Math.min(ball, other)}+${Math.max(ball, other)}`, speed]),
  ...world.hits.map(({ ball, speed }): Touch => [`${ball}+box`, speed]),
]
/** These touch already, so their next hit is no first touch: it only passes on what others do. */
function touching({ balls }: World): Set<string> {
  const found = new Set<string>()
  for (const a of balls) {
    if (Math.min(a.x, WIDE - a.x, a.y) - a.radius < 2.02) found.add(`${a.id}+box`)
    for (const b of balls)
      if (a.id < b.id && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - a.radius - b.radius < 0.02) found.add(`${a.id}+${b.id}`)
  }
  return found
}

/** Do these two touch now, and come no closer? */
function lies(world: World, who: string): boolean {
  if (!touching(world).has(who)) return false
  const [a, b] = who.split('+').map((id) => world.balls.find((ball) => ball.id === Number(id)))
  if (!a || !b) return true
  const [x, y] = [b.x - a.x, b.y - a.y]
  return ((b.vx - a.vx) * x + (b.vy - a.vy) * y) / Math.hypot(x, y) > -0.05
}

/**
 * Both play each step from the same state. But two hits a few microseconds apart may change their order, and then the balls behind them go other
 * ways: some meet a step later, or never. If the exact way takes 24 rounds and not 20, it also loses 1% of its own first touches.
 */
const MOST_LOST = 0.03
/** A touch that came about must be told, if it was faster than this. The game hears nothing below 0.05 m/s, and the speeds differ a little. */
const FAST = 0.1
for (const [name, seed, sizes] of [
  ['equal', 7, [12.5]],
  ['different', 11, [9, 13, 18, 23, 28]],
] as const)
  // prettier-ignore
  test(`first touches of ${name} balls that fall on a pile are told`, () => {
    const [world, drop] = box(now, seed, sizes)
    const [other] = box(exact, seed, sizes)
    let [told, lost] = [0, 0]
    for (let step = 0; step < 60 * BALLS + 240; step++) {
      drop(step)
      const old = touching(world)
      other.load(world.save())
      world.step()
      other.step()
      const own = new Set(touchesOf(world).map(([who]) => who))
      for (const [who, speed] of touchesOf(other)) {
        if (old.has(who)) continue
        old.add(who)
        told++
        if (own.has(who)) continue
        lost++
        assert.ok(speed < FAST || !lies(world, who), `step ${step}: the touch ${who} with ${speed} m/s is not told`)
      }
    }
    assert.ok(told > 200, `only ${told} first touches`)
    assert.ok(lost <= MOST_LOST * told, `${lost} of ${told} first touches are not told`)
  })

test('a pile of balls of many sizes comes to rest, with less than half of the joint solves', () => {
  const SIZES = [9, 13, 18, 23, 28]
  function solves(engine: typeof now, seed: number): readonly [number, number, number] {
    const [world, drop] = box(engine, seed, SIZES)
    for (let step = 0; step < 60 * BALLS + 3 * 240; step++) {
      drop(step)
      world.step()
    }
    return [
      (world as RunningWorld)['solver'].jointSolves,
      Math.max(...world.balls.map(({ vx, vy, vz }) => Math.hypot(vx, vy, vz))),
      deepest(world),
    ]
  }
  let [own, other] = [0, 0]
  // How many solves the other engine needs is chance: from 13,000 to 34,000 in nine such games. So one game alone would prove nothing.
  for (const seed of [7, 8]) {
    const [count, fastest, deep] = solves(now, seed)
    assert.ok(fastest < 0.005, `the fastest ball still has ${fastest} m/s`)
    assert.ok(deep > 0 && deep < 0.003, `two balls are ${deep} mm in each other`)
    own += count
    other += solves(exact, seed)[0]
  }
  assert.ok(own < other / 2, `${own} joint solves, and ${other} if a pile is solved like a few balls`)
})
