// Keys and fingers for two flippers. Copy it together with the example that uses it.

/**
 * Calls `press(id, on, event)` when a flipper shall go up or down. `keys` has the id for the `code` of each key, such as
 * `KeyA: 'left'`, or several ids, such as `Space: ['left', 'right']`. A finger on the left or right half of the canvas
 * moves 'left' or 'right'. A flipper stays up until the last key or finger lets go.
 */
export function controls(canvas, keys, press) {
  const held = new Map() // each key and finger that is down, and its flippers
  function hold(by, ids, event) {
    held.set(by, ids)
    for (const id of ids) press(id, true, event)
  }
  function letGo(by, event) {
    const ids = held.get(by) ?? []
    held.delete(by)
    for (const id of ids) if (![...held.values()].flat().includes(id)) press(id, false, event)
  }
  addEventListener('keydown', (event) => {
    // The letter on the key, or its place if the letter is of another alphabet.
    const ids = keys[`Key${event.key.toUpperCase()}`] ?? keys[event.code]
    if (!ids || event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault() // or the page scrolls
    if (!event.repeat) hold(event.code, [ids].flat(), event)
  })
  addEventListener('keyup', (event) => letGo(event.code, event))
  // Only the table takes a finger, so a page around it can still scroll.
  canvas.addEventListener('pointerdown', (event) => {
    hold(event.pointerId, [event.offsetX < canvas.clientWidth / 2 ? 'left' : 'right'], event)
  })
  for (const end of ['pointerup', 'pointercancel']) addEventListener(end, (event) => letGo(event.pointerId, event))
  // A window that loses the focus hears of no key that goes up.
  addEventListener('blur', (event) => {
    for (const by of held.keys()) letGo(by, event)
  })
}
