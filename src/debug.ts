// The fourth entry of the package, to see what the engine knows: the lines of all solids, balls, contacts, and hits. The game draws them.
// It only reads. What stands still is made once, and all else goes into the same lists again.
import type { Layer, World2D } from './base/api-2d.ts'
import type { Hit, World } from './base/api.ts'
import type { XYZ } from './base/units.ts'
import type { Play } from './play.ts'
import type { RunningWorld2D } from './world/running-world-2d.ts'
import type { RunningWorld } from './world/running-world.ts'
import type { PlacedSolid } from './world/solids.ts'
import { no } from './base/errors.ts'
import { STEP, STEPS_PER_SECOND } from './base/limits.ts'
import { RADIANS } from './base/math.ts'
import { version } from './base/version.ts'
import { REMEMBER } from './solver/constants.ts'
import { stops } from './solver/ask-game.ts'
import { gapToBall, isFar } from './solver/contacts.ts'
import { gapThere, meeting, standAt, standBack } from './solver/shape-touch.ts'
import { surface } from './solver/shapes.ts'
import { Contact, Frame, type Part, type SolverWorld } from './solver/world.ts'
import { partsOf, WORLD_AXES } from './world/shapes.ts'
import { layerAt } from './world/solid-2d.ts'

/**
 * What lines show. `still`, `moving`, and `off` are solids, `off` those that are switched off. `sensor`: also a ground. `axis`: of a 'hinge', a 'turn', or a
 * 'slide', and between two stops the arc that it swings. `ball`, and `held` if the game holds it. `strained`: in the last 0.25 s, a ball that was squeezed or
 * in `strained` of the world, or a solid that had to wait. `speed`: of a ball. `contact`: where a ball or a 'pushed' solid touches something now, 10 mm long.
 * `hit`: one of the last 0.25 s of the world. A `speed` and a `hit` are 20 mm long for each m/s.
 */
export type DebugKind =
  'still' | 'moving' | 'off' | 'sensor' | 'axis' | 'ball' | 'held' | 'strained' | 'speed' | 'contact' | 'hit'

/** One of the list: the lines of one solid, ball, contact, or hit. */
export interface DebugItem {
  /** What they show, for example to choose a color. */
  readonly kind: DebugKind
  /**
   * Two points for each line, in mm: x, y, z of its start and of its end. In a 2D world, x and y.
   *
   * A `speed`, a `contact`, and a `hit` have one line. Its first point is the place, and the second one its end. A `contact` and a `hit` go toward their
   * `ball`, or without one, toward their `solid`. Two solids that hit each other give one line: `solid` is the 'pushed' one, and of two the one whose id is
   * sorted first.
   *
   * The first 24 lines of a ball are always its circle as seen from above: 144 numbers in 3D, and 96 in 2D. Then two more circles of 24 lines follow in 3D, and in
   * 2D one line from its middle. They turn with the ball.
   */
  readonly points: Float32Array
  /** False: these points never change, so a graphics card needs them only once. */
  readonly moves: boolean
  /** The id of its solid. */
  readonly solid?: string | undefined
  /** The id of its ball. */
  readonly ball?: number | undefined
  /** Only in a 2D world: its layer, or its layers. Without it there, it is on all of them. */
  readonly layer?: Layer | readonly Layer[] | undefined
}

const KINDS: readonly DebugKind[] = [
  'still', 'moving', 'off', 'sensor', 'axis', 'ball', 'held', 'strained', 'speed', 'contact', 'hit',
] // prettier-ignore

const FIX_KINDS = `give a list with some of ${KINDS.join(', ')}`

const M = 0.001
const MM = 1000
/** Chosen: a quarter of a second, long enough for an eye. In steps. */
const SHOWN = STEPS_PER_SECOND / 4
/** Chosen, in mm for each m/s. */
const LONG = 20
/** Chosen, in mm. */
const NORMAL = 10
/** Chosen: how many lines a circle of a ball has. The promise stands in `points`. */
const ROUND = 24

type Lines = { -readonly [Name in keyof DebugItem]: DebugItem[Name] }
/** Its other fields come when it is shown. */
const linesOf = (numbers: number, moves = true): Lines => ({ points: new Float32Array(numbers), moves }) as Lines

/** What happened in the last steps, because a frame has several of them. It hangs on its world, and leaves it when nobody asks for a second. */
class Notes {
  now = 0
  asked = 0
  readonly hits: {
    readonly step: number
    readonly hit: Pick<Hit, 'place' | 'away' | 'speed'>
    readonly solid: PlacedSolid | undefined
    readonly ball: number | undefined
  }[] = []
  /** Solids and balls, and in which step it was. */
  readonly strained = new Map<PlacedSolid | number, number>()
  private readonly engine: RunningWorld

  constructor(engine: RunningWorld) {
    this.engine = engine
    this.add()
  }

  /** After each step. `isNew`: after a load, so all before is over. Most steps have nothing to note, and a loop over nothing would leave garbage, too. */
  add(isNew = false): void {
    const { engine, strained, hits } = this
    const { hits: met, pushedHits, ballHits } = engine
    const now = ++this.now
    if (now - this.asked > STEPS_PER_SECOND) engine['notes'] = null
    const over = isNew ? now : now - SHOWN
    while (hits.length > 0 && hits[0]!.step <= over) hits.shift()
    if (strained.size > 0) for (const [what, step] of strained) if (step <= over) strained.delete(what)
    // At the first question, what the last step names may be gone.
    const solids = engine['solidList']['byId']
    const places = engine['ballList']['places']
    if (met.length > 0)
      for (const hit of met)
        if (solids.has(hit.solid)) hits.push({ step: now, hit, solid: solids.get(hit.solid), ball: hit.ball })
    if (pushedHits.length > 0)
      for (const hit of pushedHits) {
        // Both of them hear it. Only a pushed one tells it here, and of two the one with the smaller id.
        const [solid, other] = [solids.get(hit.solid), solids.get(hit.other)]
        if (solid?.body && !(other?.body && hit.other < hit.solid)) hits.push({ step: now, hit, solid, ball: undefined })
      }
    if (ballHits.length > 0)
      for (const hit of ballHits) if (places.has(hit.ball)) hits.push({ step: now, hit, solid: undefined, ball: hit.ball })
    const jammed = engine['ballList'].jammed()
    if (jammed.length > 0) for (const id of jammed) strained.set(id, now)
    if (engine.strained?.ball) strained.set(engine.strained.ball, now)
    const waited = engine['waited']
    if (waited.size > 0) for (const id of waited) if (solids.has(id)) strained.set(solids.get(id)!, now)
  }
}

/** Places on a circle, each one at most so far from the next one. Without `apart`, no line between them is farther than 0.1 mm from the circle, because its middle is r * apart² / 8 beside it. */
function around<Place>(
  r: number,
  from: number,
  to: number,
  place: (x: number, y: number, angle: number) => Place,
  apart = Math.min(Math.PI / 4, Math.sqrt((8 * 1e-4) / r)),
): Place[] {
  const count = Math.max(1, Math.ceil((to - from) / apart))
  return Array.from({ length: count + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / count
    return place(r * Math.cos(angle), r * Math.sin(angle), angle)
  })
}

/** Points that are joined by lines, as its mover sees them. */
function waysOf(part: Part): XYZ[][] {
  const { kind, radius, tipRadius, length, halfZ, low, high, rise, lowRise, highRise, cosHalfAngle } = part
  const at = (x: number, y: number, z: number): XYZ => [
    part.ox + part.xx * x + part.yx * y + part.zx * z,
    part.oy + part.xy * x + part.yy * y + part.zy * z,
    part.oz + part.xz * x + part.yz * y + part.zz * z,
  ]
  const half = part.halfAngle || Math.acos(Math.max(-1, cosHalfAngle))
  // The axes of a triangle are its two sides.
  if (kind === 'triangle') return [[at(0, 0, 0), at(1, 0, 0), at(0, 1, 0), at(0, 0, 0)]]
  if (kind === 'line') return [[at(0, 0, 0), at(length, 0, 0)]]
  if (kind === 'wire') return [around(radius, -half, half, (x, y, angle) => at(x, y, rise * angle))]
  // Its edges are wires, and these lines go across it.
  if (kind === 'cylinder')
    return around(radius, -half, half, (x, y, angle) => [at(x, y, low + lowRise * angle), at(x, y, high + highRise * angle)], Math.PI / 6) // prettier-ignore
  // All its edges are wires and lines of the same solid.
  if (kind === 'ring') return []
  // Two round ends, and the straight sides that touch both.
  const side = length === 0 ? Math.PI / 2 : Math.acos(Math.max(-1, Math.min(1, (radius - tipRadius) / length)))
  const outline = (z: number): XYZ[] => {
    const thick = around(radius, side, 2 * Math.PI - side, (x, y) => at(x, y, z))
    return [...thick, ...around(tipRadius, -side, side, (x, y) => at(length + x, y, z)), thick[0]!]
  }
  const upright = (x: number, r: number, angle: number): XYZ[] =>
    [-halfZ, halfZ].map((z) => at(x + r * Math.cos(angle), r * Math.sin(angle), z))
  const uprights = [side, -side].flatMap((angle) => [upright(0, radius, angle), upright(length, tipRadius, angle)])
  return [outline(-halfZ), outline(halfZ), ...uprights]
}

type Place = [x: number, y: number, z: number]
const spot: Place = [0.5, 0.5, 0.5]
/** Where the next points go and how they are turned, see bring(). One for all, because each number that is given to a function leaves garbage. */
const pen = { at: spot as XYZ, angle: 0.5, size: 0.5 }
function moveTo(x: number, y: number, z: number): void {
  spot[0] = x
  spot[1] = y
  spot[2] = z
  pen.at = spot
  pen.angle = 0
  pen.size = MM
}

/**
 * How a frame is turned, as a list. After more than four forms of a frame, of the world, of balls, and of movers, V8 makes a new number each time that one is
 * read. So each solid is asked only once.
 */
const axesOf = ({ xx, xy, xz, yx, yy, yz, zx, zy, zz }: Frame): number[] => [xx, xy, xz, yx, yy, yz, zx, zy, zz]
const WORLD = new Frame()
const STRAIGHT = axesOf(WORLD)

/** Brings points from a frame to the world, in mm. Before that, it turns them by an angle. The frame is at the place of `pen`. */
function bring(own: readonly number[], to: Float32Array, turn: readonly number[] = STRAIGHT): void {
  const { at, size } = pen
  const x = at[0]
  const y = at[1]
  const z = at[2]
  const c = Math.cos(pen.angle) * size
  const s = Math.sin(pen.angle) * size
  const isFlat = to.length * 3 === own.length * 2
  for (let i = 0, k = 0; i < own.length; i += 3) {
    const a = own[i]! * c - own[i + 1]! * s
    const b = own[i]! * s + own[i + 1]! * c
    const h = own[i + 2]! * size
    to[k++] = x + turn[0]! * a + turn[3]! * b + turn[6]! * h
    to[k++] = y + turn[1]! * a + turn[4]! * b + turn[7]! * h
    if (!isFlat) to[k++] = z + turn[2]! * a + turn[5]! * b + turn[8]! * h
  }
}

/** What never moves, of points in a frame that stands in the world. `size`: how many numbers a point has there. */
function standing(own: readonly number[], frame: Frame, size: number): Lines {
  const lines = linesOf((own.length / 3) * size, false)
  moveTo(frame.ox * MM, frame.oy * MM, frame.oz * MM)
  bring(own, lines.points, axesOf(frame))
  return lines
}

/** Each line once, also if two pieces share it. In 2D, those above each other are the same. */
function once(ways: readonly XYZ[][], frame: Frame, size: number): number[] {
  const all = ways.flatMap((way) => way.slice(1).map((to, i) => [...way[i]!, ...to]))
  const { points } = standing(all.flat(), frame, size)
  const known = new Set<string>()
  return all.flatMap((line, i) => {
    const ends = [2 * i, 2 * i + 1].map((end) => points.slice(end * size, (end + 1) * size).map((x) => Math.round(x * 100)).join()) // prettier-ignore
    const before = known.size
    return ends[0] !== ends[1] && known.add(ends.sort().join(' ')).size > before ? line : []
  })
}

/** The axis, and between two stops the arc that the farthest point swings. For a slide, a line through the middle of the solid. */
function axisOf({ mover: { kind, low, high } }: NonNullable<PlacedSolid['movement']>, own: readonly number[]): XYZ[][] {
  if (kind === 'slide') {
    const [x, y, z] = [0, 1, 2].map((axis) => own.reduce((sum, one, i) => (i % 3 === axis ? sum + one : sum), 0) / (own.length / 3)) as unknown as XYZ // prettier-ignore
    return [[[x - 0.02, y, z], [x + 0.02, y, z]]] // prettier-ignore
  }
  const cross: XYZ[][] = [[[-0.005, 0, 0], [0.005, 0, 0]], [[0, -0.005, 0], [0, 0.005, 0]], [[0, 0, -0.02], [0, 0, 0.02]]] // prettier-ignore
  // Without stops, it turns round and round.
  if (high - low > 2 * Math.PI) return cross
  let [radius, start] = [0, 0]
  for (let i = 0; i < own.length; i += 3) {
    const far = Math.hypot(own[i]!, own[i + 1]!)
    if (far > radius) [radius, start] = [far, Math.atan2(own[i + 1]!, own[i]!)]
  }
  return [...cross, [[0, 0, 0], ...around(radius, start + low, start + high, (x, y): XYZ => [x, y, 0]), [0, 0, 0]]]
}

interface Made {
  /** As its mover sees it. */
  readonly own: readonly number[]
  readonly frame: Frame
  /** It never changes: what turns has its angle beside it. */
  readonly axes: readonly number[]
  /** What never moves: the solid itself, or the axis of one that moves. */
  readonly still: Lines | null
}
/** By their solids. So another `Play` or a load makes nothing again, and what is removed is forgotten. */
const made = new WeakMap<PlacedSolid, Made>()

function make({ parts }: RunningWorld['solver'], { movement, partIds, obstacle }: PlacedSolid, size: number): Made {
  const { motion } = obstacle
  // The solver has no parts of a sensor, and only an outline and a fence of what is pushed. These are the same shapes.
  const isOwn = obstacle.sensor || motion?.is === 'pushed'
  const own = isOwn ? partsOf({ ...obstacle, bounce: 0, grip: 0 }, movement?.axes ?? WORLD_AXES) : partIds.map((part) => parts[part]!)
  const frame = movement?.mover ?? WORLD
  const all = once(own.flatMap(waysOf), frame, size)
  const still = !motion ? all : movement && motion.is !== 'carried' && once(axisOf(movement, all), frame, size)
  return { own: all, frame, axes: axesOf(frame), still: still ? standing(still, frame, size) : null }
} // prettier-ignore

type Track = NonNullable<ReturnType<Play['tracks']['get']>>
/** Of a ball that no `Play` has seen. */
const RESTING: Pick<Track, 'turned' | 'angle' | 'sx' | 'sy' | 'sz'> = { turned: [0, 0, 0, 1], angle: 0, sx: 0, sy: 0, sz: 0 }
/** Of a ball with a radius of 1: the end of each line of its circle as seen from above, and what turns with it. */
const CIRCLE = Array.from({ length: 2 * ROUND }, (_, i) => (((i + 1) >> 1) * 2 * Math.PI) / ROUND).map((angle) => [Math.cos(angle), Math.sin(angle)] as const) // prettier-ignore
const LEVEL = CIRCLE.flatMap(([a, b]) => [a, b, 0])
const TURNS_2D = [...LEVEL, 0, 0, 0, 1, 0, 0]
const TURNS = [...LEVEL, ...CIRCLE.flatMap(([a, b]) => [a, 0, b]), ...CIRCLE.flatMap(([a, b]) => [0, a, b])]
/**
 * How far a solid is turned, and where its middle is: x and y. Fractions from the start, as in all that is used again here: V8 made each call four times slower
 * after a first one before the first step, whose balls are not turned.
 */
const pose: [angle: number, x: number, y: number] = [0.5, 0.5, 0.5]
/** How the ball is turned, see axesOf(). */
const turns = [...pose, ...pose, ...pose]
/** From the pen to its last three numbers. The same line again. */
const line = [0, 0, 0, 0.5, 0.5, 0.5]

/** Brings a place from where something is to where `play` draws it, in the same way as `Play.place`, but into the same list. */
function smooth(play: Play, id: number | string, at: Place): Track | undefined {
  const track = play['tracks'].get(id)
  const looks = play['looks']
  if (!track || track.before[3] !== looks || track.after[3] !== looks) return track
  const { before, after } = track
  if (at[0] === after[0] && at[1] === after[1] && at[2] === after[2])
    for (let i = 0; i < 3; i++) at[i] = before[i]! + (at[i]! - before[i]!) * play['due']
  return track
}

/** What one `Play` or world gets, at each call again. */
class Picture {
  private readonly list: Lines[] = []
  private readonly moving = new WeakMap<PlacedSolid, Lines>()
  private readonly balls: Lines[] = []
  private readonly arrows: Lines[] = []
  /** See placeOf(). */
  private readonly drawn: Place[] = []
  private readonly engine: RunningWorld
  private readonly flat: RunningWorld2D | null
  private readonly play: Play | null
  private kinds = KINDS
  /** How much of `list` and `arrows` this call has used. The list keeps its length until the end, because an empty one gives its memory back. */
  private count = 0
  private used = 0

  constructor(engine: RunningWorld, flat: RunningWorld2D | null, play: Play | null) {
    this.engine = engine
    this.flat = flat
    this.play = play
  }

  look(kinds: readonly DebugKind[]): readonly DebugItem[] {
    const { engine, list } = this
    const notes = (engine['notes'] ??= new Notes(engine)) as Notes
    notes.asked = notes.now
    this.kinds = kinds
    this.count = this.used = 0
    // By number, because the other loops leave garbage.
    const solids = engine['solidList']['byNumber']
    for (let i = 0; i < solids.length; i++) if (solids[i]) this.solid(solids[i]!, notes)
    const names = engine['ballList']['names']
    for (let place = 0; place < names.length; place++) if (names[place]) this.ball(place, names[place]!, notes)
    if (kinds.includes('contact')) this.contacts()
    for (let i = 0; i < notes.hits.length; i++) {
      const { hit, solid, ball } = notes.hits[i]!
      // Not of something that is gone, or that another one with the same id has replaced.
      if (solid && engine['solidList']['byId'].get(solid.solid.id) !== solid) continue
      if (ball !== undefined && !engine['ballList']['places'].has(ball)) continue
      pen.at = hit.place
      line[3] = hit.away[0] * hit.speed
      line[4] = hit.away[1] * hit.speed
      line[5] = hit.away[2] * hit.speed
      this.arrow('hit', LONG, solid?.solid.id, ball)
    }
    if (list.length > this.count) list.length = this.count
    return list
  }

  private show(lines: Lines, kind: DebugKind, solid?: string, ball?: number): void {
    if (!this.kinds.includes(kind)) return
    lines.kind = kind
    lines.solid = solid
    lines.ball = ball
    // What a ball does is on its layer, also if the solid is on more of them.
    if (this.flat) lines.layer = ball === undefined ? this.flat['given'].get(solid!)!.layer : layerAt(pen.at[2])
    this.list[this.count++] = lines
  }

  /** The line, from the pen on and so many times longer. */
  private arrow(kind: DebugKind, size: number, solid?: string, ball?: number): void {
    const lines = (this.arrows[this.used++] ??= linesOf(this.flat ? 4 : 6))
    pen.angle = 0
    pen.size = size
    bring(line, lines.points)
    this.show(lines, kind, solid, ball)
  }

  private solid(placed: PlacedSolid, { strained }: Notes): void {
    const { play } = this
    const { solid: { id, motion, sensor }, movement, body } = placed // prettier-ignore
    const size = this.flat ? 2 : 3
    let all = made.get(placed)
    if (!all) made.set(placed, (all = make(this.engine['solver'], placed, size)))
    const { own, frame, axes, still } = all
    const kind = !placed.on ? 'off' : sensor ? 'sensor' : !motion ? 'still' : strained.has(placed) ? 'strained' : 'moving'
    if (still) this.show(still, motion ? 'axis' : kind, id)
    if (!motion) return
    let lines = this.moving.get(placed)
    if (!lines) this.moving.set(placed, (lines = linesOf((own.length / 3) * size)))
    moveTo(frame.ox * MM, frame.oy * MM, frame.oz * MM)
    if (motion.is === 'carried' || motion.is === 'pushed') {
      // Divided and not times 1000, because `Play` compares the last digits with those of `where`.
      pose[0] = placed.q
      pose[1] = (body ? body.x : frame.ox) / M
      pose[2] = (body ? body.y : frame.oy) / M
      if (play) smooth(play, id, pose)
      spot[0] = pose[1]
      spot[1] = pose[2]
      if (movement) pen.angle = pose[0] * movement.scale
      else {
        const drawn = this.placeOf(this.engine['solver'].balls.indexOf(body!))
        drawn[0] = pose[1]
        drawn[1] = pose[2]
        drawn[2] = body!.z * MM
        // It never turns, and its points are where it was described.
        spot[0] -= motion.at[0]
        spot[1] -= motion.at[1]
      }
    } else {
      // The solver may count the other way around.
      const q = (play ? play.moved(id) : placed.q) * movement!.scale
      if (motion.is === 'slide') {
        spot[0] += frame.xx * q * MM
        spot[1] += frame.xy * q * MM
        spot[2] += frame.xz * q * MM
      } else pen.angle = q
    }
    bring(own, lines.points, axes)
    this.show(lines, kind, id)
  }

  /** Where this ball or pushed solid is drawn, by its place in the solver. */
  private placeOf(place: number): Place {
    return (this.drawn[place] ??= [0.5, 0.5, 0.5])
  }

  private ball(place: number, { id, held }: { readonly id: number; readonly held: boolean }, { strained }: Notes): void {
    const { play, flat } = this
    const body = this.engine['solver'].balls[place]!
    const at = this.placeOf(place)
    // Divided and not times 1000, because smooth() compares the last digits with those of `Play`.
    at[0] = body.x / M
    at[1] = body.y / M
    at[2] = flat ? 0 : body.z / M
    const { turned, angle, sx, sy, sz } = (play && smooth(play, id, at)) ?? RESTING
    const time = play ? STEP * play['due'] : 0
    if (flat) at[2] = body.z * MM
    pen.at = at
    pen.angle = 0
    pen.size = body.radius * MM
    const lines = (this.balls[place] ??= linesOf(flat ? TURNS_2D.length / 1.5 : TURNS.length))
    if (flat) {
      pen.angle = (angle + sz * time) * RADIANS
      bring(TURNS_2D, lines.points)
    } else {
      // It goes on turning as in `Play`, but here without garbage.
      const x = turned[0]
      const y = turned[1]
      const z = turned[2]
      const u = turned[3]
      const speed = Math.sqrt(sx * sx + sy * sy + sz * sz)
      const half = (speed * time * RADIANS) / 2
      const size = speed && Math.sin(half) / speed
      const a = sx * size
      const b = sy * size
      const c = sz * size
      const d = Math.cos(half)
      const i = d * x + a * u + b * z - c * y
      const j = d * y - a * z + b * u + c * x
      const k = d * z + a * y - b * x + c * u
      const w = d * u - a * x - b * y - c * z
      turns[0] = 1 - 2 * (j * j + k * k)
      turns[1] = 2 * (i * j + k * w)
      turns[2] = 2 * (i * k - j * w)
      turns[3] = 2 * (i * j - k * w)
      turns[4] = 1 - 2 * (i * i + k * k)
      turns[5] = 2 * (j * k + i * w)
      turns[6] = 2 * (i * k + j * w)
      turns[7] = 2 * (j * k - i * w)
      turns[8] = 1 - 2 * (i * i + j * j)
      bring(TURNS, lines.points, turns)
      bring(LEVEL, lines.points)
    }
    this.show(lines, strained.has(id) ? 'strained' : held ? 'held' : 'ball', undefined, id)
    if (held) return
    line[3] = body.vx
    line[4] = body.vy
    line[5] = body.vz
    this.arrow('speed', LONG, undefined, id)
  }

  private contacts(): void {
    const { balls, contacts, movers } = this.engine['solver']
    for (let i = 0; i < contacts.length; i++) this.contact(contacts[i]!)
    // A ball that rolls from one triangle to the next has no contact in the list until the next step, and one on two solids at the same height only
    // that with the first one.
    for (let place = 0; place < balls.length; place++) {
      const { active, touched, outline, near, nearMovers } = balls[place]!
      // One that has touched nothing in the step only comes near.
      if (!active || !touched || outline) continue
      this.unlisted(place, near)
      for (let i = 0; i < nearMovers.length; i++) this.unlisted(place, movers[nearMovers[i]!]!.parts)
    }
  }

  private unlisted(place: number, parts: readonly number[]): void {
    const solver = this.engine['solver']
    const body = solver.balls[place]!
    const reach = body.radius + REMEMBER
    for (let i = 0; i < parts.length; i++) {
      const part = solver.parts[parts[i]!]
      // The box of a part that moves is in its own axes.
      if (!part || (part.mover < 0 && isFar(body, part, reach)) || !stops(body, part)) continue
      if (isListed(solver, place, part.owner)) continue
      if (gapThere(solver, part, body) > REMEMBER || !surface.onPart) continue
      found.ball = place
      found.part = parts[i]!
      this.contact(found)
    }
  }

  private contact({ ball: place, part, other, corner }: Contact): void {
    const { engine } = this
    const solver = engine['solver']
    const pushed = engine['pushed']['placed']
    const names = engine['ballList']['names']
    const body = solver.balls[place]!
    const next = solver.balls[other]
    // The direction that a contact keeps is from before the ball moved, so this looks again.
    if (!next && body.outline) standAt(solver, body, solver.parts[part]!, corner)
    const gap = next ? gapToBall(body, next) : gapThere(solver, solver.parts[part]!, body)
    // If one of two is pushed, `meeting` knows the place already. Against a part, it stands in as a small ball at the place that touches.
    if (!next || !(body.outline || next.outline)) {
      meeting.x = body.x - surface.nx * body.radius
      meeting.y = body.y - surface.ny * body.radius
      meeting.z = body.z - surface.nz * body.radius
    }
    if (!next) standBack(body)
    const owner = pushed.get(place) ?? pushed.get(other) ?? (part < 0 ? undefined : engine['solidList'].ofPart(part))
    // The game has changed something after the step.
    if (gap > REMEMBER || owner?.on === false) return
    const drawn = this.placeOf(place)
    moveTo(drawn[0] + (meeting.x - body.x) * MM, drawn[1] + (meeting.y - body.y) * MM, drawn[2] + (meeting.z - body.z) * MM)
    line[3] = surface.nx
    line[4] = surface.ny
    line[5] = surface.nz
    // It goes to `place`. If that is no ball, but the other one is, the ball counts.
    const ball = names[place] ?? names[other]
    this.arrow('contact', ball && !names[place] ? -NORMAL : NORMAL, owner?.solid.id, ball?.id)
  }
}
// Not `some`: what a function captures leaves garbage in each round, even if nothing calls it.
function isListed({ balls, parts }: SolverWorld, ball: number, owner: number): boolean {
  for (let one = balls[ball]!.firstContact; one; one = one.nextOfBall) if (parts[one.part]?.owner === owner) return true
  return false
}

/** For a contact that is not in the list of the engine. */
const found = new Contact()
found.other = found.corner = -1
const pictures = new WeakMap<object, Picture>()

/**
 * What the engine knows now, as lines to draw. For a `Play`, they stand exactly where it draws, and for a world, where everything is at the end of its last step.
 * `kinds` are those that you want, normally all. The list and all that is in it are used again: they are valid until the next call for the same `Play` or world.
 * The first call for a table takes longer, so call it once after you have built it. An error inside of `decide` and `force`.
 * @example
 * ```js
 * for (const { kind, points } of debugLines(play, ['still', 'moving', 'hit'])) console.log(kind, points.length / 6, 'lines')
 * ```
 */
export function debugLines(
  from: World | World2D | Play | Play<World2D>,
  kinds: readonly DebugKind[] = KINDS,
): readonly DebugItem[] {
  if (kinds !== KINDS) {
    if (!Array.isArray(kinds)) no('bad-input', 'debugLines', 'its kinds are no list', FIX_KINDS)
    // Not `every`, which jumps over a hole.
    const wrong = kinds.findIndex((kind) => !KINDS.includes(kind))
    if (wrong >= 0)
      no('bad-input', 'debugLines', typeof kinds[wrong] === 'string' ? `it knows no kind "${kinds[wrong]}"` : 'one of its kinds is no text', FIX_KINDS) // prettier-ignore
  }
  const play = typeof (from as Play | undefined)?.go === 'function' ? (from as Play) : null
  const world = (play ? play['world'] : from) as World
  const flat = world?.is2D ? (world as unknown as RunningWorld2D) : null
  const engine = (flat ? flat['world'] : world) as RunningWorld
  // By its field and not by its class, because a page may have the engine as one short file and this one beside it.
  if (!engine?.['mayChange'])
    no('bad-input', 'debugLines', 'it got no world of this engine', 'give what `createWorld` returned, or a `Play` of it')
  const isSame = engine['version'] === version && (!play || (play['tracks'] && play['due'] + play['looks'] >= 0))
  if (!isSame)
    no('bad-input', 'debugLines', 'the world or the `Play` does not fit this file', 'use both files of the same version, and let no build shorten the names of their fields') // prettier-ignore
  engine['mayChange']('debugLines')
  let picture = pictures.get(from)
  if (!picture) pictures.set(from, (picture = new Picture(engine, flat, play)))
  return picture.look(kinds)
}
