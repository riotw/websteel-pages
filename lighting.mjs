import { leds } from './profile.mjs'
import { rows } from './layout.mjs'

export function lightKey(b, slot) {
  const guid = Array.from(b.subarray(11282, 11298), (v) => v.toString(16).padStart(2, '0')).join('')
  return 'websteel-lighting-' + slot + '-' + guid
}
function stored(storage, key) {
  try {
    return JSON.parse(storage.getItem(key))
  } catch {
    return null
  }
}
export function loadLighting(storage, b, slot) {
  const key = lightKey(b, slot)
  const settings = stored(storage, key)
  const palette = settings?.colors ?? stored(storage, 'websteel-colors')
  const colors = Object.fromEntries(
    leds.map((k) => [k, /^#[a-f0-9]{6}$/i.test(palette?.[k]) ? palette[k] : '#fc581c']),
  )
  return {
    colors,
    effect: [0, 1, 2].includes(settings?.effect) ? settings.effect : 0,
    brightness:
      Number.isInteger(settings?.brightness) &&
      settings.brightness >= 0 &&
      settings.brightness <= 100
        ? settings.brightness
        : 80,
    enabled: settings?.enabled === true,
  }
}
const xPositions = Object.fromEntries(rows.flatMap((row) => row.map((key, x) => [key, x])))
export function lightFrame({ colors, effect, brightness }, time) {
  const t = time / 550
  const data = leds.flatMap((k) => {
    const rgb = colors[k]
      .slice(1)
      .match(/../g)
      .map((x) => parseInt(x, 16))
    return [
      k,
      ...rgb.map((v, i) => {
        if (effect === 1) v *= 0.55 + 0.45 * Math.sin(t)
        if (effect === 2) v = 127.5 * (1 + Math.sin(t - xPositions[k] * 0.42 + i * 2.094))
        return Math.round((v * brightness) / 100)
      }),
    ]
  })
  return [64, 61, ...data]
}
