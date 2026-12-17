# Websteel

Websteel is a free, open-source keyboard driver and configurator for the **first-generation wired SteelSeries Apex Pro Mini**. It runs in your browser and uses WebHID to communicate directly with your keyboard over USB. You can remap keys, adjust how far you press them before they register, edit macros and customize lighting without installing SteelSeries GG

[Open Websteel](https://riotw.github.io/websteel-pages/)

> [!WARNING]
> **Websteel is fully AI-generated and unofficial. Use it at your own risk.** This reverse-engineered project is unaffiliated with SteelSeries.
>
> Hardware testing covers **one first-generation wired Apex Pro Mini** (61-key ANSI, USB ID `1038:161e`) running **firmware 1.19.7**. **Gen 3 is untested and likely incompatible.** Other layouts and firmware versions are untested. Saving can overwrite or corrupt onboard profiles. Back up each profile before editing it.

![Websteel Actuation tab with WASD selected at 0.5 mm and Rapid Trigger enabled on a sample Gaming profile](docs/websteel.png)

## Getting started

1. **Connect your keyboard.** Plug it into your computer over USB and [open Websteel](https://riotw.github.io/websteel-pages/) in desktop Chrome or Edge.
2. **Pair it.** Click **Pair keyboard**, select your Apex Pro Mini in the browser prompt and approve the connection. Websteel reads the five profiles stored on the keyboard.
3. **Back up a profile.** Select the profile you want to edit in the sidebar. Click its name next to **Save profile** and choose **Export .bin**. Keep the file somewhere safe.
4. **Make a change.** For example, open **Actuation**, click **WASD** to select the four movement keys and adjust **Actuation point**. A lower value means less travel before the key registers.
5. **Save when ready.** Click **Save profile** and confirm the slot number. Websteel writes, verifies and activates that profile. Keep the keyboard plugged in until verification finishes. Writing requires firmware 1.19.7.

## What you can configure

- **Profiles** — Switch between five onboard profiles, rename them, reset settings or discard edits. Selecting a profile for editing leaves the active profile unchanged.
- **Keys** — Adjust actuation, Rapid Trigger and protection per key. Set up Rapid Tap pairs and remap primary, Fn and secondary actions.
- **Macros** — Record, rename, rebind or delete macros. Drag steps to reorder them and change delays individually or all at once. Custom macro playback and some live previews are experimental.
- **Lighting** — Choose per-key colors, brightness and effects for each profile. Keep the page open to stream effects. Lighting settings and macro names stay in this browser.

## Backups and privacy

Websteel does not upload profiles or macros. Before each write, it stores the latest backup for that slot in your browser. Files download only when you choose **Export .bin**, **Export draft** or **Download last backup**. Keep these files private because they can contain recorded keystrokes.

To restore a profile, select the original slot, open the profile menu and choose **Restore .bin**. Review the restored settings, then click **Save profile** to write them to the keyboard.

## Troubleshooting

**Keyboard won't connect?** If SteelSeries GG or another keyboard utility is running, quit it and retry pairing. Another app may already be communicating with the keyboard.

**Active profile unknown?** Websteel can track profile switches while connected. If it can't identify the current slot when you open the page, select the profile you want to use and click **Activate slot**. This clears temporary previews.

Linux users who get a permission error may need a udev rule for this device. Install the following in a local udev rules file, reload the rules and reconnect the keyboard.

```udev
SUBSYSTEM=="hidraw", ATTRS{idVendor}=="1038", ATTRS{idProduct}=="161e", TAG+="uaccess"
```

## How it was made

Websteel's protocol support comes from reverse engineering the keyboard's USB traffic:

1. **Capture.** A Windows 11 virtual machine ran SteelSeries GG with the keyboard attached through USB passthrough. Wireshark captured the USB traffic between GG and the keyboard while each setting was changed.
2. **Reverse engineering.** Claude Opus 5.5 decoded the captures into the protocol spec and the tools that read and write profiles from Linux.
3. **Interface and README.** GPT-6.2 Astra built the WebHID interface and wrote this README.

From start to finish, the whole project took about three hours.

## License

Websteel uses the [Zero-Clause BSD license (0BSD)](LICENSE). You can use, copy, modify, redistribute and sell the software. You do not need to give credit, include a license notice or publish your changes. The software comes without warranty.
