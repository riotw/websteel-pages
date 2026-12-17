import { le, check, equal } from './profile.mjs'
function packet(bytes, length) {
  const data = new Uint8Array(length)
  data.set(bytes)
  return data
}
const bytes = (v) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
function slot(n) {
  if (!Number.isInteger(n) || n < 0 || n > 4) throw Error('Invalid slot')
  return 128 + n
}
export class Apex {
  static async connect(onEvent, reconnect = false) {
    if (!navigator.hid) throw Error('WebHID unavailable. Open the HTTPS site in desktop Chrome or Edge.')
    const devices = reconnect
      ? (await navigator.hid.getDevices()).filter(
          (d) => d.vendorId === 0x1038 && d.productId === 0x161e,
        )
      : await navigator.hid.requestDevice({
          filters: [{ vendorId: 0x1038, productId: 0x161e }],
        })
    if (
      reconnect &&
      devices.filter((d) => d.collections.some((c) => c.usagePage === 0xffc0)).length !== 1
    )
      throw Error('Choose your keyboard with Connect keyboard.')
    const find = (page) => devices.find((d) => d.collections.some((c) => c.usagePage === page))
    const cmd = find(0xffc0),
      events = find(0xffc1)
    if (!cmd) throw Error('No Apex Pro Mini command interface selected.')
    const apex = new Apex(cmd, events)
    try {
      for (const d of apex.devices) if (!d.opened) await d.open()
      apex.listener = (e) => onEvent(bytes(e.data))
      events?.addEventListener('inputreport', apex.listener)
      apex.firmware = new TextDecoder().decode((await apex.query(0x90)).slice(2)).split('\0')[0]
      apex.region = (await apex.query(0xf5))[2]
      return apex
    } catch (e) {
      await apex.close()
      throw e
    }
  }
  constructor(cmd, events) {
    this.cmd = cmd
    this.devices = [...new Set([cmd, events].filter(Boolean))]
    this.events = events
  }
  async close() {
    this.events?.removeEventListener('inputreport', this.listener)
    await Promise.allSettled(this.devices.map((d) => d.close()))
  }
  query(command, ...args) {
    if (command === 0xb2) slot(args[0])
    return new Promise((resolve, reject) => {
      const finish = (error, data) => {
        clearTimeout(timer)
        this.cmd.removeEventListener('inputreport', listen)
        if (error) reject(error)
        else resolve(data)
      }
      const listen = (e) => {
        const r = bytes(e.data)
        if (r[0] === command) finish(r.length < 4 || r[1] ? Error('Command rejected') : null, r)
      }
      const timer = setTimeout(
        () => finish(Error('Keyboard timed out. Reconnect before retrying.')),
        2000,
      )
      this.cmd.addEventListener('inputreport', listen)
      this.cmd.sendReport(0, packet([command, ...args], 64)).catch(finish)
    })
  }
  send(data) {
    return this.cmd.sendFeatureReport(0, packet(data, 512))
  }
  async read(n) {
    const b = new Uint8Array(11500)
    // Each reply starts at off + 2 and includes off + len (PROTOCOL §5).
    for (let off = 0; off < b.length; off += 499) {
      const len = Math.min(500, b.length - off)
      await this.send([0x83, 1, slot(n), ...le(len), ...le(off)])
      let r = bytes(await this.cmd.receiveFeatureReport(0))
      if (!r[0] && r[1] === 0x83) r = r.subarray(1)
      if (r[0] !== 0x83 || r[1] || r.length < Math.min(len + 1, b.length - off))
        throw Error('Bad profile read')
      b.set(r.subarray(2, Math.min(len + 1, b.length - off)), off + 2)
    }
    return check(b)
  }
  async activate(n) {
    slot(n)
    if ((await this.query(0xb2, n))[2] !== n) throw Error('Activation failed')
    await this.query(0x34)
  }
  async save(n, b, original, backup) {
    check(b)
    if (this.firmware !== '1.19.7') throw Error('Writes require firmware 1.19.7.')
    const current = await this.read(n)
    if (!equal(current, original)) throw Error('Keyboard changed. Reload profiles before saving.')
    await backup(current)
    await this.query(2, 1, slot(n))
    for (let off = 0; off < b.length; off += 500) {
      // The firmware consumes a 32-bit offset relative to blob[2]. Using
      // profile bytes as the upper offset silently drops nonzero boundaries.
      await this.send([3, 1, slot(n), 244, 1, ...le(off), 0, 0, ...b.subarray(off + 2, off + 502)])
      await new Promise((resolve) => setTimeout(resolve, 15))
    }
    const r = await this.query(0xb1, n)
    if (r[2] !== n || r[3] !== 1)
      throw Error('Commit failed. Keep your backup. Slot ' + (n + 1) + ' was not activated.')
    let back
    try {
      back = await this.read(n)
    } catch (e) {
      throw Error(
        'Slot ' + (n + 1) + ' read-back failed before activation. Keep your backup. ' + e.message,
      )
    }
    if (!equal(back, b)) throw Error('Verification failed before activation. Keep your backup.')
    await this.activate(n)
  }
}
