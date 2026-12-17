import { binding, keys, le, macros } from './profile.mjs'
import { labels, targets } from './layout.mjs'
export const layerNames = ['Primary', 'Fn', 'Second actuation']
const hex = (n) => n.toString(16).padStart(2, '0')
export const keyName = (k) => labels[k] || 'HID ' + hex(k)
// Local labels follow a profile GUID and a specific macro table. Undoing
// edits or restoring a backup also restores the corresponding labels.
export function labelKey(b) {
  const { p } = macros(b)
  let hash = 2166136261
  for (const byte of b.subarray(1682, p)) hash = Math.imul(hash ^ byte, 16777619)
  return (
    'websteel-names-' +
    Array.from(b.subarray(11282, 11298), hex).join('') +
    '-' +
    (hash >>> 0).toString(16)
  )
}
export function inspect(b, names = []) {
  const list = macros(b).list.map((m, i) => ({
    ...m,
    label: names[i] || 'Macro ' + (i + 1),
    uses: [],
  }))
  const choices = [
    ...targets,
    ...list.map((m, i) => ({ label: m.label, data: [113, 0, 0, ...le(m.index)] })),
  ]
  const maps = layerNames.map((_, layer) =>
    Object.fromEntries(
      keys.map((k) => {
        const bytes = binding(b, k, layer)
        const [fn, code, , lo, hi] = bytes
        const macro = fn === 113 ? list.findIndex((m) => m.index === lo + hi * 256) : -1
        if (macro >= 0) list[macro].uses.push({ k, layer })
        const index = choices.findIndex(({ data }) => data.every((v, i) => bytes[i] === v))
        const meta = !layer && k === b[78]
        const name = meta
          ? 'Fn layer'
          : (choices[index]?.label ??
            (fn === 81 ? (code === 0 ? 'No key' : keyName(code)) : bytes.map(hex).join(' ')))
        const changed = layer ? !!fn && !(fn === 81 && code === 0) : meta || fn !== 81 || code !== k
        return [k, { index, name, changed, macro, fn }]
      }),
    ),
  )
  return { list, choices, maps }
}
export function steps(events) {
  const result = []
  for (let i = 0; i < events.length; i += 4) {
    const [type, key, lo, hi] = events.subarray(i, i + 4)
    if (type === 4) result.push({ delay: true, text: lo + 256 * hi + ' ms' })
    else if (type === 2) result.push({ text: keyName(key) + (hi ? ' ↓' : ' ↑') })
    else result.push({ text: [type, key, lo, hi].map(hex).join(' ') })
  }
  return result
}
