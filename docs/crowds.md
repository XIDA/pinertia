# Crowds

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

The same seeds, in turns with the exact way, on a PC with other work, 1200 steps with visits of contacts as the count that no
other work changes:

| Scene                                               | Visits | Time | Slowest 1 of 100 steps |
| --------------------------------------------------- | ------ | ---- | ---------------------- |
| 100 equal balls fall into an upright tray (4 games) | -50%   | -58% | 15.0 to 3.1 ms         |
| 200 of them (2 games)                               | -62%   | -75% | 69 to 7 ms             |
| 100 balls of three sizes (2 games)                  | -49%   | -59% | 32 to 7.7 ms           |
| 40 balls on flippers (4 games)                      | -32%   | -12% | 4.3 to 2.4 ms          |

## What is not good yet

- **A lid that comes down on 100 balls** leaves two of them up to 1.8 mm inside of each other. The goal is 0.5 mm.
- **100 balls on flippers** gain little or nothing, because each touch of a flipper is an event.
- **A ball that hits a lying crowd** goes on through it in another way than in the exact one: only two rounds of bounces, in the
  order of the list.
- A few hundredths of all first touches differ from those of the exact way. A pile spreads a push over many balls, so some pairs
  meet slower than the game hears.
