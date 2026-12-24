// A strong force presses balls into a corner of two walls and a floor. They come to rest there, and then they hit nothing.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Bounce, World, XYZ } from '../src/index.ts'
import { dice, floor, open, R, solid, state, STEP, wall } from './support.ts'

const SECOND = Math.round(1 / STEP)
const DEGREES = Math.PI / 180

/** Balls in a corner of any width under a force of any direction. holds: false if the force points out at the open end of a flat corner. */
function cornerOf(k: number, pull: number, count: number, rubber?: Bounce): { physics: World; holds: boolean } {
  const { pick, between } = dice(k * 7 + 1)
  const half = pick([25, 35, 45, 60, 80]) * DEGREES
  const plain = pick([0.2, 0.6, 0.9])
  const bounce = rubber ?? plain
  const grip = between(0, 0.6)
  const side = between(-0.5, 0.5) * half
  const down = between(0.1, 1.2)
  const [x, y] = [Math.sin(half) * 200, Math.cos(half) * 200]
  const corner = solid('corner', wall([[-x, y], [0, 0], [x, y]], 5, 0, 80), { bounce, grip }) // prettier-ignore
  const physics = open([{ ...floor(-400, -400, 400, 400), bounce, grip, brake: 0.05 }, corner], [0, 0, 0], count)
  const force: XYZ = [pull * Math.cos(down) * Math.sin(side), -pull * Math.cos(down) * Math.cos(side), -pull * Math.sin(down)]
  physics.force = () => force
  for (let i = 0; i < count; i++) physics.add(state([0, (R + 6) / Math.sin(half) + i * (2 * R + 4), R + 2 + i]))
  return { physics, holds: half + Math.abs(side) < 90 * DEGREES }
}

// A wall turns the push of a step toward the other wall. So a ball at rest arrives there faster than the push toward that wall alone gives.
for (const count of [1, 2, 3])
  for (const pull of [60, 120, 250])
    test(`${count} in 30 corners under ${pull} m/s²: at rest, they hit nothing`, () => {
      const loud: string[] = []
      for (let k = 0; k < 30; k++) {
        const { physics } = cornerOf(k, pull, count)
        for (let i = 0; i < 6 * SECOND; i++) physics.step()
        let hits = 0
        for (let i = 0; i < SECOND; i++) {
          physics.step()
          hits += physics.hits.length + physics.ballHits.length
        }
        if (hits > 0) loud.push(`corner ${k}: ${hits} hits in a second`)
      }
      assert.equal(loud.join('\n'), '')
    })

// The test above counts hits, and the solver does not report slow ones. This one sees a ball that hops in silence:
// without a limit for rest, it leaves with nearly the whole push of a step, again and again. At rest, about a quarter is left.
for (const [name, bounce] of Object.entries({ 'plain walls': 0.9, rubber: { slow: 0.9, fast: 0.18 } }))
  test(`a ball at rest in a corner of ${name} does not bounce off the push of a step`, () => {
    const pull = 120
    let fastest = 0
    for (let k = 0; k < 30; k++) {
      const { physics, holds } = cornerOf(k, pull, 1, bounce)
      if (!holds) continue
      for (let i = 0; i < 5 * SECOND; i++) physics.step()
      for (let i = 0; i < SECOND; i++) {
        physics.step()
        const { vx, vy, vz } = physics.balls[0]!
        fastest = Math.max(fastest, Math.hypot(vx, vy, vz))
      }
    }
    assert.ok(fastest < 0.5 * pull * STEP, `${fastest} m/s, and a step pushes with ${pull * STEP} m/s`)
  })
