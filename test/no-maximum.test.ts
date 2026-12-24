// The physics has no fastest ball: whatever speed a game gives, the ball gets it and still goes through no wall.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Solid, XYZ } from '../src/index.ts'
import { box, LEVEL, pushed, randomOutline } from './pushed-shapes.ts'
import { ballOf, dice, open, R, solid, state, STILL, wall } from './support.ts'
import { WatchPushed } from './watch-pushed.ts'

const SPEEDS = [25, 40, 80, 160]
const SIZE = 200
const THIN = 0.5
/** Four thin walls that meet at their corners, a floor, and a ceiling. */
const room = (decide?: Solid['decide']): Solid[] => {
  const corners = [[-SIZE, -SIZE], [SIZE, -SIZE], [SIZE, SIZE], [-SIZE, SIZE], [-SIZE, -SIZE]] as const // prettier-ignore
  const plate = [[-SIZE, -SIZE], [SIZE, -SIZE], [SIZE, SIZE], [-SIZE, SIZE]] as const // prettier-ignore
  const sides = corners.slice(1).map((to, i) => solid(`side ${i}`, wall([corners[i]!, to], THIN, 0, 100), { bounce: 0.9, ...(decide && { decide }) })) // prettier-ignore
  return [
    ...sides,
    solid('floor', { is: 'floor', outline: plate, z: 0 }, { bounce: 0.9 }),
    solid('ceiling', wall([[-SIZE, 0], [SIZE, 0]], 300, 100, 101), { bounce: 0.9 }), // prettier-ignore
  ]
}
const speedOf = ({ vx, vy, vz }: { vx: number; vy: number; vz: number }): number => Math.hypot(vx, vy, vz)
const isInside = ({ x, y, z }: { x: number; y: number; z: number }): boolean =>
  Math.max(Math.abs(x), Math.abs(y)) < SIZE - THIN - R + 0.01 && z > R - 0.01 && z < 100 - R + 0.01

type Way = (physics: World, velocity: XYZ) => void
const ways: Record<string, Way> = {
  add: (physics, velocity) => void physics.add(state([0, 0, 50], velocity)),
  place: (physics, velocity) => (physics.add(state([10, 0, 50])), physics.place(1, state([0, 0, 50], velocity))),
  push: (physics, velocity) => (physics.add(state([0, 0, 50])), physics.push(1, velocity)),
}

for (const speed of SPEEDS) {
  for (const [name, act] of Object.entries(ways))
    test(`\`${name}\` gives a ball ${speed} m/s, and it goes through no thin wall`, () => {
      const d = dice(speed)
      let hits = 0
      for (let shot = 0; shot < 100; shot++) {
        const physics = open(room(), STILL)
        const way = d.direction()
        act(physics, way.map((x) => x * speed) as unknown as XYZ)
        assert.ok(Math.abs(speedOf(ballOf(physics)) - speed) < 1e-9)
        for (let step = 0; step < 20; step++) {
          physics.step()
          hits += physics.hits.length
          assert.ok(isInside(ballOf(physics)), `shot ${shot}, step ${step}: the ball is out`)
        }
        physics.free()
      }
      assert.ok(hits > 100, `only ${hits} hits`)
    })

  test(`\`decide\` answers ${speed} m/s, and the ball gets it and goes through no thin wall`, () => {
    const d = dice(speed + 1)
    for (let shot = 0; shot < 100; shot++) {
      const physics = open(
        room(() => speed),
        STILL,
      )
      const angle = d.between(0, 2 * Math.PI)
      physics.add(state([0, 0, 50], [10 * Math.cos(angle), 10 * Math.sin(angle), 0]))
      let fastest = 0
      for (let step = 0; step < 24; step++) {
        physics.step()
        fastest = Math.max(fastest, speedOf(ballOf(physics)))
        assert.ok(isInside(ballOf(physics)), `shot ${shot}, step ${step}: the ball is out`)
      }
      assert.ok(fastest > speed * 0.99, `the ball got only ${fastest} m/s`)
      physics.free()
    }
  })

  test(`beside a led solid, a ball with ${speed} m/s keeps what the bounce gives, and an answer counts as it is`, () => {
    for (const answer of [undefined, speed]) {
      const bar = solid('bar', wall([[100, -100], [100, 100]], THIN, 0, 100), { bounce: 0.8, ...(answer && { decide: () => answer }), motion: { is: 'carried', at: [100, 0, 0] } }) // prettier-ignore
      const physics = open([bar], STILL)
      physics.add(state([0, 0, 50], [answer ? 10 : speed, 0, 0]))
      for (let step = 0; step < 5; step++) physics.step()
      const got = ballOf(physics)
      const share = -got.vx / speed
      assert.ok(answer ? Math.abs(share - 1) < 1e-6 : share > 0.5 && share < 0.81, `it comes back with ${-got.vx} m/s`)
    }
  })
}

for (const speed of SPEEDS)
  test(`balls and pushed solids with ${speed} m/s go through nothing and not through each other`, () => {
    let touches = 0
    let hits = 0
    for (let seed = 0; seed < 25; seed++) {
      const d = dice(speed * 100 + seed)
      const within = box(-SIZE + 1, -SIZE + 1, SIZE - 1, SIZE - 1)
      const solids = [
        ...room(),
        ...[-90, 0, 90].map((x, i) => {
          const { corners, r } = randomOutline(d)
          const more = { bounce: d.next(), grip: d.between(0, 0.5) }
          return pushed(`p${i}`, [x, d.between(-60, 60)], corners.map(([a, b]) => [a * 0.6, b * 0.6] as const), { r, weight: d.between(0.2, 10), within, more }) // prettier-ignore
        }),
      ]
      const physics = open(solids, LEVEL, 2)
      for (const y of [-150, 150]) physics.add(state([d.between(-150, 150), y, R], [0, -Math.sign(y) * speed, 0]))
      physics.push('p1', [speed, 0, 0])
      const watch = new WatchPushed(physics, solids)
      for (let step = 0; step < 48; step++) {
        assert.equal(watch.step(), undefined, `seed ${seed}, step ${step}`)
        touches += physics.touches.length
        hits += physics.hits.filter(({ solid: id }) => id.startsWith('p')).length
      }
      physics.free()
    }
    assert.ok(touches > 25 && hits > 25, `only ${touches} touches of pushed solids and ${hits} hits of balls`)
  })

test('beside a led solid, a pushed solid takes no more from a fast ball than elsewhere, and `decide` counts as it is', () => {
  const led = solid('far', wall([[400, 400], [420, 400]], THIN), { motion: { is: 'carried', at: [410, 400, 0] } }) // prettier-ignore
  for (const answer of [undefined, 60]) {
    const speeds = [[], [led]].map((others) => {
      const it = pushed('it', [100, 0], box(-20, -20, 20, 20), {
        weight: 3,
        more: { bounce: 0.8, ...(answer && { decide: () => answer }) },
      })
      const physics = open([it, ...others], LEVEL)
      physics.add(state([0, 0, R], [60, 0, 0]))
      for (let step = 0; step < 2; step++) physics.step()
      return [ballOf(physics).vx, physics.where('it').velocity[0]]
    })
    const [alone, beside] = speeds
    assert.deepEqual(beside, alone)
    assert.ok(Math.abs(alone![1]! - alone![0]! - (answer ?? 48)) < 1e-9, `they part with ${alone![1]! - alone![0]!} m/s`)
  }
})

test('a ball that is already fast can be pushed a little', () => {
  const physics = open([], STILL)
  physics.add(state([0, 0, 50], [24, 0, 0]))
  physics.force = () => [1000, 0, 0]
  for (let step = 0; step < 24; step++) physics.step()
  const { vx } = ballOf(physics)
  assert.ok(vx > 100)
  physics.push(1, [0, 1, 0])
  assert.deepEqual([ballOf(physics).vx, ballOf(physics).vy], [vx, 1])
})
