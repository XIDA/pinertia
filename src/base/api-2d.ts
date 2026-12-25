// The interface of a 2D world: the same calls as in api.ts, and the last number of each place, speed, and direction is missing. Only types.
import type {
  Ahead,
  Answer,
  Ball,
  BallHit,
  BallSize,
  Crossing,
  Hit,
  Motion,
  OwnValues,
  PushedHit,
  Sensor,
  Shape,
  Solid,
  World,
  WorldOptions,
} from './api.ts'
import type { Acceleration, Mm, Speed, XY } from './units.ts'

/** What lies above something else, as a bridge above a road: a whole number from -99 to 99. What has no layer in common never touches. */
export type Layer = number

/** Who asks, and where, in a question such as `isFree`. */
export interface Asking {
  /** Without it, the layer of the ball, or 0. */
  readonly layer?: Layer
  /** The id of the ball that asks. It is not in its own way. */
  readonly ball?: number
}

/** For `fit`: where, and what grew there. */
export interface Growing {
  /** Normally 0. */
  readonly layer?: Layer
  /** The radius of the ball before. Without it, it did not grow. */
  readonly from?: Mm
}

type Wall = Extract<Shape, { is: 'wall' }>
type Arc = Extract<Shape, { is: 'arc' }>
type Block = Extract<Shape, { is: 'block' }>

/**
 * A shape of a 2D world. It has no `bottom` and no `top`. A `block` is filled, may stand still or slide, too, and then its outline may have dents:
 * no ball gets into it, and nothing starts in it.
 */
export type Shape2D = Omit<Wall, 'bottom' | 'top'> | Omit<Arc, 'bottom' | 'top'> | Omit<Block, 'bottom' | 'top'>

/** How a solid of a 2D world moves, see `Motion`. Everything turns around an axis that comes out of the plane, to the left. */
export type Motion2D =
  /** The game turns it with `aim`, and no ball can push it. */
  | {
      readonly is: 'turn'
      /** The place around which it turns. */
      readonly at: XY
    }
  /** The game moves it with `aim` along a direction of length 1. No ball can push it. */
  | {
      readonly is: 'slide'
      /** Its direction, of length 1. */
      readonly along: XY
    }
  /** The game leads it anywhere with `carry`, also while it turns. Only for the shape 'wall', and never a sensor. */
  | (Omit<Extract<Motion, { is: 'carried' }>, 'at'> & {
      /** Its middle while its shapes stand as given. */
      readonly at: XY
    })
  /** Balls push it. It has exactly one `block`, without a dent. */
  | (Omit<Extract<Motion, { is: 'pushed' }>, 'at' | 'brake'> & {
      /** Its middle while its block stands as given. */
      readonly at: XY
      /** Never more than 0, because it slides on no floor. Slow it with `pull`. */
      readonly brake?: 0
    })
  /** Its coil and balls move it: flippers, gates, and spinners. */
  | (Omit<Extract<Motion, { is: 'hinge' }>, 'at' | 'axis' | 'hang'> & {
      /** The place around which it turns. */
      readonly at: XY
    })

/** On which layers a solid or a sensor of a 2D world is. */
export interface Layers {
  /** One layer, or a list of them. Without it, it is on all layers. */
  readonly layer?: Layer | readonly Layer[]
}

/** One solid of a 2D world. It stops balls. Its `brake` slows a ball that rolls along it, as on the ground of a side view. */
export interface Solid2D extends Omit<Solid, 'shapes' | 'motion' | 'spinBrake' | 'decide'>, Layers {
  /** One or more. They may overlap, and together they are one solid. */
  readonly shapes: readonly Shape2D[]
  /** Without it, the solid never moves. */
  readonly motion?: Motion2D
  /** As in `Solid`: asked at the moment of the hit, and quick. Without it: 'bounce'. */
  readonly decide?: (hit: Hit2D, ball: Ball2D) => Answer
}

/** A sensor of a 2D world, see `Sensor`. It reports a ball on one of its layers. */
export interface Sensor2D extends Omit<Sensor, 'shapes' | 'motion' | 'brake' | 'spinBrake'>, Layers {
  /** One or more. Its blocks have no dent. */
  readonly shapes: readonly Shape2D[]
  /** Only 'turn' and 'slide'. Without it, the sensor never moves. */
  readonly motion?: Motion2D
}

type Missing<T> = T & { readonly isMissing: never }

/** A solid or a sensor, as in `World2D.solids`. What only a `Solid2D` has can be read from it, and is undefined for a sensor. */
export type AnySolid2D =
  Solid2D | (Sensor2D & { readonly [Name in Exclude<keyof Solid2D, keyof Sensor2D>]?: Missing<Solid2D[Name]> })

/** A ball of a 2D world at one moment, read only, see `Ball`. */
export interface Ball2D extends Omit<Ball, 'z' | 'vz' | 'sx' | 'sy' | 'gravity'> {
  /** On which layer it is. */
  readonly layer: Layer
  /** Its own gravity, or null: that of the world. */
  readonly gravity: XY | null
}

/** How a ball of a 2D world lies or flies. */
export interface BallState2D {
  /** Its middle. */
  readonly at: XY
  /** Without it, the ball has no speed. */
  readonly velocity?: XY
  /** In degrees per second, to the left. Without it, the ball does not turn. */
  readonly spin?: number
  /** Without it, a new ball is on layer 0, and `place` leaves a ball on its own. */
  readonly layer?: Layer
}

/** What a ball of a 2D world brings with it wherever it goes, see `OwnValues`. */
export interface OwnValues2D extends Omit<OwnValues, 'gravity'> {
  /** Its own gravity in place of that of the world, in m/s². Null, the normal value: it follows the world. */
  readonly gravity?: XY | null
}

/** A new ball of a 2D world. With only a place, it is a normal steel ball that lies still on layer 0. */
export interface NewBall2D extends BallState2D, BallSize, OwnValues2D {}

/** Where something happened in a 2D world. */
interface Place2D {
  /** Where it was. */
  readonly place: XY
}
interface PlaceAndWay2D extends Place2D {
  /** Direction away from the other thing, length 1. For 'enter' and 'pass', where the ball comes from, and for 'leave', where it goes: [0, 0] if it lies still. */
  readonly away: XY
}

/** A ball bounced from a solid in the last step, see `Hit`. */
export interface Hit2D extends Omit<Hit, 'place' | 'away'>, PlaceAndWay2D {}
/** A ball went into a sensor, out of it, or through a solid in the last step, see `Crossing`. */
export interface Crossing2D extends Omit<Crossing, 'place' | 'away'>, PlaceAndWay2D {}
/** Two solids hit each other in the last step, see `PushedHit`. */
export interface PushedHit2D extends Omit<PushedHit, 'place' | 'away'>, PlaceAndWay2D {}
/** Two balls hit each other in the last step, see `BallHit`. */
export interface BallHit2D extends Omit<BallHit, 'place'>, Place2D {}

/** The first thing in the way of a ball, see `Ahead`. Either `solid` or `ball` is null. */
export interface Ahead2D extends Omit<Ahead, 'at' | 'place' | 'away'>, PlaceAndWay2D {
  /** The middle of the ball at the moment of the hit. */
  readonly at: XY
}

/** What `createWorld` takes for a 2D world: `is2D`, or a gravity of two numbers. */
export type WorldOptions2D = Omit<WorldOptions, 'gravity' | 'is2D'> &
  (
    | {
        /** For a game seen from above without gravity. One with gravity says it with its two numbers. */
        readonly is2D: true
        /** Without it, [0, 0]. */
        readonly gravity?: readonly [Acceleration, Acceleration] | undefined
      }
    | {
        /** Two numbers make a 2D world: [0, -1.11] is a table that leans, and [0, -9.81] a view from the side. It stays 2D for ever. */
        readonly gravity: readonly [Acceleration, Acceleration]
        /** Not needed beside two numbers. */
        readonly is2D?: true
      }
  )

type Other =
  | ('is2D' | 'balls' | 'solids' | 'hits' | 'crossings' | 'pushedHits' | 'ballHits' | 'strained' | 'gravity' | 'force')
  | ('put' | 'pull' | 'ball' | 'add' | 'place' | 'push' | 'change' | 'isFree' | 'room' | 'ahead' | 'fit')

/**
 * A world without heights. Its calls are those of `World`, and each place, speed, and direction has two numbers in place of three. A third one is
 * refused, also a 0. `spin` is one number, a wall has no `bottom` and `top`, and `layer` says what lies above something else.
 */
export interface World2D extends Omit<World, Other> {
  /** True: this world has no heights. It never changes. */
  readonly is2D: true
  /** All balls as they are now. */
  readonly balls: readonly Ball2D[]
  /** All solids and sensors as they were put, see `World.solids`. */
  readonly solids: readonly AnySolid2D[]
  /** What balls bounced from in the last step, see `World.hits`. */
  readonly hits: readonly Hit2D[]
  /** Balls that went into or out of a sensor, or through a solid that let them pass, in the last step. */
  readonly crossings: readonly Crossing2D[]
  /** Hits of pushed solids with other solids in the last step, one entry for each of the two. */
  readonly pushedHits: readonly PushedHit2D[]
  /** Hits between two balls in the last step. */
  readonly ballHits: readonly BallHit2D[]
  /** Normally null, see `World.strained`. */
  readonly strained: {
    /** The id of the ball. */
    readonly ball?: number
    /** Where it waited. */
    readonly at: XY
  } | null
  /** For the whole world. Set both numbers at once: the list that it gives is frozen. */
  gravity: readonly [Acceleration, Acceleration]
  /** Extra acceleration for one ball: magnets, wind, air. See `World.force`. */
  force: ((ball: Ball2D) => XY | null) | null
  /**
   * Adds a solid or a sensor, or replaces the one with the same id, see `World.put`.
   * @throws `place-taken` if a ball or a 'pushed' solid is in its place, and `bad-input` if a field is wrong or missing. Then nothing changes.
   */
  put(solid: Solid2D | Sensor2D): void
  /** For 'pushed': this acceleration in the next step, in m/s². All calls before the step add up. */
  pull(id: string, by: readonly [x: Acceleration, y: Acceleration]): void
  /** The ball with this id as it is now, or null if it is not in the world. */
  ball(id: number): Ball2D | null
  /**
   * Puts a new ball into the world and returns its id, see `World.add`.
   * @throws `place-taken` if a solid or a ball is in its place, and `too-many-balls` if the world has `maxBalls` already. Then there is no new ball.
   */
  add(ball: NewBall2D): number
  /** Puts a ball somewhere else, where it lies still or gets a new speed and spin. An error if its place is taken, see `isFree`. */
  place(ball: number, to: BallState2D): void
  /** Adds to the speed of a ball at once, in m/s. Or to that of a 'pushed' solid. */
  push(what: number | string, by: readonly [x: Speed, y: Speed]): void
  /**
   * Gives a ball another layer, size, mass, tag, or other own values, see `World.change`. It keeps its speed and its spin, also on another layer.
   * Returns false and changes nothing if there is no room for it.
   */
  change(ball: number, to: BallSize & OwnValues2D & { readonly layer?: Layer }): boolean
  /** Is this place free for a ball of this size? For a ball, on its layer and without itself: the answer is that of `place`. Or for `{ layer: 1 }`. Without both, on layer 0. */
  isFree(at: XY, radius: Mm, ball?: number | Asking): boolean
  /** Free space around a ball of this size, up to the nearest solid on its layer, see `World.room`. */
  room(at: XY, radius: Mm, ball?: number | Asking): Mm
  /** What a ball of this size hits first on its layer if it goes straight from `from` by `by`, or null, see `World.ahead`. */
  ahead(from: XY, by: XY, radius: Mm, ball?: number | Asking): Ahead2D | null
  /** Where a ball of this size can lie, see `World.fit`. Null if it finds none. `from` is the ball as it was: its radius, or `{ layer: 1 }` for another layer than 0, there with a `radius` if it grew. */
  fit(at: XY, radius: Mm, from?: Mm | Growing, except?: readonly string[]): XY | null
}
