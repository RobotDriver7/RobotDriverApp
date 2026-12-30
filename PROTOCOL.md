# HUENIT protocol notes

This app talks to the arm as a line-based G-code device. Desktop Chrome or Edge over USB serial is the primary path. Android Chrome can use Bluetooth. A browser cannot open the arm’s unpublished Wi-Fi stack.

## USB serial

Confirmed from manufacturer `robot.py`, official docs, and serial captures:

- 115200 baud, 8 data bits, no parity, 1 stop bit
- Commands end with a line feed
- Wait for `ok` before the next line
- `G21`, `G90` / `G91`, `G0` / `G1`, `M400`
- Home is `G0 X0 Y180 Z0`, not `G28`
- `M1008 A3` reads XYZ and does not move the arm
- `M1008 A2` reads joint angles
- `M1008 A1` re-syncs encoders after free mode
- `M1008 A5` is the official home move. It is not a pose query. The app never sends it automatically. Home in this app is `G0 X0 Y180 Z0`.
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
- Line-based G-code (`BLE RX: line too long`, `BLE RX: buffer full, line dropped`, `err: BLE busy, command dropped`)
- `M1711` enables Bluetooth (`Bluetooth not enabled. Use M1711 first.`)
- Advertising timeout is 60 seconds (`BLE: Advertising timeout`). That is not a connected idle timeout.
- Firmware logs `BLE: Client connected` and `BLE: Client disconnected`. A second central, such as the HUENIT phone app, can take or drop the link.

Pairing: hold the arm button 3 seconds until the blue light blinks. The official Android package `com.huenit.app` uses Bluetooth. The APK is still unavailable here. Desktop LAB uses USB and does not need these UUIDs.

The browser cannot read the ATT MTU, so writes are framed as complete lines and chunked to 20 bytes. The write uses `writeWithoutResponse` only when the characteristic advertises that property; otherwise it uses write with response. After connect, the app waits briefly before the first write, because Android Chrome can report GATT connected before the link is ready. The notify listener is attached to `6E400003` before `startNotifications`, and again after reconnect. Writes go to `6E400002`. Replies are decoded with TextDecoder, including partial chunks, `\n`, and `\r\n`. A reply with no trailing newline is accepted after a short idle. Every raw notification byte is logged in Bluetooth diagnostics. `M1711` is sent after the UART characteristics are open. Firmware asks for `M1711` before Bluetooth G-code is accepted. No separate BLE reply handshake was found in firmware 2.1.0 strings. The official phone APK is still unavailable, and desktop LAB uses USB.

A real Android session showed writes reaching the arm, including motion, while every command timed out with no reply. If Bluetooth writes succeed and no notification bytes arrive, the app switches to no-ack mode: it paces each line from feedrate and distance, keeps one line in flight, and marks position reads, camera snapshots, and checks as USB only.

A real Android drop was reported as `writeValueWithoutResponse` while the GATT server was already disconnected, with the status pill still showing the last pose. The app now listens for `gattserverdisconnected`, checks `device.gatt.connected` before every write, reconnects with backoff, reopens the UART characteristics, and resubscribes to notifications. Tools includes Bluetooth diagnostics: services, characteristic properties, connect and disconnect times, the MTU note, and raw notifications, with Copy log.

If the link drops, the pill shows Disconnected or Reconnecting and the laser state is unknown. Keep the phone close, close the HUENIT phone app, and tap Reconnect. A timeout with the link still up is a separate “no reply” case, which can mean another program is holding the arm.

iPhone browsers do not expose Web Bluetooth.

The app remembers the paired device id for one-tap reconnect when the browser still grants it, and tries to reconnect after a dropout. After any disconnect the laser is commanded off if the link is still writable, and again after a successful reconnect.

## Wi-Fi

Firmware strings include ESP Wi-Fi connect and ping (`Connecting to WiFi...`, `www.google.com`). No HTTP server, WebSocket, or documented G-code TCP port was found. A browser cannot open raw TCP, so this app does not offer a Wi-Fi control path. A later bridge would need a WebSocket or a small local proxy if a port is confirmed.

## Cutting mat, registration, and height

The reference surface is an 8×6 inch green cutting mat: white 1 inch grid, half-inch lines in the middle, 1/8 inch ruler ticks, numbers 1–8 and 1–6, and 30/45/60° lines from the (1, 1) inch intersection. One inch is 25.4 mm, so the working area is 203.2 × 152.4 mm. The mat origin is the outer ruler corner beside the angle fan.

The preview can show a top-down mat map. The camera photo is warped by the mat homography onto that 8×6 inch rectangle, then the app draws the inch grid, the detected workpiece outline, the fitted design, and the reachable-sector edge. Readouts are in inches: object center X/Y on the mat grid, size, and rotation. The raw photo remains available as a toggle.

Camera calibration finds the green mat, the four outer white ruler corners at (0, 0), (8, 0), (8, 6), and (0, 6), and a pixel-to-millimetre homography. Orientation uses the grid and the angle fan. A low-confidence or uncertain orientation asks for another picture.

Mat-to-arm registration teaches those same four ruler corners. At each corner the app reads `M1008 A3`, then fits a similarity pose (position, rotation, and scale) by least squares. Residual error is reported per corner. A corner outside the reachable sector can be skipped, and three reachable corners are enough. Pixel-to-arm is the mat pose composed with the camera homography.

Work Z increases upward:

`work Z = mat surface Z + workpiece height + laser focus distance`

The mat surface Z comes from the registered corner heights. The plane fit flags a tilt above 1.5° or a Z spread above 2 mm. Workpiece height is the distance from the mat top to the workpiece top. If laser-dot triangulation is calibrated, Auto placement can measure that height; otherwise the manual height field is used.

Laser-dot triangulation is contactless. Calibrate once on the bare mat at two Z heights, then compare the dot position on the workpiece with the bare-mat sample. It needs a visible pointer dot and a camera snapshot. It is not a substitute for the focus helper.

No-camera placement is repeatable without detection. The user seats the workpiece against a corner stop, tape edge or the printable L-square, at a chosen grid point. The default stop is the (1, 1) inch intersection. The lower-left corner of the piece sits on that point. The same mat map shows the entered size and shape.

## Pointer, PVC, and StallGuard

Pointer mode uses the same `M1601` power scale as the burn. Calibration runs once on the PVC reference mat and that one level is used everywhere. The ramp uses short pulses, starts at zero, stops at the first clearly visible level, and never exceeds `S5` (0.5%). Even 1% of the 2.5 W laser is about 25 mW, so goggles, a session confirmation, and the watchdog apply to pointer mode. The pointer is not fired when there is no mat surface under the pose, including poses outside the reachable sector.

PVC can release chlorine if the laser marks the mat. Burn paths stay inside the workpiece with at least a 3 mm margin. Laser-on moves are clipped to that inset; travel moves stay, and the laser turns off at the boundary. Masking tape or paper on the mat corner is the recommended pointer target.

`M122` and `M914` are sent only as hardware checks. Firmware strings examined here include `M906`, StallGuard threshold text, and TMC connection errors. `M122` was not found in that firmware string table. Community notes say `M122 B` is system information. The checks show the raw reply and a supported, unsupported, or unknown verdict. StallGuard is used as an extra contact signal only when `M914` is judged supported.

Experimental encoder touch-off is off by default. It is for a spring-loaded probe, never the laser lens. The fallback is a guided paper test in 0.1 mm steps until the paper drags.

## Safety used by the app

- Laser off on stop, job end, and disconnect
- Watchdog turns the laser off if it stays on with no acknowledged motion for 8 seconds
- Confirm before the first burn of a session
- Never send `G28`
- Multi-pass jobs repeat the path in G-code (`PASS n/N`) and can step Z down each pass, because a pass count left only in the sender is easy for firmware or host software to ignore
