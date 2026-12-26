# Crowds

**No game uses this yet.** It is a trial in this repository: switched off, not in the package, and not on the website.

A crowd is a pile of more than 20 balls. Today's way finds the exact moment of each touch, and in a pile each touch solves the
whole pile again: 100 balls that fall into a tray meet 20,000 times in 5 seconds. A crowd is solved only four times in a step, for
everything that will meet until the next time.

**It is switched off.** No game can switch it on, the main entry does not load it, and the package does not hold it. Tests and
measurements put it into `crowdsIn`, see [world.ts](../src/solver/world.ts). `node --import ./test/crowds-on.ts --test <files>`
plays any test with crowds.

## How it works

- [crowd.ts](../src/solver/crowd.ts) decides at the start of each step who belongs together, and gives each ball its way for this
  step. Up to 20 balls, balls of very different mass, and piles that lie still keep the exact way, to the last bit.
- [crowd-lists.ts](../src/solver/crowd-lists.ts) lists the pairs that may meet, and the walls and movers nearby.
- [crowd-solve.ts](../src/solver/crowd-solve.ts) solves them in four parts: it moves apart what is inside of each other, without a
  speed. It lets fast pairs bounce one after the other. It solves all contacts together in rounds, in which nothing bounces. It
  tells the game each touch.
- What comes from outside is still an event at its exact moment: a ball that hits the crowd, a wall, a mover. So no ball goes
  through a wall.

## What it brings

The same seeds in turns with the exact way, on a PC with other work. A visit is one look at a contact, and no other work changes
its count. `node --test test/crowd.test.ts` holds the limits.

| Scene                                                             | Visits | Time | Slowest 1 of 100 steps |
| ----------------------------------------------------------------- | ------ | ---- | ---------------------- |
| 100 equal balls fall into an upright tray (3 games)               | -43%   | -50% | 14.5 to 3.0 ms         |
| 200 of them (2 games)                                             | -67%   | -78% | 67 to 6.3 ms           |
| 100 balls of three sizes (2 games)                                | -61%   | -67% | 24 to 4.2 ms           |
| 100 balls in a funnel over two flippers that shake them (3 games) | -50%   | -53% | 26 to 4.2 ms           |
| 40 of them (3 games)                                              | -23%   | -9%  | 5.4 to 2.7 ms          |
| 40 balls on flippers (4 games)                                    | -30%   | -18% | 3.6 to 1.8 ms          |
| 100 balls on a disc that turns (2 games)                          | -25%   | -12% | 12.2 to 13.0 ms        |
| 100 balls spread over 30 flippers (8 games)                       | +8%    | +6%  | 3.7 to 3.4 ms          |

A lid that presses 80 to 121 balls, also for 5 seconds, leaves them at most 0.16 mm deep in each other, and the slowest step takes
5 to 29 ms, and 81 to 133 in the exact way.

## What is not good yet

- **Loose groups on many flippers** cost about 6% more, also where nearly no crowd begins. A part of that is the search for groups
  in each step.
- **A flipper that pushes a row of balls** gives some of them more speed in a frame than in the exact way, without a hit that the
  game hears: more than 0.3 m/s for 15 of 16,656 balls in a frame, and for 1 of 16,596 in the exact way.
- **100 falling balls** touch 28% more often, so a game may hear more hits.
- **About 2% of all first touches** differ from those of the exact way. A pile spreads a push over many balls, so some pairs meet
  slower than the game hears. The exact way differs as much from itself with other limits. So one test in `test/piles.test.ts`
  passes or fails by chance with crowds.
- **Not measured:** a phone, a browser, and shapes, gates, or bends inside of a pile.
