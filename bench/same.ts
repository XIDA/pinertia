// Plays random games with this version and an older one, and says at the first bit that is not the same.
// node bench/same.ts <commit> [number of games] [first seed]
// The older one must know every name that a random game uses, so it is not older than the last break of the API.
import type { World } from '../src/index.ts'
import { createWorld } from '../src/index.ts'
import { randomGame } from '../test/random-game.ts'
import { ROOT, unpack } from './report.ts'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Create } from './scenes.ts'

const [commit = 'HEAD', games = '100', seeds = '1'] = process.argv.slice(2)
const old = (await import(pathToFileURL(join(ROOT, unpack(commit)!, 'src/index.ts')).href)) as { createWorld: Create }

/** Looks often, because a save also holds what a game shows only much later, such as the order of what is near. */
function compareSaves(worlds: readonly World[], step: number): void {
  if (step % 10 !== 0 && step !== 151) return
  const saves = worlds.map((world) => JSON.stringify(world.save().data))
  if (saves[0] !== saves[1]) throw new Error(`Step ${step}: the save is not the same.`)
  // Each one goes on from the save of the other one.
  if (step === 151) worlds.forEach((world, i) => world.load({ ...world.save(), data: JSON.parse(saves[1 - i]!) as unknown }))
}

let whole = 0
for (let i = 0; i < Number(games); i++) {
  const worlds = [createWorld(), old.createWorld()]
  if (randomGame(Number(seeds) + i, worlds, (step) => compareSaves(worlds, step))) whole++
}
console.log(`${games} games from seed ${seeds} on are the same, and ${whole} of them went to the end.`)
