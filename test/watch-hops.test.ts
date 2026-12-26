// The judge (watch.ts) and a ball that rides on a solid that moves. It hops there, and the solver may push it in the middle of a hop, when it solves all
// balls on that solid together. So such a turn is true. The same turn of a ball that did not hop there is not.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Solid } from '../src/index.ts'
import { Watch } from '../src/testing.ts'
import { played } from './played.ts'
import { seeded } from './random.ts'
import { R, solid } from './support.ts'

/** Balls in a drum that turns, with a post that jams them. Returns the first fault. */
function drum(seed: number): string | undefined {
  const random = seeded(seed)
  const from = (low: number, high: number): number => low + (high - low) * random.next()
  const world = createWorld({ is2D: true })
  const [turn, grip, radius, post] = [from(-6, 6), from(0, 1), from(60, 140), from(10, 40)]
  const stuff = { bounce: 0.2, grip }
  world.put({ id: 'post', shapes: [{ is: 'wall', path: [[0, post - radius]], thick: 5 }], ...stuff })
  world.put({
    id: 'drum',
    shapes: [{ is: 'arc', at: [0, 0], radius, start: 0, sweep: 360, thick: 6 }],
    motion: { is: 'turn', at: [0, 0] },
    ...stuff,
  })
  const count = 3 + Math.floor(from(0, 3))
  const size = from(8, 14)
  for (let i = 0; i < count; i++) {
    const angle = (i * 2 * Math.PI) / count + from(-0.3, 0.3)
    const speed = from(1, 4)
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const far = radius - 3 - size - 0.01
    if (world.isFree([far * cos, far * sin], size))
      world.add({ at: [far * cos, far * sin], velocity: [-speed * sin, speed * cos], radius: size })
  }
  const watch = new Watch(world)
  for (let step = 0; step < 120; step++) {
    world.aim('drum', world.moved('drum') + turn)
    const fault = watch.step()
    if (fault) return `step ${step}: ${fault}`
  }
  return undefined
}

test('balls that ride on a solid that turns are pushed in the middle of a hop, and that is no fault', () => {
  const faults: string[] = []
  for (let seed = 1; seed <= 80; seed++) {
    const fault = drum(seed)
    if (fault) faults.push(`drum ${seed}, ${fault}`)
  }
  assert.deepEqual(faults, [])
})

test('a ball that did not touch the solid, is too far from it, or turns more than there, has turned where nothing is', () => {
  const still = solid('drum', { is: 'arc', at: [0, 0], radius: 100, start: 0, sweep: 360, thick: 6, bottom: 0, top: 50 })
  const turning: Solid = { ...still, motion: { is: 'turn', at: [0, 0, 0] } }
  /** The ball goes around in it, by 0.1 radians in one step, with these gaps. */
  const judge = (
    it: Solid,
    first: number,
    ...gaps: readonly [touch: number, there: number, after: number]
  ): string | undefined => {
    const at = (
      share: number,
      gap: number,
    ): { readonly share: number; readonly balls: { 1: readonly [number, number, number] } } => {
      const far = 97 - R - gap
      return { share, balls: { 1: [far * Math.cos(0.1 * share), far * Math.sin(0.1 * share), R] } }
    }
    const [touch, there, after] = gaps
    return played([it], at(0, first), { via: [at(0.1, touch), at(0.6, there)], ...at(1, after) }).watch.step()
  }
  assert.equal(judge(turning, 0.08, 0, 0.08, 0.12), undefined)
  const nothing = /ball 1 turned at .*, where nothing is/
  assert.match(judge(turning, 0.08, 0.06, 0.08, 0.12) ?? '', nothing, 'without a touch')
  assert.match(judge(turning, 0.08, 0, 0.12, 0.16) ?? '', nothing, 'too far')
  assert.match(judge(turning, 0.08, 0, 0.08, 1) ?? '', nothing, 'more than at the touch')
  assert.match(judge(still, 0.08, 0, 0.08, 0.12) ?? '', nothing, 'on a solid that stands still')
})
