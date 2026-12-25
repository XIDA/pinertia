// The units of the engine. x points right, y up the table (away from the player), and z up from the floor.

/** Length in millimeters. */
export type Mm = number
/** Angle in degrees: 0 points right, 90 up the table. Turning to the left is positive. */
export type Degrees = number
/** Speed in meters per second. 1 m/s moves a ball by 1 mm in 1 ms. */
export type Speed = number
/** Acceleration in meters per second, per second. */
export type Acceleration = number
/** Time in seconds. */
export type Seconds = number
/** A point in mm, seen from above. In a 2D world also a direction, a speed in m/s, or an acceleration in m/s². */
export type XY = readonly [x: Mm, y: Mm]
/** A point with height in mm, or a direction, speed, or acceleration in space. Only in 3D: a 2D world takes `XY` in its place. */
export type XYZ = readonly [x: number, y: number, z: number]
