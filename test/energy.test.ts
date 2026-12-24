// One ball flies into walls and flippers from random places. A hit may take energy away, and only the coil of a flipper may add some.
// LONG=1 plays 5,000 shots of each kind.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Bounce, Solid, Speed, XY } from '../src/index.ts'
import { shareAt, lossOf } from '../src/base/rubber.ts'
import { ballOf, dice, energyOf, flipper, open, R, solid, state, STEP, STILL, wall } from './support.ts'

const SHOTS = process.env['LONG'] ? 5000 : 400
const rad = (degrees: number): number => (degrees * Math.PI) / 180

/** The steepest rubber that is allowed. */
const RUBBER = { slow: 0.9, fast: 0.18 } as const satisfies Bounce

type Dice = ReturnType<typeof dice>
/** What stands around [0, 0]. */
const KINDS: Record<string, (d: Dice) => Solid[]> = {
  'a wall': (d) => [solid('it', wall([[0, -180], [0, 180]], d.between(0.5, 9)))], // prettier-ignore
  'the joint of two walls': (d) => {
    const r = d.between(0.5, 9)
    return [solid('one', wall([[0, -100], [0, 0]], r)), solid('two', wall([[0, 0], [0, 100]], r))] // prettier-ignore
  },
  'a corner': (d) => {
    const bend = rad(d.between(45, 135))
    const end: XY = [100 * Math.sin(bend), 100 * Math.cos(bend)]
    const r = d.between(0.5, 9)
    if (d.pick([true, false])) return [solid('it', wall([[0, -100], [0, 0], end], r))] // prettier-ignore
    return [solid('one', wall([[0, -100], [0, 0]], r)), solid('two', wall([[0, 0], end], r))] // prettier-ignore
  },
  'a raised flipper': (d) => [flipper('bat', -36, -10, 1, { tipWeight: d.pick([0.2, 0.4, 16]) })],
}

/** Shots at it. `more` changes the solids, so that the test can prove that it finds a fault. */
function shoot(kind: string, shots: number, more: Partial<Solid> = {}): { faults: string[]; met: number } {
  const faults: string[] = []
  let met = 0
  for (let i = 0; i < shots; i++) {
    const d = dice(41_000 + i)
    const material = { bounce: d.pick([0, 0.5, 0.95]), grip: d.pick([0, 0.2, 0.8]) }
    const physics = open(KINDS[kind]!(d).map((one) => ({ ...one, ...material, ...more })))
    if (kind === 'a raised flipper') {
      physics.power('bat', true)
      for (let k = 0; k < 60; k++) physics.step()
    }
    const [from, speed] = [rad(d.between(0, 360)), d.between(1, 15)]
    const at: XY = [70 * Math.cos(from), 70 * Math.sin(from)]
    if (!physics.isFree([...at, R], R)) continue
    const goal: XY = [d.between(-25, 25), d.between(-25, 25)]
    const far = Math.hypot(goal[0] - at[0], goal[1] - at[1])
    const way = goal.map((to, axis) => ((to - at[axis]!) / far) * speed)
    const spin = d.between(-4000, 4000)
    physics.add(state([...at, R], [way[0]!, way[1]!, 0], [0, 0, spin]))
    const start = energyOf(physics, STILL)
    let most = 0
    let hasMet = false
    for (let k = 0; k < 0.15 / STEP; k++) {
      physics.step()
      hasMet ||= physics.hits.length > 0
      most = Math.max(most, energyOf(physics, STILL))
    }
    if (hasMet) met++
    if (most > start * (1 + 1e-9)) faults.push(`shot ${i}: ${start.toFixed(4)} J/kg became ${most.toFixed(4)}`)
    physics.free()
  }
  return { faults, met }
}

for (const kind of Object.keys(KINDS))
  for (const [name, more] of [
    ['', {}],
    [' of steep rubber', { bounce: RUBBER }],
  ] as const)
    // prettier-ignore
    test(`a ball gets no energy from ${kind}${name}`, () => {
      const { faults, met } = shoot(kind, SHOTS, more)
      assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${SHOTS} shots`)
      assert.ok(met > SHOTS * 0.5, `only ${met} of ${SHOTS} balls met something`)
    })

test('a ball that touches two rubbers at once gets no energy', () => {
  const faults: string[] = []
  let both = 0
  for (let i = 0; i < SHOTS; i++) {
    const d = dice(43_000 + i)
    const half = rad(d.between(10, 80))
    const side = (sign: number): XY => [sign * 300 * Math.sin(half), 300 * Math.cos(half)]
    const grip = d.pick([0, 0.2, 0.8])
    const right: Bounce = d.pick([RUBBER, { slow: 0.6, fast: 0.5 }, 0.95])
    const solids = [
      solid('left', wall([[0, 0], side(-1)], 2, -50, 50), { bounce: RUBBER, grip }), // prettier-ignore
      solid('right', wall([[0, 0], side(1)], 2, -50, 50), { bounce: right, grip }), // prettier-ignore
    ]
    const physics = open(solids)
    // Exactly into the middle, so that it meets both in the same moment, and sometimes a hair beside it.
    const beside = d.pick([0, 0, 1e-9, 0.01])
    const [speed, spin] = [d.between(0.3, 25), d.between(-2000, 2000)]
    physics.add(state([beside, (R + 2) / Math.sin(half) + 40, 0], [0, -speed, 0], [0, 0, spin]))
    const start = energyOf(physics, STILL)
    let most = 0
    const met = new Set<string>()
    for (let k = 0; k < 0.4 / STEP; k++) {
      physics.step()
      for (const hit of physics.hits) met.add(hit.solid)
      most = Math.max(most, energyOf(physics, STILL))
    }
    if (met.size === 2) both++
    if (most > start * (1 + 1e-9)) faults.push(`shot ${i}: ${start.toFixed(4)} J/kg became ${most.toFixed(4)}`)
    physics.free()
  }
  assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${SHOTS} shots`)
  assert.ok(both > SHOTS * 0.8, `only ${both} of ${SHOTS} balls met both`)
})

test('the judge sees a wall that throws a ball back only 1% faster', () => {
  const { faults } = shoot('a wall', 100, { decide: ({ speed }) => speed * 1.01 })
  assert.ok(faults.length > 20, `only ${faults.length} of 100`)
})

/**
 * The fastest that one hit can make a ball: along the surface it keeps its speed, and away from it goes bounce x own + (1 + bounce) x up.
 * `straight` is the cosine of the angle at which it hits. The worst one counts.
 */
function mostAfter(own: Speed, up: Speed, bounce: number): Speed {
  const push = (1 + bounce) * up
  const straight = Math.min(1, (bounce * push) / (own * (1 - bounce * bounce)))
  return Math.hypot(own * Math.sqrt(1 - straight * straight), bounce * own * straight + push)
}

for (const isRubber of [false, true])
  test(`a flipper${isRubber ? ' of steep rubber' : ''} gives a ball no more than its own speed and the bounce`, () =>
    throwBalls(isRubber))

function throwBalls(isRubber: boolean): void {
  const faults: string[] = []
  let thrown = 0
  for (let i = 0; i < SHOTS; i++) {
    const d = dice(42_000 + i)
    const [up, plain] = [d.between(3, 12), d.pick([0, 0.5, 0.8])]
    const bounce = isRubber ? RUBBER.slow : plain
    const bat = flipper('bat', 0, 0, 1, { tipSpeed: { up, down: up / 3 }, tipWeight: d.pick([0.2, 0.4, 16]) })
    const physics = open([{ ...bat, bounce: isRubber ? RUBBER : plain, grip: d.pick([0, 0.2, 0.8]) }])
    const come = d.between(1, 10)
    physics.add(state([d.between(5, 80), 40, R], [d.between(-1, 1), -come, 0]))
    // The ball comes to the flipper while it swings.
    physics.power('bat', true, Math.max(0, 0.02 / come - d.between(0, 0.05) / up))
    const own = Math.hypot(ballOf(physics).vx, come)
    let fastest = 0
    let back = 0
    for (let k = 0; k < 0.15 / STEP; k++) {
      physics.step()
      const { vx, vy, vz } = ballOf(physics)
      fastest = Math.max(fastest, Math.hypot(vx, vy, vz))
      back = Math.max(back, vy)
    }
    // Faster than a flipper that stands still could send it back.
    const standing = isRubber ? shareAt(RUBBER.slow, lossOf(RUBBER), own) : plain
    if (back > standing * own + 0.05) thrown++
    const limit = mostAfter(own, up, bounce)
    if (fastest > limit) faults.push(`shot ${i}: ${fastest.toFixed(2)} m/s, at most ${limit.toFixed(2)}`)
    physics.free()
  }
  assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${SHOTS} shots`)
  assert.ok(thrown > SHOTS * 0.3, `only ${thrown} of ${SHOTS} balls were thrown`)
}
