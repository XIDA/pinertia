// Which of two versions needs less work for a pile? Two versions soon make two different piles, and one of them can need three times as much by chance. So both play the same twelve starts, and each start gives one comparison.
// node bench/starts.ts <commit> [scene,scene] [starts]     scenes as in hard.ts, such as upright-100, and with crowds: upright-100+crowds
// TIMES=1 node bench/starts.ts ...                         also times. The old version runs twice, so the second time column says what is chance.
// The counted work is the same in each run, also on a busy computer. Measured: one start named the wrong version in 11 of 35 falls, eight starts in 7 of 28, and twelve in 2 of 24. So even twelve can mislead.
import { cpSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { WorldOptions } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { copyThatCounts, GROUPS, type Counted, type HardScene } from './hard.ts'
import { sumOf, timeOf } from './play.ts'
import { ROOT, unpack } from './report.ts'
import type { Create } from './scenes.ts'

const [commit = '', chosen = 'upright-40,upright-100,flippers-20,flippers-100', starts = '12'] = process.argv.slice(2)
const isTimed = process.env['TIMES'] === '1'
const COUNTS = ['events', 'solves', 'visits', 'looks'] as const
type Work = Record<(typeof COUNTS)[number], number>

const old = unpack(commit)
if (!old || Number(starts) < 2) throw new Error('Say a commit, and at least 2 starts: node bench/starts.ts main upright-100 12')

const no = (): never => {
  throw new Error('This version has no crowds yet.')
}

const counted: Counted = { rounds: 0, visits: 0, looks: 0 }
Object.assign(globalThis, { counted })
const folders: string[] = []
/** The versions of both kinds of worlds in this folder. */
async function load(folder: string): Promise<(withCrowds: boolean) => Create> {
  const from = async (name: string): Promise<unknown> => import(pathToFileURL(join(ROOT, folder, `src/${name}.ts`)).href)
  const { createWorld } = (await from('index')) as { createWorld: Create }
  const crowds = existsSync(join(ROOT, folder, 'src/crowds.ts')) && ((await from('crowds')) as { crowds: object }).crowds
  return (withCrowds) =>
    withCrowds ? ((() => createWorld({ crowds: crowds || no() } as WorldOptions)) as unknown as Create) : createWorld
}
/** Even the same code runs a little faster or slower under another name. */
async function loadCopy(from: string, name: string): Promise<(withCrowds: boolean) => Create> {
  const folder = `bench/versions/starts-${process.pid}-${name}`
  folders.push(folder)
  cpSync(join(ROOT, from, 'src'), join(ROOT, folder, 'src'), { recursive: true })
  return load(folder)
}
async function loadCounting(from: string, name: string): Promise<(withCrowds: boolean) => Create> {
  const folder = `bench/versions/starts-${process.pid}-${name}`
  folders.push(folder)
  copyThatCounts(join(ROOT, from, 'src'), join(ROOT, folder))
  return load(folder)
}

/** The whole game from its start on, with the steps before the pile. */
function play(scene: HardScene, create: Create): Work & { time: number } {
  const world = scene.build(create)
  const { solver } = world as unknown as { solver: RunningWorld['solver'] }
  const from = { events: solver.events, solves: solver.jointSolves, visits: counted.visits, looks: counted.looks }
  let time = 0
  for (let step = -scene.before; step < scene.steps; step++) {
    scene.play?.(world, step)
    time += timeOf(() => world.step())
  }
  return {
    events: solver.events - from.events,
    solves: solver.jointSolves - from.solves,
    visits: counted.visits - from.visits,
    looks: counted.looks - from.looks,
    time,
  }
}

/** The change in the geometric mean of all starts, twice its standard error, and in how many starts the new version needs less. */
function say(before: readonly number[], after: readonly number[]): string {
  const logs = after.map((one, i) => Math.log(Math.max(one, 1e-9) / Math.max(before[i]!, 1e-9)))
  const mean = sumOf(logs) / logs.length
  const error = Math.sqrt(sumOf(logs.map((one) => (one - mean) ** 2)) / (logs.length - 1) / logs.length)
  const less = logs.filter((one) => one < 0).length
  return `${(100 * (Math.exp(mean) - 1)).toFixed(1)}% ±${(200 * error).toFixed(1)} (${less})`.padStart(20)
}

function measure(name: string, versions: readonly ((withCrowds: boolean) => Create)[], timed: typeof versions): string {
  const [group = '', balls] = name.replace('+crowds', '').split('-')
  const withCrowds = name.endsWith('+crowds')
  if (!GROUPS[group] || !(Number(balls) > 0))
    throw new Error(`There is no "${name}". Use one of ${Object.keys(GROUPS).join(', ')}, and a number of balls.`)
  const before: Work[] = []
  const after: Work[] = []
  const times: number[][] = timed.map(() => [])
  for (let seed = 1; seed <= Number(starts); seed++) {
    const scene = GROUPS[group](Number(balls), seed)
    const [first, second] = versions.map((version) => play(scene, version(withCrowds)))
    before.push(first!)
    after.push(second!)
    // Each time another one comes first, and then in the other order, so that a computer that gets slower is no advantage.
    const order = timed.map((_, i) => (i + seed) % timed.length)
    for (const i of [...order, ...order.toReversed()])
      times[i]![seed - 1] = Math.min(times[i]![seed - 1] ?? Infinity, play(scene, timed[i]!(withCrowds)).time)
  }
  const cells = COUNTS.map((what) => say(before.map((one) => one[what]), after.map((one) => one[what]))) // prettier-ignore
  const [was, again, now] = times
  return name.padEnd(20) + cells.join('') + (isTimed ? say(was!, now!) + say(was!, again!) : '')
}

try {
  const versions = [await loadCounting(old, 'old'), await loadCounting('.', 'now')]
  const timed = isTimed ? [await loadCopy(old, 'a'), await loadCopy(old, 'b'), await loadCopy('.', 'c')] : []
  const heads = [...COUNTS, ...(isTimed ? ['time', 'chance'] : [])]
  console.log(`${starts} starts`.padEnd(20) + heads.map((one) => one.padStart(20)).join(''))
  for (const name of chosen.split(',')) console.log(measure(name, versions, timed))
} finally {
  for (const folder of folders) rmSync(join(ROOT, folder), { recursive: true, force: true })
}
