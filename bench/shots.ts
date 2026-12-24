// Does a ball ever go through a thin wall or a flipper, and does the same press give the same shot? The documents may quote what this prints.
// npm run bench:shots
import { BAT, jumpOf, PRESSES, presses, R, ROOM, shots, spreadOf } from './through.ts'
import { ROOT } from '../test/files.ts'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SHOTS = 10_000
const EACH = 667

const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }
const line = (cells: readonly string[]): void =>
  console.log(cells.map((cell, i) => (i ? cell.padStart(18) : cell.padEnd(26))).join(''))
const many = (n: number): string => n.toLocaleString('en-US')
const start = performance.now()

console.log(`Pinertia ${version}, 240 steps a second, a ball with a radius of ${R} mm.

FAST BALLS AT THIN WALLS
${many(SHOTS)} shots, seed ${ROOM.seed}, from ${ROOM.slow} to ${ROOM.fast} m/s, in a closed room of ${ROOM.size} x ${ROOM.size} mm with a wall across it.
All walls are ${ROOM.thick} mm thick, in pieces end to end. 40% of the shots go in any direction from 0 to 360 degrees,
30% at a corner (30 to 150 degrees), and 30% at a seam, up to ${ROOM.scatter} mm beside it. Bounce ${ROOM.bounce}, grip ${ROOM.grip}.
`)
const room = shots(SHOTS)
line(['Shots', many(SHOTS)])
line(['  that reached no wall', many(room.missed)])
line(['Hits', many(room.hits)])
line(['Through, after a step', many(room.after)])
line(['Through, inside of a step', many(room.along)])
line(['Deepest in a wall, ever', `${room.deepest.toFixed(4)} mm`])
line(['Ways that cannot be true', many(room.untrue)])

console.log(`
PRESSES OF A FLIPPER
${many(3 * EACH)} presses, each ${1000 * BAT.apart} ms later than the one before, so at every part of a step. The flipper is ${BAT.length} mm long and ${2 * BAT.r} mm thick,
turns by ${BAT.turn} degrees, and its tip arrives with ${BAT.tipSpeed} m/s. It weighs ${BAT.tipWeight} balls at the tip. Bounce ${BAT.bounce}, grip ${BAT.grip}.
A resting ball must always fly the same way. For the two others, each press finds the ball somewhere else.
`)
const all = PRESSES.map((kind) => presses(kind, EACH))
const row = (title: string, of: (one: (typeof all)[number]) => string): void => line([title, ...all.map(of)])
line(['The ball is', ...PRESSES])
row('Presses', () => many(EACH))
row('Through, after a step', ({ after }) => many(after))
row('Through, inside of a step', ({ along }) => many(along))
row('Deepest in it, ever', ({ deepest }) => `${deepest.toFixed(4)} mm`)
row('Ways that cannot be true', ({ untrue }) => many(untrue))
row('Directions, all shots', ({ angles }) => `${spreadOf(angles).toFixed(2)} degrees`)
row('  from press to press', ({ angles }) => `${jumpOf(angles).toFixed(2)} degrees`)
row('Speeds, all shots', ({ speeds }) => `${spreadOf(speeds).toFixed(3)} m/s`)
row('  slowest', ({ speeds }) => `${Math.min(...speeds).toFixed(3)} m/s`)

console.log(`
"Through" is counted by this bench with its own geometry, not by the engine. ${((performance.now() - start) / 1000).toFixed(0)} seconds.`)
const faults = [room, ...all].reduce((sum, { after, along, untrue }) => sum + after + along + untrue, room.missed)
if (faults) process.exitCode = 1
