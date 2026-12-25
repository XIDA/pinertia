// How much faster is a step than in an older version, when the difference is only a few percent?
// npm run bench:pair -- <commit> [scene,scene] [processes]
// One process alone is no proof: two copies of the same code can differ by 5% in it, each time in the same way, as long as their folders keep
// their names. So each process gets fresh copies under new names. It plays its own game, both versions in turns, and of all replays of a
// step only the shortest time counts, because other work of the computer only makes it longer.
import { execFileSync } from 'node:child_process'
import { cpSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { at, Bits, play, sumOf } from './play.ts'
import { namesOf, ROOT, unpack } from './report.ts'
import { scenes, type Create, type Scene } from './scenes.ts'
import { dice } from '../test/support.ts'

/** Milliseconds for each process, and the least replays of each version. */
const LASTS = 6000
const LEAST_REPLAYS = 4
/** The numbers of the new version divided by those of the old one, and whether the game was the same to the last bit. */
interface Shares {
  readonly mean: number
  readonly slow: number
  readonly isSame: boolean
}

/** The same scene, but each ball starts a little different, so that not one game decides for all. */
function nudged(scene: Scene, seed: number): Scene {
  const build = (create: Create): ReturnType<Scene['build']> => {
    const world = scene.build(create)
    const d = dice(seed)
    for (const { id } of world.balls) world.push(id, [d.between(-0.1, 0.1), d.between(-0.1, 0.1), 0])
    return world
  }
  return { ...scene, build }
}

async function measure(name: string, seed: number, folders: readonly string[]): Promise<Shares> {
  const scene = nudged(scenes[name]!, seed)
  const load = async (folder: string) => {
    const { createWorld } = (await import(pathToFileURL(join(ROOT, folder, 'src/index.ts')).href)) as { createWorld: Create }
    const bits = new Bits()
    play(scene, createWorld, () => {}, bits.look)
    return { createWorld, bits: bits.value, times: [] as number[] }
  }
  // The version that is loaded first seems to run about 1% faster, measured with the same code twice. So they take turns, in all pairs with the names.
  const isNewFirst = seed % 4 > 1
  const first = await load(folders[isNewFirst ? 1 : 0]!)
  const second = await load(folders[isNewFirst ? 0 : 1]!)
  const versions = isNewFirst ? [second, first] : [first, second]
  const start = performance.now()
  for (let i = 0; i < LEAST_REPLAYS || performance.now() - start < LASTS; i++)
    for (const { createWorld, times } of i % 2 ? versions : versions.toReversed())
      play(scene, createWorld, (step, time) => (times[step] = Math.min(times[step] ?? Infinity, time)))
  const [old, now] = versions as [(typeof versions)[0], (typeof versions)[0]]
  return {
    mean: sumOf(now.times) / sumOf(old.times),
    slow: at(now.times, 0.99) / at(old.times, 0.99),
    isSame: now.bits === old.bits,
  }
}

function inNewProcess(name: string, seed: number, old: string): Shares {
  const copies = ['a', 'b'].map((letter) => `bench/versions/${process.pid}-${name}-${seed}${letter}`)
  // Now and then, the new version gets the first name.
  const folders = seed % 2 ? copies : copies.toReversed()
  try {
    for (const [i, from] of [join(old, 'src'), 'src'].entries())
      cpSync(join(ROOT, from), join(ROOT, folders[i]!, 'src'), { recursive: true })
    const words = [import.meta.filename, '--one', name, String(seed), ...folders]
    return JSON.parse(execFileSync(process.execPath, words, { encoding: 'utf8', cwd: ROOT })) as Shares
  } finally {
    for (const copy of copies) rmSync(join(ROOT, copy), { recursive: true, force: true })
  }
}

/** The geometric mean, and twice its standard error. */
function say(shares: readonly number[]): string {
  const logs = shares.map((share) => Math.log(share))
  const mean = sumOf(logs) / logs.length
  const error = Math.sqrt(sumOf(logs.map((one) => (one - mean) ** 2)) / (logs.length - 1) / logs.length)
  return `${(100 * (Math.exp(mean) - 1)).toFixed(1)}% ±${(200 * error).toFixed(1)}`.padStart(16)
}

const [first = '', ...rest] = process.argv.slice(2)
if (first === '--one') {
  const [name, seed, ...folders] = rest as [string, string, string, string]
  console.log(JSON.stringify(await measure(name, Number(seed), folders)))
} else {
  const [chosen = '', processes = '8'] = rest
  const old = unpack(first)
  if (!old || Number(processes) < 2)
    throw new Error('Say a commit, and at least 2 processes: npm run bench:pair -- main six-balls 8')
  console.log('scene'.padEnd(16) + 'mean'.padStart(16) + '1 of 100'.padStart(16) + '  games')
  for (const name of namesOf(chosen)) {
    const all = Array.from({ length: Number(processes) }, (_, seed) => inNewProcess(name, seed, old))
    const same = all.filter(({ isSame }) => isSame).length
    const games = same === all.length ? 'all the same' : `${all.length - same} of ${all.length} are other games`
    console.log(name.padEnd(16) + say(all.map(({ mean }) => mean)) + say(all.map(({ slow }) => slow)) + '  ' + games)
  }
}
