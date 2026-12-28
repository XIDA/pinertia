// The balls of a world: their ids and tags, and their state in the units of the interface.
import type { Ball, BallState, NewBall, OwnValues } from '../base/api.ts'
import type { Mm, XYZ } from '../base/units.ts'
import { endWhoIsApart, ignoreEachOther, updateWhoGoesThrough, type Leaving, type Wishes } from './ignoring.ts'
import { BALL_KG } from './movement.ts'
import { no } from '../base/errors.ts'
import { letPass } from '../solver/ask-game.ts'
import { clearLastPush, findOverlapsWithBalls, forgetContactsOf, meetAnew, riseTo } from '../solver/contacts.ts'
import { forgetHops } from '../solver/hops.ts'
import { leavePlace, takePlace } from '../solver/places.ts'
import { watchAnew } from '../solver/swing.ts'
import type { Ball as SolverBall, SolverWorld } from '../solver/world.ts'
import { lengthOf, minus, times } from '../base/vectors.ts'
import { RADIANS } from '../base/math.ts'

const M = 0.001
export const STEEL_RADIUS = 13.5

/** The list of so few is made at once. It is the answer until something moves, so a game may ask again and again. */
const FEW = 8

interface Names {
  id: number
  tag: string
  held: boolean
  ignores: readonly string[]
}
export interface SavedBalls {
  names: (Names | null)[]
  nextId: number
}

/** Each ball that the game sees shows this list, so nobody may change it. */
const ownList = (ignores: readonly string[]): readonly string[] => Object.freeze([...ignores])

const copyOf = (names: SavedBalls['names']): SavedBalls['names'] =>
  names.map((one) => one && { ...one, ignores: ownList(one.ignores) })

/** The solver gives such places back, and nobody may ask for one of them. */
function dropEmptyEnd(names: SavedBalls['names']): void {
  while (names.length > 0 && names[names.length - 1] === null) names.pop()
}

/** A solid sphere has the moment of inertia 2/5 x mass x radius x radius. The order of the calculation is part of `behavior`. */
export function sizeInSolver(radius: Mm, mass: number): Pick<SolverBall, 'radius' | 'mass' | 'inverseMass' | 'inverseInertia'> {
  return sizeOf(radius * M, mass * BALL_KG)
}
export const sizeOf = (radius: number, mass: number): ReturnType<typeof sizeInSolver> => ({
  radius,
  mass,
  inverseMass: 1 / mass,
  inverseInertia: 2.5 / (mass * radius * radius),
})

function gravityOf(gravity: XYZ | null): Pick<SolverBall, 'ownGravity' | 'gravityX' | 'gravityY' | 'gravityZ'> {
  const [gravityX, gravityY, gravityZ] = gravity ?? [0, 0, 0]
  return { ownGravity: gravity !== null, gravityX, gravityY, gravityZ }
}

/** What the engine may read of a ball that the game sees. In a 2D world, that one has no height. */
export type Shown = Pick<Ball, 'id' | 'held'>

const NONE: readonly number[] = []

/** The solver has a place for each ball, see places.ts. A place without a name is empty, or a shape has it. */
export class Balls {
  private list: readonly Ball[] | null = null
  private shownList: readonly Shown[] | null = null
  private given: readonly Shown[] = []
  private readonly world: SolverWorld
  private readonly show: ((ball: Ball) => Shown) | undefined
  readonly most: number
  private names: (Names | null)[] = []
  /** The place of each id in `names`. */
  private places = new Map<number, number>()
  /** For each place, where its ball stands in the lists: they leave out the empty places. */
  private readonly order: number[] = []
  private leaving: readonly Leaving[] = []
  private nextId = 1

  /** `show` makes what the game sees of a ball, if that is not all of it. */
  constructor(world: SolverWorld, most: number, show?: (ball: Ball) => Shown) {
    this.world = world
    this.most = most
    this.show = show
  }

  /** All balls as they are now, for the engine. A game gets `shown`, or `forGame`. */
  get seen(): readonly Ball[] {
    return (this.list ??= this.makeList())
  }
  /** The same balls, each one as the game sees it. */
  get shown(): readonly Shown[] {
    return this.show ? (this.shownList ??= this.makeList(this.show)) : this.seen
  }

  /** One of them as it is now, or null. With many balls, a game that asks after each change does not pay for a list of all. */
  one(id: number): Shown | null {
    const place = this.places.get(id)
    const isMade = this.show ? this.shownList : this.list
    if (!isMade && place !== undefined && this.names.length > FEW) return this.shownAt(place, this.show)
    const { shown } = this
    return place === undefined ? null : shown[this.order[place]!]!
  }

  /**
   * `shown` in a list that the engine never reads. If a game changed that list, the next question gets a new one. It is not frozen,
   * because a loop over a frozen list makes garbage. The balls in it are frozen.
   */
  forGame(): readonly Shown[] {
    const now = this.shown
    let isRight = this.given.length === now.length
    for (let i = 0; isRight && i < now.length; i++) isRight = this.given[i] === now[i]
    if (!isRight) this.given = now.slice()
    return this.given
  }

  /** The new list is only made if somebody asks, because a game draws only some of the steps. Say it also before the game may ask in the middle of a step. A question may not change a bit. */
  haveMoved(): void {
    this.list = this.shownList = null
  }

  /** An error if there is no room for `more` than these. */
  checkCount(who: string, names: SavedBalls['names'], more = 1): void {
    if (names.filter(Boolean).length + more > this.most)
      no('too-many-balls', who, `the world is full with ${this.most} balls`, 'take one away, or open the world with more')
  }

  add({
    radius = STEEL_RADIUS,
    mass = 1,
    tag = '',
    gravity = null,
    bounce = 1,
    grip = 1,
    ignores = [],
    ...state
  }: NewBall): number {
    this.checkCount('A new ball', this.names)
    const place = takePlace(this.world)
    while (this.names.length <= place) this.names.push(null)
    const id = this.nextId++
    this.names[place] = { id, tag, held: false, ignores: ownList(ignores) }
    this.places.set(id, place)
    Object.assign(this.inSolver(place), sizeInSolver(radius, mass), gravityOf(gravity), { bounce, grip, owed: 0 })
    this.put(id, state)
    this.lookAt(place)
    return id
  }

  /** What is not given stays. It touches nothing else, so a ball that lies still goes on lying. */
  setOwn(id: number, { tag, gravity, bounce, grip, ignores }: OwnValues): void {
    const place = this.placeOf(id)
    const ball = this.inSolver(place)
    const names = this.names[place]!
    if (tag !== undefined) names.tag = tag
    if (ignores) names.ignores = ownList(ignores)
    if (gravity !== undefined) Object.assign(ball, gravityOf(gravity))
    if (bounce !== undefined) ball.bounce = bounce
    if (grip !== undefined) ball.grip = grip
    if (tag !== undefined || ignores) this.lookAt(place)
    this.haveMoved()
  }

  /** `passing`: the solids that go on to let it pass. */
  put(id: number, { at, velocity = [0, 0, 0], spin = [0, 0, 0] }: BallState, passing: number[] = []): void {
    const place = this.placeOf(id)
    const [x, y, z] = times(at, M)
    const [vx, vy, vz] = velocity
    const [wx, wy, wz] = times(spin, RADIANS)
    this.forgetContacts(place)
    const active = !this.names[place]!.held
    const ball = this.inSolver(place)
    const change = [vx - ball.vx, vy - ball.vy, vz - ball.vz] as const
    // A game may only give it another speed, at its own place. In each step, this must not take away the half of gravity that is still to come.
    const stays = at[0] === ball.x / M && at[1] === ball.y / M && at[2] === ball.z / M
    Object.assign(ball, { active, owed: stays ? ball.owed : 0, x, y, z, vx, vy, vz, wx, wy, wz, justPlaced: true, passing })
    // For the same reason, this must not let it swing for ever.
    if (!stays) watchAnew(ball)
    meetAnew(this.world, place, ...change)
    this.look()
  }

  /**
   * Another size and mass, at this place. With the same size it does not move, so it goes on along what it touches: a bend would hear a hit of
   * a ball that forgot it. With another size, it turns faster by as much as it gets smaller, so what
   * rolls goes on rolling. It still passes what it passed. It goes to its place in mm also if it stays there: that rounds the last bit, which is
   * part of `behavior`.
   */
  resize(id: number, radius: Mm, mass: number, at: XYZ): void {
    const place = this.placeOf(id)
    const ball = this.inSolver(place)
    if (radius === ball.radius / M) {
      Object.assign(ball, sizeOf(ball.radius, mass * BALL_KG))
      return this.look()
    }
    const size = sizeInSolver(radius, mass)
    const faster = ball.radius / size.radius
    this.forgetContacts(place)
    ball.wx *= faster
    ball.wy *= faster
    ball.wz *= faster
    const [x, y, z] = times(at, M)
    Object.assign(ball, size, { x, y, z, justPlaced: !this.names[place]!.held })
    this.look()
  }

  /** To another layer of a 2D world. All other digits stay. */
  rise(id: number, z: Mm): void {
    const place = this.placeOf(id)
    riseTo(this.world, place, z * M)
    this.inSolver(place).justPlaced = !this.names[place]!.held
    this.look()
  }

  /** The force on a ball in the next step, as an acceleration in m/s². */
  pull(id: number, [x, y, z]: XYZ): void {
    const ball = this.inSolver(this.placeOf(id))
    ball.pullX = x
    ball.pullY = y
    ball.pullZ = z
  }

  push(id: number, [x, y, z]: XYZ): void {
    const place = this.placeOf(id)
    const ball = this.inSolver(place)
    ball.vx += x
    ball.vy += y
    ball.vz += z
    meetAnew(this.world, place, x, y, z)
  }

  /** For other balls, a held ball is a fixed thing. It keeps the list of solids that let it pass, so that it can go on inside of a gate. */
  hold(id: number, held: boolean): void {
    const place = this.placeOf(id)
    this.forgetContacts(place)
    forgetContactsOf(this.world, place)
    this.names[place]!.held = held
    Object.assign(this.inSolver(place), { active: !held, parked: held, justPlaced: !held, owed: 0 })
    if (held) findOverlapsWithBalls(this.world, place)
    this.look()
  }

  take(id: number): void {
    const place = this.placeOf(id)
    forgetContactsOf(this.world, place)
    this.names[place] = null
    this.places.delete(id)
    this.lookAt(place)
    dropEmptyEnd(this.names)
    leavePlace(this.world, place)
  }

  get(id: number): Ball {
    return this.at(this.placeOf(id))
  }

  idAt(place: number): number {
    return this.names[place]!.id
  }

  /** The ball in this place of the solver. */
  at(place: number): Ball {
    const { id, tag, held, ignores } = this.names[place]!
    const ball = this.inSolver(place)
    const { x, y, z, vx, vy, vz, wx, wy, wz, radius, mass, bounce, grip } = ball
    // One by one, because a spread leaves twice as much garbage here.
    return {
      id,
      tag,
      held,
      ignores,
      x: x / M,
      y: y / M,
      z: z / M,
      vx,
      vy,
      vz,
      sx: wx / RADIANS,
      sy: wy / RADIANS,
      sz: wz / RADIANS,
      radius: radius / M,
      mass: mass / BALL_KG,
      gravity: ball.ownGravity ? Object.freeze([ball.gravityX, ball.gravityY, ball.gravityZ] as const) : null,
      bounce,
      grip,
    }
  }

  /** The balls that are squeezed: the solver holds them, or a part that the game leads may not push harder. A ball that a part holds is none of them. */
  jammed(): readonly number[] {
    // Asked in each step, and most steps have none: a new list each time would be garbage.
    let ids: number[] | null = null
    for (let place = 0; place < this.names.length; place++) {
      const { held, squeezedBy } = this.inSolver(place)
      if (!held && squeezedBy < 0) continue
      const names = this.names[place]!
      if (names && !names.held) (ids ??= []).push(names.id)
    }
    return ids ?? NONE
  }

  /** Numbers of the solids that this ball passes now. None without a ball. */
  passedBy(id?: number): readonly number[] {
    return id === undefined ? NONE : this.inSolver(this.placeOf(id)).passing
  }

  letPass(id: number, solid: number): void {
    letPass(this.inSolver(this.placeOf(id)), solid)
  }

  goesThrough(id: number, other: number): boolean {
    return this.inSolver(this.placeOf(id)).through.includes(this.placeOf(other))
  }

  /** A ball that a ball at this place would be in, by more than `near`. `who`: the ball itself, or what a new one will be. It does not count, and neither do those that it goes through. Without it, all count. */
  inPlace([x, y, z]: XYZ, radius: Mm, near: Mm, who?: number | Partial<Wishes>): Ball | undefined {
    const { tag = '', ignores = [] } = typeof who === 'object' ? who : {}
    // Not `seen`: after each change, that makes a new object for each ball, and almost all of them are far away.
    const found = this.names.findIndex((names, place) => {
      if (!names || names.id === who) return false
      const other = this.inSolver(place)
      if (!(lengthOf(minus([other.x / M, other.y / M, other.z / M], [x, y, z])) < other.radius / M + radius - near)) return false
      return !who || !(typeof who === 'number' ? this.goesThrough(who, names.id) : ignoreEachOther({ tag, ignores }, names))
    })
    return found < 0 ? undefined : this.at(found)
  }

  placeOf(id: number): number {
    const place = this.places.get(id)
    if (id && typeof id === 'object') no('unknown-id', 'A ball', 'its id is an object', 'use the number that `add` returned')
    if (place === undefined)
      no(
        'unknown-id',
        `Ball ${id}`,
        'it is not in this world',
        typeof id === 'number'
          ? 'use an id from `balls`, and forget it after `remove`'
          : 'use the number that `add` returned. A solid goes somewhere else with `jump`',
      )
    return place
  }

  /** After each step, and after a change of a place or size between two steps. */
  look(): void {
    if (this.leaving.length > 0) this.leaving = endWhoIsApart(this.world, this.leaving)
    this.haveMoved()
  }

  /** After a change of who is in this place, or of whom it ignores. */
  private lookAt(place: number): void {
    this.leaving = updateWhoGoesThrough(this.world, this.names, place, this.leaving)
    this.haveMoved()
  }

  /** The first ball whose place, speed, or spin is no number any more. */
  broken(): Ball | undefined {
    for (let place = 0; place < this.names.length; place++) {
      const { x, y, z, vx, vy, vz, wx, wy, wz } = this.inSolver(place)
      if (!Number.isFinite(x + y + z + vx + vy + vz + wx + wy + wz) && this.names[place]) return this.at(place)
    }
    return undefined
  }

  /** A game with a `force`, or one that draws each step, needs a new list each time. With `flatMap`, that took almost twice as long. */
  private makeList(): Ball[]
  private makeList(show: (ball: Ball) => Shown): Shown[]
  private makeList(show?: (ball: Ball) => Shown): Shown[] {
    const list: Shown[] = []
    for (let place = 0; place < this.names.length; place++)
      if (this.names[place]) this.order[place] = list.push(this.shownAt(place, show)) - 1
    return list
  }

  private shownAt(place: number, show?: (ball: Ball) => Shown): Shown {
    const ball = this.at(place)
    return Object.freeze(show ? show(ball) : ball)
  }

  save(): SavedBalls {
    return { names: copyOf(this.names), nextId: this.nextId }
  }

  /** The solver loads places and speeds itself. */
  load({ names, nextId }: SavedBalls): void {
    this.names = copyOf(names)
    dropEmptyEnd(this.names)
    this.places = new Map(this.names.flatMap((one, place) => (one ? [[one.id, place]] : [])))
    this.nextId = nextId
    this.leaving = []
    this.world.balls.forEach((_, place) => this.lookAt(place))
    this.haveMoved()
  }

  /** What the solver knows of the ball in this place. */
  private inSolver(place: number): SolverBall {
    return this.world.balls[place]!
  }

  private forgetContacts(place: number): void {
    const ball = Object.assign(this.inSolver(place), { lastPart: -1, carrierPart: -1, held: false })
    forgetHops(ball)
    for (const contact of this.world.contacts) if (contact.ball === place || contact.other === place) clearLastPush(contact)
  }
}
