// The first screen in windows that are much wider than high, and with a menu that needs several lines.
import { playAt, WIDE } from './play-hero.ts'

playAt(WIDE.slice(11))
// Text twice as large, on phones.
playAt([[320, 568], [390, 750]], 2, 283)
