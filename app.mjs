import { lightKey, loadLighting, lightFrame } from './lighting.mjs'
import { labelKey, inspect, steps, layerNames, keyName } from './inspect.mjs'
import { Apex } from './hid.mjs'
import {
  keys,
  check,
  seal,
  depth,
  threshold,
  equal,
  nameOf,
  rename,
  bind,
  macros,
  appendMacro,
  changeMacro,
  rebindMacro,
  resetProfile,
  resetKeys,
  resetBinding,
  le,
  preview,
} from './profile.mjs'
import { icon, rows, widths, labels, codes } from './layout.mjs'
const $ = (s) => document.querySelector(s)
const html = (s, v) => ($(s).innerHTML = v)
const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const click = (s, fn) => ($(s).onclick = fn)
const options = (items, current) =>
  items
    .map(
      ([val, name]) =>
        `<option value="${val}" ${val == current ? 'selected' : ''}>${esc(name)}</option>`,
    )
    .join('')
const entries = (items) => items.map((s, i) => [i, s])
const keyItems = rows.flat().map((k) => [k, labels[k]])
const tabs = ['Actuation', 'Bindings', 'Rapid Tap', 'Macros', 'Lighting']
const selected = new Set()
let multi = false
const dialog = $('dialog')
let info
let names = []
function namedMacros(b) {
  try {
    names = JSON.parse(localStorage.getItem(labelKey(b)) || '[]')
  } catch {
    names = []
  }
  if (!Array.isArray(names)) names = []
  return inspect(b, names)
}
function editNamedTable(nextNames, edit) {
  const draft = blob().slice()
  edit(draft)
  localStorage.setItem(labelKey(draft), JSON.stringify(nextNames))
  blob().set(draft)
}
for (const id of ['theme', 'legends']) {
  const control = $('#' + id)
  control.checked = localStorage.getItem('websteel-' + id) !== 'off'
  const apply = () => {
    document.documentElement.classList.toggle(id === 'theme' ? 'light' : 'simple', !control.checked)
  }
  control.onchange = () => {
    localStorage.setItem('websteel-' + id, control.checked ? 'on' : 'off')
    apply()
  }
  apply()
}
function chooseSlot(i) {
  slot = i
  dialog.close()
  render()
}
function selectOnly(k) {
  selected.clear()
  selected.add(k)
}
function sidebar() {
  showActive()
  $('#slotTitle').textContent = 'Onboard profiles'
  html(
    '#slots',
    profiles
      .map((b, i) => {
        const count = macros(b).list.length
        return `<button class="${i === slot ? 'active' : ''}" title="${i === activeSlot ? 'Active · ' : ''}${count} stored macros" ${i === activeSlot ? 'aria-current="true"' : ''}><i>0${i + 1}</i><span>${esc(nameOf(b))}${dirty(i) ? ' •' : ''}</span>${count ? '<em>' + icon('Macros') + count + '</em>' : ''}</button>`
      })
      .join(''),
  )
  document
    .querySelectorAll('#slots button')
    .forEach((btn, i) => (btn.onclick = () => chooseSlot(i)))
}

let device,
  slot = 0,
  activeSlot = null,
  profiles = [],
  originals = [],
  tab = 1,
  layer = 0,
  busy = false,
  toastTimer,
  refreshTimer,
  tap = null
const blob = () => profiles[slot]
const first = () => selected.values().next().value
const dirty = (i = slot) => !equal(profiles[i], originals[i])
const anyDirty = () => profiles.some((_, i) => dirty(i))
const discard = () => !anyDirty() || confirm('Discard all unsaved profile edits?')
const notice = (msg) => {
  clearTimeout(toastTimer)
  $('#toast').textContent = msg
  toastTimer = setTimeout(() => ($('#toast').textContent = ''), 5500)
}
function modal(title, body) {
  $('dialog h2').textContent = title
  html('#modal', body)
  dialog.showModal()
  dialog.scrollTop = 0
}
click('#close', () => dialog.close())
function install(list) {
  originals = list
  profiles = list.map((b) => b.slice())
  lights = list.map((b, i) => loadLighting(localStorage, b, i))
  slot = activeSlot ?? 0
  startLights()
  render()
}
async function run(fn) {
  if (busy) return
  dialog.close()
  busy = true
  document.body.classList.add('busy')
  $('main').inert = $('header').inert = true
  try {
    await fn()
  } catch (e) {
    if (!device) $('#pairMessage').textContent = e.message
    else notice(e.message)
  } finally {
    busy = false
    document.body.classList.remove('busy')
    $('main').inert = $('header').inert = false
    render()
  }
}
async function readAll(d) {
  const list = []
  for (let i = 0; i < 5; i++) {
    notice('Reading profile ' + (i + 1) + ' of 5…')
    list.push(await d.read(i))
  }
  notice('')
  return list
}
function event(r) {
  if (r[0] === 2 && r.length >= 2 && r[1] < 5) {
    if (!device || !profiles.length) return
    const next = r[1]
    // 02 00 has also been seen around macro recording. Only infer a wrap
    // to slot 1 if the previous profile was the last one.
    if (next === 0 && activeSlot !== 4) {
      if (activeSlot === null) notice('Ambiguous keyboard event. Activate a profile to sync.')
      return
    }
    const follow =
      (activeSlot === null || activeSlot === slot) &&
      !dirty() &&
      !dialog.open &&
      !busy &&
      !$('#recording:focus')
    markActive(next)
    if (follow) slot = next
    if (!dialog.open && !busy && !$('#recording:focus')) render()
    else sidebar()
    notice('Active · ' + nameOf(originals[next]))
    return
  }
  if (r[0] === 15) {
    // Firmware persists the step after ~3 seconds. Some switches may be unobserved.
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(function refresh() {
      if (!device) return
      if (busy || dialog.open) {
        refreshTimer = setTimeout(refresh, 1000)
        return
      }
      refreshTimer = null
      run(async () => {
        const list = await readAll(device)
        let conflict = false
        list.forEach((b, i) => {
          if (!dirty(i)) {
            originals[i] = b
            profiles[i] = b.slice()
          } else if (!equal(originals[i], b)) conflict = true
        })
        notice(
          conflict
            ? 'Profile changed on device. Export your edits and reload.'
            : 'Actuation refreshed from keyboard.',
        )
      })
    }, 4000)
  }
  if (r[0] === 17) {
    tap = !!r[1]
    if (tab === 2 && $('#tap')) {
      $('#tap').checked = tap
      $('#tap').indeterminate = false
    }
  }
  const msg = {
    1: 'Brightness ' + r[1] + '/10',
    13: 'Rapid Trigger changed',
    14: 'Windows lock ' + (r[1] ? 'on' : 'off'),
    15: 'Actuation changed. Refreshing soon…',
    17: 'Rapid Tap ' + (tap ? 'on' : 'off'),
  }
  if (msg[r[0]]) notice(msg[r[0]])
}
function detached() {
  dialog.close()
  stopLights()
  clearTimeout(refreshTimer)
  refreshTimer = null
  sessionStorage.removeItem('websteel-connected')
  device = null
  drag = null
  activeSlot = null
  lights = []
  if (!anyDirty()) {
    profiles = []
    originals = []
  }
  selected.clear()
  macroPanels.clear()
  events = []
  $('#pairMessage').textContent = 'Keyboard disconnected.'
  tap = null
  render()
  notice('')
}
navigator.hid?.addEventListener('disconnect', (e) => {
  if (device?.devices.includes(e.device)) {
    device.close()
    detached()
  }
})
// Optional local listener only remembers status packets. Static hosting
// continues to work using WebHID events alone.
async function trackedSlot() {
  if (!['127.0.0.1:8765', 'localhost:8765'].includes(location.host)) return null
  try {
    const response = await fetch('/active-slot.json', {
      headers: { 'X-Websteel': '1' },
      cache: 'no-store',
      signal: AbortSignal.timeout(900),
    })
    if (!response.ok) return null
    const { slot } = await response.json()
    return Number.isInteger(slot) && slot >= 0 && slot < 5 ? slot : null
  } catch {
    return null
  }
}
function connect(reconnect = false) {
  return run(async () => {
    if (device) {
      await device.close()
      detached()
      return
    }
    if (!discard()) return
    $('#pairMessage').textContent = 'Connecting…'
    let pendingSlot = null
    const d = await Apex.connect((r) => {
      if (device) event(r)
      else if (r[0] === 2 && r[1] >= 1 && r[1] <= 4) pendingSlot = r[1]
    }, reconnect)
    try {
      const list = await readAll(d)
      const tracked = await trackedSlot()
      activeSlot = pendingSlot ?? tracked
      device = d
      sessionStorage.setItem('websteel-connected', 'yes')
      selected.clear()
      install(list)
    } catch (e) {
      await d.close()
      throw e
    }
  })
}
click('#connect', () => connect())
click('#pairDevice', () => connect())
html('#pair-icon', icon('Bindings'))
html('#pairDevice', icon('plug') + 'Pair keyboard')
if (!navigator.hid)
  $('#pairMessage').textContent = 'WebHID requires desktop Chrome or Edge on localhost or HTTPS.'
function unpaired() {
  html('nav', tabs.map((v) => `<button disabled>${icon(v)}${v}</button>`).join(''))
  $('#slotTitle').textContent = 'Profiles'
  html('#slots', '<small>Waiting for keyboard</small>')
  for (const id of ['board', 'panel', 'selection', 'layers', 'profiles']) html('#' + id, '')
  html(
    '#drafts',
    profiles
      .map((b, i) =>
        dirty(i) ? `<button data-draft="${i}">Export draft · ${esc(nameOf(b))}</button>` : '',
      )
      .join(''),
  )
  document
    .querySelectorAll('[data-draft]')
    .forEach(
      (btn) =>
        (btn.onclick = (event) =>
          download(event, profiles[+btn.dataset.draft], 'draft', +btn.dataset.draft)),
    )
}

function download(event, b, suffix = 'profile', index = slot) {
  if (!event.isTrusted || event.type !== 'click') return
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([seal(b.slice())]))
  a.download = 'apex-slot' + (index + 1) + '-' + suffix + '-' + Date.now() + '.bin'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
click('#save', () => {
  if (!device) return
  if (!dirty()) return
  modal(
    'Write to keyboard?',
    `<p>Use at your own risk. Tested on one first-generation wired Apex Pro Mini with firmware 1.19.7. This replaces and activates slot ${slot + 1} (${esc(nameOf(originals[slot]))}). A backup will be stored in this browser. You can download it later from Profiles. Keep the keyboard plugged in.</p><button id="write" class="primary">Write slot ${slot + 1}</button>`,
  )
  click('#write', () =>
    run(async () => {
      if (refreshTimer) throw Error('Wait for the keyboard actuation refresh before saving.')
      markActive(null)
      const b = seal(blob().slice())
      notice('Saving and verifying…')
      await navigator.locks.request('websteel-save', () =>
        device.save(slot, b, originals[slot], (current) => {
          localStorage.setItem('websteel-backup-' + slot, JSON.stringify([...current]))
        }),
      )
      originals[slot] = b
      profiles[slot] = b.slice()
      markActive(slot)
      notice('Profile activated and verified.')
    }),
  )
})
click('#profiles', () => {
  modal(
    'Profiles',
    profiles
      .map(
        (b, i) =>
          `<button data-slot="${i}" class="${slot === i ? 'active' : ''}">${i + 1}　${esc(nameOf(b))}${dirty(i) ? ' •' : ''}</button>`,
      )
      .join('') +
      `<div class="sub"><div class="line"><input aria-label="Profile name" type="text" id="name" maxlength="24" value="${esc(nameOf(blob()))}"><button id="rename">Rename</button></div>
  <div class="group"><button id="export">Export .bin</button><button id="import">Restore .bin</button><button id="backup" hidden>Download last backup</button><input hidden type="file" id="file" accept=".bin"></div><p id="error"></p></div>` +
      (device
        ? `<p>Choosing a slot only opens it for editing. Activation resets live previews and loads the slot’s lighting settings.</p><div class="line"><button id="reload">Reload all</button><button class="dark" id="activate">Activate slot ${slot + 1}</button></div>`
        : ''),
  )
  document.querySelectorAll('[data-slot]').forEach(
    (btn) =>
      (btn.onclick = () => {
        slot = +btn.dataset.slot
        dialog.close()
        render()
      }),
  )
  click('#rename', () => {
    try {
      rename(blob(), $('#name').value)
      dialog.close()
      render()
    } catch (e) {
      $('#error').textContent = e.message
    }
  })
  click('#export', (event) => download(event, blob()))
  const backup = localStorage.getItem('websteel-backup-' + slot)
  if (backup) {
    $('#backup').hidden = false
    click('#backup', (event) =>
      download(event, check(new Uint8Array(JSON.parse(backup))), 'backup'),
    )
  }
  click('#import', () => $('#file').click())
  $('#file').onchange = async (e) => {
    const f = e.target.files[0],
      i = slot
    if (!f) return
    if (f.size !== 11500) {
      $('#error').textContent = 'Expected an 11,500-byte profile.'
      return
    }
    try {
      const b = check(new Uint8Array(await f.arrayBuffer()))
      if (!equal(b.slice(11282, 11298), originals[i].slice(11282, 11298)))
        throw Error('Choose a backup from this same profile.')
      if (dialog.open && slot === i && confirm('Replace the current draft with this backup?')) {
        profiles[i] = b
        dialog.close()
        render()
      }
    } catch (e) {
      $('#error').textContent = e.message
    }
  }
  if (device) {
    click('#reload', () => {
      if (discard()) run(async () => install(await readAll(device)))
    })
    click('#activate', activateSelected)
  }
})
click('#defaults', () => {
  modal(
    'Reset to defaults',
    `<p>Restore primary and Fn shortcuts, disable second actions, and reset actuation to 1.8 mm with normal release and 0.2 mm sensitivity.</p>
    <button id="resetKeys" ${selected.size ? '' : 'disabled'}>Reset selected keys (${selected.size})</button>
    <p>Resetting the entire profile also deletes its macros, restores the Fn key and sets Rapid Tap pairs to A + D only. The profile name and other slots stay unchanged.</p>
    <button id="resetSlot">Reset entire profile · ${esc(nameOf(blob()))}</button>
    <p>Changes stay in your draft until you save.</p>`,
  )
  click('#resetKeys', () => {
    resetKeys(blob(), selected)
    dialog.close()
    render()
  })
  click('#resetSlot', () => {
    if (!confirm('Reset this profile draft and remove all of its macros?')) return
    resetProfile(blob())
    dialog.close()
    render()
  })
})
click('#undo', () => {
  profiles[slot] = originals[slot].slice()
  render()
})
click('#preview', () =>
  run(async () => {
    if (
      !confirm(
        'Apply thresholds, modes, sensitivity and pairs to the currently active keyboard slot in RAM? Switch profiles to reset.',
      )
    )
      return
    for (const frame of preview(blob())) await device.send(frame)
    notice('Live preview applied.')
  }),
)
html('#help', icon('help') + ' Setup and help')
click('#help', () =>
  modal(
    'Using Websteel',
    `<p>Connect the wired Apex Pro Mini in desktop Chrome or Edge and choose it in the USB prompt. If pairing fails and SteelSeries GG is running, quit it and try again. It may already be using the keyboard. Linux users may need the hidraw rule in the README.</p>
<p>Drag over keys to select a group. In Multi-select, start a drag on a selected key to subtract keys. Click a selection chip to remove that key. Shift-click isolates one key. Controls show the first selected key when values differ. Changes apply to the selection.</p>
<p>Choose a profile to edit and activate it separately. Save writes and activates that slot.</p>
<p>A green dot marks the active profile. Fn+Z normally cycles profiles. Each slot remembers its own lighting in this browser. Lighting and Rapid Tap enable are temporary. Activate a profile to clear live previews. Custom macro playback is experimental.</p>`,
  ),
)
window.addEventListener('beforeunload', (e) => {
  if (busy || anyDirty()) {
    e.preventDefault()
    e.returnValue = true
  }
})
function status() {
  sidebar()
  $('#profiles').classList.toggle('modified', dirty())
  $('#state').textContent = dirty() ? 'Unsaved profile changes' : 'Profile in sync'
  $('#undo').disabled = !dirty()
  $('#save').disabled = !!device && !dirty()
  $('#preview').hidden = !device || tab > 2
}
function render() {
  clearTimeout(previewTimer)
  if ($('#recording') === document.activeElement) document.activeElement.blur()
  $('#workspace').hidden = !device
  $('#pairing').hidden = !!device
  if (!device) return unpaired()
  info = namedMacros(blob())
  $('#page').textContent = tabs[tab]
  $('#multi').setAttribute('aria-pressed', String(multi))
  html(
    '#layers',
    tab === 1
      ? layerNames
          .map((name, i) => `<button class="${layer === i ? 'active' : ''}">${name}</button>`)
          .join('')
      : '',
  )
  document.querySelectorAll('#layers button').forEach(
    (btn, i) =>
      (btn.onclick = () => {
        layer = i
        render()
      }),
  )
  html('#connect', icon('plug') + (device ? 'Disconnect' : 'Connect keyboard'))
  html('#save', icon('save') + 'Save profile')
  html('#profiles', icon('layers') + '<span>' + esc(nameOf(blob())) + '</span>' + icon('down'))
  $('#status').textContent = 'Connected'
  $('#status').className = device ? 'live' : ''
  $('#details').textContent =
    'SteelSeries  /  Wired  /  60%' +
    (device
      ? '  /  Firmware ' +
        device.firmware +
        '  /  Region ' +
        device.region +
        (device.events ? '' : '  /  Events unavailable')
      : '')
  html(
    'nav',
    tabs
      .map((v, i) => `<button class="${tab === i ? 'active' : ''}">${icon(v)}${v}</button>`)
      .join(''),
  )
  document.querySelectorAll('nav button').forEach(
    (btn, i) =>
      (btn.onclick = () => {
        tab = i
        render()
      }),
  )
  draw()
  status()
  if (!selected.size && tab === 0) {
    html('#panel', '<article class="full">Select keys above to edit their settings.</article>')
    return
  }
  try {
    const build = [actuation, bindings, pairs, recorder, lighting][tab]
    build()
  } catch (e) {
    html('#panel', '<article class="full">' + esc(e.message) + '</article>')
  }
  document.querySelectorAll('input[type=range]').forEach(fillRange)
}
function shortLabel(note) {
  return note
    .replace('Macro ', 'M')
    .replace('Mouse ', 'MB')
    .replace('Toggle Rapid Trigger', 'RT')
    .replace('Toggle Rapid Tap', 'Tap')
    .replace('Brightness down', 'Light −')
    .replace('Brightness up', 'Light +')
    .replace('Actuation down', 'Act −')
    .replace('Actuation up', 'Act +')
    .replace('Switch profile', 'Profile')
    .replace('Record macro', 'Rec')
    .replace('Volume down', 'Vol −')
    .replace('Volume up', 'Vol +')
    .replace('Windows lock', 'Lock')
    .replace('Previous track', 'Prev')
    .replace('Next track', 'Next')
    .replace('Play / pause', 'Play')
    .replace('CPI toggle', 'CPI')
    .replace('Unbound', 'Off')
    .replace('Backspace', 'Bksp')
    .replace('Caps Lock', 'Caps')
    .replace('PageDown', 'PgDn')
    .replace('PageUp', 'PgUp')
    .replace('PrintScreen', 'PrtSc')
    .replace('ScrollLock', 'ScrLk')
    .replace('RightShift', 'RShift')
    .replace('RightCtrl', 'RCtrl')
    .replace('RightWin', 'RWin')
}
function detail(k) {
  const action = info.maps[layer][k]
  if (tab === 1) return action.changed ? action.name : ''
  if (tab === 3) return info.maps.map((map) => map[k]).find((a) => a.fn === 113)?.name || ''
  if (tab === 0)
    return (
      (at(1066, k) === 2 ? 'RT ' : at(1066, k) === 3 ? 'P ' : '') +
      mm(depth(blob(), k)).replace(' mm', '')
    )
  if (tab === 2) {
    for (let i = 0; i < 10; i++)
      if (
        blob()
          .slice(1630 + 4 * i, 1632 + 4 * i)
          .includes(k)
      )
        return 'Pair ' + (i + 1)
  }
  return ''
}
function draw() {
  html(
    '#board',
    rows
      .map(
        (row) =>
          '<div class="row">' +
          row
            .map((k) => {
              const w = widths[k] || (k >= 224 && k !== 225 && k !== 229 ? 1.25 : 1)
              const label =
                {
                  228: 'Ctrl',
                  229: 'Shift',
                  230: 'Alt',
                  227: icon('win'),
                  231: icon('win'),
                  44: icon('space'),
                }[k] || labels[k]
              const note = detail(k)
              const title =
                labels[k] +
                ' · ' +
                info.maps.map((map, i) => layerNames[i] + ' → ' + map[k].name).join(' · ')
              return `<button title="${esc(title)}" class="key ${note ? 'marked' : ''} ${selected.has(k) ? 'on' : ''} ${w > 1 ? 'wide' : ''} ${tab === 4 ? 'painted' : ''}" data-key="${k}" aria-label="${labels[k]}" aria-pressed="${selected.has(k)}" style="--w:${w};--paint:${lights[slot].colors[k]}"><span>${label}${note ? '<small>' + esc(shortLabel(note)) + '</small>' : ''}</span></button>`
            })
            .join('') +
          '</div>',
      )
      .join(''),
  )
  selectionSummary(selected)
}
function selectionSummary(chosen) {
  $('#clear').disabled = !chosen.size
  $('#all').disabled = chosen.size === rows.flat().length
  if (!chosen.size) {
    html('#selection', '<small>Click a key or drag to select a group</small>')
    return
  }
  html(
    '#selection',
    `<strong>${chosen.size} key${chosen.size === 1 ? '' : 's'} selected</strong>` +
      Array.from(chosen)
        .slice(0, 5)
        .map(
          (k) =>
            `<button class="chip" data-remove="${k}" aria-label="Deselect ${labels[k]}">${labels[k]} <span>×</span></button>`,
        )
        .join('') +
      (chosen.size > 5 ? ' +' + (chosen.size - 5) : ''),
  )
}
click('#selection', (e) => {
  const k = +e.target.closest('[data-remove]')?.dataset.remove
  if (k) {
    selected.delete(k)
    render()
  }
})
click('#wasd', () => {
  if (!multi) selected.clear()
  for (const k of [26, 4, 22, 7]) selected.add(k)
  render()
})
click('#multi', () => {
  multi = !multi
  $('#multi').setAttribute('aria-pressed', String(multi))
})
const board = $('#board')
click('#zoom', () => {
  const large = $('#scroll').classList.toggle('expanded')
  $('#zoom').textContent = large ? 'Fit keyboard' : 'Enlarge keys'
  $('#zoom').setAttribute('aria-pressed', String(large))
})
let drag
board.onpointerdown = (e) => {
  if (e.pointerType === 'touch' && board.scrollWidth > $('#scroll').clientWidth) return
  const key = e.target.closest('[data-key]')
  if (!key || e.button !== 0 || !e.isPrimary) return
  const keep = !e.shiftKey && (multi || e.ctrlKey || e.metaKey)
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    keep,
    remove: keep && selected.has(+key.dataset.key),
  }
}
board.onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return
  if (!drag.active) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return
    drag.active = true
    board.setPointerCapture(e.pointerId)
    drag.box = document.createElement('div')
    drag.box.className = 'marquee' + (drag.remove ? ' remove' : '')
    board.append(drag.box)
    drag.keys = Array.from(board.querySelectorAll('.key'), (btn) => [
      btn,
      +btn.dataset.key,
      btn.getBoundingClientRect(),
    ])
  }
  const r = board.getBoundingClientRect()
  const x = Math.max(r.left, Math.min(e.clientX, r.right))
  const y = Math.max(r.top, Math.min(e.clientY, r.bottom))
  const left = Math.min(x, drag.x),
    top = Math.min(y, drag.y)
  const right = Math.max(x, drag.x),
    bottom = Math.max(y, drag.y)
  Object.assign(drag.box.style, {
    left: left - r.left + 'px',
    top: top - r.top + 'px',
    width: right - left + 'px',
    height: bottom - top + 'px',
  })
  drag.next = new Set(drag.keep ? selected : [])
  for (const [btn, k, rect] of drag.keys) {
    if (rect.right > left && rect.left < right && rect.bottom > top && rect.top < bottom) {
      if (drag.remove) drag.next.delete(k)
      else drag.next.add(k)
    }
    btn.classList.toggle('on', drag.next.has(k))
  }
  selectionSummary(drag.next)
}
board.onpointerup = (e) => {
  if (drag?.id !== e.pointerId) return
  if (drag.active) {
    selected.clear()
    drag.next.forEach((k) => selected.add(k))
    render()
  }
  drag = null
}
board.onpointercancel = (e) => {
  if (drag?.id !== e.pointerId) return
  drag = null
  if (device) {
    draw()
    if (tab === 4) previewLights()
  }
}
click('#board', (e) => {
  const k = +e.target.closest('button')?.dataset.key
  if (!k) return
  if (e.shiftKey || (!multi && !e.ctrlKey && !e.metaKey)) selected.clear()
  if (selected.has(k)) selected.delete(k)
  else selected.add(k)
  render()
  if (e.detail === 0) board.querySelector('[data-key="' + k + '"]')?.focus({ preventScroll: true })
})
click('#all', () => {
  rows.flat().forEach((k) => selected.add(k))
  render()
})
click('#clear', () => {
  selected.clear()
  render()
})
const heading = (symbol, title, control = '') =>
  `<div class="line"><h3>${icon(symbol)}${title}</h3>${control}</div>`
const toggle = (id, label, on) =>
  `<input type="checkbox" class="switch" aria-label="${label}" id="${id}" ${on ? 'checked' : ''}>`
const at = (offset, k = first()) => blob()[offset + keys.indexOf(k)]
const mixed = (fn) => [...selected].some((k) => fn(k) !== fn(first()))
const mm = (v) => (v > 0 ? (v / 10).toFixed(1) + ' mm' : v === 0 ? 'Off' : 'Unknown')
const value = (id, fn) =>
  `<output id="${id}Value">${mixed(fn) ? 'Mixed' : mm(fn(first()))}</output>`
const slider = (id, label, v, min = 1) =>
  `<input aria-label="${label}" id="${id}" type="range" min="${min}" max="40" value="${Math.max(min, v)}"><div class="line"><small>${mm(min)}</small><small>4.0 mm</small></div>`
function fillRange(input) {
  const min = Number(input.min)
  input.style.setProperty('--fill', (100 * (input.value - min)) / ((+input.max || 100) - min) + '%')
}
document.addEventListener('input', (e) => {
  if (e.target.type === 'range') fillRange(e.target)
})
function slide(id, apply) {
  $('#' + id).oninput = (e) => {
    const v = +e.target.value
    selected.forEach((k) => apply(k, v))
    $('#' + id + 'Value').textContent = mm(v)
    status()
    draw()
  }
}
function actuation() {
  const primary = (k) => depth(blob(), k),
    sens = (k) => at(1136, k),
    mode = (k) => at(1066, k)
  html(
    '#panel',
    `<article>${heading('Actuation', 'Actuation point', value('point', primary))}
  <p>Set how far a key travels before it registers.</p>${slider('point', 'Actuation point', primary(first()))}</article>
  <article>${heading('bolt', 'Rapid Trigger', toggle('rt', 'Rapid Trigger', mode(first()) === 2))}
  <p>Reset keys as soon as you lift your fingers.</p>
  <div class="line"><b>Sensitivity</b>${value('sens', sens)}</div>${slider('sens', 'Sensitivity', sens(first()))}</article>
  <article class="full">${heading('shield', 'Protection mode', toggle('protect', 'Protection mode', mode(first()) === 3))}
  <small>Reduce accidental presses. Protection and Rapid Trigger are mutually exclusive.</small></article>`,
  )
  slide('point', (k, v) => threshold(blob(), k, v))
  slide('sens', (k, v) => (blob()[1136 + keys.indexOf(k)] = v))
  for (const [id, m] of [
    ['rt', 2],
    ['protect', 3],
  ]) {
    $('#' + id).indeterminate = mixed(mode)
    $('#' + id).onchange = (e) => {
      selected.forEach((k) => (blob()[1066 + keys.indexOf(k)] = e.target.checked ? m : 0))
      render()
    }
  }
}
function bindings() {
  const b = blob(),
    second = (k) => depth(b, k, true)
  const { choices, maps } = info
  const index = (k) => maps[layer][k].index
  const current = !selected.size || mixed(index) ? -2 : index(first())
  const assigned = rows.flat().filter((k) => maps[layer][k].changed)
  const summary = assigned
    .map(
      (k) =>
        `<button data-bind="${k}"><kbd>${labels[k]}</kbd><span>${esc(maps[layer][k].name)}</span></button>`,
    )
    .join('')
  html(
    '#panel',
    `<article class="full">${heading('Bindings', layerNames[layer] + ' assignments', '<small>' + assigned.length + ' mapped</small>')}
  <div class="group mapped">${summary || '<small>No custom mappings on this layer.</small>'}</div></article>
  <article class="full bindingEditor" ${selected.size ? '' : 'hidden'}><div class="group">
  <label>Action<select id="action">${options([[-2, 'Mixed'], [-1, 'Custom'], ...choices.map((x, i) => [i, x.label])], current)}</select></label>
  <button class="dark" id="assign">Assign</button><button id="reset">Reset binding</button></div>
  ${layer === 2 && selected.size ? `<div class="sub"><div class="line"><b>Second actuation · up to 8 keys</b>${value('second', second)}</div>${slider('second', 'Second actuation', second(first()), 0)}</div>` : ''}
  <div class="line sub"><b>Fn key · ${labels[b[78]] || b[78]}</b><button id="meta" ${selected.size !== 1 ? 'disabled' : ''}>Set selected key as Fn</button></div></article>`,
  )
  document.querySelectorAll('[data-bind]').forEach(
    (btn) =>
      (btn.onclick = () => {
        selectOnly(+btn.dataset.bind)
        render()
      }),
  )
  if (!selected.size) return
  click('#assign', () => {
    const action = choices[+$('#action').value]
    if (!action) return notice('Choose an action first.')
    if (layer === 2 && action.data[0] && [...selected].some((k) => !second(k)))
      return notice('Set a second actuation depth first.')
    selected.forEach((k) =>
      bind(b, k, layer, action.data.length === 1 ? [...action.data, k] : action.data),
    )
    render()
  })
  click('#reset', () => {
    selected.forEach((k) => {
      resetBinding(b, k, layer)
    })
    render()
  })
  click('#meta', () => {
    b.fill(0, 78, 82)
    b[78] = first()
    bind(b, first(), 0, [81, first()])
    render()
  })
  if (layer === 2) {
    slide('second', (k, v) => threshold(b, k, v, true))
    if (keys.filter((k) => second(k) || selected.has(k)).length > 8) {
      $('#second').oninput = (e) => {
        if (+e.target.value === 0) {
          selected.forEach((k) => threshold(b, k, 0, true))
          render()
        } else {
          notice('Only eight keys can have a second actuation.')
          render()
        }
      }
    }
  }
}
let pair = 0
function pairs() {
  const b = blob(),
    p = 1630 + pair * 4
  const list = Array.from({ length: 10 }, (_, i) => {
    const j = 1630 + i * 4
    return [
      i,
      'Pair ' + (i + 1) + (b[j] ? ' · ' + labels[b[j]] + ' + ' + labels[b[j + 1]] : ' · Empty'),
    ]
  })
  html(
    '#panel',
    `<article class="full">${heading('Rapid Tap', 'Rapid Tap', toggle('tap', 'Live Rapid Tap', tap))}
  <p>Resolve simultaneous presses. The enable switch is live only${device ? ' and applies to the active slot' : ' and requires a connection'}. Save pairs in your profile.</p>
  <div class="group"><select aria-label="Pair" id="pair">${options(list, pair)}</select>
  <label>First<select id="a">${options(keyItems, b[p] || first() || 4)}</select></label>
  <label>Second<select id="b">${options(keyItems, b[p + 1] || [...selected][1] || 7)}</select></label>
  <select aria-label="Priority" id="priority">${options(entries(['Last input', 'First key', 'Second key', 'Neutral']), b[p + 2])}</select>
  <label><input type="checkbox" id="both" ${b[p + 3] ? 'checked' : ''}>Report both</label>
  <button id="apply" class="dark">Set pair</button><button id="remove">Remove</button></div></article>`,
  )
  $('#tap').disabled = !device
  $('#tap').indeterminate = tap === null
  $('#tap').onchange = (e) =>
    run(async () => {
      const on = e.target.checked
      await device.send([56, 102, +on])
      tap = on
    })
  $('#pair').onchange = (e) => {
    pair = +e.target.value
    render()
  }
  click('#remove', () => {
    b.fill(0, p, p + 4)
    render()
  })
  click('#apply', () => {
    const a = +$('#a').value,
      c = +$('#b').value
    if (a === c) return notice('Choose two different keys.')
    b.set([a, c, +$('#priority').value, +$('#both').checked], p)
    render()
  })
}
function rebind(i, m) {
  const current = m.uses.map(({ k, layer }) => layerNames[layer] + ' · ' + keyName(k))
  modal(
    'Rebind ' + m.label,
    `
    <p>Current triggers · ${current.join(', ') || 'None'}</p>
    <label>Target layer<select id="targetLayer">${options(entries(layerNames), m.uses[0]?.layer ?? 0)}</select></label>
    <p>Choose one or more keys. This replaces their actions on the target layer.</p>
    <div class="pickKeys">${rows
      .flat()
      .map(
        (k) => `<button data-target="${k}" aria-pressed="${selected.has(k)}">${labels[k]}</button>`,
      )
      .join('')}</div>
    <label class="sub"><input type="checkbox" id="keep">Keep previous triggers too</label>
    <p>Otherwise, the old triggers return to their default bindings.</p>
    <div class="error" role="alert"></div>
    <button class="primary" id="applyBinding">Apply bindings</button>`,
  )
  document
    .querySelectorAll('[data-target]')
    .forEach(
      (btn) =>
        (btn.onclick = () =>
          btn.setAttribute('aria-pressed', String(btn.getAttribute('aria-pressed') !== 'true'))),
    )
  click('#applyBinding', () => {
    const targets = new Set(
      Array.from(
        document.querySelectorAll('[data-target][aria-pressed=true]'),
        (btn) => +btn.dataset.target,
      ),
    )
    try {
      rebindMacro(blob(), i, targets, +$('#targetLayer').value, !$('#keep').checked)
      selected.clear()
      targets.forEach((k) => selected.add(k))
      dialog.close()
      render()
    } catch (e) {
      $('.error').textContent = e.message
    }
  })
}

function editMacro(i, m) {
  const records = []
  for (let j = 0; j < m.events.length; j += 4) records.push([...m.events.slice(j, j + 4)])
  modal(
    'Edit Macro ' + (i + 1),
    `
    <label class="macroName">Name<input id="macroName" type="text" maxlength="48" placeholder="Macro ${i + 1}" value="${esc(names[i] || '')}"></label>
    <small>Names are stored in this browser.</small>
    <div class="group settings">
      <label>Playback<select id="mode">${options(
        [
          [1, 'Play once'],
          [2, 'Repeat N times'],
          [3, 'While held'],
          [4, 'Toggle repeat'],
        ],
        m.mode,
      )}</select></label>
      <label>On<select id="trigger">${options(
        [
          [1, 'Press'],
          [0, 'Release'],
        ],
        m.press,
      )}</select></label>
      <label>Times<input id="times" type="number" min="0" max="255" required value="${m.count}"></label>
      <label>Repeat delay (ms)<input id="repeat" type="number" min="0" max="65535" required value="${m.delay}"></label>
    </div>
    <div class="line sub"><strong>Steps</strong><small id="stepCount"></small><button id="prepend">+ Insert first</button></div>
    <div class="group bulk"><label>Step delays<input id="bulkDelay" type="number" min="0" max="65535" value="15">ms</label><button id="setDelays">Set all delays</button></div>
    <div id="steps"></div>
    <div class="group"><button id="insertKey">+ Key press</button><button id="insertWait">+ Delay</button></div>
    <p>Drag the handles to reorder steps, or focus a handle and use ↑ or ↓. Pair each key down with a key up.</p>
    <div class="error" role="alert"></div>
    <div class="line"><button id="cancelEdit">Cancel</button><button id="applyEdit" class="primary">Apply changes</button></div>`,
  )
  const area = $('#steps')
  const keyOptions = Object.entries(labels).filter(([id]) => +id !== 240)
  const syncMode = () => {
    $('#times').disabled = +$('#mode').value !== 2
    if (!$('#times').disabled && !+$('#times').value) $('#times').value = 2
  }
  $('#mode').onchange = syncMode
  syncMode()
  function row(j) {
    const [type, key, lo, hi] = records[j]
    const kind = type === 4 ? 'wait' : type === 2 ? (hi ? 'down' : 'up') : 'unknown'
    const kinds = [
      ['down', 'Key down'],
      ['up', 'Key up'],
      ['wait', 'Delay'],
    ]
    if (kind === 'unknown') kinds.push(['unknown', 'Raw step'])
    return `<div class="step" data-step="${j}"><button class="grip" title="Move step ${j + 1}" aria-label="Move step ${j + 1}">⠿ ${j + 1}</button>
    <select aria-label="Step ${j + 1} type" data-field="type">${options(kinds, kind)}</select>
    ${
      kind === 'wait'
        ? `<label><input aria-label="Delay ${j + 1}" data-field="delay" type="number" value="${lo + hi * 256}" min="0" max="65535" required>ms</label>`
        : kind === 'unknown'
          ? `<small>${records[j].join(' ')}</small>`
          : `<select aria-label="Step ${j + 1} key" data-field="key">${options(keyOptions.some(([id]) => +id === key) ? keyOptions : [[key, keyName(key)], ...keyOptions], key)}</select>`
    }
    <button title="Insert step after" data-op="insert">+</button>
    <button title="Remove step" data-op="remove">×</button></div>`
  }
  function refresh() {
    $('#stepCount').textContent = records.length + ' steps'
    $('#setDelays').disabled = !records.some((r) => r[0] === 4)
    area.innerHTML = records.map((_, j) => row(j)).join('')
  }
  function insert(...items) {
    records.push(...items)
    refresh()
    area.scrollTop = area.scrollHeight
  }
  refresh()
  click('#setDelays', () => {
    const val = $('#bulkDelay').valueAsNumber
    if (!Number.isInteger(val) || val < 0 || val > 65535) {
      $('.error').textContent = 'Enter a delay from 0 to 65535 ms.'
      return
    }
    $('.error').textContent = ''
    for (const record of records) if (record[0] === 4) record.splice(2, 2, ...le(val))
    refresh()
  })
  function move(from, to) {
    if (to < 0 || to >= records.length || from === to) return
    records.splice(to, 0, records.splice(from, 1)[0])
    refresh()
    area.querySelectorAll('.grip')[to].focus()
  }
  area.onkeydown = (e) => {
    if (!e.target.matches('.grip') || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const from = +e.target.closest('.step').dataset.step
    move(from, from + (e.key === 'ArrowUp' ? -1 : 1))
  }
  let moving = null
  area.onpointerdown = (e) => {
    if (e.button !== 0 || !e.target.matches('.grip')) return
    const row = e.target.closest('.step')
    moving = { id: e.pointerId, from: +row.dataset.step, to: +row.dataset.step }
    row.classList.add('moving')
    area.setPointerCapture(e.pointerId)
  }
  area.onpointermove = (e) => {
    if (moving?.id !== e.pointerId) return
    const r = area.getBoundingClientRect()
    if (e.clientY < r.top + 20) area.scrollTop -= 14
    if (e.clientY > r.bottom - 20) area.scrollTop += 14
    const y = Math.max(r.top + 5, Math.min(r.bottom - 5, e.clientY))
    const target = document.elementFromPoint(r.left + 20, y)?.closest('.step')
    if (!target || !area.contains(target)) return
    moving.to = +target.dataset.step
    area.querySelector('.dropBefore,.dropAfter')?.classList.remove('dropBefore', 'dropAfter')
    if (moving.to !== moving.from)
      target.classList.add(moving.to < moving.from ? 'dropBefore' : 'dropAfter')
  }
  area.onpointerup = (e) => {
    if (moving?.id !== e.pointerId) return
    const { from, to } = moving
    moving = null
    if (from === to) refresh()
    else move(from, to)
  }
  area.onpointercancel = () => {
    moving = null
    refresh()
  }
  click('#prepend', () => {
    records.unshift([4, 0, 15, 0])
    refresh()
    area.scrollTop = 0
  })
  click('#insertKey', () => insert([2, 4, 1, 1], [2, 4, 1, 0]))
  click('#insertWait', () => insert([4, 0, 15, 0]))
  area.onclick = (e) => {
    const op = e.target.dataset.op
    if (!op) return
    const j = +e.target.closest('.step').dataset.step
    if (op === 'insert') records.splice(j + 1, 0, [4, 0, 15, 0])
    else records.splice(j, 1)
    refresh()
  }
  area.oninput = (e) => {
    const field = e.target.dataset.field
    const j = +e.target.closest('.step').dataset.step
    const r = records[j]
    if (field === 'delay') {
      const val = e.target.valueAsNumber
      records[j] = [4, 0, ...(e.target.validity.valid ? le(val) : [NaN, 0])]
    }
    if (field === 'key') r[1] = +e.target.value
    if (field === 'type') {
      records[j] =
        e.target.value === 'wait'
          ? [4, 0, 15, 0]
          : [2, r[0] === 2 ? r[1] : 4, 1, +(e.target.value === 'down')]
      e.target.closest('.step').outerHTML = row(j)
      $('#setDelays').disabled = !records.some((r) => r[0] === 4)
    }
  }
  click('#cancelEdit', () => dialog.close())
  click('#applyEdit', () => {
    try {
      if (records.some((r) => r.some((v) => !Number.isInteger(v))))
        throw Error('Delays must be whole milliseconds from 0 to 65535.')
      if ($('#modal .settings input:invalid')) throw Error('Check the number of repeats and delay.')
      const held = new Set()
      for (const [type, key, , down] of records) {
        if (type !== 2) continue
        if (!!down === held.has(key))
          throw Error('Check the key down and up order for ' + keyName(key) + '.')
        if (down) held.add(key)
        else held.delete(key)
      }
      if (held.size) throw Error('Add a key up step for ' + [...held].map(keyName).join(', ') + '.')
      const nextNames = names.slice()
      nextNames[i] = $('#macroName').value.trim()
      editNamedTable(nextNames, (draft) =>
        changeMacro(draft, i, {
          mode: +$('#mode').value,
          count: +$('#times').value,
          delay: +$('#repeat').value,
          press: +$('#trigger').value,
          events: records.flat(),
        }),
      )
      dialog.close()
      render()
    } catch (e) {
      $('.error').textContent = e.message
    }
  })
}

let events = []
const macroPanels = new Map()
function recorder() {
  const b = blob(),
    { list } = info
  const panel = macroPanels.get(slot)
  html(
    '#panel',
    `<article class="full">${heading('Macros', 'Stored macros', '<small>' + list.length + ' in this profile</small>')}
    ${
      list
        .map((m, i) => {
          const mode =
            ['', 'Play once', 'Repeat × ' + m.count, 'While held', 'Toggle repeat'][m.mode] ||
            'Mode ' + m.mode
          const triggers = m.uses
            .map(
              ({ k, layer }) => (layer === 1 ? 'Fn + ' : layer === 2 ? '2nd · ' : '') + keyName(k),
            )
            .join(', ')
          return `<details class="macroItem" name="macros" data-panel="${i}" ${panel === String(i) ? 'open' : ''}>
          <summary><strong>${esc(m.label)}</strong><span>${esc(triggers || 'Unassigned')}</span><small>${m.events.length / 4} steps</small>${icon('down')}</summary>
          <div class="macroBody"><div class="group">${m.uses.map(({ k, layer }) => `<button data-use="${k}" data-layer="${layer}">${layerNames[layer]} · ${keyName(k)}</button>`).join('') || '<small>Unassigned</small>'}<small>${mode} · On ${m.press ? 'press' : 'release'} · ${m.delay} ms repeat delay</small></div>
      <div class="group macro-actions"><button data-edit="${i}">Edit</button><button data-rebind="${i}">Rebind</button><button data-delete="${i}">Delete</button></div>
      <div class="steps">${steps(m.events)
        .map((s) => (s.delay ? '<small>' + s.text + '</small>' : '<kbd>' + esc(s.text) + '</kbd>'))
        .join('')}</div></div></details>`
        })
        .join('') ||
      '<p>No macros in this profile. Look for the play symbol beside other profiles.</p>'
    }</article>
    <article class="full recordPanel"><details class="macroItem" name="macros" data-panel="record" ${panel === 'record' ? 'open' : ''}><summary><strong>Record a macro</strong>${icon('down')}</summary><div class="macroBody">
  <p>Record key presses and timing here only. Click outside the recording area to stop. Playback on hardware is experimental.</p>
  <div id="recording" tabindex="-1" hidden>Recording…</div>
  <div class="group"><button id="record">Start recording</button><button id="stop" hidden>Stop recording</button><span id="summary"></span>
  <select id="play" aria-label="Playback">${options(
    [
      [1, 'Play once'],
      [2, 'Repeat N times'],
      [3, 'While held'],
      [4, 'Toggle repeat'],
    ],
    1,
  )}</select>
  <label>On<select id="press">${options(
    [
      [1, 'Press'],
      [0, 'Release'],
    ],
    1,
  )}</select></label>
  <label>N<input type="number" min="1" max="255" value="2" id="count"></label>
  <label>Delay (ms)<input type="number" min="0" max="65535" value="15" id="delay"></label>
  <button id="add" class="dark">Bind to primary</button></div>
  </div></details></article>`,
  )
  const currentSlot = slot
  document.querySelectorAll('.macroItem').forEach(
    (item) =>
      (item.ontoggle = () => {
        if (!item.isConnected) return
        if (item.open) macroPanels.set(currentSlot, item.dataset.panel)
        else if (macroPanels.get(currentSlot) === item.dataset.panel)
          macroPanels.delete(currentSlot)
      }),
  )
  $('#add').disabled = !selected.size
  list.forEach((m, i) => {
    click('[data-edit="' + i + '"]', () => editMacro(i, m))
    click('[data-rebind="' + i + '"]', () => rebind(i, m))
    click('[data-delete="' + i + '"]', () => {
      if (
        !confirm(
          'Delete ' +
            m.label +
            ' from this draft and restore its ' +
            m.uses.length +
            ' bindings to defaults?',
        )
      )
        return
      try {
        const nextNames = names.slice()
        nextNames.splice(i, 1)
        editNamedTable(nextNames, (draft) => changeMacro(draft, i, null))
        macroPanels.delete(slot)
        render()
      } catch (e) {
        notice(e.message)
      }
    })
  })
  document.querySelectorAll('[data-use]').forEach(
    (btn) =>
      (btn.onclick = () => {
        selectOnly(+btn.dataset.use)
        layer = +btn.dataset.layer
        tab = 1
        render()
      }),
  )
  const area = $('#recording'),
    held = new Set()
  let last
  const summary = () => {
    const steps = []
    for (let i = 0; i < events.length && steps.length < 10; i += 4) {
      if (events[i] === 2) steps.push(labels[events[i + 1]] + (events[i + 3] ? '↓' : '↑'))
    }
    $('#summary').textContent = events.length / 4 + ' events  ' + steps.join(' ')
  }
  summary()
  click('#record', () => {
    if (!area.hidden) return
    events = []
    last = null
    summary()
    area.hidden = false
    $('#record').hidden = true
    $('#stop').hidden = false
    area.focus()
  })
  click('#stop', () => area.blur())
  area.onkeydown = area.onkeyup = (e) => {
    e.preventDefault()
    const k = codes[e.code],
      down = e.type === 'keydown'
    if (!k || down === held.has(k)) return
    if (events.length > 9000) {
      area.blur()
      return
    }
    if (last !== null) events.push(4, 0, ...le(Math.min(65535, Math.round(e.timeStamp - last))))
    events.push(2, k, 1, +down)
    last = e.timeStamp
    if (down) held.add(k)
    else held.delete(k)
    summary()
  }
  area.onblur = () => {
    held.forEach((k) => events.push(2, k, 1, 0))
    held.clear()
    area.hidden = true
    $('#stop').hidden = true
    $('#record').hidden = false
    summary()
  }
  click('#add', () => {
    if (!events.length) return notice('Record a sequence first.')
    if (!$('#count').checkValidity() || !$('#delay').checkValidity() || !+$('#count').value)
      return notice('Check repeat count and delay.')
    try {
      editNamedTable([...names], (draft) => {
        const action = appendMacro(
          draft,
          +$('#play').value,
          +$('#press').value,
          +$('#count').value,
          +$('#delay').value,
          events,
        )
        selected.forEach((k) => bind(draft, k, 0, action))
      })
      events = []
      macroPanels.set(slot, String(list.length))
      render()
      notice('Macro bound to selected keys.')
    } catch (e) {
      notice(e.message)
    }
  })
}
let lights = [],
  lightTimer,
  lightGeneration = 0
function stopLights() {
  lightGeneration++
  clearTimeout(lightTimer)
}
function startLights() {
  stopLights()
  const generation = lightGeneration
  const settings = lights[activeSlot]
  if (!device || !settings?.enabled) return
  async function frame() {
    if (generation !== lightGeneration || !device) return
    if (!busy) {
      try {
        await device.send(lightFrame(settings, performance.now()))
      } catch (e) {
        if (generation !== lightGeneration) return
        stopLights()
        notice('Lighting stopped. ' + e.message)
        return
      }
      if (settings.effect === 0) return
    }
    if (generation === lightGeneration) lightTimer = setTimeout(frame, 40)
  }
  lightTimer = setTimeout(frame, 20)
}
function markActive(index) {
  activeSlot = index
  tap = null
  startLights()
}
function activateSelected() {
  return run(async () => {
    const target = slot
    markActive(null)
    await device.activate(target)
    markActive(target)
    notice('Activated ' + nameOf(originals[target]))
  })
}
click('#activateSelected', activateSelected)
function showActive() {
  const known = activeSlot !== null
  const same = activeSlot === slot
  $('#activeName').textContent = known
    ? 'Active · ' + (activeSlot + 1) + ' / ' + nameOf(originals[activeSlot])
    : 'Active profile unknown'
  $('#activeName').classList.toggle('known', known)
  $('#activeHint').textContent = !known
    ? device.events
      ? 'Switch profiles with Fn+Z or activate one here.'
      : 'Keyboard events unavailable. Activate a profile here.'
    : !device.events
      ? 'Last activated here. Hardware switches cannot be tracked.'
      : same
        ? lights[slot].enabled
          ? 'Custom lighting enabled'
          : 'Custom lighting off'
        : 'Editing slot ' + (slot + 1)
  $('#activateSelected').textContent = (same ? 'Reactivate' : 'Activate') + ' slot ' + (slot + 1)
  $('#activateSelected').title =
    'Load the saved profile and reset live previews. Your draft is preserved.'
}
let previewTimer
function previewLights() {
  clearTimeout(previewTimer)
  if (!device || tab !== 4) return
  const settings = lights[slot]
  const data = lightFrame(settings, performance.now())
  for (let i = 2; i < data.length; i += 4) {
    const key = board.querySelector('[data-key="' + data[i] + '"]')
    key?.style.setProperty('--paint', 'rgb(' + data.slice(i + 1, i + 4).join(' ') + ')')
  }
  if (settings.effect && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    previewTimer = setTimeout(previewLights, 65)
}

const palette = [
  '#ffffff',
  '#ff3c32',
  '#ff7a22',
  '#ffe600',
  '#43eb72',
  '#14e5e5',
  '#287cff',
  '#914dff',
  '#ff4aba',
  '#000000',
]
function lighting() {
  const settings = lights[slot]
  const { colors, effect, brightness, enabled } = settings
  const color = colors[first()] || '#fc581c'
  html(
    '#panel',
    `<article class="full lighting">
    <div class="line lightTitle"><h3>${icon('Lighting')}${esc(nameOf(blob()))}</h3>
      <label>${toggle('stream', 'Custom lighting for this profile', enabled)} Enable custom lighting</label>
    </div>
    <div class="lightControls">
      <div class="paintControls">
        <label for="color">Key color</label>
        <div class="colorInputs"><input aria-label="Color" type="color" id="color" value="${color}">
          <input aria-label="Hex color" type="text" id="hex" spellcheck="false" maxlength="7" value="${color.toUpperCase()}">
          <button id="paint" class="primary" ${selected.size ? '' : 'disabled'}>Apply color</button>
        </div>
        <div class="palette">${palette.map((c) => `<button data-color="${c}" aria-label="Choose ${c}" title="${c}" style="--swatch:${c}"></button>`).join('')}</div>
      </div>
      <div class="lightOutput">
        <label>Effect<select id="effect">${options(entries(['Static', 'Breathing', 'Rainbow wave']), effect)}</select></label>
        <label>Brightness<input type="range" id="brightness" value="${brightness}"><output id="level">${brightness}%</output></label>
      </div>
    </div>
    <small id="lightHint"></small>
  </article>`,
  )
  function sync() {
    const rainbow = settings.effect === 2
    $('.paintControls').hidden = rainbow
    $('.lightControls').classList.toggle('rainbow', rainbow)
    $('#lightHint').textContent =
      (rainbow ? 'Rainbow wave overrides key colors. ' : '') +
      (!settings.enabled
        ? 'Preview only. Enable custom lighting to send it to the keyboard.'
        : slot === activeSlot
          ? 'Live on slot ' + (slot + 1) + '. Changes are saved in this browser.'
          : 'Activate slot ' +
            (slot + 1) +
            ' to use these lights. Settings are saved in this browser.')
    previewLights()
  }
  function persist() {
    localStorage.setItem(lightKey(blob(), slot), JSON.stringify(settings))
    if (slot === activeSlot) startLights()
    sync()
    showActive()
  }
  function setColor(value) {
    $('#color').value = value
    $('#hex').value = value.toUpperCase()
    $('#hex').setCustomValidity('')
    for (const swatch of document.querySelectorAll('[data-color]'))
      swatch.setAttribute('aria-pressed', String(swatch.dataset.color === value.toLowerCase()))
  }
  setColor(color)
  sync()
  $('#color').oninput = (e) => setColor(e.target.value)
  $('#hex').oninput = (e) => {
    const v = e.target.value.trim().replace(/^#/, '')
    if (/^[0-9a-f]{6}$/i.test(v)) setColor('#' + v)
    else e.target.setCustomValidity('Enter a six-digit hex color.')
  }
  $('.palette').onclick = (e) => {
    if (e.target.dataset.color) setColor(e.target.dataset.color)
  }
  $('#stream').onchange = (e) => {
    settings.enabled = e.target.checked
    persist()
    if (!settings.enabled && slot === activeSlot)
      $('#lightHint').textContent =
        'Streaming stopped. Reactivate this slot to restore onboard lighting and clear live previews.'
  }
  $('#brightness').oninput = (e) => {
    settings.brightness = +e.target.value
    $('#level').textContent = settings.brightness + '%'
    persist()
  }
  $('#effect').onchange = (e) => {
    settings.effect = +e.target.value
    persist()
  }
  click('#paint', () => {
    if (!$('#hex').reportValidity()) return
    selected.forEach((k) => (colors[k] = $('#color').value))
    persist()
  })
}

render()
if (sessionStorage.getItem('websteel-connected') && navigator.hid?.getDevices) await connect(true)
