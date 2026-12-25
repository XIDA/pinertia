// How high an upright moving solid is changes nothing for a ball that rolls against its side: a turn has no lever along its axis.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, flipper, floor, open, R, SLOPE, solid, state, wall } from './support.ts'

const ROOM = [[-200, -60], [200, -60], [200, 400], [-200, 400], [-200, -60]] as const // prettier-ignore
const BALLS = 3

function play(seed: number, height: number): readonly number[] {
  const d = dice(seed)
  const bar = { bottom: 0, top: height }
  const [crate] = pushed('crate', [80, 200], box(-20, -15, 20, 15)).shapes
  const world: World = open(
    [
      floor(),
      solid('room', wall(ROOM, 5, 0, 60), { bounce: 0.7 }),
      { ...flipper('bat', -80, 0, 1), shapes: [{ ...flipper('bat', -80, 0, 1).shapes[0]!, ...bar } as never] },
      solid('gate', wall([[-60, 300], [60, 300]], 6, 0, height), { motion: { is: 'slide', along: [0, 1, 0] } }), // prettier-ignore
      { ...pushed('crate', [80, 200], box(-20, -15, 20, 15)), shapes: [{ ...crate!, ...bar } as never] },
    ],
    SLOPE,
    BALLS,
  )
  for (let i = 0; i < BALLS; i++)
    world.add(state([-100 + i * 60, d.between(60, 160), R], [d.between(-2, 2), d.between(-2, 2), 0]))
  const all: number[] = []
  for (let step = 0; step < 720; step++) {
    world.power('bat', step % 80 < 25)
    world.aim('gate', world.moved('gate') + 2 * Math.sin(step / 20))
    world.step()
    for (const { x, y, z, vx, vy, vz, sx, sy, sz } of world.balls) all.push(x, y, z, vx, vy, vz, sx, sy, sz)
    all.push(world.moved('bat'), ...world.where('crate').at)
    // It must stay a game on the floor: over the low solids, the height counts, of course.
    if (world.balls.some(({ z }) => z > 20)) break
  }
  return all
}

test('a moving solid of 40 mm and one of 400 mm give the same bits', () => {
  for (let seed = 0; seed < 24; seed++) {
    const [low, high] = [play(seed, 40), play(seed, 400)]
    const first = low.findIndex((value, i) => value !== high[i])
    assert.equal(first, -1, `game ${seed}: number ${first} is ${low[first]} and ${high[first]}`)
  }
})

test('a fast hit is found as well when the axis was given far above or below the flipper', () => {
  function shot(seed: number, height: number): readonly number[] {
    const d = dice(seed)
    const bat = flipper('bat', 0, 0, 1, { tipSpeed: { up: d.between(5, 12), down: 3 } })
    const world = open([floor(), { ...bat, motion: { ...bat.motion, at: [0, 0, height] } as never }], SLOPE)
    const [along, up] = [d.between(15, 70), d.between(60, 120)]
    const speed = d.between(1, 10)
    world.add(state([along, up, R], [0, -speed, 0]))
    world.power('bat', true, d.between(0, 0.004))
    let hits = 0
    for (let step = 0; step < 30; step++) {
      world.step()
      hits += world.hits.filter(({ solid: id }) => id === 'bat').length
    }
    const [{ x, y, vx, vy }] = world.balls as [World['balls'][number]]
    return [hits, x, y, vx, vy]
  }
  let met = 0
  for (let seed = 0; seed < 300; seed++) {
    const right = shot(seed, 0)
    if (right[0]! > 0) met++
    for (const height of [-500, 500])
      shot(seed, height).forEach((value, i) =>
        assert.ok(
          Math.abs(value - right[i]!) < 1e-6,
          `shot ${seed}, axis at ${height} mm, number ${i}: ${value} and ${right[i]}`,
        ),
      )
  }
  assert.ok(met > 250, `only ${met} shots hit the flipper`)
})
