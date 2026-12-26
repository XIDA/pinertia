// A second copy of the engine that solves a pile as exactly as a few balls, and the box into which balls fall in both, for the tests that compare them.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import * as now from '../src/index.ts'
import type { World, WorldOptions } from '../src/index.ts'
import { dice, R, solid, wall } from './support.ts'

const MARK = '?piles=none'
registerHooks({
  resolve(name, context, next) {
    const found = next(name, context)
    return context.parentURL?.endsWith(MARK) && found.url.includes('/src/') ? { ...found, url: found.url + MARK } : found
  },
  load(url, context, next) {
    const loaded = next(url, context)
    if (!url.endsWith(`/solver/groups.ts${MARK}`)) return loaded
    const [source, own] = [String(loaded.source), 'MOST_BALLS_IN_PLAY = 6\n']
    assert.ok(source.includes(own), 'the limit has another form now. Fix: change this file')
    return { ...loaded, source: source.replace(own, 'MOST_BALLS_IN_PLAY = 9999\n') }
  },
})
export const exact = (await import(`../src/index.ts${MARK}`)) as typeof now

export const BALLS = 40
export const [WIDE, HIGH] = [300, 600]
/** Balls fall into a box, one after the other. Returns the world, and what drops the next ball. */
export function box(
  { createWorld }: typeof now,
  seed: number,
  sizes: readonly number[],
  options: WorldOptions = {},
): [World, (step: number) => void] {
  const world = createWorld(options)
  world.gravity = [0, -9.81, 0]
  world.ballBounce = 0.3
  world.put(solid('box', wall([[0, HIGH + 200], [0, 0], [WIDE, 0], [WIDE, HIGH + 200]], 2, -40, 40), { bounce: 0.3 })) // prettier-ignore
  const d = dice(seed)
  return [
    world,
    (step) => {
      if (step % 60 !== 0 || step >= 60 * BALLS) return
      const radius = d.pick([...sizes])
      const at = [d.between(30, WIDE - 30), HIGH, 0] as const
      if (world.isFree(at, radius)) world.add({ at, radius, mass: 0.08 * (radius / R) ** 2 })
    },
  ]
}
