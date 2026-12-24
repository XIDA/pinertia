// Random gates press 1 to 3 balls against a wall, go back, and come again. A gate that goes back may push nothing, so it gives no energy.
// This finds a solid that pulls balls along without knowing where that could happen.
// One scene: GATE_SEED=7100 GATES=1 node --test test/gates.slow.test.ts
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, World, Ball, XY, XYZ } from '../src/index.ts'
import { rotate } from '../src/testing/reference.ts'
import { dice, energyOf, floor, open, R, solid, state, STEP, wall } from './support.ts'
import { Watch } from '../src/testing/watch.ts'

const GATES = Number(process.env['GATES'] ?? (process.env['LONG'] ? 4000 : 120))
const SEED = Number(process.env['GATE_SEED'] ?? 1)

/**
 * In mm. While a turning gate shoves a ball without grip out of a wedge, the ball sinks in by 0.002 mm more in each step, because the
 * solver follows the turning surface in straight pieces. It ends when the ball is out: at most 0.074 mm in 3,000 gates.
 */
const DEEP = 0.1

/** The gate starts at the left. It slides to the right, or turns around its lower end, toward a wall that may lean. */
const PIVOT: XY = [-60, -65]
const ARM = 130
const [UPRIGHT, OPEN]: XY[][] = [
  [[-120, -65], [-120, 65]],
  [PIVOT, [PIVOT[0] - ARM * 0.866, PIVOT[1] + ARM * 0.5]],
] as [XY[], XY[]] // prettier-ignore

interface Outcome {
  readonly pressed: boolean
  readonly fault?: string | undefined
}

/** `cheat`: one ball gets a hidden push of 1 m/s while the gate goes back, so the judge must find it. */
function play(seed: number, isSlow: boolean, cheat: boolean): Outcome {
  const d = dice(seed)
  const how = d.pick(['slide', 'turn', 'hinge'] as const)
  const [lean, bounce, grip] = [d.pick([0, d.between(-50, 50)]), d.pick([0, 0.2, 0.5, 0.8]), d.pick([0, 0.1, 0.3, 0.8])]
  const speed = (low: number, high: number): number => 10 ** d.between(low, high)
  const up = isSlow ? d.between(0.3, 2) : d.between(1, 5)
  const down = isSlow ? d.between(0.3, 2) : d.between(1, 9)
  const at: XYZ = [...PIVOT, 0]
  const motion: Motion =
    how === 'slide'
      ? { is: 'slide', along: [1, 0, 0] }
      : how === 'turn'
        ? { is: 'turn', at }
        : { is: 'hinge', at, stops: [-110, 0], axis: [0, 0, 1], tipSpeed: { up, down }, tipWeight: d.pick([0.1, 0.2, 1]) }
  const end = rotate([0, 70, 0], [0, 0, 0], [0, 0, 1], lean)
  const solids = [
    floor(-900, -900, 900, 900),
    solid('wall', wall([[-end[0], -end[1]], [end[0], end[1]]], d.between(0.5, 3), 0, 50), { bounce, grip }), // prettier-ignore
    solid('gate', wall(how === 'slide' ? UPRIGHT! : OPEN!, d.between(0.5, 3), 0, 50), { bounce, grip, motion }),
  ]
  // A little tilt in any direction. On a real slope, most balls would roll away before the gate comes.
  const gravity: XYZ = [d.pick([0, d.between(-0.8, 0.8)]), d.pick([0, d.between(-0.8, 0.8)]), -9.8]
  const physics = open(solids, gravity, 3)
  addBalls(physics, d, lean)
  const watch = new Watch(physics, solids, DEEP)
  // Millimeters or degrees in each step, for a speed at the far end of the gate.
  const perStep = (metersPerSecond: number): number =>
    (metersPerSecond * 1000 * STEP) / (how === 'slide' ? 1 : (ARM * Math.PI) / 180)
  const closing = how === 'slide' ? 1 : -1
  const drive = (way: number): void => {
    const goal = physics.moved('gate') + way
    if (how !== 'hinge' && Math.abs(goal) < 160 && goal * closing > 0) physics.aim('gate', goal)
  }
  let pressed = false
  let fault: string | undefined
  const takeLostBalls = (): void => {
    for (const { id, x, y } of physics.balls) if (Math.hypot(x, y) > 700) physics.remove(id)
  }
  for (let round = 0; round < 3 && !fault && physics.balls.length > 0; round++) {
    const [close, back, wait] = isSlow
      ? [speed(-1.5, 0), speed(-1.5, 0.3), d.between(1, 9)]
      : [speed(-1, 0.9), speed(-0.5, 1), d.between(1, 9)]
    if (how === 'hinge') physics.power('gate', true, d.between(0, STEP))
    for (let k = 0, still = 0; k < 300 && still < wait && !fault; k++) {
      const before = physics.moved('gate')
      drive(closing * perStep(close))
      fault = watch.step()
      if (how === 'hinge' ? k > 20 && Math.abs(physics.moved('gate') - before) < 1e-3 : physics.blocked('gate')) still++
      if (physics.hits.some(({ solid: hit }) => hit === 'gate')) pressed = true
      takeLostBalls()
    }
    if (how === 'hinge') physics.power('gate', false, d.between(0, STEP))
    // The coil of a hinge goes off inside of a step, so its way back counts only from the first step that is all back.
    let energy = how === 'hinge' ? Infinity : energyOf(physics, gravity)
    for (let k = 0; k < 14 && !fault; k++) {
      // A ball that rolled around the gate is behind it. That one may be pushed.
      if (physics.balls.some((ball) => isBehind(ball, physics.moved('gate'), how === 'slide'))) break
      const before = physics.moved('gate')
      drive(-closing * perStep(back))
      if (cheat && k === 3 && physics.balls.length > 0 && speedOf(slowest(physics)) < 10)
        physics.push(slowest(physics).id, [0, 1, 0])
      fault = watch.step()
      const now = energyOf(physics, gravity)
      // Fast balls leave the scene while the gate goes back. Then nothing can be compared any more.
      if (physics.balls.some(({ x, y }) => Math.hypot(x, y) > 800)) break
      if (!fault && now > energy + 0.03 + 0.02 * Math.abs(energy))
        fault = `the ${how} went back and gave ${(now - energy).toFixed(2)} J/kg to ${physics.balls.length} balls`
      if ((physics.moved('gate') - before) * closing < -1e-6) energy = Math.min(energy, now)
    }
  }
  physics.free()
  return { pressed, fault }
}

function addBalls(physics: World, d: ReturnType<typeof dice>, lean: number): void {
  const wanted = d.pick([1, 2, 3])
  for (let tries = 0; tries < 200 && physics.balls.length < wanted; tries++) {
    const at: XYZ = [d.between(-50, 20), d.between(-40, 40), R + 0.01]
    const isLeftOfWall = rotate(at, [0, 0, 0], [0, 0, 1], -lean)[0] < -R
    if (isLeftOfWall && !isBehind({ x: at[0], y: at[1] }, 0, false) && physics.isFree(at, R)) physics.add(state(at))
  }
}

const speedOf = ({ vx, vy, vz }: Ball): number => Math.hypot(vx, vy, vz)
const slowest = ({ balls }: World): Ball => balls.toSorted((a, b) => speedOf(a) - speedOf(b))[0]!

function isBehind({ x, y }: { x: number; y: number }, q: number, slides: boolean): boolean {
  if (slides) return x < -120 + q && Math.abs(y) < 65 + 2 * R
  const [wayX, wayY] = rotate([-0.866, 0.5, 0], [0, 0, 0], [0, 0, 1], q)
  const isNear = Math.hypot(x - PIVOT[0], y - PIVOT[1]) < ARM + 2 * R
  return isNear && wayX * (y - PIVOT[1]) - wayY * (x - PIVOT[0]) > 0
}

function many(isSlow: boolean, gates = GATES, cheat = false): { pressed: number; faults: string[] } {
  let pressed = 0
  const faults: string[] = []
  for (let i = 0; i < gates; i++) {
    const seed = SEED * 100_003 + i
    const outcome = play(seed, isSlow, cheat)
    if (outcome.pressed) pressed++
    if (outcome.fault) faults.push(`gate ${seed}: ${outcome.fault}`)
  }
  return { pressed, faults }
}

for (const [name, isSlow] of [
  ['gates of real games, up to 2 m/s', true],
  ['gates up to 10 m/s', false],
] as const)
  // prettier-ignore
  test(`${name}: nothing goes through, and going back gives no energy`, () => {
    const { pressed, faults } = many(isSlow)
    assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${GATES} gates`)
    assert.ok(pressed > GATES / 2, `only ${pressed} of ${GATES} gates pressed a ball`)
  })

test('the judge of the gates finds a ball that gets a hidden push', () => {
  const { faults } = many(true, 100, true)
  assert.ok(faults.length > 50, `it found only ${faults.length} of 100`)
})
