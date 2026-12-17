# Websteel

[Open Websteel](https://riotw.github.io/websteel-pages/) in desktop Chrome or Edge. Connect your keyboard over USB and configure it in the browser. No installation or local server is required.

> [!WARNING]
> **Websteel is fully AI-generated. Use it at your own risk.** This unofficial, reverse-engineered project is unaffiliated with SteelSeries.
>
> Hardware testing was limited to **one first-generation wired SteelSeries Apex Pro Mini** (61-key ANSI, USB ID `1038:161e`) running **firmware 1.19.7**. **Gen 3 is untested and likely incompatible.** Other layouts and firmware versions are untested. Saving can corrupt or overwrite onboard profiles. Export a backup before editing.

## Getting started

1. Close SteelSeries GG, click **Pair keyboard** and choose the wired Apex Pro Mini.
2. Open the profile menu, select a slot and use **Export .bin** to keep a backup. Repeat for any other slots you plan to change.
3. Click or drag across keys to select them. On small screens, use **Enlarge keys**. Selecting a slot for editing leaves the active profile unchanged.
4. **Save profile** writes the selected slot, verifies it and activates it. Keep the keyboard plugged in until verification finishes. Writes require firmware 1.19.7. To restore a backup, choose **Restore .bin** for the same profile, review it and save.

## Features and limits

- **Profiles** — Inspect five onboard slots, switch profiles, reset settings or discard edits. If the active slot is unknown after opening the site, activate the desired slot once. Websteel can track switches while connected.
- **Key settings** — Adjust actuation, Rapid Trigger and protection per key. Configure Rapid Tap pairs and remap primary, Fn and secondary actions.
- **Macros** — Expand a macro to inspect, rename, rebind or delete it. Record new sequences, reorder steps and change individual or bulk delays. Custom playback and some live previews are experimental.
- **Lighting** — Set per-key colors, brightness and effects for each profile. Keep the page open for streaming. Reactivating a slot clears temporary previews. Lighting settings and macro names stay in this browser.

## Privacy and compatibility

WebHID communicates directly with the keyboard. The app does not upload profiles or macros. Unsaved profile edits are temporary. Before writing, Websteel keeps the latest backup for each slot in this browser. Saving never downloads a file. To get a file, choose **Export .bin**, **Export draft** or **Download last backup**. Keep exported files private because they can contain recorded keystrokes. Settings saved on localhost do not transfer automatically to the hosted site.

Linux users who get a permission error may need a udev rule for this device. Install the following in a local udev rules file, reload the rules and reconnect the keyboard.

```udev
SUBSYSTEM=="hidraw", ATTRS{idVendor}=="1038", ATTRS{idProduct}=="161e", TAG+="uaccess"
```
