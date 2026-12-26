// The solids of a world: their parts in the solver, their names, and how far away they are.
import type { Sensor, Shape, Solid } from '../base/api.ts'
import type { Mm, XY, XYZ } from '../base/units.ts'
import { boxAround, boxOfTurn, leastDistance, type Box } from './box.ts'
import { copyOfSolid } from './copy.ts'
import { distancesTo, distanceTo, type DistanceTo } from './distance.ts'
import { around, heightsOf, isGround, type Block } from './geometry.ts'
import { limits } from '../base/limits.ts'
import { no } from '../base/errors.ts'
import { boxFromAbove, movementOf, seenBy, UP, type Movement } from './movement.ts'
import { partsOf, WORLD_AXES } from './shapes.ts'
import { minus, plus } from '../base/vectors.ts'
import { FAR } from '../solver/constants.ts'
import { forgetHops } from '../solver/hops.ts'
import { boxMover, wakeMover } from '../solver/near-movers.ts'
import { keepContacts } from '../solver/contacts.ts'
import { Mover, NO_GROUNDS, Part, type Ball, type Ground, type SolverWorld } from '../solver/world.ts'

/** The solver is exact. Only what is deeper than this counts as inside. */
export const NEAR: Mm = 0.01

const M = 0.001
/** The box and the exact distance round differently. */
const ROUNDING: Mm = 1e-6

/** So far beyond the ends of a way, as a share of it, a line that touches there is measured. Chosen: near, and far more than rounding. */
const BESIDE = 1 / 64

/** A ground lies on a floor of its own height. In meters. */
const SAME_HEIGHT = 1e-6

/** Its outlines, as the solver wants them. */
const groundsOf = ({ shapes, brake = 0, spinBrake }: Solid | Sensor): (Ground & { z: Mm })[] =>
  shapes.flatMap((shape) =>
    shape.is === 'floor' && shape.z !== undefined
      ? [{ z: shape.z, brake, spinBrake, corners: shape.outline.flat().map((side) => side * M) }]
      : [],
  )

/** Which solid it is, and where its parts are in the solver: id, mark, motion, number, mover, parts, and how its mover counts, see `scale`. */
type SavedSolid = [string, number, string, number, number, number[], number]
export interface SavedSolids {
  solids: SavedSolid[]
  freeParts: number[]
  freeMovers: number[]
}

/** The same for the same solid. */
const markOf = ([, mark, motion, , , partIds]: SavedSolid): string => `${mark} ${motion} ${partIds.length}`

/** Its pieces have no dent, in a sensor. */
const isStraight = ({ is }: Shape): boolean => is === 'wall' || is === 'block'

const offPart = (): Part => Object.assign(new Part(), { role: 'off' })
const offMover = (): Mover => Object.assign(new Mover(), { drivenByCode: true })

/** What should be 0 is often 1e-14 after a `Math.sin`, and that has no digits to round. */
const rounded = (value: number): number => (Math.abs(value) < 1e-9 ? 0 : Math.fround(value))

export class PlacedSolid {
  readonly solid: Solid | Sensor
  readonly movement: Movement | null
  /** Its number in the solver, which the solver calls the owner of its parts. */
  number = -1
  partIds: readonly number[] = []
  moverId = -1
  on = true
  /** For the game, made when it asks. The engine does not use it: a loop over a frozen list makes garbage. */
  private shown: Solid | Sensor | null = null
  /** Of a sensor: where it was when this piece of a step began, see sensors.ts. */
  start = 0
  /** Of a solid that balls push: its place and speed in the solver, see pushed.ts. */
  body: Ball | null = null
  private ownMark: number | null = null
  private ownBars: readonly DistanceTo[] | null = null
  private readonly distance: DistanceTo
  /** Around its shapes, as they are written. For a 'turn', around all of its angles. */
  private readonly box: Box

  constructor(solid: Solid | Sensor) {
    this.solid = solid
    const { motion } = solid
    this.movement = motion && motion.is !== 'pushed' ? movementOf(solid, motion, limits.solidSpeed) : null
    this.distance = distanceTo(solid.shapes)
    const box = boxAround(solid.shapes)
    this.box = motion?.is === 'turn' ? boxOfTurn(box, motion.at, motion.axis ?? UP) : box
  }

  /** For all that has parts or a body in the solver: a sensor has none. */
  get obstacle(): Solid {
    return this.solid as Solid
  }
  get forGame(): Solid | Sensor {
    return (this.shown ??= copyOfSolid(this.solid, Object.freeze))
  }
  /**
   * Another one if the solid was written in another way, also if only a normal value was left out (FNV-1a, 32 bits). The order of its fields does not
   * count. Of `decide`, it only knows if there is one. The last digits do not count, because `Math.sin` of the game may give others in another browser: each number is rounded to 24 bits. A number
   * that differs by its last bit gets over a border of that rounding once in 2^29 times. For 1,000 such numbers, this is one table of 540,000.
   */
  get mark(): number {
    if (this.ownMark !== null) return this.ownMark
    // The last digits could decide how many parts it has, and those of the save must fit.
    let mark = 0x811c9dc5 ^ this.partIds.length
    const text = JSON.stringify(this.solid, (_, value: unknown) => {
      if (typeof value === 'function') return ''
      if (typeof value === 'number') return rounded(value)
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return value
      return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    })
    for (let i = 0; i < text.length; i++) mark = Math.imul(mark ^ text.charCodeAt(i), 0x01000193)
    return (this.ownMark = mark)
  }
  /** Sensors and solids that are switched off do not stop a ball. */
  get isObstacle(): boolean {
    return this.on && !this.solid.sensor
  }
  get q(): number {
    return this.movement ? this.movement.mover.position / this.movement.scale : 0
  }
  /** Where the middle of a 'carried' or 'pushed' solid is. */
  get middle(): XY {
    if (this.body) return [this.body.x / M, this.body.y / M]
    if (this.solid.motion?.is === 'pushed') return [this.solid.motion.at[0], this.solid.motion.at[1]]
    return this.movement ? [this.movement.mover.ox / M, this.movement.mover.oy / M] : [0, 0]
  }
  /** True only if its surface is farther away than this. False says nothing. */
  isFar(point: XYZ, distance: Mm): boolean {
    return this.leastDistance(point) > distance
  }
  /** Its surface is at least so far away, where it stands now. For a 'turn', this is also true at every other angle. */
  leastDistance(point: XYZ): Mm {
    const { motion } = this.solid
    const seen = !motion || motion.is === 'turn' ? point : seenBy(motion, point, this.q, this.middle)
    return leastDistance(this.box, seen) - ROUNDING
  }
  /** The straight pieces of its walls, and its blocks, each one without a dent. None for a solid that moves. Only for a sensor, whose blocks have no dent. */
  get bars(): readonly DistanceTo[] {
    return (this.ownBars ??= this.solid.motion ? [] : distancesTo(this.solid.shapes.filter(isStraight)))
  }
  /** From a point to its surface. Below 0 is inside. */
  gap(point: XYZ, q = this.q): Mm {
    return this.distance(seenBy(this.solid.motion, point, q, this.middle))
  }
  /** Is this place inside of one that is filled? Its sides are parts, and from there they would look like walls around the place. */
  isFilledAt(point: XYZ): boolean {
    return this.solid.shapes.some(({ is }) => is === 'block') && this.gap(point) < 0
  }
  /** The same as `gap` for points that are at most `reach` away from this one, as the solid stands now. */
  gapNear(point: XYZ, reach: Mm): DistanceTo {
    const pieces = this.gaps()
    // On the way there, one piece can come nearer by `reach`, and the nearest one can go away by as much.
    const most = Math.min(...pieces.map((gap) => gap(point))) + 2 * reach + ROUNDING
    const near = pieces.filter((gap) => gap(point) <= most)
    return (there) => near.reduce((nearest, gap) => Math.min(nearest, gap(there)), Infinity)
  }
  /**
   * Only for a sensor. True only if the whole straight way between two places is nearer than this gap, or farther away if not `isInside`. A piece of a wall has no dent, so on a straight way the
   * distance to it has none either: it is nowhere larger than at the worse end, and nowhere below a line that touches it at an end.
   */
  stays(isInside: boolean, from: XYZ, to: XYZ, gap: Mm): boolean {
    if (!this.solid.shapes.every(isStraight)) return false
    const way = minus(to, from)
    const pieces = this.gaps().map(
      (distance) =>
        (share: number): Mm =>
          distance(plus(from, way, share)) - gap,
    )
    if (isInside) return pieces.some((over) => Math.max(over(0), over(1)) < -ROUNDING)
    return pieces.every((over) => {
      const [start, end] = [over(0), over(1)]
      const [falls, rises] = [(over(-BESIDE) - start) / BESIDE, (over(1 + BESIDE) - end) / BESIDE]
      // Both lines are true everywhere, so the lowest place is not lower than where they meet, or than an end from which the way only rises.
      const least = falls <= 0 ? start : rises <= 0 ? end : (start * rises + end * falls - falls * rises) / (falls + rises)
      return least > ROUNDING
    })
  }
  /** The same for each of its pieces, as the solid stands now. */
  gaps(): DistanceTo[] {
    const { q, middle } = this
    const { motion, shapes } = this.solid
    return distancesTo(shapes).map((distance) => (point) => distance(seenBy(motion, point, q, middle)))
  }
}

export class Solids {
  private readonly world: SolverWorld
  private byId = new Map<string, PlacedSolid>()
  private byNumber: (PlacedSolid | null)[] = []
  // The solver only adds. New parts take the places of removed ones, so that a world does not grow while it runs.
  private freeParts: number[] = []
  private freeMovers: number[] = []
  private shown: readonly (Solid | Sensor)[] | null = null
  /** Grows when a solid is added, removed, or switched. */
  changes = 0
  /** What each step looks at, in the order of `all`. Most solids are none of both. */
  moving: readonly PlacedSolid[] = []
  sensors: readonly PlacedSolid[] = []
  /** Those of the sensors that move. */
  movingSensors: readonly PlacedSolid[] = []

  private hasGrounds = false

  constructor(world: SolverWorld) {
    this.world = world
  }

  /** In the order of `put`. */
  get all(): IterableIterator<PlacedSolid> {
    return this.byId.values()
  }

  /** For the game, and the same list until a solid is added or removed, so that a loop that reads it for each frame makes no garbage. */
  get forGame(): readonly (Solid | Sensor)[] {
    return (this.shown ??= Object.freeze(Array.from(this.all, (placed) => placed.forGame)))
  }

  has(id: string): boolean {
    return this.byId.has(id)
  }

  get(id: string): PlacedSolid {
    const placed = this.byId.get(id)
    if (placed) return placed
    return no(
      'unknown-id',
      id,
      'this solid does not exist',
      `use one of ${[...this.byId.keys()].join(', ') || 'none, the world is empty'}`,
    )
  }

  /** The solid of a solver part. */
  ofPart(partId: number): PlacedSolid {
    return this.byNumber[this.world.parts[partId]!.owner]!
  }

  /** A 'carried' solid can meet a ball between any two others, so then the bounce of nothing that a game moves may make a ball faster than `limits.thrownSpeed`. A 'pushed' one needs no limit, as a ball needs none: it only passes on what it has. */
  private limitThrows(): void {
    const canMeetAny = [...this.all].some(({ solid }) => solid.motion?.is === 'carried')
    this.world.mostThrow = canMeetAny ? limits.thrownSpeed : FAR
  }

  /** Tells every fixed level floor which grounds lie on it. */
  layGrounds(): void {
    const grounds = [...this.all].filter(({ on, solid }) => on && isGround(solid)).flatMap(({ solid }) => groundsOf(solid))
    if (grounds.length === 0 && !this.hasGrounds) return
    this.hasGrounds = grounds.length > 0
    for (const part of this.world.parts) {
      if (part.kind !== 'triangle' || part.mover >= 0 || part.xz !== 0 || part.yz !== 0) continue
      const here = grounds.filter(({ z }) => Math.abs(z * M - part.oz) < SAME_HEIGHT)
      part.grounds = here.length > 0 ? here : NO_GROUNDS
    }
  }

  /** The id must be free. `parts`: of the same solid, if somebody has them already. */
  add(placed: PlacedSolid, parts?: Part[]): void {
    this.shown = null
    this.changes++
    const { solid, movement } = placed
    const free = this.byNumber.indexOf(null)
    placed.number = free < 0 ? this.byNumber.length : free
    this.byNumber[placed.number] = placed
    this.byId.set(solid.id, placed)
    this.sort()
    if (movement) {
      placed.moverId = take(this.world.movers, this.freeMovers, movement.mover)
      wakeMover(this.world, placed.moverId)
    }
    if (!solid.sensor) this.addParts(placed, parts ?? partsFor(placed))
    this.limitThrows()
    this.layGrounds()
    this.world.gridReady = false
  }

  /** Fills `moving`, `sensors`, and `movingSensors`. */
  private sort(): void {
    const all = [...this.all]
    this.moving = all.filter(({ movement }) => movement)
    this.sensors = all.filter(({ solid }) => solid.sensor && !isGround(solid))
    this.movingSensors = this.sensors.filter(({ movement }) => movement)
  }

  private addParts(placed: PlacedSolid, parts: Part[]): void {
    const { movement, moverId, number } = placed
    placed.partIds = parts.map((part) =>
      take(this.world.parts, this.freeParts, Object.assign(part, { mover: moverId, owner: number })),
    )
    if (!movement) return
    Object.assign(movement.mover, { parts: [...placed.partIds], ...boxFromAbove(movement.mover, parts) })
    boxMover(this.world, movement.mover, 0)
  }

  remove(id: string): void {
    this.shown = null
    this.changes++
    const { world } = this
    const placed = this.get(id)
    this.forget(placed)
    for (const partId of placed.partIds) world.parts[partId] = offPart()
    this.freeParts.push(...placed.partIds)
    if (placed.moverId >= 0) {
      world.movers[placed.moverId] = offMover()
      const place = world.awake.indexOf(placed.movement!.mover)
      if (place >= 0) world.awake.splice(place, 1)
      this.freeMovers.push(placed.moverId)
    }
    this.byNumber[placed.number] = null
    this.byId.delete(id)
    this.sort()
    this.limitThrows()
    this.layGrounds()
    world.gridReady = false
  }

  /**
   * The answer makes it so as if nothing had been put and removed since. Nothing may be left: the number of a part decides which of two hits comes first, and
   * what was free gets the next ones.
   */
  remember(): () => void {
    const { world } = this
    const [parts, movers] = [world.parts.length, world.movers.length]
    const free = { freeParts: [...this.freeParts], freeMovers: [...this.freeMovers] }
    return () => {
      world.parts.length = parts
      world.movers.length = movers
      Object.assign(this, free)
    }
  }

  /** No ball knows any more that it touched this solid, lay on it, or was free to pass it. */
  private forget(placed: PlacedSolid): void {
    const { world } = this
    const gone = new Set(placed.partIds)
    keepContacts(world, (_, { part }) => !gone.has(part))
    for (const ball of world.balls) {
      ball.passing = ball.passing.filter((owner) => owner !== placed.number)
      forgetHops(ball, (part) => gone.has(part))
      if (gone.has(ball.lastPart)) ball.lastPart = -1
      if (gone.has(ball.carrierPart)) ball.carrierPart = -1
    }
  }

  /** After a load: what is on in a save, without the rest of `switch`. */
  switchAll(isOn: (id: string) => boolean): void {
    for (const placed of this.all) {
      placed.on = isOn(placed.solid.id)
      this.showParts(placed)
    }
    this.layGrounds()
  }

  private showParts({ body, partIds, on }: PlacedSolid): void {
    // The parts of a pushed one are only its fence, and nothing else sees them.
    if (!body) for (const partId of partIds) this.world.parts[partId]!.role = on ? 'solid' : 'off'
  }

  switch(placed: PlacedSolid, on: boolean): void {
    placed.on = on
    this.changes++
    // It may be somewhere else when it comes back.
    if (!on && placed.solid.motion?.is === 'carried') this.forget(placed)
    this.showParts(placed)
    if (isGround(placed.solid)) this.layGrounds()
  }

  /** Free space from a point to the nearest obstacle. Infinity in an empty world: nobody put a floor there. */
  room(point: XYZ, except: (placed: PlacedSolid) => boolean = () => false): Mm {
    let nearest = Infinity
    for (const placed of this.byId.values()) {
      if (!placed.isObstacle || except(placed)) continue
      // Inside of one solid, another one may be deeper, and its box knows nothing of a depth.
      if (!placed.isFar(point, Math.max(0, nearest))) nearest = Math.min(nearest, placed.gap(point))
    }
    return nearest
  }

  save(): SavedSolids {
    return {
      solids: Array.from(this.byId, ([id, { mark, solid, movement, number, moverId, partIds }]) => [
        id,
        mark,
        solid.motion?.is ?? (solid.sensor ? 'sensor' : ''),
        number,
        moverId,
        [...partIds],
        Math.sign(movement?.scale ?? 1),
      ]),
      freeParts: [...this.freeParts],
      freeMovers: [...this.freeMovers],
    }
  }

  /** The solids that are only here, only in the save, or not the same in both, and what is wrong with them. */
  changed({ solids }: SavedSolids): Map<string, string> {
    const theirs = new Map(solids.map((row) => [row[0], markOf(row)]))
    const own = new Map(this.save().solids.map((row) => [row[0], markOf(row)]))
    const found = new Map<string, string>()
    for (const id of new Set([...theirs.keys(), ...own.keys()])) {
      if (own.get(id) === theirs.get(id)) continue
      found.set(id, !own.has(id) ? 'is not in this world' : theirs.has(id) ? 'is not as it was' : 'is new')
    }
    return found
  }

  /** Gives each solid its places of the save. The place of a part decides which of two hits at the same time comes first, and depends on all that was put and removed. */
  arrange({ solids, freeParts, freeMovers }: SavedSolids): void {
    if (JSON.stringify({ solids, freeParts, freeMovers }) === JSON.stringify(this.save())) return
    const { world } = this
    const parts = world.parts
    world.parts = [...freeParts, ...solids.flatMap(([, , , , , places]) => places)].map(offPart)
    world.movers = [...freeMovers, ...this.moving].map(offMover)
    const all = solids.map(([id, , , number, moverId, partIds]) => {
      const placed = this.get(id)
      placed.partIds.forEach((from, i) => {
        world.parts[partIds[i]!] = Object.assign(parts[from]!, { owner: number, mover: moverId })
      })
      if (placed.movement) world.movers[moverId] = Object.assign(placed.movement.mover, { parts: [...partIds] })
      if (placed.body) placed.body.outline!.owner = number
      return Object.assign(placed, { number, moverId, partIds: [...partIds] })
    })
    this.byId = new Map(all.map((placed) => [placed.solid.id, placed]))
    this.byNumber = Array.from({ length: Math.max(0, ...all.map(({ number }) => number + 1)) }, () => null)
    for (const placed of all) this.byNumber[placed.number] = placed
    this.freeParts = [...freeParts]
    this.freeMovers = [...freeMovers]
    this.shown = null
    // So that the next save has the same order in all its lists, too.
    this.sort()
    world.gridReady = false
  }
}

/** Thickness of the edge of an area that a pushed solid cannot leave. */
const FENCE: Mm = 2

/** Walls around this area, from the lowest to the highest place of the solid. */
function fenceOf({ id, shapes, bounce }: Solid, within: readonly XY[]): Part[] {
  const [bottom, top] = heightsOf(shapes[0] as Block)
  const wall = { is: 'wall', path: around(within), thick: FENCE, bottom, top } as const
  return partsOf({ id, bounce, grip: 0, shapes: [wall] }, WORLD_AXES).map((part) =>
    Object.assign(part, { role: 'fence', asksGame: false }),
  )
}

/** Puts something into the first free place of a list, or at its end. Returns the place. */
function take<T>(list: T[], free: number[], item: T): number {
  const place = free.pop() ?? list.length
  list[place] = item
  return place
}

const partsFor = ({ obstacle: solid, movement }: PlacedSolid): Part[] =>
  solid.motion?.is === 'pushed' ? fenceOf(solid, solid.motion.within) : partsOf(solid, movement?.axes ?? WORLD_AXES)
