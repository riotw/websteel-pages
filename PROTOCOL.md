# SteelSeries Apex Pro Mini (wired) — USB HID protocol

Device `1038:161e`, firmware **1.19.7**. Everything here was observed on the wire (usbmon captures of
SteelSeries GG in a VM) and then confirmed from Linux over hidraw, unless marked
otherwise. Status tags: **[confirmed]** = reproduced from Linux, **[observed]** = seen in GG traffic only,
**[unknown]** = not understood.

## 1. USB interfaces

| iface | type | use |
|---|---|---|
| 0 | boot keyboard (EP 0x81) | 6KRO key reports |
| 1 | vendor, usage page 0xFFC0 | **command channel**: 64-byte output report, 64-byte input report (EP 0x82), 512-byte feature report. No report IDs. |
| 2 | NKRO keyboard | key bitmap reports |
| 3 | consumer (report id 1) + mouse (report id 2) | media keys, mouse-button bindings |
| 4 | vendor, usage page 0xFFC1, input only (EP 0x85) | **event channel**: unsolicited 64-byte reports |

WebHID: interfaces 1 and 4 are vendor usage pages and are not on the browser blocklist. On Linux the hidraw
nodes need a udev rule (`TAG+="uaccess"`, see the README).

hidraw ioctls (Linux): `HIDIOCSFEATURE = _IOC(RW,'H',0x06,len)`, `HIDIOCGFEATURE = _IOC(RW,'H',0x07,len)`,
buffer = 1 report-id byte (0) + 512 data bytes.

## 2. Command framing

- **Short commands**: 64-byte output report, zero padded. Reply arrives on the iface-1 input report as
  `<cmd> <status> <data...>`. status `00` = OK, `ff` = unknown command (e.g. `00` -> `00 ff`). **[confirmed]**
- **Bulk commands** (`03`, `38`, `40`, `83`): 512-byte feature report (SET_REPORT). `83` returns data through a
  GET feature report. `38`/`40` produce no reply.

## 3. Command reference

| cmd | dir | bytes | meaning | status |
|---|---|---|---|---|
| `90` | short | `90` -> `90 00 "1.19.7"` | firmware version string | confirmed |
| `f5` | short | `f5` -> `f5 00 RR` | get keyboard region | confirmed |
| `75` | short | `75 RR` -> `75 00` | set keyboard region (device-global, persists) | confirmed |
| `b2` | short | `b2 NN` -> `b2 00 NN` | activate profile slot NN (0-4 = 0x80-0x84). **Bare `b2` = slot 0!** | confirmed |
| `02` | short | `02 01 SS` -> `02 00` | begin write of slot SS (0x80-0x84) | confirmed |
| `03` | feature | `03 01 SS f4 01 <off u32le> <500 bytes>` | write chunk, off = 0,500,...,11000 (23 chunks) | confirmed |
| `b1` | short | `b1 NN` -> `b1 00 NN 01` | commit slot NN (NN = SS-0x80) | confirmed |
| `83` | feature | `83 01 SS <len u16le> <off u16le>`, then GET feature | read slot, see §5 | confirmed |
| `38` | feature | see §6 | live (RAM-only) per-key settings | confirmed (61, 65); observed (62, 66, 67) |
| `40` | feature | `40 3d <hid r g b> x61` | per-key RGB frame | confirmed |
| `34` | short | `34` -> `34 00` | valid, no data; GG sends after every activate/save. Does not commit live changes. | unknown |
| `f2` | short | `f2` -> `f2 00` | valid, no data; GG sends at startup/after saves. | unknown |

GG save sequence: `02 01 SS`, 23 x `03`, `b1 NN`, `b2 NN`, `34`, `90`. Chunks ~15 ms apart.
GG startup: `90`, `f5`, `90`, `f2`, `f5`, then 5 x 23 `83` reads (all slots).

Not tested on purpose: scanning other command bytes (could hit factory reset / bootloader entry).
Firmware update protocol: out of scope.

## 4. Profiles (slots)

Five onboard slots `0x80`-`0x84`. GG lists them in slot order. Slot names live in the blob (§7). No command to query the
active slot is known. For changes after connection see the `02 NN` event in §11. Each slot has a firmware-built-in lighting preset that plays when no host drives the
LEDs (slot 0x82: blue-purple-teal-red wave; slot 0x84: orange-yellow-green sweep). It is not in the blob.

## 5. Reading and writing a slot

**Read** `[confirmed]`: SET feature `83 01 SS <len> <off>`, then GET feature -> `[83, status, blob[off+2 .. off+len]]`.
`blob[off+1]` is never returned, so read with overlapping chunks (step `len-1`). Bytes 0-1 of the blob are
not readable; they are always `00 00`.

**Write** `[confirmed]`: begin, 23 chunks, commit (table above). For each offset, bytes 7 and 8
of the feature report **must be zero**. Byte 9 begins the 500-byte payload from
`blob[off+2:off+502]` (zero pad the final short slice). This is consistent with a 32-bit offset
relative to blob byte 2. Never put `blob[off:off+2]` into bytes 7–8. This older framing happened
to work when every boundary started with zeroes. With `ff ff` at 1000 the firmware returned
commit flag 0 and left damaged flash. The corrected layout passed a byte-for-byte round trip
on slot 0x84 with this case. Verify the entire slot before activation. The new contents apply when the slot is
(re)activated with `b2`. Never write a blob with a bad CRC.

**CRC** `[confirmed]`: STM32 hardware CRC-32: poly 0x04C11DB7, init 0xFFFFFFFF, no reflection, no final xor,
fed as 32-bit little-endian words, over `blob[2:11298]`, stored little-endian at `11298`.

## 6. Live settings (`0x38`) — RAM only

Applied instantly, never written to flash, lost on `b2` (profile switch) and on power cycle. `[confirmed]`
Use them for live preview, then write the slot to persist.

| bytes | table |
|---|---|
| `38 61 44 LL <hid h l> x68` | thresholds; LL `00` primary actuation, `02` second actuation |
| `38 62 44 <hid mode> x68` | release mode (0 normal, 2 rapid trigger, 3 protection) |
| `38 65 44 <hid sens> x68` | rapid-trigger sensitivity, 0.1 mm units |
| `38 66 EE` | rapid tap enable (reply `38 00 66`); not stored in the blob |
| `38 67 0a <idx hid1 hid2 mode 00 00> x10` | rapid tap pairs |

`44` = 68 entries, in any order (keyed by HID). Key bindings have no live command.

## 7. Config blob (11500 bytes)

Per-key tables are indexed by **slot order** (70 entries; 68 physical keys + 2 unused):

```
29 1e 1f 20 21 22 23 24 25 26 27 2d 2e 89 2b 14 1a 08 15 17 1c 18 0c 12 13 2f 30 31 39 04 16 07
09 0a 0b 0d 0e 0f 33 34 32 28 e1 64 1d 1b 06 19 05 11 10 36 37 38 87 e5 e0 e3 e2 8b 2c 8a 88 e6
e7 f0 e4 2a 00 00
```
(HID usages; `f0` = the SteelSeries/Fn key, `87-8b` = intl keys, `64` = ISO key.)

| offset | size | field | status |
|---|---|---|---|
| 0 | 2 | `00 00`, outside CRC, not readable | |
| 2 | 4 | u32 format version = 3 | observed |
| 6 | 24 | name, ASCII, zero padded | confirmed |
| 30 | 12 | `ff ff ff ff 53 39 47 e3 ff ff 20 00`, identical in every blob | unknown (maybe a bitmap over HID 0..95) |
| 42 | 8 | bitmap over HID 0..63: keys whose Fn-layer function != 0 | confirmed on 11 blobs |
| 50 | 16 | zero | |
| 66 | 4 | u32 0 | unknown, constant |
| 70 | 4 | u32 255 | unknown, constant |
| 74 | 4 | u32 10 | unknown, constant (not brightness: changing it does nothing visible) |
| 78 | 4 | u32 meta/Fn-layer key HID (default `f0`) | confirmed |
| 82 | 70x5 | normal-layer bindings (§8) | confirmed |
| 432 | 70x5 | Fn-layer bindings | confirmed |
| 782 | 4 | u32 6 | unknown, constant |
| 786 | 70 | actuation `h` per key | confirmed |
| 856 | 70 | release `l` per key | confirmed |
| 926 | 70 | second-actuation `h` (0 = off) | confirmed |
| 996 | 70 | second-actuation `l` | confirmed |
| 1066 | 70 | release mode (0 normal, 2 rapid trigger, 3 protection) | confirmed |
| 1136 | 70 | rapid-trigger sensitivity, 0.1 mm units (default 2) | confirmed |
| 1206 | 4 | u32 500 | unknown, constant |
| 1210 | 70 | per-key 20 (0x14) | unknown, constant |
| 1280 | 70x5 | second-actuation bindings | confirmed |
| 1630 | 10x4 | rapid tap pairs `<hid1> <hid2> <mode> <report_both_keys>` | observed |
| 1680 | ~9600 | macro area (§9) | confirmed |
| 11282 | 16 | GUID (last byte = config number) | observed |
| 11298 | 4 | CRC (§5) | confirmed |
| 11302 | 198 | `ff` padding | |

Fields marked unknown/constant are not in GG's own config model either (GG's database stores only name,
mappings, meta key, thresholds, second-actuation, release mode, RT sensitivity, rapid tap, region, guid).
**Always read-modify-write the blob** so unknown bytes pass through untouched.

### Actuation values (h = actuation, l = release; from GG `baseActuationMapping`) [confirmed]

Default 1.8 mm = `h 50, l 46`. Second actuation off = 255/255 in GG's model, 0 in the blob.

```
mm   l:h      mm   l:h      mm   l:h       mm   l:h
0.1  6:6      1.1  23:25    2.1  59:64     3.1 133:145
0.2  5:6      1.2  25:28    2.2  64:70     3.2 145:157
0.3  6:7      1.3  28:31    2.3  70:76     3.3 157:171
0.4  7:9      1.4  31:35    2.4  76:83     3.4 171:185
0.5  9:11     1.5  35:38    2.5  83:90     3.5 185:193
0.6 11:13     1.6  38:42    2.6  90:97     3.6 193:201
0.7 13:15     1.7  42:46    2.7  97:105    3.7 201:209
0.8 15:18     1.8  46:50    2.8 105:114    3.8 209:218
0.9 18:20     1.9  50:54    2.9 114:123    3.9 211:218
1.0 20:23     2.0  54:59    3.0 123:133    4.0 213:218
```

## 8. Binding entries (5 bytes: `<function> <4 codes>`)

| function | codes | meaning |
|---|---|---|
| `00` | `<hid>` | unbound |
| `01`-`08` | `<own hid>` | mouse button 1-8 (second byte ignored) |
| `30` | `<own hid>` | CPI toggle |
| `51` | `<hid>` | keyboard key |
| `61` | `<consumer usage>` | media/consumer key |
| `62` | `01` | switch profile |
| `62` | `02 01` | record macro (on-keyboard recording) |
| `62` | `03 01` / `04 01` | brightness down / up |
| `62` | `05` | Windows key lock |
| `62` | `06` / `07` | actuation step down / up |
| `62` | `08` | toggle rapid trigger |
| `62` | `09` | no visible effect, no event (GG never offers it) |
| `62` | `0a` | toggle rapid tap |
| `71` | `00 00 <record idx u16le>` | play macro starting at record idx (§9) |

"Meta Layer" in GG is not a function: it sets u32 @78 to the key's HID and writes the key as plain `51 <hid>`.
GG limit: max 8 dual (second-actuation) bindings.

## 9. Macros [confirmed]

Area at 1680: `01 00`, then 4-byte records starting at 1682 (record idx 0). A macro is:

```
77 <mode> <nevents u16le>        header; mode 1 play once, 2 play N times, 3 repeat while pressed,
                                 4 toggle auto-repeat (5 = toggle hold? greyed out in GG for this device)
<onkey> <count> <delay u16le>    settings; onkey 1 = on press, 0 = on release; count = N for mode 2;
                                 delay = repeat delay in ms (GG default 15)
02 <hid> 01 <1 down|0 up>        key event   (nevents counts these and delays)
04 00 <ms u16le>                 delay
```
Macros follow each other; bindings point at the header record index. Mouse/media steps inside macros were
never seen (GG did not produce them in tests). The `01 00` area header changes when recording on-keyboard
(`62 02`) — semantics unknown.

## 10. Lighting [confirmed]

`40 3d <hid r g b> x61` (61 LEDs, HIDs in this order work:
`04-27 29-30 33 34 36-39 e0-e5 e7 f0 28 31 e6`). Applies instantly. With no further frames the keyboard keeps
the last frame indefinitely. A profile switch or power cycle reverts to the slot's built-in preset.
There is no known way to store custom lighting on the keyboard. GG (Prism) streams ~30 fps.

## 11. Event channel (iface 4) [confirmed]

| report | meaning |
|---|---|
| `01 LL` | brightness level LL (0..10), from Fn+brightness keys. Not saved. |
| `02 NN` | onboard profile switch, zero-based destination NN. Observed `01`, `02`, `03`. Values `00` and `04` inferred. See caveat below. |
| `0d MM <32-byte HID bitmap>` then `0d 04`/`0d 03` | rapid trigger toggled (MM 02 on / 00 off for keys in bitmap) |
| `0e EE` | Windows key lock on/off |
| `0f HH LL <32-byte HID bitmap>` | actuation step changed: new h/l applied to keys in bitmap (keys bound to device functions are excluded) |
| `11 EE` | rapid tap enable on/off |

Bitmap = 256 bits over HID usages 0..255.

**Profile changes**: Fn+Z from a known slot 0x82 produced `02 03` on interface 4.
Earlier presses produced `02 01` and `02 02`. A host `b2 02` produced only the command
acknowledgment in the test. Track successful activations separately. The earlier
`02 00` report around macro recording may also have been a profile switch. Websteel
only treats it as a wrap to slot 0x80 when coming from slot 0x84. A cold-start active profile query
remains unknown. On Linux, HID GET_INPUT on both vendor channels and GET_FEATURE
on the command interface returned the previous lighting command (40) in testing.
The known 90, f5, f2 and 34 commands elicited no extra profile notification.

**Actuation step keys persist to flash**: ~3 s after a `0f` event the firmware rewrites the active slot's
`h[]`/`l[]` (all 70 entries) with the new values. Observed steps (l:h): `6:6` 0.1 mm (floor), `5:6` 0.2,
`7:9` 0.4, `11:13` 0.6, higher not mapped. The step position is firmware RAM state, independent of the slot's
thresholds (one step up from a 1.8 mm slot went to 0.2 mm). A configurator must re-read the slot after a `0f`
event. (One isolated case of a step not persisting while a live `0x38` table was active is unexplained.)

## 12. Region

`75 RR` / `f5`. Device-global, stored by firmware, any byte accepted. GG offers: 01 English (ANSI), 03 UK English,
04 Deutsch, 06 Français, 0a Norsk, 0d Japanese. It does **not** change the key codes the firmware sends
(tested: `\`, LShift, `` ` `` identical under 01 and 04); it only tells GG which layout to draw.
