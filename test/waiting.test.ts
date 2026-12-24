// Balls that wait: in pockets, on holes, beside a held ball. These faults do not show in shots, only when a ball stays at one place.
// Each case is the smallest one of a long search.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Shape, XYZ } from '../src/index.ts'
import { ballOf, dice, floor, open, R, SLOPE, solid, state, STEP } from './support.ts'

const TOP = 20
const LEVEL: XYZ = [0, 0, -9.81]

type Arc = Extract<Shape, { is: 'arc' }>
const arc = (inner: number, r: number, more: Partial<Arc> = {}): Shape => ({
  is: 'arc',
  at: [0, 0],
  radius: inner + r,
  start: 0,
  sweep: 360,
  thick: 2 * r,
  bottom: 0,
  top: TOP,
  ...more,
})
/** Height of a ball that lies on a hole. */
const onHole = (hole: number, radius = R): number => TOP + Math.sqrt(radius * radius - hole * hole)
const speedOf = ({ vx, vy, vz }: { vx: number; vy: number; vz: number }): number => Math.hypot(vx, vy, vz)

function wait(physics: World, seconds: number, each?: (step: number) => void): number {
  let strained = 0
  for (let i = 0; i < seconds / STEP; i++) {
    each?.(i)
    physics.step()
    if (physics.strained) strained++
  }
  return strained
}

test('a pocket as wide as the ball stops the ball', () => {
  for (const radius of [8, R, 18]) {
    // The half circle is open at the top. Its lowest place is at y = 0, where the ball fits exactly.
    for (const play of [-0.005, 0, 0.0003, 0.005, 0.02]) {
      // With friction, a ball of nearly this size can really wedge a little higher, between the two round ends.
      const pocket = solid('pocket', arc(radius + play, 5, { start: 180, sweep: 180, top: 50 }), { grip: 0 })
      const physics = open([floor(), pocket], SLOPE)
      physics.add({ ...state([0, 30, radius]), radius })
      let [low, high] = [Infinity, -Infinity]
      const strained = wait(physics, 4, (step) => {
        if (step < 1 / STEP) return
        const { y } = ballOf(physics)
        ;[low, high] = [Math.min(low, y), Math.max(high, y)]
      })
      // A ball that is a little too large may lie on both ends of the pocket. It does not lie quite still there: it trembles by up to
      // 0.4 mm, because the ends push it apart like a wedge of 1.3 degrees.
      const highest = play < 0 ? Math.sqrt((radius + 5) ** 2 - (radius + play + 5) ** 2) + 0.45 : 0
      const isIn = low > -0.05 && high < highest + 0.05
      assert.ok(isIn, `ball of ${radius} mm with ${play} mm of play: y from ${low.toFixed(3)} to ${high.toFixed(3)}`)
      assert.equal(strained, 0, `ball of ${radius} mm with ${play} mm of play: too many contacts`)
      physics.free()
    }
  }
})

test('a ball that is shot into a pocket as wide as it is never gets into the wall', () => {
  // Neither a ball at 25 m/s nor a slow one may get into the wall.
  const d = dice(3)
  for (let shot = 0; shot < (process.env['LONG'] ? 20_000 : 400); shot++) {
    const play = d.pick([0, 0.0003, 0.002, 0.01, 0.0101, d.between(0, 0.03)])
    const beside = d.pick([0, 0.01, 1, 4, d.between(0, 12)])
    const speed = d.pick([0.3, 2, 18, 25, d.between(0, 25)])
    const material = { bounce: d.pick([0, 0.5]), grip: d.pick([0, 0.2]) }
    const sweep = d.pick([180, 180, 181, 182])
    const pocket = arc(R + play, 3, { start: 270 - sweep / 2, sweep, top: 50 })
    const physics = open([solid('pocket', pocket, material)])
    physics.add(state([beside, 30, R], [0, -speed, 0]))
    wait(physics, 0.25, () => {
      const { x, y } = ballOf(physics)
      const deep = y < 0 ? Math.hypot(x, y) - play : 0
      assert.ok(deep < 0.011, `${play} mm of play, sweep ${sweep}, ${beside} mm beside, ${speed} m/s: ${deep.toFixed(3)} mm deep`)
    })
    physics.free()
  }
})

test('a ball does not sink into a pocket that goes a little over half around it', () => {
  // The ball stops in the narrow opening and then drops. It may not get into the wall.
  const cases = [
    { play: 0.002, sweep: 182, beside: 0.01, speed: 8 },
    { play: 0.0001, sweep: 181, beside: 0.001, speed: 8 },
    { play: 0, sweep: 181, beside: 0.1, speed: 0.05 },
    { play: 0, sweep: 181, beside: 3, speed: 0.5 },
  ]
  for (const { play, sweep, beside, speed } of cases) {
    const smooth = { bounce: 0, grip: 0 }
    const pocket = solid('pocket', arc(R + play, 3, { start: 270 - sweep / 2, sweep, top: 90 }), smooth)
    const physics = open([{ ...floor(), ...smooth }, pocket], SLOPE)
    physics.add(state([beside, 30, R], [0, -speed, 0]))
    wait(physics, 0.8, () => {
      const { x, y } = ballOf(physics)
      const deep = y < 0 ? Math.hypot(x, y) - play : 0
      assert.ok(deep < 0.011, `${play} mm of play, ${sweep} degrees: ${deep.toFixed(3)} mm deep`)
    })
    physics.free()
  }
})

test('a ball that swings in one place comes to rest', () => {
  // Between two rims, one below the other. It may not go round in a tiny circle for ever.
  const rims = [arc(14.244, 2, { top: 60 }), arc(11.859, 2, { top: 53.482 })]
  const physics = open([solid('rims', rims, { grip: 0.5, bounce: 0.2 }), floor()], [0, -0.7212, -9.7835])
  physics.add(state([-0.3545, 0, 74.5]))
  wait(physics, 6)
  wait(physics, 2, (step) => {
    const speed = speedOf(ballOf(physics))
    assert.ok(speed < 0.002, `${speed.toFixed(4)} m/s, ${(6 + step * STEP).toFixed(2)} s after the start`)
  })
  physics.free()
})

test('a ball that waited leaves as fast as one that did not', () => {
  const bar = solid('bar', { is: 'wall', path: [[-50, 0], [50, 0]], thick: 4, bottom: 0, top: 40 }) // prettier-ignore
  const speeds: number[] = []
  for (const seconds of [0, 5]) {
    const physics = open([floor(), bar], SLOPE)
    physics.add(state([0, R + 2, R]))
    wait(physics, seconds)
    physics.remove('bar')
    wait(physics, 0.1)
    speeds.push(ballOf(physics).vy)
    physics.free()
  }
  // One that lies on something still gets the half step of gravity that it did not see while it lay there, see finishForces().
  const [none, waited] = [speeds[0]! + (SLOPE[1] * (STEP / 2) * 5) / 7, speeds[1]!]
  assert.ok(Math.abs(none - waited) < 1e-4, `${none} and ${waited} m/s`)
})

test('a ball that lies on a hole comes to rest', () => {
  // A game may free a ball that stays slow. So it may not fall from side to side without end.
  for (const radius of [8, R, 18]) {
    for (const share of [0.6, 0.74, 0.95]) {
      const hole = radius * share
      const physics = open([solid('ring', arc(hole, 1))], SLOPE)
      physics.add({ ...state([0.7, 0.4, onHole(hole, radius) + 3]), radius })
      wait(physics, 15)
      let fastest = 0
      wait(physics, 2, () => (fastest = Math.max(fastest, speedOf(ballOf(physics)))))
      const { z } = ballOf(physics)
      const name = `ball of ${radius} mm on a hole of ${(2 * hole).toFixed(1)} mm`
      assert.ok(fastest < 0.02, `${name}: still ${fastest.toFixed(3)} m/s`)
      assert.ok(z > onHole(hole, radius) - 0.01, `${name}: at height ${z.toFixed(3)}`)
      physics.free()
    }
  }
})

test('a ball does not sink into a ring that is open on one side', () => {
  const hole = 11.4297
  const physics = open([solid('ring', arc(hole, 1, { start: 123, sweep: 293 }))], SLOPE)
  physics.add(state([0, 0, 27.2]))
  wait(physics, 10, () => {
    const { x, y, z } = ballOf(physics)
    const deep = R - Math.hypot(hole - Math.hypot(x, y), z - TOP)
    assert.ok(z > TOP && deep < 0.011, `${deep.toFixed(3)} mm deep at height ${z.toFixed(3)}`)
  })
  physics.free()
})

test('a ball beside a held ball moves as fast as it says', () => {
  const physics = open([floor()], LEVEL, 2)
  const held = physics.add(state([0, 0, R]))
  const free = physics.add(state([2 * R + 0.05, 0, R], [-0.02, 0, 0]))
  wait(physics, 0.025)
  physics.hold(held, true)
  physics.step()
  const other = () => physics.balls.find(({ id }) => id === free)!
  const { x, vx } = other()
  wait(physics, 1)
  const way = (other().x - x) / 1000
  assert.ok(Math.abs(way - vx) < 0.002, `says ${vx.toFixed(4)} m/s and goes ${way.toFixed(4)} m in a second`)
  physics.free()
})

test('time goes on for a ball in a hole that turns', () => {
  for (const hole of [12, 13]) {
    for (const turn of [60, 129, 162]) {
      for (const grip of [0.2, 0.8]) {
        const motion = { is: 'turn', at: [0, 0, 0] } as const
        const physics = open([solid('ring', arc(hole, 3), { grip, motion })], SLOPE)
        physics.add(state([0, 0, onHole(hole) + 0.05]))
        const strained = wait(physics, 3, () => physics.aim('ring', physics.moved('ring') + turn * STEP))
        assert.equal(strained, 0, `hole of ${2 * hole} mm, ${turn} degrees per second, grip ${grip}`)
        physics.free()
      }
    }
  }
})

test('a ball in a hole that rocks moves with it, and is as fast as it says', () => {
  const hole = 13.28
  const motion = { is: 'turn', at: [0, 0, 60], axis: [1, 0, 0] } as const
  const physics = open([solid('ring', arc(hole, 1, { bottom: -10, top: 0 }), { grip: 0.05, bounce: 0, motion })], SLOPE)
  physics.add(state([0, 0, onHole(hole) - TOP + 0.02]))
  let before = ballOf(physics)
  for (let i = 0; i < 5 / STEP; i++) {
    physics.aim('ring', 5 * Math.sin(i * STEP * 2))
    physics.step()
    const now = ballOf(physics)
    const way = Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z) / 1000 / STEP
    assert.ok(Math.abs(way - speedOf(now)) < 0.005, `step ${i}: says ${speedOf(now).toFixed(4)} m/s, goes ${way.toFixed(4)} m/s`)
    before = now
  }
  physics.free()
})

test('time goes on in a tube with almost no play', () => {
  for (const play of [0.0005, 0.003, 0.01, 0.03, 0.06]) {
    const physics = open([floor(), solid('tube', arc(R + play, 3, { top: 40 }))], SLOPE)
    physics.add(state([0, 0, R + 0.0001]))
    const push = (i: number): void => void (i % 60 === 0 && physics.push(ballOf(physics).id, [1e-4, 5e-5, 0]))
    assert.equal(wait(physics, 5, push), 0, `${play} mm of play`)
    physics.free()
  }
})
