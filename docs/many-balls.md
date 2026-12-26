# Many balls

What one step of 1/240 s costs, in µs: the mean, and in brackets the slowest of 100 steps. At 60 frames a second, a frame has four steps, and 16,667 µs for all that a game does.

Measured in Node 25 on one desktop PC that also did other work, so no number is exact. Each scene ran three times with each version, in turns, and the shortest time counts. In half of the scenes, the three times of one version are within 13%, in one of ten they are more than 40% apart, and once one was twice another. So a difference of less than 20% means nothing here. With 1,000 balls in a pile, each version ran only once. A phone takes several times as long.

```sh
node bench/hard.ts level,flippers,lies,upright
node bench/hard.ts level-300,lies-6    # any number of balls
node bench/many-2d.ts
```

What makes many balls cheap costs one ball nothing that could be measured (0.3%, give or take 2.6%). But since 0.15.0, a ball follows curves and leaves edges more exactly, and that costs one ball: with a pause before each frame, as in a real game, its step takes about 9% longer than in 0.14.0 (give or take 4.5%). Without a pause, the difference is not larger than chance. This was measured on its own, with both versions in turns.

## Spread out

The balls roll on a level floor in a room, and hit each other and the walls. All of them get a push four times in a second. The room grows with the number of balls. These are the scenes `level`.

| Balls | 0.12.0 | 0.14.0 | 0.16.0 |
|---|---|---|---|
| 1 | 1.4 (3.0) | 1.5 (3.6) | 1.7 (4.3) |
| 6 | 4.9 (9.1) | 4.2 (7.2) | 4.3 (7.7) |
| 40 | 52 (86) | 46 (75) | 34 (50) |
| 100 | 277 (373) | 213 (288) | 143 (219) |
| 300 | 1,607 (2,043) | 1,104 (1,434) | 471 (745) |
| 1,000 | 14,517 (18,234) | 7,793 (10,791) | 2,921 (4,193) |

## Among 30 flippers

All flippers are pressed in turns, on a table that leans. These are the scenes `flippers`.

| Balls | 0.12.0 | 0.14.0 | 0.16.0 |
|---|---|---|---|
| 1 | 7.6 (9.4) | 6.5 (8.1) | 7.0 (9.1) |
| 6 | 20 (26) | 14 (18) | 12 (17) |
| 40 | 444 (1,361) | 310 (842) | 229 (589) |
| 100 | 2,770 (8,559) | 928 (1,587) | 702 (1,661) |
| 300 | 10,379 (33,617) | 3,977 (6,713) | 2,335 (3,709) |
| 1,000 | 46,624 (104,285) | 21,484 (35,542) | 10,153 (27,461) |

## In 2D

The same kind of room, in 3D and in 2D, all three from `bench/many-2d.ts` with 0.16.0. It ran three times, and the shortest time counts.

| Balls | 3D, on a floor | 2D, from above | 2D, from the side |
|---|---|---|---|
| 1 | 7.1 (24) | 2.6 (12) | 4.1 (15) |
| 6 | 18 (40) | 3.4 (10) | 8.3 (39) |
| 40 | 57 (86) | 13 (26) | 71 (205) |
| 100 | 97 (131) | 43 (68) | 1,081 (4,484) |
| 300 | 481 (753) | 203 (282) | 24,414 (61,876) |
| 1,000 | 2,535 (4,574) | 1,162 (1,754) | not measured |

From above, a step takes less than half of the time, because no ball touches a floor. From the side, all balls fall on one heap, and each push shakes it. So this is a pile, and it costs as much as one in 3D.

## In a pile

A pile that lies still in an upright cup, only the mean. These are the scenes `lies`. Each version makes another pile of the same balls, so it is partly chance how long one moves.

| Balls | 0.12.0 | 0.14.0 | 0.16.0 |
|---|---|---|---|
| 1 | 1.7 | 1.6 | 1.6 |
| 6 | 8.6 | 8.2 | 8.7 |
| 40 | 75 | 41 | 42 |
| 100 | still moves after 3 s | 102 | 109 |
| 300 | 2,474 | 428 | 449 |
| 1,000 | not measured | 2,098 | still moves after 3 s |

A pile that falls together. These are the scenes `upright`.

| Balls | 0.12.0 | 0.14.0 | 0.16.0 |
|---|---|---|---|
| 6 | 25 (94) | 25 (84) | 27 (103) |
| 40 | 678 (3,645) | 413 (2,628) | 491 (3,090) |
| 100 | 6,069 (23,628) | 1,040 (7,934) | 1,064 (8,083) |
| 300 | 125,600 (172,295) | 117,948 (136,758) | 128,437 (146,421) |
| 1,000 | 2,022,872 (2,364,038) | 1,782,589 (2,016,744) | 2,075,705 (2,275,526) |

A pile is what costs most: each push goes on to all balls that touch, and is solved again until all of them agree. So 300 balls that fall on one heap are far too slow for a game today, and 300 that roll are not.
