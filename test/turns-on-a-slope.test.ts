// A ball that rolls slowly up a slope turns once and rolls down again. It never stops on the way, and is not taken for one that swings in one place for ever.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'
import { R, STEP } from './support.ts'

const G = 9.81

test('a ball that turns on a gentle slope rolls down as fast as the formula says', () => {
  const wrong: string[] = []
  for (const degrees of [0.3, 0.4, 0.5, 0.7, 1])
    for (let first = 0.008; first < 0.05; first += 0.001) {
      const angle = (degrees * Math.PI) / 180
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
      const world = createWorld({ gravity: [0, -G] })
      const path = [-1, 1].map((side) => [side * 400 * cos, side * 400 * sin] as const)
      world.put({ id: 'slope', shapes: [{ is: 'wall', path, thick: 10 }], grip: 1, bounce: 0 })
      const above = 5 + R + 1e-4
      const spin = ((-first * 1000) / R / Math.PI) * 180
      const ball = world.add({ at: [-above * sin, above * cos], velocity: [first * cos, first * sin], spin })
      // Two sevenths of the pull turn it.
      const pull = (5 / 7) * G * sin
      for (let step = 1; step <= 480; step++) {
        world.step()
        const { vx, vy } = world.ball(ball)!
        const beside = vx * cos + vy * sin - (first - pull * step * STEP)
        if (Math.abs(beside) < 0.002) continue
        wrong.push(`${degrees} degrees, ${first.toFixed(3)} m/s: after ${step} steps, ${beside.toFixed(4)} m/s beside it`)
        break
      }
    }
  assert.deepEqual(wrong, [])
})
