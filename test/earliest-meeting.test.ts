// The solver keeps the time of each pair, and for each ball whom it meets first. Here, a slow and simple search reads the times of all pairs at
// each call, and both must always find the same two at the same moment. The places lie on a grid, so many pairs meet at equal times.
import assert from 'node:assert/strict'
import test from 'node:test'
import { FAR } from '../src/solver/constants.ts'
import { cornersOf } from '../src/solver/outline.ts'
import { findNextEvent, listBall, next, timeToShape, timeUntilMeeting } from '../src/solver/next-event.ts'
import { Meetings } from '../src/solver/meetings.ts'
import { takePlace } from '../src/solver/places.ts'
import { Ball, SolverWorld } from '../src/solver/world.ts'
import { dice, STEP } from './support.ts'

const SCENES = process.env['LONG'] ? 4000 : 400
/** Calls in each scene. */
const CALLS = 40
/** In meters. */
const RADIUS = 0.0135
/** Balls on neighboring places of the grid touch each other. */
const GRID = 2 * RADIUS
const SIDE = 6

type Dice = ReturnType<typeof dice>
interface Meeting {
  readonly time: number
  readonly first: number
  readonly second: number
}

const kindOf = ({ active, parked }: Ball): string => (active ? 'free' : parked ? 'held' : 'gone')

/** Keeps a time until one of the two changes, and reads all of them. */
class SlowSearch {
  private readonly times = new Map<string, number>()
  private readonly kinds = new Map<number, string>()

  /** Call it before the solver, which clears `search`. */
  find(world: SolverWorld): Meeting | null {
    const { balls, there } = world
    const changed = new Set(there.filter((id) => balls[id]!.search || this.kinds.get(id) !== kindOf(balls[id]!)))
    for (const id of there) this.kinds.set(id, kindOf(balls[id]!))
    let best: Meeting | null = null
    for (const [i, id] of there.entries())
      for (const otherId of there.slice(0, i)) {
        const pair = `${id} ${otherId}`
        if (changed.has(id) || changed.has(otherId)) this.times.set(pair, this.timeOf(world, id, otherId))
        const time = this.times.get(pair)!
        if (time >= (best?.time ?? world.nextMotorTick)) continue
        const [ball, other] = [balls[id]!, balls[otherId]!]
        const isTurned = ball.parked || (other.outline !== null && ball.outline === null)
        best = { time, first: isTurned ? otherId : id, second: isTurned ? id : otherId }
      }
    return best
  }

  private timeOf({ balls, now, stepLength }: SolverWorld, id: number, otherId: number): number {
    const [a, b] = [balls[id]!, balls[otherId]!]
    const kinds = [kindOf(a), kindOf(b)]
    if (kinds.includes('gone') || !kinds.includes('free') || a.through.includes(otherId)) return Infinity
    const time = a.outline || b.outline ? timeToShape(a, b, stepLength - now) : timeUntilMeeting(a, b)
    return time < 0 ? Infinity : now + time
  }
}

const speed = (d: Dice): number => d.pick([-2, -1, 0, 1, 2, d.between(-3, 3)])

function randomBall(d: Dice, place: number, isShape: boolean): Ball {
  const [x, y] = [(place % SIDE) * GRID, Math.floor(place / SIDE) * GRID]
  const isHeld = !isShape && d.next() < 0.15
  const ball = Object.assign(new Ball(), { x, y, z: RADIUS, vx: speed(d), vy: speed(d), radius: RADIUS, active: !isHeld, parked: isHeld, held: isHeld, mass: 0.08, inverseMass: 12.5, partTime: FAR, moverTime: FAR }) // prettier-ignore
  if (!isShape) return ball
  const half = RADIUS - 0.001
  const corners = cornersOf([[-half, -half], [half, -half], [half, half], [-half, half]]) // prettier-ignore
  const outline = { ...corners, r: 0.001, low: 0, high: 2 * RADIUS, brake: 0, bounce: 0.5, loss: 0, friction: 0.2, owner: 100 + place, grown: new WeakMap() } // prettier-ignore
  return Object.assign(ball, { outline, radius: 1.5 * RADIUS })
}

function randomWorld(d: Dice, shapes: number, length = 20 * STEP): SolverWorld {
  const places = Array.from({ length: SIDE * SIDE }, (_, i) => i).filter(() => d.next() < 0.6)
  const balls = places.map((place) => randomBall(d, place, d.next() < shapes))
  for (const [i, ball] of balls.entries())
    for (const [j, other] of balls.slice(0, i).entries())
      if (!ball.outline && !other.outline && d.next() < 0.1) {
        ball.through.push(j)
        other.through.push(i)
      }
  const world = Object.assign(new SolverWorld(), { balls, stepLength: length, nextMotorTick: length, meetings: new Meetings(balls.length) }) // prettier-ignore
  for (const i of balls.keys()) listBall(world, i, i)
  return world
}

/** Goes to the meeting, and then changes a few balls: the two that met, and sometimes one that is far away. */
function goOn(world: SolverWorld, d: Dice, time: number): void {
  for (const ball of world.balls) {
    if (!ball.active) continue
    ball.x += ball.vx * (time - world.now)
    ball.y += ball.vy * (time - world.now)
  }
  world.now = time
  const turn = (id: number): void => {
    if (id >= 0 && world.balls[id]!.active) Object.assign(world.balls[id]!, { vx: speed(d), vy: speed(d), search: true })
  }
  if (next.kind === 'balls') [next.first, next.second].forEach(turn)
  if (d.next() < 0.2) turn(d.pick(world.there))
  if (d.next() > 0.3) return
  const ball = world.balls[d.pick(world.there)]!
  const what = ball.outline ? d.pick(['free', 'gone']) : d.pick(['free', 'held', 'gone'])
  Object.assign(ball, { active: what === 'free', parked: what === 'held', held: what === 'held', search: true })
}

/** Returns how many meetings there were, and how many of them came at the same moment as another one. */
function play(seed: number, shapes: number, length?: number): { met: number; equal: number } {
  const d = dice(seed)
  const world = randomWorld(d, shapes, length)
  const slow = new SlowSearch()
  let [met, equal, last] = [0, 0, -1]
  for (let call = 0; call < CALLS && world.there.length > 0; call++) {
    const right = slow.find(world)
    findNextEvent(world)
    const found = next.kind === 'balls' ? { time: next.time, first: next.first, second: next.second } : null
    assert.deepEqual(found, right, `scene ${seed}, call ${call}`)
    if (found) met++
    if (found?.time === last) equal++
    last = next.time
    if (!found && world.now >= world.stepLength) break
    goOn(world, d, found ? found.time : Math.min(world.stepLength, world.now + STEP))
  }
  return { met, equal }
}

for (const [name, shapes] of [
  ['balls', 0],
  ['balls and pushed solids', 0.3],
] as const)
  test(`the next meeting of ${name} is the one that a slow search finds`, () => {
    let [met, equal] = [0, 0]
    for (let seed = 0; seed < SCENES; seed++) {
      const scene = play(seed, shapes)
      met += scene.met
      equal += scene.equal
    }
    assert.ok(met > 5 * SCENES, `only ${met} meetings`)
    assert.ok(equal > SCENES, `only ${equal} meetings at the same moment as the one before`)
  })

test('in a short step, most pairs are too far apart, and it still finds the right one', () => {
  let met = 0
  for (let seed = 0; seed < SCENES; seed++) met += play(seed, seed % 2 ? 0.3 : 0, STEP).met
  assert.ok(met > SCENES, `only ${met} meetings`)
})

test('it keeps the times of the others when a new ball comes', () => {
  let rounds = 0
  for (let seed = 0; seed < 200; seed++) {
    const d = dice(seed)
    const world = randomWorld(d, 0)
    const { balls } = world
    for (const ball of balls) Object.assign(ball, { x: ball.x * d.between(1.1, 1.3), vx: ball.held ? 0 : d.between(-1, 1) })
    findNextEvent(world)
    if (next.kind !== 'balls' || next.time === 0) continue
    const { first, second, time } = next
    world.now = time / 3
    for (const ball of balls) {
      if (!ball.active) continue
      ball.x += ball.vx * world.now
      ball.y += ball.vy * world.now
    }
    const place = takePlace(world)
    assert.ok(place <= balls.length)
    Object.assign(balls[place]!, randomBall(dice(8), 0, false), { x: -10, active: true, parked: false, held: false })
    const at = world.there.indexOf(place)
    listBall(world, at < 0 ? world.there.length : at, place)
    findNextEvent(world)
    assert.deepEqual([next.first, next.second, next.time], [first, second, time], 'only the new one was searched')
    if (world.now + timeUntilMeeting(balls[first]!, balls[second]!) !== time) rounds++
  }
  assert.ok(rounds > 20, `only ${rounds} times would be another one if they were searched again`)
})
