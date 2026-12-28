// Fixed numbers of the solver. Units: meters, kilograms, seconds, radians.
// Settings that a game may change are fields of SolverWorld (world.ts), not here.
// All of them are chosen: none is a measured value of a real thing. The tests check what the engine does with them.

/** A ball this close to a surface counts as touching it. Chosen: far more than a rounding error, and far less than anybody sees. */
export const TOUCH = 1e-8

/** Two sides whose directions have at least this cosine carry a ball one after the other. Chosen: 20 rounds of a joint solve are enough for larger angles. */
export const IN_LINE = 0.9

/** "Never" for times and "no limit" for places. Not Infinity, because Infinity is lost in a saved JSON file. */
export const FAR = 1e9

/** Contacts closer than this at the end of a step are remembered for the next step. */
export const REMEMBER = 2e-5

/** On a hollow curve the ball follows short straight pieces. This is the longest one, as an angle (radians) and as a time. */
export const LONGEST_BEND_ANGLE = 0.2
/** Half a step. */
export const LONGEST_BEND_TIME = 1 / 480

/** While a ball lies on a moving part, the motor works at least this often. An 8th of a step. A touch aims at the middle of the tick, see curve.ts. Without that, coarser pieces make shots less exact. */
export const FINEST_MOTOR_TICK = 1 / 1920

/**
 * A press can cut a step in pieces. A shorter one than this, in seconds, is none, because sums of times are not exact. Chosen: a tenth less than a nanosecond, so
 * that rounding never joins two presses that a game gives a nanosecond apart. After a wait of a day, a time in steps is rounded by up to 0.008 nanoseconds.
 */
export const SHORTEST_PIECE = 0.9e-9

/** After this many contacts of one ball at the same moment, all contacts around it are solved together. */
export const CONTACTS_BEFORE_JOINT_SOLVE = 3
/** As long as each of them bounces, there may be more: a joint solve has no bounce, so a fast ball would stop in a symmetric corner. */
export const BOUNCES_BEFORE_JOINT_SOLVE = 12

/** Sooner, if they did not bounce: a ball that is pressed by one thing into the next would go to and fro between them. */
export const RESTS_BEFORE_JOINT_SOLVE = 2

/** After this many contacts of one ball at the same moment, the ball is held until the next step. It would never come to rest. */
export const CONTACTS_BEFORE_HOLD = 24

/** Contacts closer together in time than this belong to the same moment. */
export const SAME_MOMENT = 1e-6

/** What two balls do when they hit each other, as long as a game does not say something else. Measured with steel balls of
 * 25 mm that rolled into each other: 0.92 and 0.14, each +-0.02 (A. Domenech, 2008). The friction is rounded to 0.15. */
export const BALL_BOUNCE = 0.92
export const BALL_FRICTION = 0.15
