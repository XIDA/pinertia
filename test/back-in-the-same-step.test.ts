// Tests that a crate which let a ball pass, and was left by it, asks again before it goes into the ball, also in the same step.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { XY } from '../src/index.ts'
import { insideStep } from '../src/testing/inside-step.ts'
import { box, LEVEL, pushed } from './pushed-shapes.ts'
import { dice, floor, open, R, solid, state, wall } from './support.ts'

/** Corner radius of the crates. */
const ROUNDING = 2
/** A ball has left at 0.1 mm. */
const LEFT = 0.11

test('a crate that a ball has left asks again before it goes into the ball', () => {
  const faults: string[] = []
  for (const [seed, speed] of [
    [39, 10],
    [17, 25],
    [26, 40],
    [37, 80],
  ] as const) {
    const d = dice(seed)
    const passed = new Set<string>()
    const room = box(-150, -100, 150, 100)
    const physics = open(
      [floor(-1000, -1000, 1000, 1000), solid('room', wall([...room, room[0]!], 5, 0, 60), { bounce: 1, grip: 0 })],
      LEVEL,
      8,
    )
    const crates: { id: string; half: XY }[] = []
    for (let i = 0; i < 3; i++) {
      const half = [d.between(4, 25), d.between(4, 25)] as const
      const id = `c${i}`
      const decide = (_hit: unknown, ball: { id: number }) => {
        if (d.next() >= 0.5) return 'bounce' as const
        passed.add(`${id} ${ball.id}`)
        return 'pass' as const
      }
      const at = [d.between(-110, 110), d.between(-60, 60)] as const
      const weight = d.pick([0.2, 0.5, 1])
      try {
        physics.put(
          pushed(id, at, box(-half[0], -half[1], half[0], half[1]), {
            r: ROUNDING,
            mass: weight,
            more: { bounce: d.pick([0.5, 1]), grip: 0, decide },
          }),
        )
        crates.push({ id, half })
      } catch {
        // Another crate stands there already.
      }
    }
    for (let i = 0; i < 5; i++) {
      const angle = d.between(0, 6.28)
      try {
        const at = [d.between(-130, 130), d.between(-80, 80), R] as const
        const mass = d.pick([1, 1, 3])
        physics.add({ ...state(at, [speed * Math.cos(angle), speed * Math.sin(angle), 0]), mass })
      } catch {
        // Something stands there already.
      }
    }
    for (let step = 0; step < 240; step++) {
      passed.clear()
      const moments = insideStep(physics)
      for (const { id, half } of crates)
        for (const ball of physics.balls) {
          if (passed.has(`${id} ${ball.id}`)) continue
          let isFree = false
          for (const { balls, middles } of moments) {
            const [x, y, z] = balls.get(ball.id)!
            const [middleX, middleY] = middles!.get(id)!
            const [dx, dy] = [Math.abs(x - middleX) - half[0], Math.abs(y - middleY) - half[1]]
            const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0))
            const gap = (outside > 0 ? outside : Math.max(dx, dy)) - ROUNDING - R
            if (gap > LEFT) isFree = true
            // A ball can fly over a crate, which is 40 mm high.
            if (isFree && gap < -0.05 && z < 39) {
              faults.push(`seed ${seed}, step ${step}: ${id} is ${(-gap).toFixed(2)} mm in ball ${ball.id}`)
              break
            }
          }
        }
    }
  }
  assert.deepEqual(faults, [])
})

test('a crate that went through a held ball asks again when it comes back', () => {
  let asked = 0
  const decide = () => (asked++ === 0 ? 'pass' : 'bounce')
  const crate = pushed('crate', [-60, 0], box(-20, -20, 20, 20), { more: { bounce: 1, grip: 0, decide } })
  const physics = open([floor(-1000, -1000, 1000, 1000), crate], LEVEL, 1)
  physics.hold(physics.add(state([0, 0, R])), true)
  physics.push('crate', [1, 0, 0])
  for (let step = 0; step < 50; step++) physics.step()
  const { at } = physics.where('crate')
  physics.push('crate', [-2, 0, 0])
  for (let step = 0; step < 100; step++) physics.step()
  assert.deepEqual([asked, at[0] > 60, physics.where('crate').at[0] > 30], [2, true, true])
})
