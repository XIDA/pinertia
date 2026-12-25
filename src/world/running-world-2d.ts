// A 2D world: it stands before a running world and gives it the numbers that are missing. Each layer is a height there, and nothing ever leaves its height.
import type {
  Ahead2D,
  Ball2D,
  BallHit2D,
  BallState2D,
  Crossing2D,
  Asking,
  Growing,
  Hit2D,
  Layer,
  NewBall2D,
  OwnValues2D,
  PushedHit2D,
  Sensor2D,
  Solid2D,
  World2D,
  WorldOptions2D,
} from '../base/api-2d.ts'
import type {
  Ahead,
  Ball,
  BallHit,
  BallSize,
  Crossing,
  Hit,
  LoadOptions,
  NewBall,
  Pose,
  PoseNow,
  PushedHit,
  SavedWorld,
  Solid,
} from '../base/api.ts'
import type { Mm, Seconds, Speed, XY, XYZ } from '../base/units.ts'
import { no } from '../base/errors.ts'
import { isNormal } from '../base/math.ts'
import { checkFields, checkLayer, checkObject, checkPair, checkRadius, keepsItsKind, shown } from './check.ts'
import { copyOfSolid } from './copy.ts'
import { RunningWorld } from './running-world.ts'
import { heightOf, layerAt, up, withHeights } from './solid-2d.ts'

const cut = ([x, y]: XYZ | XY): XY => [x, y]
const frozen = (pair: XYZ | XY): XY => Object.freeze(cut(pair))

const ballIn2D = ({ id, tag, x, y, z, vx, vy, sz, radius, mass, held, gravity, bounce, grip, ignores }: Ball): Ball2D =>
  // One by one, as in Balls, because a spread leaves garbage.
  Object.freeze({
    id,
    tag,
    x,
    y,
    layer: layerAt(z),
    vx,
    vy,
    sz,
    radius,
    mass,
    held,
    gravity: gravity && frozen(gravity),
    bounce,
    grip,
    ignores,
  })

/** What stands in the place of a ball in a question. */
function askingOf(who: string, ball: number | Asking | undefined): Asking {
  if (typeof ball !== 'object') return ball === undefined ? {} : { ball }
  checkFields(who, 'asking', ball, true)
  if (ball.layer !== undefined) checkLayer(who, ball.layer)
  return ball
}

/** An event, or an answer of `ahead`. */
type Told = Hit | Crossing | PushedHit | BallHit | Ahead
type Told2D = Hit2D & Crossing2D & PushedHit2D & BallHit2D & Ahead2D
function toldIn2D(one: Told): Told2D {
  const { place, away, at } = one as Hit & Ahead
  return { ...one, place: cut(place), ...(away && { away: cut(away) }), ...(at && { at: cut(at) }) } as unknown as Told2D
}

/** The events of the last step, made when the game asks, and only once. */
function events(): (now: readonly Told[]) => readonly Told2D[] {
  let from: readonly Told[] = []
  let list: readonly Told2D[] = []
  return (now) => {
    // Most steps have none.
    if (now !== from) list = now.length === 0 ? (now as readonly never[]) : now.map(toldIn2D)
    from = now
    return list
  }
}

export class RunningWorld2D implements World2D {
  private readonly world: RunningWorld
  /** What the game gave, by id. */
  private readonly given = new Map<string, Solid2D | Sensor2D>()
  private shown: World2D['solids'] | null = null
  /** The list of the engine, and the same balls in 2D, each one made when somebody asks for it. */
  private seen: readonly Ball[] = []
  private twins: Ball2D[] = []
  private next = 0
  private list: readonly Ball2D[] = []
  private ownForce: World2D['force'] = null
  private seenGravity: World2D['gravity'] = frozen([0, 0])
  private readonly events = { hits: events(), crossings: events(), pushedHits: events(), ballHits: events() }

  constructor({ gravity = [0, 0], is2D: _, ...options }: WorldOptions2D) {
    this.world = new RunningWorld(options, false)
    this.gravity = gravity
  }

  get is2D(): true {
    return true
  }
  set is2D(_: true) {
    keepsItsKind()
  }

  get gravity(): World2D['gravity'] {
    const [x, y] = this.world.gravity
    if (x !== this.seenGravity[0] || y !== this.seenGravity[1]) this.seenGravity = frozen(this.world.gravity)
    return this.seenGravity
  }
  set gravity(gravity: World2D['gravity']) {
    checkPair('gravity', 'it', gravity)
    this.world.gravity = up(gravity)
  }
  get force(): World2D['force'] {
    return this.ownForce
  }
  set force(force: World2D['force']) {
    // By its name, so that `this` is this world in it, as in 3D.
    this.world.force =
      typeof force === 'function'
        ? (ball) => {
            const pull = this.ownForce!(this.twinOf(ball))
            if (pull === null) return null
            checkPair('force', `its answer for ball ${ball.id}`, pull, isNormal, 'bad-answer')
            return up(pull)
          }
        : force
    this.ownForce = force
  }
  get ballBounce(): number {
    return this.world.ballBounce
  }
  set ballBounce(share: number) {
    this.world.ballBounce = share
  }
  get ballGrip(): number {
    return this.world.ballGrip
  }
  set ballGrip(share: number) {
    this.world.ballGrip = share
  }

  /** Not `world.balls`, which looks each time whether a game has changed that list. Here, the list for the game is another one. */
  private look(): readonly Ball[] {
    const now = this.world['ballList'].seen
    if (now !== this.seen) {
      this.seen = now
      this.twins = []
    }
    return now
  }
  private twinAt(place: number): Ball2D {
    return (this.twins[place] ??= ballIn2D(this.seen[place]!))
  }
  private twinOf(ball: Ball): Ball2D {
    const now = this.look()
    // `force` asks for one after the other.
    if (now[this.next] !== ball) this.next = now.indexOf(ball)
    return this.twinAt(this.next++)
  }

  get balls(): readonly Ball2D[] {
    const now = this.look()
    let isRight = this.list.length === now.length
    for (let i = 0; i < now.length; i++) isRight = this.twinAt(i) === this.list[i] && isRight
    if (!isRight) this.list = this.twins.slice()
    return this.list
  }
  get solids(): World2D['solids'] {
    return (this.shown ??= Object.freeze(Array.from(this.world['solidList'].all, ({ solid }) => this.given.get(solid.id)!)))
  }
  get hits(): readonly Hit2D[] {
    return this.events.hits(this.world.hits)
  }
  get crossings(): readonly Crossing2D[] {
    return this.events.crossings(this.world.crossings)
  }
  get pushedHits(): readonly PushedHit2D[] {
    return this.events.pushedHits(this.world.pushedHits)
  }
  get ballHits(): readonly BallHit2D[] {
    return this.events.ballHits(this.world.ballHits)
  }
  get freed(): World2D['freed'] {
    return this.world.freed
  }
  get strained(): World2D['strained'] {
    const { strained } = this.world
    return strained && { ...strained, at: cut(strained.at) }
  }

  put(given: Solid2D | Sensor2D): void {
    const solid = withHeights(given) as Solid
    const own = copyOfSolid(given, Object.freeze) as Solid2D
    // Read from the copy, because it may be a method of a class. What is no function is for the check.
    const { decide } = own
    const asks: Solid['decide'] = (hit, ball) => own.decide!(toldIn2D(hit), ballIn2D(ball))
    this.world.put(decide ? { ...solid, decide: typeof decide === 'function' ? asks : decide } : solid)
    this.given.set(own.id, own)
    this.shown = null
  }
  remove(id: string | number): void {
    this.world.remove(id)
    if (typeof id === 'string') this.given.delete(id)
    this.shown = null
  }
  switch(id: string, on: boolean): boolean {
    return this.world.switch(id, on)
  }
  isOn(id: string): boolean {
    return this.world.isOn(id)
  }
  aim(id: string, q: number): void {
    this.world.aim(id, q)
  }
  carry(id: string, to: Pose): void {
    this.world.carry(id, to)
  }
  where(id: string): PoseNow {
    const { at, angle, velocity } = this.world.where(id)
    return { at: frozen(at), angle, velocity: frozen(velocity) }
  }
  pull(id: string, by: XY): void {
    checkPair(id, 'the pull', by, Number.isFinite)
    this.world.pull(id, up(by))
  }
  jump(id: string, to: Pose): void {
    this.world.jump(id, to)
  }
  power(id: string, on: boolean, after?: Seconds): void {
    this.world.power(id, on, after)
  }
  isPowered(id: string): boolean {
    return this.world.isPowered(id)
  }
  moved(id: string): number {
    return this.world.moved(id)
  }
  blocked(id: string): boolean {
    return this.world.blocked(id)
  }

  ball(id: number): Ball2D | null {
    const ball = this.world.ball(id)
    return ball && this.twinOf(ball)
  }
  add(ball: NewBall2D): number {
    return this.world.add(this.ballIn3D('A new ball', 'ball', ball, 0) as NewBall)
  }
  place(ball: number, to: BallState2D): void {
    this.world.place(ball, this.ballIn3D(`Ball ${ball}`, 'place', to, this.layerOf(ball)) as NewBall)
  }
  push(what: number | string, by: readonly [x: Speed, y: Speed]): void {
    checkPair(typeof what === 'string' ? what : `Ball ${what}`, 'the push', by)
    this.world.push(what, up(by))
  }
  change(ball: number, to: BallSize & OwnValues2D & { readonly layer?: Layer }): boolean {
    const change = this.ballIn3D(`Ball ${ball}`, 'change', to, 0)
    return this.world.change(ball, change, to.layer === undefined ? undefined : heightOf(to.layer))
  }
  hold(ball: number, on: boolean): boolean {
    return this.world.hold(ball, on)
  }
  private layerOf(ball: number): number {
    return layerAt(this.world['ballList'].get(ball).z)
  }

  /** Everything that says something of a ball, with all its numbers. `layer`: that of a ball that names none. */
  private ballIn3D(who: string, kind: 'ball' | 'place' | 'change', given: Partial<NewBall2D>, layer: number): Partial<NewBall> {
    checkObject(who, kind === 'change' ? 'its change' : 'it', given)
    const { gravity, ignores, ...others } = given
    // What may be null or empty is for the check of the engine.
    checkFields(who, kind, others, true)
    const { at, velocity, spin, layer: own = layer, ...rest } = others
    checkLayer(who, own)
    if (at !== undefined) checkPair(who, 'at', at)
    if (velocity !== undefined) checkPair(who, 'velocity', velocity)
    if (spin !== undefined && !isNormal(spin))
      no('bad-input', who, `its spin is ${shown(spin)}`, 'give one number, in degrees per second')
    if (gravity !== undefined && gravity !== null) checkPair(who, 'its gravity', gravity)
    if (rest.radius !== undefined) checkRadius(who, rest.radius)
    // A field that is undefined counts as missing.
    return {
      ...rest,
      at: at && up(at, heightOf(own)),
      velocity: velocity && up(velocity),
      spin: spin === undefined ? spin : [0, 0, spin],
      gravity: gravity && up(gravity),
      ignores,
    } as Partial<NewBall>
  }

  isFree(at: XY, radius: Mm, ball?: number | Asking): boolean {
    const asking = askingOf('isFree', ball)
    return this.world.isFree(this.asked('isFree', at, asking), radius, asking.ball)
  }
  room(at: XY, radius: Mm, ball?: number | Asking): Mm {
    const asking = askingOf('room', ball)
    return this.world.room(this.asked('room', at, asking), radius, asking.ball)
  }
  ahead(from: XY, by: XY, radius: Mm, ball?: number | Asking): Ahead2D | null {
    const asking = askingOf('ahead', ball)
    checkPair('ahead', 'the way', by)
    const found = this.world.ahead(this.asked('ahead', from, asking), up(by), radius, asking.ball)
    return found && toldIn2D(found)
  }
  fit(at: XY, radius: Mm, from?: Mm | Growing, except?: readonly string[]): XY | null {
    if (typeof from === 'object') checkFields('fit', 'growing', from, true)
    const { layer = 0, from: before } = typeof from === 'object' ? from : { from }
    checkLayer('fit', layer)
    const found = this.world.fit(this.asked('fit', at, { layer }), radius, before, except)
    return found && cut(found)
  }
  /** The place of a question, on the layer that is named or on that of the ball. */
  private asked(who: string, at: XY, { ball, layer = ball === undefined ? 0 : this.layerOf(ball) }: Asking): XYZ {
    checkPair(who, 'the place', at)
    return up(at, heightOf(layer))
  }
  touching(ball: number): readonly string[] {
    return this.world.touching(ball)
  }

  step(seconds?: never): void {
    this.world.step(seconds)
  }
  save(): SavedWorld {
    return this.world.save()
  }
  load(saved: SavedWorld, options?: LoadOptions): void {
    this.world.load(saved, options)
  }
}
