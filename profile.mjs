const hex = (s) => [...s.matchAll(/../g)].map((x) => parseInt(x[0], 16))
export const keys = hex(
  '291e1f20212223242526272d2e892b141a0815171c180c12132f303139041607090a0b0d0e0f33343228e1641d1b061905111036373887e5e0e3e28b2c8a88e6e7f0e42a',
)
export const leds = hex(
  '0405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f2021222324252627292a2b2c2d2e2f30333436373839e0e1e2e3e4e5e7f02831e6',
)
export const layers = [82, 432, 1280]
const highs = [
  0, 6, 6, 7, 9, 11, 13, 15, 18, 20, 23, 25, 28, 31, 35, 38, 42, 46, 50, 54, 59, 64, 70, 76, 83, 90,
  97, 105, 114, 123, 133, 145, 157, 171, 185, 193, 201, 209, 218, 218, 218,
]
const lows = highs.map((_, i) => ({ 0: 0, 1: 6, 2: 5, 39: 211, 40: 213 })[i] ?? highs[i - 1])
export function depth(b, k, second = false) {
  const p = (second ? 926 : 786) + keys.indexOf(k)
  return highs.findIndex((h, i) => h === b[p] && lows[i] === b[p + 70])
}
export function threshold(b, k, value, second = false) {
  const p = (second ? 926 : 786) + keys.indexOf(k)
  b[p] = highs[value]
  b[p + 70] = lows[value]
}
export const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])
const view = (b) => new DataView(b.buffer, b.byteOffset, b.length)
function crc(b) {
  const v = view(b)
  let c = -1
  for (let p = 2; p < 11298; p += 4) {
    c ^= v.getUint32(p, true)
    for (let i = 0; i < 32; i++) c = (c << 1) ^ (c < 0 ? 0x04c11db7 : 0)
  }
  return c >>> 0
}
export function seal(b) {
  view(b).setUint32(11298, crc(b), true)
  return b
}
export function check(b) {
  if (
    b.length !== 11500 ||
    b[0] ||
    b[1] ||
    view(b).getUint32(2, true) !== 3 ||
    view(b).getUint32(11298, true) !== crc(b)
  )
    throw Error('Invalid profile format or checksum.')
  return b
}
export const nameOf = (b) => new TextDecoder().decode(b.slice(6, 30)).split('\0')[0]
export function rename(b, name) {
  if (!/^[ -~]{1,24}$/.test(name) || !name.trim())
    throw Error('Use 1–24 printable ASCII characters.')
  b.fill(0, 6, 30)
  b.set(new TextEncoder().encode(name), 6)
}
export function binding(b, k, layer) {
  const p = layers[layer] + keys.indexOf(k) * 5
  return Array.from(b.slice(p, p + 5))
}
export function bind(b, k, layer, codes) {
  const p = layers[layer] + keys.indexOf(k) * 5
  b.fill(0, p, p + 5)
  b.set(codes, p)
  if (layer === 1 && k < 64) {
    const mask = 1 << k % 8,
      i = 42 + (k >> 3)
    b[i] = (b[i] & ~mask) | (codes[0] ? mask : 0)
  }
}
export function macros(b) {
  const list = []
  let p = 1682
  while (p + 8 <= 11282 && b[p] === 0x77) {
    const n = view(b).getUint16(p + 2, true)
    const end = p + 8 + 4 * n
    if (end > 11282) throw Error('Invalid macro length.')
    list.push({
      index: (p - 1682) / 4,
      mode: b[p + 1],
      count: b[p + 5],
      press: b[p + 4],
      delay: view(b).getUint16(p + 6, true),
      events: b.slice(p + 8, end),
    })
    p = end
  }
  return { list, p }
}
export const le = (n) => [n & 255, n >> 8]
export function appendMacro(b, mode, press, count, delay, events) {
  const { p } = macros(b)
  if (
    !events.length ||
    events.length % 4 ||
    p + 8 + events.length > 11282 ||
    b.subarray(p, 11282).some(Boolean)
  )
    throw Error('No safe space to append this macro. Existing records preserved.')
  b.set([0x77, mode, ...le(events.length / 4), press, count, ...le(delay), ...events], p)
  return [0x71, 0, 0, ...le((p - 1682) / 4)]
}
export function preview(b) {
  return [
    ...[0, 2].map((l, i) => [
      0x38,
      0x61,
      68,
      l,
      ...keys.flatMap((k, j) => [k, b[786 + i * 140 + j], b[856 + i * 140 + j]]),
    ]),
    ...[0x62, 0x65].map((t, i) => [
      0x38,
      t,
      68,
      ...keys.flatMap((k, j) => [k, b[1066 + i * 70 + j]]),
    ]),
    [
      0x38,
      0x67,
      10,
      ...Array.from({ length: 10 }, (_, i) => [
        i,
        ...b.slice(1630 + i * 4, 1633 + i * 4),
        0,
        0,
      ]).flat(),
    ],
  ]
}

// Standard Fn shortcuts from samples/gg-saves-session1/save00. Other layers
// default to the physical key and an inactive second action respectively.
const fnDefaults = new Map([
  [0x29, [0x51, 0x35]],
  [0x1e, [0x51, 0x3a]],
  [0x1f, [0x51, 0x3b]],
  [0x20, [0x51, 0x3c]],
  [0x21, [0x51, 0x3d]],
  [0x22, [0x51, 0x3e]],
  [0x23, [0x51, 0x3f]],
  [0x24, [0x51, 0x40]],
  [0x25, [0x51, 0x41]],
  [0x26, [0x51, 0x42]],
  [0x27, [0x51, 0x43]],
  [0x2d, [0x51, 0x44]],
  [0x2e, [0x51, 0x45]],
  [0x14, [0x62, 0xa]],
  [0x1a, [0x51, 0x52]],
  [0x17, [0x62, 0x8]],
  [0xc, [0x62, 0x7]],
  [0x12, [0x62, 0x6]],
  [0x13, [0x51, 0x46]],
  [0x2f, [0x51, 0x4a]],
  [0x30, [0x51, 0x4b]],
  [0x4, [0x51, 0x50]],
  [0x16, [0x51, 0x51]],
  [0x7, [0x51, 0x4f]],
  [0xf, [0x51, 0x49]],
  [0x33, [0x51, 0x4d]],
  [0x34, [0x51, 0x4e]],
  [0xe1, [0x51, 0xe1]],
  [0x1d, [0x62, 0x1]],
  [0x1b, [0x62, 0x2, 0x1]],
  [0x6, [0x62, 0x3, 0x1]],
  [0x19, [0x62, 0x4, 0x1]],
  [0x5, [0x61, 0xea]],
  [0x11, [0x61, 0xe9]],
  [0x10, [0x61, 0xe2]],
  [0x36, [0x61, 0xb6]],
  [0x37, [0x61, 0xb5]],
  [0x38, [0x61, 0xcd]],
  [0xe5, [0x51, 0xe5]],
  [0xe0, [0x51, 0xe0]],
  [0xe3, [0x62, 0x5]],
  [0xe2, [0x51, 0xe2]],
  [0xe6, [0x51, 0xe6]],
  [0xe7, [0x51, 0xe7]],
  [0xe4, [0x51, 0xe4]],
  [0x2a, [0x51, 0x4c]],
])
export function resetBinding(b, k, layer) {
  bind(b, k, layer, layer === 0 ? [81, k] : layer === 1 ? (fnDefaults.get(k) ?? [0]) : [0])
  if (layer === 2) threshold(b, k, 0, true)
}
export function resetKeys(b, selection = keys) {
  for (const k of selection) {
    for (let l = 0; l < 3; l++) resetBinding(b, k, l)
    threshold(b, k, 18)
    b[1066 + keys.indexOf(k)] = 0
    b[1136 + keys.indexOf(k)] = 2
  }
}
export function resetProfile(b) {
  resetKeys(b)
  view(b).setUint32(78, 240, true)
  b.fill(0, 1630, 1670)
  b.set([4, 7], 1630)
  // Preserve unknown area header and any opaque data beyond known records.
  b.fill(0, 1682, macros(b).p)
}

// Macro bindings point to four-byte records. Resizing a macro shifts every
// following header, including references on other layers and hidden keys.
export function changeMacro(b, id, edit) {
  const { list, p } = macros(b)
  const target = list[id]
  if (!target) throw Error('Macro not found.')
  const start = 1682 + 4 * target.index
  const end = start + 8 + target.events.length
  let replacement = []
  if (edit) {
    const { mode, count, press, delay, events } = edit
    const valid = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
    if (
      !valid(mode, 1, 4) ||
      !valid(count, mode === 2 ? 1 : 0, 255) ||
      !valid(press, 0, 1) ||
      !valid(delay, 0, 65535)
    )
      throw Error('Check playback settings.')
    if (!events.length || events.length % 4 || events.length > 9592)
      throw Error('Use 1–2398 steps.')
    replacement = [119, mode, ...le(events.length / 4), press, count, ...le(delay), ...events]
  }
  const delta = replacement.length - (end - start)
  if (p + delta > 11282 || b.subarray(p, p + delta).some(Boolean))
    throw Error('Not enough free macro space.')
  const draft = b.slice()
  draft.copyWithin(start + replacement.length, end, p)
  draft.set(replacement, start)
  if (delta < 0) draft.fill(0, p + delta, p)
  for (const [l, base] of layers.entries()) {
    for (const [i, k] of keys.entries()) {
      const pos = base + 5 * i
      if (b[pos] !== 113) continue
      const ptr = view(b).getUint16(pos + 3, true)
      if (!list.some((m) => m.index === ptr))
        throw Error('Unrecognized macro reference. Profile unchanged.')
      if (ptr === target.index && !edit) resetBinding(draft, k, l)
      if (ptr > target.index) view(draft).setUint16(pos + 3, ptr + delta / 4, true)
    }
  }
  b.set(draft)
}
export function rebindMacro(b, id, selection, layer, move) {
  const m = macros(b).list[id]
  if (!m || !selection.size || !layers[layer]) throw Error('Choose a macro, layer and keys.')
  if (layer === 0 && selection.has(b[78]))
    throw Error('Remove the Fn key from your selection first.')
  if (layer === 2 && [...selection].some((k) => depth(b, k, true) <= 0))
    throw Error('Set a second actuation depth for these keys in Bindings first.')
  if (move) {
    for (const l of layers.keys())
      for (const k of keys) {
        const [fn, , , lo, hi] = binding(b, k, l)
        if (fn === 113 && lo + hi * 256 === m.index && !(l === layer && selection.has(k)))
          resetBinding(b, k, l)
      }
  }
  for (const k of selection) bind(b, k, layer, [113, 0, 0, ...le(m.index)])
}
