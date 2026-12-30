# HUENIT protocol notes

This app talks to the arm as a line-based G-code device. Desktop Chrome or Edge over USB serial is the primary path. Android Chrome can use Bluetooth. A browser cannot open the arm’s unpublished Wi-Fi stack.

## USB serial

Confirmed from manufacturer `robot.py`, official docs, and serial captures:

- 115200 baud, 8 data bits, no parity, 1 stop bit
- Commands end with a line feed
- Wait for `ok` before the next line
- `G21`, `G90` / `G91`, `G0` / `G1`, `M400`
- Home is `G0 X0 Y180 Z0`, not `G28`
- `M1008 A5` returns `COORD` and is a pose query
- `M1008 A3` is an alternate pose query
- `M17` / `M84` motors, `M1400` vacuum, `M1401` valve
- FTDI USB id `0403:6015` reported by community detectors

`G28` is blocked in the streamer, the console, and the session. The arm has no limit switches.

## Laser

Official HUENIT LAB, unpacked from LAB 1.0.262 and checked against later LAB builds, uses:

- `M1601 S-1` enable the laser module
- `M1601 S{percent * 10}` set power, so 100% is `S1000`
- `M1601 S0` laser off
- `M1601 S-2` disable the laser module
- Low-power guide: `M1601 S-1` then `M1601 S50`
- LAB stop path: `M410` then `M1601 S-2`

LAB 1.0.262 rewrites generated `M3` to `M1601 S+(10*power)` and `M5` to `M1601 S0`. This app does the same when the HUENIT dialect is selected. Marlin `M3` / `M5` remains an advanced fallback.

Firmware 2.1.0 string tables examined here do not contain `M1601`. The command is confirmed from official LAB, not from a live arm in this environment.

`M1402` was not found. Firmware 2.1.0 `M1403` is solenoid timing (`P` / `U` / `C` / `K`). Module tracking uses `M1600`. `M114` replies include `current_module`.

## Work envelope

The preview and the job checks use the official HUENIT workspace test, not a full circle and not the brochure sector.

- HUENIT LAB 1.0.262 `resources/robot_blocks/robot.py` `checkXYZ()` accepts a pose only inside a Z-dependent radial band, and rejects it when `y < 0` and `(-y) / hypot(x, y) > 0.98`. That rear limit leaves about 337° of base sweep and a dead wedge of about 23° behind the arm.
- Firmware 2.1.0 from gganada/Huenit_update_repo stores the same radial constants and the float `0.98`, and reports `No reachable to X` and `POS REJECT: unreachable`.
- ledicarus/huenit-control-center ports the same `checkXYZ` test, including `0.98`.
- LAB 2.1.2 Blockly `checkXYZ` keeps the radial polynomial. Its angle line is written `-0.93 > ix` and never rejects a pose, so it is not used as the limit.
- At Z = 0 the official check reaches about 123–377 mm straight ahead. Inner and outer radius change with Z.
- Published figures are different: arm reach 390 mm without a module; laser working range `425 mm radius x 220°`; Yanko Design says the arm rotates up to 200°. The 0–270° SDK limit is the suction wrist (`M9996`), not the base.

Jobs, frames, and lineups that leave the official sector are blocked. The shaded area in the preview is outside that sector.

## Camera bridge

The camera cannot be programmed through the arm. One-time install: plug the camera into the computer and write the bridge.

Connect DC power to the arm before attaching the camera. Attaching the camera first and then connecting DC can cause an overcurrent.

The bridge needs both `/flash/bridge.py` and the launcher `/flash/main.py`. Stock firmware runs `/flash/main.py` only when the camera button is pressed at the stock screen, so the button must be pressed after every power-up. The eye LEDs change when the bridge starts. Amber means the launcher failed.

The camera then sends `CAMREADY`, then `CAMALIVE` every 3 seconds. The app shows Camera bridge running while that heartbeat is fresh. If it is absent, press the camera button.

Through the arm USB or Bluetooth link, after the camera button starts the bridge:

- `M118 P0 CAMPING 1` expects `CAMPONG`
- `M118 P0 CAMSNAP 35 half` starts a snapshot
- Replies: `CAMIMG <bytes> <chunks> <sum16>`, then `CAMD <i> <base64>`, then `CAMEND`
- Checksum is `sum(bytes) & 0xFFFF`
- Chunks are 45 bytes

This bridge is from the ledicarus control-center notes. It was not re-proven on hardware in this environment. The K210 returning contour coordinates over `M118` is a future improvement; this app detects shapes in the browser.

A second camera USB cable at 1,500,000 baud is only an advanced fallback.

## Bluetooth

Confirmed from HUENIT arm firmware 2.1.0 strings, including the gganada update image:

- Device name `HUENIT_%04X`
- Nordic UART Service `6E400001-B5A3-F393-E0A9-E50E24DCCA9E`
- Write `6E400002-B5A3-F393-E0A9-E50E24DCCA9E`
- Notify `6E400003-B5A3-F393-E0A9-E50E24DCCA9E`
- Line-based G-code (`BLE RX: line too long`)
- `M1711` enables Bluetooth (`Bluetooth not enabled. Use M1711 first.`)

Pairing: hold the arm button 3 seconds until the blue light blinks. The official Android package `com.huenit.app` uses Bluetooth. The APK could not be unpacked here (mirrors returned 403). Desktop LAB uses USB and does not need these UUIDs.

Browser writes are chunked to 20 bytes. iPhone browsers do not expose Web Bluetooth.

The app remembers the paired device id for one-tap reconnect when the browser still grants it, and tries to reconnect after a dropout. After any disconnect the laser is commanded off if the link is still writable, and again after a successful reconnect.

## Wi-Fi

Firmware strings include ESP Wi-Fi connect and ping (`Connecting to WiFi...`, `www.google.com`). No HTTP server, WebSocket, or documented G-code TCP port was found. A browser cannot open raw TCP, so this app does not offer a Wi-Fi control path. A later bridge would need a WebSocket or a small local proxy if a port is confirmed.

## Safety used by the app

- Laser off on stop, job end, and disconnect
- Watchdog turns the laser off if it stays on with no acknowledged motion for 8 seconds
- Confirm before the first burn of a session
- Never send `G28`
- Multi-pass jobs repeat the path in G-code (`PASS n/N`) and can step Z down each pass, because a pass count left only in the sender is easy for firmware or host software to ignore
