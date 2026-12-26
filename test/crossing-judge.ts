// The judge of crossings: between any two moments, did any two balls go into or through each other? It looks at each pair on its whole way, and at no list.
import type { World } from '../src/index.ts'
import { solverOf } from './crowd-scenes.ts'

/** Plays one step. Gives how deep the ways of two balls went into each other, as a share of the way until their middles meet: 1 is right through. */
export function deepestCrossing(world: World, step: () => void = () => world.step()): number {
  const solver = solverOf(world)
  const { balls } = solver
  // For each ball: where it was, and its way from there.
  const [places, ways]: [number[], number[]] = [[], []]
  let deepest = 0
  solver.onMoved = () => {
    const ids: number[] = []
    for (let id = 0; id < balls.length; id++) {
      const { active, outline, x, y, z } = balls[id]!
      if (!active || outline) continue
      ids.push(id)
      ;[x, y, z].forEach((to, k) => {
        ways[3 * id + k] = to - (places[3 * id + k] ?? to)
        places[3 * id + k] ??= to
      })
    }
    for (const a of ids)
      for (const b of ids) {
        if (b >= a) break
        const touch = balls[a]!.radius + balls[b]!.radius
        const x = places[3 * a]! - places[3 * b]!
        const vx = ways[3 * a]! - ways[3 * b]!
        if (Math.abs(x) > touch + Math.abs(vx)) continue
        const y = places[3 * a + 1]! - places[3 * b + 1]!
        const vy = ways[3 * a + 1]! - ways[3 * b + 1]!
        const z = places[3 * a + 2]! - places[3 * b + 2]!
        const vz = ways[3 * a + 2]! - ways[3 * b + 2]!
        const way = vx * vx + vy * vy + vz * vz
        // When they are nearest, between 0 and 1.
        const at = way > 0 ? Math.max(0, Math.min(1, -(x * vx + y * vy + z * vz) / way)) : 0
        deepest = Math.max(deepest, 1 - Math.sqrt((x + at * vx) ** 2 + (y + at * vy) ** 2 + (z + at * vz) ** 2) / touch)
      }
    for (const id of ids) for (let k = 3 * id; k < 3 * id + 3; k++) places[k]! += ways[k]!
  }
  balls.forEach(({ x, y, z }, id) => ([places[3 * id], places[3 * id + 1], places[3 * id + 2]] = [x, y, z]))
  step()
  solver.onMoved = null
  return deepest
}
