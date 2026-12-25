// Balls that come to rest on a flat table: they fall one by one into a box, as in a game that merges them. docs/2d.md quotes what this prints.
// node bench/flat-pile.ts [number of balls] [commit]
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as now from '../src/index.ts'
import { dice, solid } from '../test/support.ts'
import { at, STEPS_OF_A_FRAME, timeOf } from './play.ts'
import { ROOT, unpack } from './report.ts'

const [balls = '40', commit = ''] = process.argv.slice(2)
const { createWorld, version } = commit
  ? ((await import(pathToFileURL(join(ROOT, unpack(commit)!, 'src/index.ts')).href)) as typeof now)
  : now
const [COUNT, WIDTH, HEIGHT, RADII] = [Number(balls), 260, 520, [9, 13, 18, 23, 28]] as const
/** Two balls in a second, and then 10 seconds in which nothing new comes. */
const [EVERY, FRAMES, PART] = [30, COUNT * 30 + 600, 300]
/** The game is the same each time. So the shortest time of each frame counts: other work of the computer only makes it longer. */
const PLAYS = 4
const path: now.XY[] = [[0, -200], [0, HEIGHT], [WIDTH, HEIGHT], [WIDTH, -200]] // prettier-ignore

const times: number[] = Array.from({ length: FRAMES }, () => Infinity)
const inside: number[] = []
for (let play = 0; play < PLAYS; play++) {
  const world = createWorld()
  world.gravity = [0, 9.81, 0]
  world.put(solid('box', { is: 'wall', path, thick: 4, bottom: -20, top: 20 }, { bounce: 0.2, grip: 0.3 }))
  const d = dice(7)
  for (let frame = 0; frame < FRAMES; frame++) {
    const radius = d.pick(RADII)
    const place: now.XYZ = [d.between(40, WIDTH - 40), 0, 0]
    if (frame % EVERY === 0 && world.balls.length < COUNT && world.isFree(place, radius))
      world.add({ at: place, radius, mass: (radius / 13) ** 2 })
    const time = timeOf(() => {
      for (let i = 0; i < STEPS_OF_A_FRAME; i++) world.step()
    })
    times[frame] = Math.min(times[frame]!, time)
    inside[frame] = world.balls.length
  }
}

const line = (cells: readonly (string | number)[]): void => console.log(cells.map((cell) => String(cell).padStart(9)).join(''))
console.log(
  `Pinertia ${version}: balls fall one by one into a flat box. Milliseconds for one frame of ${STEPS_OF_A_FRAME} steps.`,
)
line(['second', 'balls', 'middle', '1 of 10', 'worst'])
for (let end = PART; end <= FRAMES; end += PART)
  line([end / 60, inside[end - 1]!, ...[0.5, 0.9, 1].map((share) => at(times.slice(end - PART, end), share).toFixed(2))])
