// Moves of real players that are hard for a physics engine: slap save, two touching balls, drop and press again, and a ball behind the flipper.
// The judge knows nothing of the solver: it only follows on which side of a flipper each ball is, and how deep it sits in it.
// More of it: PLAYER_GAMES=20000 PLAYER_SEED=7 node --test test/players.test.ts
import assert from 'node:assert/strict'
import test from 'node:test'
import type { BallState, World, Shape, Solid, XY, XYZ } from '../src/index.ts'
import { reference, rotate } from '../src/testing/reference.ts'
import { dice, floor, open, R, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

const GAMES = Number(process.env['PLAYER_GAMES'] ?? (process.env['LONG'] ? 4000 : 250))
const SEED = Number(process.env['PLAYER_SEED'] ?? 1)

const [LENGTH, THICK, THIN, REST, UP] = [70, 10, 6, -28, 24]
/** The pivots of both flippers. The right one is the mirror image of the left one. */
const PIVOTS: readonly XY[] = [[0, 0], [175, 0]] // prettier-ignore
const SIDES = [1, -1] as const
const NAMES = ['left', 'right'] as const
const batShape = (i: number): Shape => {
  const [x, y] = PIVOTS[i]!
  return { is: 'wall', path: [[x, y], [x + SIDES[i]! * LENGTH, y]], thick: 2 * THICK, thickEnd: 2 * THIN, bottom: 2, top: 27 } // prettier-ignore
}
/** The surface of a flipper leans, because it gets thinner. */
const LEAN = (THICK - THIN) / LENGTH
/** Between two balls that lie on it side by side and touch. */
const SIDE_BY_SIDE = (2 * R + 0.002) / Math.sqrt(1 - LEAN * LEAN)
const DISTANCES = [0, 1].map((i) => reference(batShape(i)))

type Dice = ReturnType<typeof dice>
/** Seconds, flipper, on or off. */
type Press = [number, number, boolean]
interface Game {
  readonly balls: readonly BallState[]
  readonly presses: readonly Press[]
  /** A flipper that is up when the game starts. */ readonly isUp?: number
}

/** Place of a ball that lies on a flipper: `along` from its pivot, `above` it, with the flipper at angle q. */
function onBat(i: number, along: number, q: number, above = 0.001): XYZ {
  const upright = Math.sqrt(1 - LEAN * LEAN)
  const out = THICK + ((THIN - THICK) * along) / LENGTH + R + above
  const [u, n] = [along + LEAN * out, upright * out]
  const [x, y] = rotate([u, n, 0], STILL, [0, 0, 1], q)
  return [PIVOTS[i]![0] + SIDES[i]! * x, PIVOTS[i]![1] + y, R]
}

const MOVES: Record<string, (d: Dice) => Game> = {
  'slap save': (d) => {
    const [speed, height, k] = [d.between(0.5, 3.5), d.between(60, 140), d.pick([0, 1])]
    const first = Math.max(0, (height - 10) / 1000 / speed + d.between(-0.02, 0.02))
    const presses: Press[] = [[first, k, true], [first + d.between(0.004, 0.064), 1 - k, true], [first + d.between(0.15, 0.25), 1 - k, false]] // prettier-ignore
    if (d.next() < 0.5) presses.push([first + d.between(0.02, 0.07), k, false])
    return { balls: [state([87.5 + d.between(-55, 55), height, R], [d.between(-0.75, 0.75), -speed, 0])], presses }
  },
  'two touching balls': (d) => {
    const [k, along, speed, press] = [d.pick([0, 1]), d.between(8, 32), d.between(0, 0.8), d.between(0, 0.12)]
    const second = d.next() < 0.5 ? onBat(k, along + SIDE_BY_SIDE, REST) : onBat(k, along + d.between(-5, 5), REST, 2 * R + 0.01)
    const [vx, vy] = rotate([speed, 0, 0], STILL, [0, 0, 1], REST)
    const balls = [onBat(k, along, REST), second].map((at) => state(at, [SIDES[k]! * vx, vy, 0]))
    return { balls, presses: [[press, k, true], [press + d.between(0.03, 0.13), k, false], [press + d.between(0.15, 0.25), k, true]] } // prettier-ignore
  },
  'drop and press again': (d) => {
    const k = d.pick([0, 1])
    const presses: Press[] = []
    let time = d.between(0.01, 0.11)
    for (let i = d.pick([1, 2, 3, 4]); i > 0; i--) {
      const again = time + d.between(0.004, 0.084)
      presses.push([time, k, false], [again, k, true])
      time = again + d.between(0.02, 0.08)
    }
    return { balls: [state(onBat(k, d.between(4, 54), UP), [SIDES[k]! * d.between(-0.3, 0), 0, 0])], presses, isUp: k }
  },
  'ball behind the flipper': (d) => {
    const [k, isUp] = [d.pick([0, 1]), d.next() < 0.6]
    const [x, y] = rotate([d.between(5, 65), -(THICK + R + d.between(0.1, 30)), 0], STILL, [0, 0, 1], isUp ? UP : REST)
    const ball = state([PIVOTS[k]![0] + SIDES[k]! * x, y, R], [d.between(-1, 1), d.between(-1, 3), 0])
    const first = d.between(0, 0.03) + (isUp ? d.between(0.01, 0.11) : 0)
    const presses: Press[] = [[first, k, true], [first + d.between(0.03, 0.08), k, false], [first + d.between(0.1, 0.16), k, true]] // prettier-ignore
    return isUp ? { balls: [ball], presses: [[first / 3, k, false], ...presses], isUp: k } : { balls: [ball], presses }
  },
}

/** `away` moves the real flippers, but not the judge. */
function tableOf(d: Dice, away: number): Solid[] {
  const speed = d.between(5, 9)
  const bats = [0, 1].map((i): Solid => {
    const [x, y] = [PIVOTS[i]![0] + away, PIVOTS[i]![1]]
    const shape = batShape(i) as Extract<Shape, { is: 'wall' }>
    const tipWeight = d.pick([0.1, 0.2, 0.3, 1])
    return solid(
      NAMES[i]!,
      { ...shape, path: shape.path.map(([px, py]): XY => [px + away, py]) },
      {
        motion: {
          is: 'hinge',
          at: [x, y, 0],
          axis: [0, 0, SIDES[i]!],
          stops: [REST, UP],
          tipSpeed: { up: speed, down: speed / 3 },
          tipWeight,
        },
      },
    )
  })
  const frame = solid('frame', [wall([[-125, -300], [-125, 505], [300, 505], [300, -300]], 5, 0, 60)]) // prettier-ignore
  const lanes = solid('lanes', [wall([[-110, 62], [-11, 9]], 2, 0, 40), wall([[285, 62], [186, 9]], 2, 0, 40)]) // prettier-ignore
  return [floor(-130, -300, 305, 510), frame, lanes, ...bats]
}

/** Says what went wrong, or nothing. */
function play(name: string, seed: number, away = 0): { fault?: string; met: boolean } {
  const d = dice(seed)
  const game = MOVES[name]!(d)
  const physics = open(tableOf(d, away), SLOPE, 2)
  if (game.isUp !== undefined) {
    physics.power(NAMES[game.isUp]!, true)
    for (let k = 0; k < 30; k++) physics.step()
  }
  for (const ball of game.balls) physics.add(ball)
  const sides = new Map<string, { above: boolean; along: number }>()
  let met = false
  for (let k = 0; k < 0.8 / STEP; k++) {
    for (const [time, i, on] of game.presses) if (Math.floor(time / STEP) === k) physics.power(NAMES[i]!, on, time - k * STEP)
    physics.step()
    met ||= physics.hits.some(({ solid: id }) => id === 'left' || id === 'right')
    const fault = judge(physics, sides)
    if (fault) return { fault: `${name}, seed ${seed}, step ${k}: ${fault}`, met }
  }
  physics.free()
  return { met }
}

function judge(physics: World, sides: Map<string, { above: boolean; along: number }>): string | undefined {
  for (const { id, x, y, z } of physics.balls) {
    if (y < -150) continue
    if (![x, y, z].every(Number.isFinite)) return 'the ball is nowhere'
    for (const i of [0, 1]) {
      const [px, py] = PIVOTS[i]!
      const own = rotate([x, y, z], [px, py, 0], [0, 0, SIDES[i]!], -physics.moved(NAMES[i]!))
      const deep = R - DISTANCES[i]!(own)
      if (deep > 0.01) return `${deep.toFixed(3)} mm inside of the ${NAMES[i]} flipper`
      const now = { above: own[1] > py, along: (own[0] - px) * SIDES[i]! }
      const before = sides.get(`${id} ${i}`)
      const isBeside = [now, before].every((side) => side && side.along > 0 && side.along < LENGTH)
      if (before && isBeside && now.above !== before.above && z < 27 + R) return `through the ${NAMES[i]} flipper`
      sides.set(`${id} ${i}`, now)
    }
  }
  return undefined
}

for (const name of Object.keys(MOVES)) {
  test(`${name}: no ball gets into or through a flipper`, () => {
    let met = 0
    const faults: string[] = []
    for (let i = 0; i < GAMES; i++) {
      const { fault, met: hasMet } = play(name, SEED * 1_000_000 + i)
      if (fault) faults.push(fault)
      if (hasMet) met++
    }
    assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${GAMES} games`)
    assert.ok(met > GAMES * 0.5, `only ${met} of ${GAMES} balls met a flipper`)
  })
}

test('the judge of these moves sees a ball that goes through', () => {
  for (const name of Object.keys(MOVES)) {
    let leaks = 0
    for (let i = 0; i < 40; i++) if (play(name, i, 5000).fault) leaks++
    assert.ok(leaks > 20, `${name}: only ${leaks} of 40`)
  }
})
