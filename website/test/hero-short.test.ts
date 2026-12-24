// The first screen in windows that are lower than the table needs, and with large text.
import { playAt, TALL, WIDE } from './play-hero.ts'

playAt([...WIDE.slice(9, 11), ...TALL.slice(7)])
playAt([[1440, 900], [390, 750], [360, 560]], 1.5)
