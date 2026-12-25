// Plays random games with this version and an older one, and says at the first bit that is not the same.
// node bench/same.ts <commit> [number of games] [first seed]
import type { SavedWorld, World } from '../src/index.ts'
import { createWorld } from '../src/index.ts'
import { randomGame } from '../test/random-game.ts'
import { withItsNames } from './old-names.ts'
import { ROOT, unpack } from './report.ts'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Create } from './scenes.ts'

const [commit = 'HEAD', games = '100', seeds = '1'] = process.argv.slice(2)
const old = (await import(pathToFileURL(join(ROOT, unpack(commit)!, 'src/index.ts')).href)) as { createWorld: Create }
withItsNames(old.createWorld)

/** What a save says about the solids and their parts, and about the sign of a 0, may have another form in each version. All the rest must be the same. */
function partsOf(save: SavedWorld): { solids: object; parts: unknown; rest: string } {
  const { solids, layout, engine, ...others } = save.data as Record<string, unknown>
  const { parts, ...game } = engine as Record<string, unknown>
  return { solids: { solids, layout }, parts, rest: JSON.stringify({ ...others, engine: game }).replaceAll('"-0"', '0') }
}

/** Looks often, because a save also holds what a game shows only much later, such as the order of what is near. */
function compareSaves(worlds: readonly World[], step: number): void {
  if (step % 10 !== 0 && step !== 151) return
  const saves = worlds.map((world) => partsOf(world.save()))
  if (saves[0]!.rest !== saves[1]!.rest) throw new Error(`Step ${step}: the save is not the same.`)
  if (step !== 151) return
  // Each one goes on from the save of the other one.
  worlds.forEach((world, i) => {
    const { engine, ...others } = JSON.parse(saves[1 - i]!.rest) as { engine: object }
    const { solids, parts } = saves[i]!
    const data = { ...solids, ...others, engine: { ...engine, ...(parts !== undefined && { parts }) } }
    world.load({ ...world.save(), data })
  })
}

/** Does the older version know a hinge without stops, with a brake? */
function knowsSpinners(): boolean {
  const motion = { is: 'hinge', at: [0, 0, 0], tipBrake: 0.1 } as const
  try {
    old.createWorld().put({ id: 'it', shapes: [{ is: 'wall', path: [[0, 0], [9, 0]], thick: 2, top: 9 }], motion, bounce: 0, grip: 0 }) // prettier-ignore
    return true
  } catch {
    return false
  }
}
const hasSpinners = knowsSpinners()

/** Does the older version tell the direction of a hit between two balls? */
function knowsAwayOfBalls(): boolean {
  const world = old.createWorld()
  world.add({ at: [0, 0, 0] })
  world.add({ at: [30, 0, 0], velocity: [-5, 0, 0] })
  world.step()
  return 'away' in world.ballHits[0]!
}
const hasAway = knowsAwayOfBalls()

/** What both versions tell of a hit between two balls. */
function withoutAway(world: World): World {
  let hits = world.ballHits
  return Object.defineProperty(world, 'ballHits', {
    get: () => hits,
    set: (now: World['ballHits']) =>
      (hits = now.map(({ ball, other, speed, after, place }) => ({ ball, other, speed, after, place }) as World['ballHits'][number])),
  })
}

let whole = 0
for (let i = 0; i < Number(games); i++) {
  const worlds = [createWorld(), old.createWorld()].map((world) => (hasAway ? world : withoutAway(world)))
  // An older version may not know roads that bend up, or spinners. Then the games have none.
  if (randomGame(Number(seeds) + i, worlds, (step) => compareSaves(worlds, step), 'lineOf' in old, hasSpinners)) whole++
}
console.log(`${games} games from seed ${seeds} on are the same, and ${whole} of them went to the end.`)
