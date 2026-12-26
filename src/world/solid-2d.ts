// Gives a solid of a 2D world its heights: a layer is a height, and its walls are so high that nothing ends in between. What needs a height itself is refused.
import type { Layer, Motion2D, Sensor2D, Shape2D, Solid2D } from '../base/api-2d.ts'
import type { Motion, Sensor, Shape, Solid } from '../base/api.ts'
import type { Mm, XY, XYZ } from '../base/units.ts'
import { no } from '../base/errors.ts'
import {
  checkBasics,
  checkFields,
  checkLayer,
  checkMotionKind,
  checkObject,
  checkOwned,
  checkPair,
  MOST_LAYERS,
} from './check.ts'

/** From one layer to the next. Chosen: more than twice `REACH`, and each height comes back from meters with the same bits. */
const APART: Mm = 1e10
/** So far a wall goes up and down from its layer. Chosen: nothing that a world takes is so long as this, so nobody meets an end of it or the next layer. */
const REACH: Mm = 4e9

// Not -0, which layer -0 would give.
export const heightOf = (layer: Layer): Mm => layer * APART + 0
export const layerAt = (z: Mm): Layer => Math.round(z / APART) + 0
/** By their places, because `force` answers for each ball in each step, and taking a list apart costs a third more there. */
export const up = (pair: XY, z = 0): XYZ => [pair[0], pair[1], z]

type Heights = readonly [bottom: Mm, top: Mm]

/** Layers beside each other are one body, so a ball that changes between them finds no edge. */
function heightsOfLayers(who: string, layer: Solid2D['layer']): Heights[] {
  if (layer === undefined) return [[heightOf(-MOST_LAYERS) - REACH, heightOf(MOST_LAYERS) + REACH]]
  const layers = Array.isArray(layer) ? [...(layer as readonly Layer[])] : [layer as Layer]
  layers.forEach((one) => checkLayer(who, one))
  if (layers.length === 0 || new Set(layers).size < layers.length)
    no('bad-input', who, `its layers are [${layers}]`, 'name one or more, each once, or leave out `layer` for all of them')
  layers.sort((a, b) => a - b)
  const [starts, ends] = [-1, 1].map((side) => layers.filter((one) => !layers.includes(one + side)))
  return starts!.map((start, i) => [heightOf(start) - REACH, heightOf(ends![i]!) + REACH])
}

/** The same solid with heights. An error tells what a 2D world does not have, or what has a wrong count of numbers. All else is for `checkSolid`. */
export function withHeights(given: Solid2D | Sensor2D): Solid | Sensor {
  const who = checkBasics(given)
  checkOwned(who, given.sensor ? 'sensor' : 'solid', given, true)
  const { layer, ...solid } = given
  const { shapes, motion } = solid
  const heights = heightsOfLayers(who, layer)
  checkFields(who, solid.sensor ? 'sensor' : 'solid', solid, true)
  shapes.forEach((shape) => checkShape(who, shape))
  if (motion?.is === 'pushed') {
    if (Array.isArray(layer))
      no('bad-input', who, 'it is pushed, and has a list of layers', 'give one `layer`, or leave it out for all of them')
    if ((solid as Solid2D).brake) noBrake(who)
  }
  return {
    ...solid,
    ...(motion && { motion: motionOf(who, motion) }),
    shapes: shapes.flatMap((shape) => heights.map(([bottom, top]): Shape => ({ ...shape, bottom, top }))),
  } as Solid | Sensor
}

function checkShape(who: string, shape: Shape2D): void {
  checkObject(who, 'one of its shapes', shape)
  const kind = shape.is
  if (!['wall', 'arc', 'block'].includes(kind))
    no(
      'bad-input',
      who,
      `a 2D world has no shape "${kind}"`,
      'use wall, arc, or block, and a `layer` for what lies above something else',
    )
  checkFields(who, kind, shape, true)
}

function noBrake(who: string): never {
  return no('bad-input', who, 'it is pushed and has a `brake`, but in a 2D world it slides on nothing', 'slow it with `pull`')
}

function motionOf(who: string, motion: Motion2D): Motion {
  checkMotionKind(who, motion)
  checkOwned(who, motion.is, motion, true)
  // A 2D world knows the only brake that a pushed solid can have.
  const { brake = 0 } = motion as { brake?: number }
  const all = motion.is === 'pushed' ? { ...motion, brake } : motion
  checkFields(who, motion.is, all, true)
  if (motion.is === 'slide') {
    checkPair(who, 'its direction', motion.along)
    return { ...motion, along: up(motion.along) }
  }
  checkPair(who, '`at` of its motion', motion.at)
  const at = up(motion.at)
  if (brake && motion.is === 'pushed') noBrake(who)
  return { ...all, at } as Motion
}
