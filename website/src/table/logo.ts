// The logo as solids. It is drawn only from strokes with round ends, and that is what a `wall` and an `arc` are.
import type { Shape, XY } from 'pinertia'

/** The size of the picture docs/logo-light.svg, and half of the thickness of its strokes. */
export const LOGO = { width: 315, height: 104, r: 4.5 } as const
/** In units of the logo: the dot of the last i, where a new ball comes from, and its home in the open bow of the P. */
export const LAST_DOT = { at: [257, 40], r: 5.5 } as const
export const HOME = { at: [29, 73.5], r: 10 } as const

export const LETTERS = ['P', 'i', 'n', 'e', 'r', 't', 'i2', 'a'] as const
export type Letter = (typeof LETTERS)[number]

/** Where the logo lies: `scale` in mm for each of its units, and the place of its upper left corner. Its y points down. */
export interface LogoPlace {
  readonly scale: number
  readonly left: number
  readonly top: number
}

export const onTable = ({ scale, left, top }: LogoPlace, [x, y]: readonly [number, number]): XY => [left + x * scale, top - y * scale]

/** The strokes of each letter, as in the picture: a line through points, or a part of an ellipse from one angle on to the left. */
type Stroke =
  | { readonly line: readonly (readonly [number, number])[] }
  | { readonly at: readonly [number, number]; readonly rx: number; readonly ry: number; readonly start: number; readonly sweep: number }

const line = (...points: (readonly [number, number])[]): Stroke => ({ line: points })
const round = (x: number, y: number, rx: number, ry: number, start: number, sweep: number): Stroke => ({ at: [x, y], rx, ry, start, sweep })

const STROKES: Readonly<Record<Letter, readonly Stroke[]>> = {
  P: [line([12, 90], [12, 38], [33.5, 38]), round(33.5, 55, 17, 17, -43.5, 133.5)],
  i: [line([71, 90], [71, 58])],
  n: [line([92, 90], [92, 58]), round(105, 71, 13, 13, 0, 180), line([118, 71], [118, 90])],
  e: [line([139, 74], [169, 74]), round(154, 74, 15, 16, 0, 314)],
  r: [line([190, 90], [190, 58]), round(204, 72, 14, 14, 86, 94)],
  t: [line([228, 44], [228, 80]), round(238, 80, 10, 10, 180, 90), line([219, 58], [238, 58])],
  i2: [line([257, 90], [257, 58])],
  a: [line([303, 90], [303, 58]), round(288.5, 74, 14.5, 16, 0, 360)],
}

/** The shapes of a letter that stands `height` mm high. */
export function letterShapes(letter: Letter, place: LogoPlace, height: number): Shape[] {
  const { scale } = place
  const upright = { thick: 2 * LOGO.r * scale, top: height }
  return STROKES[letter].map((stroke): Shape => {
    if ('line' in stroke) return { is: 'wall', path: stroke.line.map((point) => onTable(place, point)), ...upright }
    const { at, rx, ry, start, sweep } = stroke
    if (rx === ry) return { is: 'arc', at: onTable(place, at), radius: rx * scale, start, sweep, ...upright }
    // An ellipse is no shape of the engine, but a line with many points is close enough: it is less than 0.2 mm off.
    const pieces = Math.ceil(sweep / 12)
    const path = Array.from({ length: pieces + 1 }, (_, i): XY => {
      const angle = ((start + (sweep * i) / pieces) * Math.PI) / 180
      return onTable(place, [at[0] + rx * Math.cos(angle), at[1] - ry * Math.sin(angle)])
    })
    return { is: 'wall', path, ...upright }
  })
}
