// Floors and roads are made of triangles. Where two of them lie in one plane, a ball must not feel the seam, and never fall through it.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, XYZ } from '../src/index.ts'
import { partsOf, WORLD_AXES } from '../src/world/shapes.ts'
import { timeToPart } from '../src/solver/contact-time.ts'
import { flight, search } from '../src/solver/flight.ts'
import { distanceTo, surface } from '../src/solver/shapes.ts'
import { timeToCount } from '../src/solver/triangle-time.ts'
import { ballOf, dice, floor, open, R, solid, state, STEP } from './support.ts'

const plate = floor(-500, -500, 500, 500)
const hexagon = solid('six', { is: 'floor', z: 0, outline: [0, 60, 120, 180, 240, 300].map((a) => [500 * Math.cos((a * Math.PI) / 180), 500 * Math.sin((a * Math.PI) / 180)] as const) }) // prettier-ignore
const road = solid('road', { is: 'road', path: [[-400, 0, 0], [0, 0, 0], [400, 0, 0]], width: 300, side: 40 }) // prettier-ignore

for (const [name, one, places] of [
  ['the diagonal of a floor', plate, [[0, 0], [100, 100], [-300, -300]]], // prettier-ignore
  [
    'the seams of a floor with six corners',
    hexagon,
    [
      [0, 0],
      [250, 0],
    ],
  ],
  ['the joint of a road', road, [[0, 0], [0, 70]]], // prettier-ignore
] as const)
  test(`a ball that lies on ${name} is not pushed away`, () => {
    for (const [x, y] of places)
      for (const angle of [0, 45, 90, 135, 200]) {
        const [dx, dy] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
        const physics = open([one], [1e-16 * dx, 1e-16 * dy, -9.81])
        physics.add(state([x, y, R]))
        for (let i = 0; i < 4 / STEP; i++) physics.step()
        const { vx, vy } = ballOf(physics)
        assert.ok(Math.hypot(vx, vy) < 5e-6, `[${x}, ${y}], ${angle}°: ${Math.hypot(vx, vy)} m/s`)
      }
  })

test('a ball that rolls over seams keeps its speed and its line', () => {
  for (const one of [plate, hexagon])
    for (let k = 0; k < 40; k++) {
      const { between } = dice(k)
      const [vx, vy] = [between(-1, 1), between(-1, 1)]
      const physics = open([one], [0, 0, -9.81])
      const turn = 180 / Math.PI / (R / 1000)
      physics.add(state([-150 * vx, -150 * vy, R], [vx, vy, 0], [-vy * turn, vx * turn, 0]))
      for (let i = 0; i < 72; i++) physics.step()
      const ball = ballOf(physics)
      assert.ok(Math.hypot(ball.vx - vx, ball.vy - vy) < 1e-6, `${k}: ${ball.vx - vx}, ${ball.vy - vy} m/s`)
      assert.ok(Math.abs(ball.z - R) < 1e-5, `${k}: ${ball.z - R} mm above the floor`)
    }
})

const bent = (rise: number) => solid('road', { is: 'road', path: [[-400, 0, 0], [0, 0, 0], [400, 0, 400 * rise]], width: 300, side: 0 }) // prettier-ignore

test('a joint that bends a little does nothing else than a joint that is level, only a little', () => {
  for (const speed of [0.3, 1, 5])
    for (const degrees of [-0.2, -0.1, -0.01, -0.0001, 0, 0.0001, 0.01, 0.1, 0.2]) {
      const rise = Math.tan((degrees * Math.PI) / 180)
      const physics = open([bent(rise)], [0, 0, -9.81])
      physics.add(state([-20, 70, R], [speed, 0, 0], [0, (speed * 180000) / Math.PI / R, 0]))
      for (let i = 0; i < 24 / speed; i++) {
        physics.step()
        const { x, z } = ballOf(physics)
        const above = z - Math.max(0, x) * rise - R
        // Over an edge that falls, the ball flies on until the next step.
        assert.ok(above > -1e-5 && above < 1e-4 + Math.abs(rise) * speed * 1000 * STEP, `${degrees}°, ${speed} m/s: ${above} mm`)
      }
      const { vx, vy, vz, z } = ballOf(physics)
      // The hop of one step has some energy of its own.
      const wanted = Math.sqrt(speed * speed - (10 / 7) * 9.81 * (z - R) * 0.001)
      const off = Math.hypot(vx, vy, vz) / wanted - 1
      assert.ok(Math.abs(off) < 1e-5 + (8 * Math.abs(rise) * STEP) / speed, `${degrees}°, ${speed} m/s: ${off}`)
      assert.ok(Math.abs(vy) < 1e-6, `${degrees}°, ${speed} m/s: pushed aside with ${vy} m/s`)
    }
})

test('the triangle that is nearest is never left out, however near a point is to an edge or a corner', () => {
  for (let k = 0; k < 60; k++) {
    const { between, pick } = dice(k)
    const path: XYZ[] = [[-900, between(-50, 50), between(-100, 100)], [0, 0, 0], [300, between(-200, 200), between(-100, 100)], [1200, 300, between(-300, 300)]] // prettier-ignore
    const parts = partsOf(
      pick([plate, hexagon, solid('road', { is: 'road', path, width: 200, side: pick([0, 40]) })]),
      WORLD_AXES,
    )
    for (let j = 0; j < 2000; j++) {
      const part = pick(parts)
      const [along, across] = pick([[0, 0], [1, 0], [0, 1], [between(0, 1), 0], [0, between(0, 1)], [0.3, 0.7]]) as [number, number] // prettier-ignore
      const height = pick([0, 1, -1]) * 0.001 * R
      const beside = () => between(-1, 1) * 10 ** between(-17, -1.5)
      const x = part.ox + along * part.xx + across * part.yx + height * part.zx + beside()
      const y = part.oy + along * part.xy + across * part.yy + height * part.zy + beside()
      const z = part.oz + along * part.xz + across * part.yz + height * part.zz + beside()
      let [nearest, nearestThatCounts] = [Infinity, Infinity]
      for (const other of parts) {
        const d = distanceTo(other, x, y, z)
        nearest = Math.min(nearest, d)
        if (surface.onPart) nearestThatCounts = Math.min(nearestThatCounts, d)
      }
      assert.ok(nearestThatCounts - nearest < 1e-12, `${k}, ${j}: ${nearestThatCounts} m instead of ${nearest}`)
    }
  }
})

test('no ball falls through a seam, on it or a hair beside it, from both sides', () => {
  const seams: readonly [Solid, (share: number) => XYZ, XYZ][] = [
    [plate, (share) => [share * 380, share * 380, 0], [1, -1, 0]],
    [hexagon, (share) => [380 - Math.abs(share) * 600, 0, 0], [0, 1, 0]],
    [road, (share) => [0, share * 130, 0], [1, 0, 0]],
  ]
  for (const [one, along, beside] of seams)
    for (let k = 0; k < 400; k++) {
      const { between, pick } = dice(k)
      const [x, y] = along(between(-1, 1))
      const off = pick([0, 1e-15, 1e-13, 1e-10, 1e-8, 1e-6, 1e-4, 1e-2]) * pick([-1, 1])
      const side = pick([-1, 1])
      const physics = open([one], [0, 0, -9.81 * side])
      const speed = pick([0.01, 1, 10, 24])
      const lean = pick([0, 0, 0.3])
      const start: XYZ = [x + off * beside[0], y + off * beside[1], side * (R + 5)]
      physics.add(state(start, [lean * beside[0], lean * beside[1], -side * speed]))
      for (let i = 0; i < 60; i++) physics.step()
      assert.ok(
        ballOf(physics).z * side > R - 0.01,
        `${one.id} ${k}: ${off} mm beside the seam, ${speed} m/s, now at ${ballOf(physics).z}`,
      )
    }
})

test('a triangle whose neighbor holds the ball counts as soon as that neighbor lets go', () => {
  const r = R / 1000
  let found = 0
  for (let seed = 0; seed < 3000; seed++) {
    const { between, pick } = dice(seed)
    const high = pick([0, 30, 100])
    const path: XYZ[] = [[-90, between(-20, 20), between(-high, high)], [0, 0, 0], [80, between(-60, 60), between(-high, high)], [190, 0, between(-high, high)]] // prettier-ignore
    const parts = partsOf(pick([hexagon, solid('road', { is: 'road', path, width: 60, side: pick([0, 30]) })]), WORLD_AXES)
    for (let k = 0; k < 60; k++) {
      const part = pick(parts)
      const over = (u: number, v: number, height: number): XYZ => [
        part.ox + u * part.xx + v * part.yx + height * part.zx,
        part.oy + u * part.xy + v * part.yy + height * part.zy,
        part.oz + u * part.xz + v * part.yz + height * part.zz,
      ]
      const height = pick([1, -1]) * pick([r, between(0, r)])
      const [x, y, z] = over(between(-1, 2), between(-1, 2), height)
      // It touches the triangle, but a neighbor holds it.
      if (distanceTo(part, x, y, z) > r || surface.onPart) continue
      const [toX, toY, toZ] = over(between(-0.5, 1.5), between(-0.5, 1.5), height * pick([1, between(0, 1)]))
      const [vx, vy, vz] = [toX - x, toY - y, toZ - z]
      Object.assign(flight, { x, y, z, vx, vy, vz, radius: r, most: 2, limit: 1e-9 })
      const time = timeToCount(part, x, y, z)
      found++
      for (let t = 0.005; t < Math.min(time - 0.001, 2); t += 0.005) {
        const isTouched = distanceTo(part, x + vx * t, y + vy * t, z + vz * t) <= r
        assert.ok(!isTouched || !surface.onPart, `${seed}, ${k}: it counts after ${t}, and not only after ${time}`)
      }
    }
  }
  assert.ok(found > 1000, `only ${found} places`)
})

/** The rail of a ramp: a road that is a little wider than a ball, with sides, down from the first point. */
const rail = (path: readonly XYZ[], width = 37): Solid =>
  solid('rail', { is: 'road', path, width, side: 25 }, { bounce: 0.3, grip: 0.2 })

test('the search for the next contact never stops one rounding before a seam', () => {
  const r = R / 1000
  for (let seed = 0; seed < 4000; seed++) {
    const { between, pick } = dice(seed)
    const path: XYZ[] = [[between(-400, 400), between(0, 900), 90]]
    for (let i = 0; i < 5; i++) {
      const [x, y, z] = path[i]!
      path.push([x + between(-3, 3), y - between(20, 90), z - between(0, 8)])
    }
    const parts = partsOf(rail(path, between(35, 90)), WORLD_AXES).filter(({ kind }) => kind === 'triangle')
    for (let k = 0; k < 20; k++) {
      const part = pick(parts)
      const over = (u: number, v: number): XYZ => [
        part.ox + u * part.xx + v * part.yx + r * part.zx,
        part.oy + u * part.xy + v * part.yy + r * part.zy,
        part.oz + u * part.xz + v * part.yz + r * part.zz,
      ]
      // It touches the plane of the triangle, mostly beside it, and rolls to a place on it with a hair of pressure.
      const [x, y, z] = over(between(-0.5, 1.5), between(-0.5, 1.5))
      const [toX, toY, toZ] = over(between(0.1, 0.8), between(0.05, 0.2))
      const share = between(0.2, 3) / Math.hypot(toX - x, toY - y, toZ - z)
      const [vx, vy, vz] = [
        (toX - x) * share - part.zx * 1e-6,
        (toY - y) * share - part.zy * 1e-6,
        (toZ - z) * share - part.zz * 1e-6,
      ]
      Object.assign(flight, { x, y, z, vx, vy, vz, radius: r, most: 2, limit: 1e-9 })
      search.gaveUp = false
      timeToPart(part)
      assert.ok(!search.gaveUp, `${seed}, ${k}`)
    }
  }
})

test('a ball never stands still on a rail that goes down', () => {
  // In roll 1360, a seam can give the ball too many contacts, so that it stands there until its spin is gone.
  for (let seed = 1330; seed < 1370; seed++) {
    const { between, pick } = dice(seed)
    const path: XYZ[] = [[0, 0, 90]]
    const bend = pick([0, 0.004, 0.1])
    let turn = 0
    for (let i = 0; i < 13; i++) {
      const [x, y, z] = path[i]!
      const long = between(20, 60)
      turn += between(-bend, bend)
      path.push([x - long * Math.sin(turn), y - long * Math.cos(turn), z - between(1, 7)])
    }
    const physics = open([rail(path)], [between(-2, 2), -1, -9.6])
    physics.add(state([between(-4, 4), -8, 90 + R + 2], [0, -between(0.2, 2), 0]))
    for (let k = 0; k < 3 / STEP && ballOf(physics).z > -100; k++) {
      physics.step()
      assert.equal(physics.strained, null, `roll ${seed}, step ${k}`)
    }
    assert.ok(ballOf(physics).z <= -100, `roll ${seed} did not arrive`)
  }
})
