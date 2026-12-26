// Plays random games with this version and an older one, and says at the first bit that is not the same.
// node bench/same.ts <commit> [number of games] [first seed]
// The older one must know every name that a random game uses, so it is not older than the last break of the API.
import type { SavedWorld, World } from '../src/index.ts'
import { createWorld } from '../src/index.ts'
import { randomGame } from '../test/random-game.ts'
import { ROOT, unpack } from './report.ts'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Create } from './scenes.ts'

const [commit = 'HEAD', games = '100', seeds = '1'] = process.argv.slice(2)
const old = (await import(pathToFileURL(join(ROOT, unpack(commit)!, 'src/index.ts')).href)) as { createWorld: Create }

interface Engine {
  world: number[]
  movers: unknown[][]
}
const engineOf = (create: Create): Engine => {
  const world = create()
  world.put({ id: 'moves', bounce: 0, grip: 0, shapes: [{ is: 'wall', path: [[0, 0]], thick: 2, bottom: 0, top: 9 }], motion: { is: 'turn', at: [0, 0, 0] } }) // prettier-ignore
  return (world.save().data as { engine: Engine }).engine
}
const [ours, theirs] = [engineOf(createWorld), engineOf(old.createWorld)]
/** The newer version may have more numbers at the end of these rows, such as `drag`, or the box of a mover. */
const BOTH_KNOW = Math.min(ours.world.length, theirs.world.length)
const BOTH_KNOW_OF_MOVER = Math.min(ours.movers[0]!.length, theirs.movers[0]!.length)

/** A save without what only one version has, which is `own`. */
function commonOf(save: SavedWorld): { own: Engine; rest: string } {
  const { engine, ...others } = save.data as { engine: Engine }
  const { world, movers, ...game } = engine
  const common = {
    ...game,
    world: world.slice(0, BOTH_KNOW),
    movers: movers.map((row) => row.slice(0, BOTH_KNOW_OF_MOVER)),
  }
  return {
    own: { world: world.slice(BOTH_KNOW), movers: movers.map((row) => row.slice(BOTH_KNOW_OF_MOVER)) },
    rest: JSON.stringify({ ...others, engine: common }),
  }
}

/** Looks often, because a save also holds what a game shows only much later, such as the order of what is near. */
function compareSaves(worlds: readonly World[], step: number): void {
  if (step % 10 !== 0 && step !== 151) return
  const saves = worlds.map((world) => commonOf(world.save()))
  if (saves[0]!.rest !== saves[1]!.rest) throw new Error(`Step ${step}: the save is not the same.`)
  if (step !== 151) return
  // Each one goes on from the save of the other one.
  worlds.forEach((world, i) => {
    const data = JSON.parse(saves[1 - i]!.rest) as { engine: Engine }
    data.engine.world.push(...saves[i]!.own.world)
    data.engine.movers.forEach((row, id) => row.push(...saves[i]!.own.movers[id]!))
    world.load({ ...world.save(), data })
  })
}

/** What only the newer version tells of a hit. */
function newInHits(): string[] {
  const world = old.createWorld()
  world.add({ at: [0, 0, 0] })
  world.add({ at: [30, 0, 0], velocity: [-5, 0, 0] })
  world.step()
  return ['away', 'what'].filter((field) => !(field in world.ballHits[0]!))
}
const isNew = newInHits()

function withoutNews(world: World): World {
  for (const list of ['hits', 'ballHits', 'pushedHits'] as const) {
    // Only a hit between two balls had no direction once.
    const fields = isNew.filter((field) => field !== 'away' || list === 'ballHits')
    let hits: readonly object[] = world[list]
    Object.defineProperty(world, list, {
      get: () => hits,
      set: (now: readonly object[]) =>
        (hits = now.map((hit) => Object.fromEntries(Object.entries(hit).filter(([field]) => !fields.includes(field))))),
    })
  }
  return world
}

let whole = 0
for (let i = 0; i < Number(games); i++) {
  const worlds = [createWorld(), old.createWorld()].map((world) => (isNew.length ? withoutNews(world) : world))
  if (randomGame(Number(seeds) + i, worlds, (step) => compareSaves(worlds, step))) whole++
}
console.log(`${games} games from seed ${seeds} on are the same, and ${whole} of them went to the end.`)
