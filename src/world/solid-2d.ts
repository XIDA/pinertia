// Gives a solid of a 2D world its heights: a layer is a height, and its walls are so high that nothing ends in between. What needs a height itself is refused.
import type { Layer, Layers, Motion2D, Sensor2D, Shape2D, Solid2D } from '../base/api-2d.ts'
import type { Motion, Sensor, Shape, Solid } from '../base/api.ts'
import type { Mm, XY, XYZ } from '../base/units.ts'
import { no } from '../base/errors.ts'
import { checkBasics, checkFields, checkLayer, checkMotionKind, checkObject, checkPair, MOST_LAYERS } from './check.ts'

/** From one layer to the next. Each height comes back from meters with the same bits. */
const APART: Mm = 1e10
/** So far a wall goes up and down from its layer. Nothing that a world takes is so long as this, so nobody meets an end of it or the next layer. */
const REACH: Mm = 4e9

// Not -0, which layer -0 would give.
export const heightOf = (layer: Layer): Mm => layer * APART + 0
export const layerAt = (z: Mm): Layer => Math.round(z / APART) + 0
export const up = ([x, y]: XY, z = 0): XYZ => [x, y, z]

type Heights = readonly [bottom: Mm, top: Mm]

/** Layers beside each other are one body, so a ball that changes between them finds no edge. */
function heightsOf(who: string, layer: Solid2D['layer']): Heights[] {
  if (layer === undefined) return [[heightOf(-MOST_LAYERS) - REACH, heightOf(MOST_LAYERS) + REACH]]
  const layers = Array.isArray(layer) ? [...(layer as readonly Layer[])] : [layer as Layer]
  if (layers.length === 0) no('bad-input', who, 'its list of layers is empty', 'name one, or leave out `layer` for all of them')
  layers.forEach((one) => checkLayer(who, one))
  layers.sort((a, b) => a - b)
  const twice = layers.find((one, i) => one === layers[i + 1])
  if (twice !== undefined) no('bad-input', who, `its list has the layer ${twice} twice`, 'name each layer once')
  const [starts, ends] = [-1, 1].map((side) => layers.filter((one) => !layers.includes(one + side)))
  return starts!.map((start, i) => [heightOf(start) - REACH, heightOf(ends![i]!) + REACH])
}

/** The same solid with heights. An error tells what a 2D world does not have, or what has a wrong count of numbers. All else is for `checkSolid`. */
export function withHeights(given: Solid2D | Sensor2D): Solid | Sensor {
  const who = checkBasics(given)
  const { layer, ...solid } = given
  const { shapes, motion } = solid
  const heights = heightsOf(who, layer)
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
  if ((shape as Layers).layer !== undefined)
    no('bad-input', who, 'one of its shapes has a `layer`', 'write it beside `shapes`: it belongs to the whole solid')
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
  checkFields(who, motion.is, motion, true)
  if (motion.is === 'slide') {
    checkPair(who, 'its direction', motion.along)
    return { ...motion, along: up(motion.along) }
  }
  checkPair(who, '`at` of its motion', motion.at)
  const at = up(motion.at)
  if (motion.is !== 'pushed') return { ...motion, at }
  if (motion.brake) noBrake(who)
  return { ...motion, at, brake: 0 }
}
