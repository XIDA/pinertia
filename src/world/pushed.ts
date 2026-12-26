// The solids that balls push. In the solver, each one is a ball with an outline, in the same list as the balls.
import type { PoseNow, Sensor, Solid, PushedHit } from '../base/api.ts'
import type { Mm, Speed, XY, XYZ } from '../base/units.ts'
import { REST_SPEED } from '../base/limits.ts'
import { checkWithin } from './check.ts'
import { heightsOf, type Block } from './geometry.ts'
import { BALL_KG } from './movement.ts'
import { NEAR, type PlacedSolid, type SavedSolids, type Solids } from './solids.ts'
import { forgetContactsOf, meetAnew } from '../solver/contacts.ts'
import { forgetHops } from '../solver/hops.ts'
import { largestShare, lossOf } from '../base/rubber.ts'
import { levelWith } from '../solver/obstacle.ts'
import { cornersOf, growsLike, type Outline } from '../solver/outline.ts'
import { passes } from '../solver/shape-room.ts'
import { roomBetween } from '../solver/shape-overlap.ts'
import { canTouchWith, meet, meeting } from '../solver/shape-touch.ts'
import { emptyPlace, takePlace } from '../solver/places.ts'
import { ballIn, noSave, type SavedGame } from '../solver/save.ts'
import { Ball, type Part, type SolverWorld } from '../solver/world.ts'
import { dot, times } from '../base/vectors.ts'

const M = 0.001
/** Two hits or touches of the same two from directions that are closer than 45 degrees come from one side: this is the cosine. */
export const SAME_SIDE = 0.7

/** Its id, its place in the list of the solver, and what a game asked for before the save, for the step after it. */
export type SavedPushed = { readonly id: string; readonly place: number; readonly pulls: readonly XY[] }[]

/** One touch, as the first of the two hears it. */
interface Pair {
  readonly solid: PlacedSolid
  readonly other: PlacedSolid
  readonly speed: Speed
  readonly at: number
  readonly place: XYZ
  readonly away: XYZ
}

/** The solver holds it, or a part that the game leads may not push it harder. */
const isSqueezed = ({ active, held, squeezedBy }: Ball): boolean => active && (held || squeezedBy >= 0)

const NONE: readonly PlacedSolid[] = []

export class Pushed {
  private readonly world: SolverWorld
  private readonly solids: Solids
  /** By their places in `world.balls`. */
  private placed = new Map<number, PlacedSolid>()
  /** What the game asked for since the last step. */
  private pulls = new Map<PlacedSolid, XY[]>()
  private pairs: Pair[] = []
  /** Those that could not move in the step before. */
  private jammed: readonly Ball[] = []

  constructor(world: SolverWorld, solids: Solids) {
    this.world = world
    this.solids = solids
  }

  isOne(place: number): boolean {
    return this.placed.has(place)
  }

  /** The solid in this place of the solver. */
  at(place: number): PlacedSolid {
    return this.placed.get(place)!
  }

  /** After `solids.add`, which gives it a number. */
  add(placed: PlacedSolid): void {
    const { motion, shapes, bounce, grip } = placed.obstacle
    if (motion?.is !== 'pushed') return
    const { corners, round: r } = shapes[0] as Block
    const [low, high] = heightsOf(shapes[0] as Block)
    const [x, y] = [motion.at[0] * M, motion.at[1] * M]
    const own: Outline = {
      ...cornersOf(corners.map(([cornerX, cornerY]) => [cornerX * M - x, cornerY * M - y] as const)),
      r: r * M,
      low: low * M,
      high: high * M,
      brake: motion.brake,
      bounce: largestShare(bounce),
      loss: lossOf(bounce),
      friction: grip,
      owner: placed.number,
      grown: new WeakMap(),
    }
    // A game has many pins of one kind, and all of them need the same.
    const like = [...this.placed.values()].find(({ body }) => growsLike(body!.outline!, own))
    const outline: Outline = like ? { ...own, grown: like.body!.outline!.grown } : own
    const mass = motion.mass * BALL_KG
    const reach = outline.xs.reduce(
      (far, cornerX, i) => Math.max(far, Math.sqrt(cornerX * cornerX + outline.ys[i]! * outline.ys[i]!)),
      0,
    )
    const body = Object.assign(new Ball(), { outline, x, y, z: (outline.low + outline.high) / 2, radius: reach + outline.r })
    Object.assign(body, { mass, inverseMass: 1 / mass, justPlaced: false })
    const place = takePlace(this.world)
    this.placed.set(place, placed)
    this.world.balls[place] = body
    placed.body = body
  }

  remove(placed: PlacedSolid): void {
    if (!placed.body) return
    const place = this.placeOf(placed)
    this.forget(placed)
    this.pulls.delete(placed)
    this.placed.delete(place)
    this.world.balls[place] = emptyPlace()
    placed.body = null
  }

  switch(placed: PlacedSolid, on: boolean): void {
    if (!placed.body) return
    if (!on) this.forget(placed)
    placed.body.active = on
  }

  get hasAny(): boolean {
    return this.placed.size > 0
  }

  /** The first solid that is in the way of this one, if at least one of the two is pushed. `but` is the id of one that does not count. */
  inWay(placed: PlacedSolid, but?: string): PlacedSolid | undefined {
    if (placed.solid.sensor) return undefined
    const others = placed.body ? [...this.solids.all] : [...this.placed.values()]
    return others.find((other) => other !== placed && other.solid.id !== but && other.isObstacle && this.overlap(placed, other))
  }

  private overlap(a: PlacedSolid, b: PlacedSolid): boolean {
    // Most of them are far from each other, and an outline for each pair would take most of the time to build a table.
    if (a.body && b.body) return !this.isFar(a.body, b.body) && meet(a.body, b.body) < -NEAR * M
    const { body, parts } = a.body ? { body: a.body, parts: b.partIds } : { body: b.body!, parts: a.partIds }
    // Only a 'carried' solid lets one pass, see letting-go.ts.
    if (body.passing.includes((a.body ? b : a).number)) return false
    return (
      parts.some((id) => roomBetween(this.world, body, this.world.parts[id]!) < -NEAR * M) ||
      this.isFilledAround(body, a.body ? b : a)
    )
  }

  /** A filled solid has parts only along its outline. So if none of them is in the way, one corner tells if the whole shape is inside. */
  private isFilledAround({ x, y, outline }: Ball, placed: PlacedSolid): boolean {
    const { xs, ys } = outline!
    return placed.solid.shapes.some((shape) => {
      if (shape.is !== 'block') return false
      const [low, high] = heightsOf(shape)
      const level = levelWith(outline!, low * M, high * M)
      return !Number.isNaN(level) && placed.isFilledAt(times([x + xs[0]!, y + ys[0]!, level], 1 / M))
    })
  }

  private isFar(a: Ball, b: Ball): boolean {
    const reach = a.radius + b.radius
    return (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) > reach * reach
  }

  where({ body }: PlacedSolid): PoseNow {
    const { x, y, vx, vy, held } = body!
    return { at: [x / M, y / M], angle: 0, velocity: held ? [0, 0] : [vx, vy] }
  }

  /** An error if it would stand outside of its area there. */
  checkWithin({ solid }: PlacedSolid, [x, y]: XY, over?: Mm): void {
    const { at, within } = solid.motion as Extract<Solid['motion'], { is: 'pushed' }>
    checkWithin(solid.id, solid.shapes[0] as Block, within, [x - at[0], y - at[1]], over)
  }

  /** It forgets what it touched, stands still, and nothing pulls it. */
  jump(placed: PlacedSolid, [x, y]: XY): void {
    this.forget(placed)
    this.pulls.delete(placed)
    Object.assign(placed.body!, { x: x * M, y: y * M, vx: 0, vy: 0, held: false, squeezedBy: -1 })
  }

  push(placed: PlacedSolid, [x, y]: XYZ): void {
    const body = placed.body!
    body.vx += x
    body.vy += y
    meetAnew(this.world, this.placeOf(placed), x, y, 0)
  }

  /** In the next step, together with all other pulls. */
  pull(placed: PlacedSolid, [x, y]: XYZ): void {
    const pulls = this.pulls.get(placed)
    if (pulls) pulls.push([x, y])
    else this.pulls.set(placed, [[x, y]])
  }

  /** Before each step. */
  start(): void {
    // First of all, because the last one may be gone since the step before.
    if (this.pairs.length > 0) this.pairs = []
    if (!this.hasAny) return
    for (const [{ body }, pulls] of this.pulls) Object.assign(body!, { pullX: sumOf(pulls, 0), pullY: sumOf(pulls, 1) })
    this.jammed = [...this.placed.values()].map(({ body }) => body!).filter(isSqueezed)
  }

  /** A shape hits a part. Asked by the solver while the shape stands in at the touched place. */
  hitPart(place: number, other: PlacedSolid, speed: Speed, at: number, away: XYZ): void {
    const { x, y, z, radius } = this.world.balls[place]!
    const touched: XYZ = [x - away[0] * radius, y - away[1] * radius, z - away[2] * radius]
    this.report({ solid: this.at(place), other, speed, at, place: times(touched, 1 / M), away })
  }

  /** Two shapes hit each other. `meeting` says where. */
  hitOther(first: number, second: number, speed: Speed, at: number): void {
    const { nx, ny, nz, x, y, z } = meeting
    this.report({ solid: this.at(first), other: this.at(second), speed, at, place: times([x, y, z], 1 / M), away: [nx, ny, nz] })
  }

  /** The fastest touch of the same side of the same two stays. What only leans against something has the speed 0, see speedToReport(). */
  private report(pair: Pair): void {
    if (pair.speed <= REST_SPEED) return
    const same = this.pairs.findIndex(({ solid, other, away }) => {
      if (solid === pair.solid && other === pair.other) return dot(away, pair.away) > SAME_SIDE
      return solid === pair.other && other === pair.solid && dot(away, pair.away) < -SAME_SIDE
    })
    if (same < 0) this.pairs.push(pair)
    else if (pair.speed > this.pairs[same]!.speed) this.pairs[same] = pair
  }

  /** After each step. A pull lasts for one. */
  finish(): void {
    if (this.pulls.size === 0) return
    for (const { body } of this.pulls.keys()) Object.assign(body!, { pullX: 0, pullY: 0 })
    this.pulls.clear()
  }

  /** After each step, one for each of the two. None for those that are squeezed for longer than a step. */
  hits(): PushedHit[] {
    if (this.pairs.length === 0) return []
    const isJammed = ({ body }: PlacedSolid): boolean => body !== null && isSqueezed(body) && this.jammed.includes(body)
    const heard = this.pairs.filter(({ solid, other }) => !isJammed(solid) && !isJammed(other))
    return heard.flatMap(({ solid: a, other: b, speed, at, place, away }): PushedHit[] => {
      const told = { what: 'pushedHit' as const, speed, after: at, place }
      return [
        { ...told, solid: a.solid.id, other: b.solid.id, otherTag: b.solid.tag ?? '', away },
        { ...told, solid: b.solid.id, other: a.solid.id, otherTag: a.solid.tag ?? '', away: times(away, -1) },
      ]
    })
  }

  /** The solids that are squeezed now. */
  squeezed(): readonly PlacedSolid[] {
    return this.hasAny ? [...this.placed.values()].filter(({ body }) => isSqueezed(body!)) : NONE
  }

  /** Is it squeezed by this solid? A shape has no distance of its own to it, so the solver says it. */
  touchesPart({ body }: PlacedSolid, { partIds }: PlacedSolid, near: number): boolean {
    return partIds.some((id) => roomBetween(this.world, body!, this.world.parts[id]!) < near * M)
  }

  /** Its place or speed is not a number. */
  broken(): { readonly solid: Solid | Sensor; readonly isPulled: boolean } | undefined {
    if (!this.hasAny) return undefined
    const placed = [...this.placed.values()].find(({ body }) => !Number.isFinite(body!.x + body!.y + body!.vx + body!.vy))
    return placed && { solid: placed.solid, isPulled: this.pulls.has(placed) }
  }

  save(): SavedPushed {
    return [...this.placed].map(([place, placed]) => ({
      id: placed.solid.id,
      place,
      pulls: copyOf(this.pulls.get(placed) ?? []),
    }))
  }

  /** Before a load of the same solids. An error if the save has another size of one, or touches of it that its outline cannot have. */
  check(solids: SavedSolids, pushed: SavedPushed, engine: SavedGame): void {
    if (!this.hasAny) return
    const parts = new Map<number, Part>()
    for (const [id, , , , , partIds] of solids.solids)
      this.solids.get(id).partIds.forEach((own, i) => parts.set(partIds[i]!, this.world.parts[own]!))
    for (const { id, place } of pushed) {
      const { outline, mass, radius, z } = this.solids.get(id).body!
      const saved = ballIn(engine.balls[place]!)
      const fits = (part: number, corner: number): boolean => {
        const touched = parts.get(part)
        return !touched || canTouchWith(this.world, touched, outline!, corner)
      }
      if (
        !isNearly(saved.mass, mass) ||
        !isNearly(saved.radius, radius) ||
        saved.z !== z ||
        saved.inverseMass !== 1 / saved.mass ||
        saved.inverseInertia !== 0 ||
        !(engine.hops?.[place] ?? []).every(([part, corner]) => fits(part as number, corner as number)) ||
        !fits(saved.carrierPart, saved.carrierCorner) ||
        !engine.contacts.every(([ball, part, , corner]) => ball !== place || fits(part as number, corner as number))
      )
        noSave(`the size, the height, or a touch of ${id} does not fit its outline`)
    }
  }

  /** The solver has made new bodies and knows their places, speeds, and contacts. */
  load(saved: SavedPushed): void {
    this.pulls.clear()
    this.placed.clear()
    for (const { id, place, pulls } of saved) {
      const placed = this.solids.get(id)
      const { outline } = placed.body!
      placed.body = Object.assign(this.world.balls[place]!, { outline })
      this.placed.set(place, placed)
      if (pulls.length > 0) this.pulls.set(placed, copyOf(pulls))
    }
  }

  private placeOf({ body }: PlacedSolid): number {
    return this.world.balls.indexOf(body!)
  }

  /** Nothing knows any more that it touched this one, and no ball passes it. */
  private forget(placed: PlacedSolid): void {
    const { body, number } = placed
    forgetContactsOf(this.world, this.placeOf(placed))
    Object.assign(body!, { carrierPart: -1, passing: [] })
    forgetHops(body!)
    for (const ball of this.world.balls) if (passes(ball, body!)) ball.passing = ball.passing.filter((owner) => owner !== number)
  }
}

/** `Math.sin` of a game may give other last digits in another browser. */
const isNearly = (saved: number, own: number): boolean => Math.abs(saved - own) < 1e-6 * own

/** A save shares nothing with the game that goes on. */
const copyOf = (pulls: readonly XY[]): XY[] => pulls.map(([x, y]) => [x, y])

/** From the smallest to the largest, so that the order of the calls changes no bit. */
const sumOf = (pulls: readonly XY[], axis: 0 | 1): number =>
  pulls
    .map((pull) => pull[axis])
    .sort((a, b) => a - b)
    .reduce((sum, one) => sum + one, 0)
