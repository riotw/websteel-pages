const icons = {
  plug: 'M8 3v5m8-5v5M5 8h14v3a7 7 0 0 1-14 0zM12 18v4',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.25Q12 12 12 14m0 3h.01',
  save: 'M4 3h12l5 5v13H3V3h1m3 0v6h9V3M7 21v-8h10v8',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  down: 'm6 9 6 6 6-6',
  Actuation: 'M12 2v10m-4-4 4 4 4-4M4 16h16v5H4z',
  Bindings: 'M2 5h20v14H2zM6 9h.1m4 0h.1m4 0h.1m4 0h.1M6 12h.1m4 0h.1m4 0h.1m4 0h.1M8 15h8',
  'Rapid Tap': 'M3 8h17l-5-5m6 13H4l5 5',
  Macros: 'M3 4l12 8-12 8zM19 5v14',
  Lighting: 'M9 18h6M10 22h4M9 15c0-3-4-4-4-7a7 7 0 0 1 14 0c0 3-4 4-4 7z',
  bolt: 'M14 2 3 14h8l-1 8 11-13h-8z',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6z',
  win: 'M3 5l18-3v20L3 19zM11 4v16M3 12h18',
  space: 'M3 10v4h18v-4',
}
export const icon = (k) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]}"/></svg>`
export const rows = [
  [41, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 45, 46, 42],
  [43, 20, 26, 8, 21, 23, 28, 24, 12, 18, 19, 47, 48, 49],
  [57, 4, 22, 7, 9, 10, 11, 13, 14, 15, 51, 52, 40],
  [225, 29, 27, 6, 25, 5, 17, 16, 54, 55, 56, 229],
  [224, 227, 226, 44, 230, 231, 240, 228],
]
export const widths = {
  42: 2,
  43: 1.5,
  49: 1.5,
  57: 1.75,
  40: 2.25,
  225: 2.25,
  229: 2.75,
  44: 6.25,
}
export const labels = {},
  codes = {}
function series(offset, names, ids = names) {
  names.forEach((name, i) => {
    labels[offset + i] = name
    codes[ids[i]] = offset + i
  })
}
const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
  digits = [...'1234567890']
series(
  4,
  letters,
  letters.map((k) => 'Key' + k),
)
series(
  30,
  digits,
  digits.map((k) => 'Digit' + k),
)
series(
  40,
  [
    'Enter',
    'Esc',
    'Backspace',
    'Tab',
    'Space',
    '-',
    '=',
    '[',
    ']',
    '\\',
    '#',
    ';',
    "'",
    '\u0060',
    ',',
    '.',
    '/',
    'Caps Lock',
  ],
  'Enter Escape Backspace Tab Space Minus Equal BracketLeft BracketRight Backslash IntlHash Semicolon Quote Backquote Comma Period Slash CapsLock'.split(
    ' ',
  ),
)
series(
  58,
  Array.from({ length: 12 }, (_, i) => 'F' + (i + 1)),
)
series(
  70,
  'PrintScreen ScrollLock Pause Insert Home PageUp Delete End PageDown Right Left Down Up'.split(
    ' ',
  ),
  'PrintScreen ScrollLock Pause Insert Home PageUp Delete End PageDown ArrowRight ArrowLeft ArrowDown ArrowUp'.split(
    ' ',
  ),
)
series(
  224,
  'Ctrl Shift Alt Win RightCtrl RightShift AltGr RightWin'.split(' '),
  'ControlLeft ShiftLeft AltLeft MetaLeft ControlRight ShiftRight AltRight MetaRight'.split(' '),
)
Object.assign(labels, {
  225: 'Shift',
  227: 'Win',
  240: 'Fn',
  100: 'ISO',
  135: 'Intl 1',
  136: 'Intl 2',
  137: 'Intl 3',
  138: 'Intl 4',
  139: 'Intl 5',
})
codes.IntlBackslash = 100
export const targets = []
function target(label, ...data) {
  targets.push({ label, data })
}
target('Unbound', 0)
for (const [k, v] of Object.entries(labels)) if (+k !== 240) target(v, 81, +k)
for (let i = 1; i <= 8; i++) target('Mouse ' + i, i)
target('CPI toggle', 48)
;[
  'Play / pause',
  'Next track',
  'Previous track',
  'Stop',
  'Mute',
  'Volume up',
  'Volume down',
].forEach((v, i) => target(v, 97, [205, 181, 182, 183, 226, 233, 234][i]))
;[
  'Switch profile',
  'Record macro',
  'Brightness down',
  'Brightness up',
  'Windows lock',
  'Actuation down',
  'Actuation up',
  'Toggle Rapid Trigger',
  '',
  'Toggle Rapid Tap',
].forEach((v, i) => {
  if (v) target(v, 98, i + 1, ...(i >= 1 && i <= 3 ? [1] : []))
})
