// Which public name stands on which page of the API. The words themselves come from the comments in the source.
export interface ApiPage {
  readonly path: string
  readonly title: string
  readonly description: string
  readonly words: string
  readonly names: readonly string[]
}

export const API_PAGES: readonly ApiPage[] = [
  {
    path: 'api',
    title: 'pinertia',
    description: 'What the package exports: createWorld, the numbers of the engine, and its errors.',
    words:
      'The main entry of the package. Lengths are in mm, speeds in m/s, accelerations in m/s², angles in degrees, times in seconds, and weights in steel balls.',
    names: [
      'createWorld',
      'WorldOptions',
      'slope',
      'STEPS_PER_SECOND',
      'limits',
      'PinertiaError',
      'ErrorCode',
      'behavior',
      'version',
    ],
  },
  {
    path: 'api/world',
    title: 'World',
    description: 'Every call and field of a Pinertia world: steps, solids, balls, events, questions, and saves.',
    words: '',
    names: ['World'],
  },
  {
    path: 'api/solids',
    title: 'Solids',
    description: 'Solids with their shapes, motions, and materials.',
    words: 'Everything that is not a ball. You give a [`Solid`](#solid) to [`put`](%BASE%/api/world/#put).',
    names: [
      'Solid',
      'Sensor',
      'AnySolid',
      'Shape',
      'Road',
      'RoadPiece',
      'lineOf',
      'RoadPoint',
      'Motion',
      'Bounce',
      'Kick',
      'Answer',
      'Pose',
      'PoseNow',
    ],
  },
  {
    path: 'api/balls',
    title: 'Balls',
    description: 'What a ball is, and what you can give it.',
    words:
      'You give a [`NewBall`](#newball) to [`add`](%BASE%/api/world/#add), and read each [`Ball`](#ball) from [`balls`](%BASE%/api/world/#balls).',
    names: ['Ball', 'NewBall', 'BallState', 'BallSize', 'OwnValues'],
  },
  {
    path: 'api/events',
    title: 'Events and answers',
    description: 'What a step reports, and what the questions of a world return.',
    words:
      'What [`hits`](%BASE%/api/world/#hits), [`crossings`](%BASE%/api/world/#crossings), [`ballHits`](%BASE%/api/world/#ballhits), [`pushedHits`](%BASE%/api/world/#pushedhits), [`ahead`](%BASE%/api/world/#ahead), and [`save`](%BASE%/api/world/#save) give you.',
    names: ['Hit', 'Crossing', 'BallHit', 'PushedHit', 'Ahead', 'SavedWorld', 'LoadOptions'],
  },
  {
    path: 'api/units',
    title: 'Units',
    description: 'The small types for lengths, speeds, angles, times, and points.',
    words: 'Names for numbers and points, so that a type says its unit.',
    names: ['Mm', 'Degrees', 'Speed', 'Acceleration', 'Seconds', 'XY', 'XYZ'],
  },
  {
    path: 'api/play',
    title: 'pinertia/play',
    description: 'Play makes the steps that are due for a frame, and says where to draw everything between two steps.',
    words: 'An entry of its own, for a game that draws. See [Draw between two steps](%BASE%/guide/draw-between-two-steps/).',
    names: ['Play', 'Quaternion'],
  },
  {
    path: 'api/testing',
    title: 'pinertia/testing',
    description: 'A judge with its own geometry that finds a ball inside of a solid, for tests of games.',
    words: 'An entry of its own, for tests. It is slow, and a game never loads it.',
    names: ['Watch', 'WatchOptions', 'Stuck', 'StuckOptions', 'insideStep', 'MomentInStep', 'gapTo'],
  },
]

export const WORLD_PARTS: readonly { readonly title: string; readonly words: string; readonly names: readonly string[] }[] = [
  { title: 'Time', words: '', names: ['step', 'save', 'load'] },
  { title: 'Rules for all balls', words: '', names: ['gravity', 'ballBounce', 'ballGrip', 'force'] },
  { title: 'All solids', words: '', names: ['solids', 'put', 'remove', 'switch', 'isOn', 'moved', 'where', 'blocked'] },
  { title: 'Moving solids', words: '', names: ['power', 'isPowered', 'aim', 'carry', 'pull', 'jump'] },
  { title: 'All balls', words: '', names: ['balls', 'ball', 'add', 'place', 'push', 'hold', 'change'] },
  {
    title: 'What happened in the last step',
    words: '',
    names: ['hits', 'crossings', 'ballHits', 'pushedHits', 'freed', 'strained'],
  },
  {
    title: 'Questions',
    words: 'They change nothing, and also work inside of `decide` and `force`.',
    names: ['isFree', 'room', 'ahead', 'fit', 'touching'],
  },
]
