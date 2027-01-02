# HUENIT protocol notes

This app talks to the arm as a line-based G-code device. Desktop Chrome or Edge over USB serial is the primary path. Android Chrome can use Bluetooth. A browser cannot open the arm’s unpublished Wi-Fi stack.

## USB serial

Confirmed from manufacturer `robot.py`, official docs, and serial captures:

- 115200 baud, 8 data bits, no parity, 1 stop bit
- Commands end with a line feed
- Wait for `ok` before the next line
- `G21`, `G90` / `G91`, `G0` / `G1`, `M400`
- Home raises Z, then moves to `X0 Y180` with `G1` and Z at least 30 mm. It is not `G28` and not `G0`.
- `M1008 A3` reads XYZ and does not move the arm
- `M1008 A2` reads joint angles
- `M1008 A1` re-syncs encoders after free mode
- `M1008 A5` is the official home move. It is not a pose query. The app never sends it automatically. Home raises Z, then moves to `X0 Y180` with `G1` and Z at least 30 mm.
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
- LAB stop path: `M4100` then `M1601 S-2`. The official Android app also sends `M4100` for E-stop.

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

## Stock camera

The default camera path does not install anything. Stock firmware facts are in `docs/camera-stock-protocol.md`.

The official Android app does not talk to the camera. LAB talks to the camera on the camera’s own USB port. Stock `robot.py` sends arm commands from the camera and waits for `ok`. Stock `main.py` streams JPEG on the camera USB port at 1,500,000 baud. Neither script returns color, shape, blob, rotation, or mat-corner results through the arm.

When a stock frame is available, this app finds the mat and the workpiece in that picture. Mock mode uses a rendered mat photo for the same path. If no frame is available, the app locates the mat from two ruler corners, then places the piece on the printed grid. The stock camera does not provide rotation or mat corners over the arm, so registration supplies the mat pose and the pointer trace checks the frame.

## Camera bridge

The camera bridge is optional and lives under Advanced. The camera cannot be programmed through the arm. One-time install: plug the camera into the computer and write the bridge.

Connect DC power to the arm before attaching the camera. Attaching the camera first and then connecting DC can cause an overcurrent.

Jeff's camera runs official CanMV v1.0.7. A normal boot runs `/flash/boot.py` and starts RobotDriver. Install writes that `boot.py`, leaves `/flash/led.py` unchanged, keeps UART1 on pins 6 and 7, and does not remap USB pins 4 and 5. The original `boot.py` stays in the backup and returns from Restore original camera software. If the phone connects and the script is quiet, setup can start `/flash/main.py` over the camera USB cable, and a later quiet script can still receive CAMSTART on the arm relay. Setup finishes once install and launch are done, even if no reply arrives. Pictures travel on the phone USB cable, not through the arm.

The camera then sends `CAMREADY`, then `CAMALIVE` every 3 seconds. The app shows Camera bridge running while that heartbeat is fresh. If it is absent, the app sends CAMSTART on the arm relay.

Through the arm USB or Bluetooth link, after the camera software has started:

- `M118 P0 CAMPING 1` expects `CAMPONG`
- `M118 P0 CAMSNAP 35 half` starts a snapshot
- Replies: `CAMIMG <bytes> <chunks> <sum16>`, then `CAMD <i> <base64>`, then `CAMEND`
- Checksum is `sum(bytes) & 0xFFFF`
- Chunks are 45 bytes

This bridge is from the ledicarus control-center notes. Camera-to-USB `M118 P0` was reported proven on 2026-12-20. Host-to-camera `M118 P0` is the same Marlin broadcast and is what the snapshot path uses, but it was not re-proven on hardware in this environment.

## Camera-run job

A wireless job can stay on the camera so the phone does not need Bluetooth replies:

1. Over USB, register the mat and send `M118 P0 CAMREG ox oy angle scale`. The camera stores that pose on `/flash/camreg.txt`.
2. The phone uploads a normalized path as `M118 P0 CAMJOB BEGIN`, `CAMJOB P ...`, `CAMJOB D <base64>`, `CAMJOB END <sum16>`, then `CAMJOB RUN`.
3. The camera runs CAMFIND, maps the workpiece through the stored registration, fits the design inside the workpiece minus the margin, traces the pointer frame at or below `S5`, then streams G-code to the arm.

Source findings, not a live hardware pass:

- Stock HUENIT camera `robot.py` opens UART1 pins 6/7 at 115200, writes `G0` / `G1` / `M400`, and waits for `ok`. Official camera samples and HUENIT OS call `robot.moveG0`. The manual says the camera reset button stops the camera and the connected arm. Camera-originated motion is the manufacturer’s own path. It was not re-run on an arm here.
- Firmware 2.1.0 Bluetooth receive assembles a line, queues it, and the drain path logs Marlin `enqueueing "`. Bluetooth writes already moved the arm in the HUENIT_94E1 test. That makes a Bluetooth `M118 P0` line eligible for the same G-code interpreter as USB. Whether that `M118 P0` is printed on the camera UART is still unverified. The firmware binary has no literal `M118` string; Marlin dispatch is numeric, so that absence is not proof the command is missing.
- Bluetooth writes follow the official app: one LF-terminated line, write with response. If the browser rejects that write, the line is split into 20-byte chunks. Firmware 2.1.0 drops a Bluetooth line longer than 94 characters, drops a line when the receive buffer is full, and drops a command when Bluetooth is busy. Each queued command slot is 128 bytes. Camera UART is 115200. Upload lines stay at or under 90 characters and are paced. Without replies, the phone cannot confirm a chunk arrived. A bad checksum makes the camera refuse `CAMJOB RUN`.

Stop sends `M1601 S0` and `M4100` to the arm directly, then `M118 P0 CAMJOB STOP`. The direct arm stop does not depend on the camera hop. Camera cancel does. The camera turns the laser off if a commanded move gets no `ok` for 8 seconds, and again at the end of the job.

USB jobs still stream G-code from the browser. Camera-run job is the Bluetooth fallback when the arm sends no replies. If Bluetooth notifications arrive, Preview and Burn use the same reply-dependent camera path as USB. The official Android app does not send camera commands.

A second camera USB cable at 1,500,000 baud can receive the stock camera stream. It is optional. The bridge remains an advanced install.

## Jog

Firmware 2.1.0 boot script, confirmed in the image strings:

- `M201 X3000 Y3000 Z3000`, `M203 X3000 Y3000 Z3000`
- `M204 P400 R400 T400`
- `M205 X10 Y10 Z10 B5000`
- `M220 S800` feedrate override. LAB converts mm/s to `F` with ×7.5 because of that override.
- No `M665` string. This app does not send `M665`.
- Firmware 2.1.0 strings do not contain `M410` or `M4100`. HUENIT LAB and the official Android app use `M4100` as quick-stop. This app uses that same stop. It does not send `M410`.

LAB `robot.py` documents `G0` as an arc / endpoint move and `G1` as a straight TCP line. Jog stays in `G90` and sends one absolute `G1 X… Y… Z…` computed from the tracked pose at send time. A diagonal is one `G1 X… Y…` and `F` is the path speed. Smooth jog also sends the gentler `M204` / `M205` values above, then burns restore the boot `M204` / `M205`. Hold-to-jog keeps two segments queued on Bluetooth and three on USB, without `M400` between them. Release sends `M4100`. When Bluetooth is in timed mode, a tap also omits `M400`. A write-with-response that does not finish within 2.5 seconds times out, falls back to write without response when that is advertised, and reconnects if the queue is still stuck.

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

Pairing: hold the arm button 3 seconds until the blue light blinks. The official Android package `com.huenit.app` 1.0.2 uses the same Nordic UART service. Desktop LAB uses USB and does not need these UUIDs. The official Bluetooth sequence is in [docs/ble-protocol.md](docs/ble-protocol.md).

The official app waits 600 ms after connect, requests MTU 247, discovers services, enables notifications, then waits 800 ms. It writes each command as one LF-terminated string with response, and it does not send `M1711`. Web Bluetooth cannot request MTU. This app follows the same waits, write type, and LF ending, writes the whole line when the browser accepts it, and falls back to 20-byte chunks if that write is rejected.

A real HUENIT_94E1 log from Android Chrome showed the expected characteristics, then wrote `M1711` without response and received zero notifications. That log did not follow the official sequence. The arm had already moved during an earlier test, so the writes reached it. Whether notifications arrive after the official sequence still needs a hardware check.

This app starts in acknowledged mode and sends `M115` as the Bluetooth reply probe. `M115` does not move the arm. If a notification arrives, pose reads, hardware checks, camera snapshots, touch-off, and corner teaching stay available. If none arrive, it switches to timed mode: motion is paced from feedrate and distance, and other commands use a short fixed delay. Those reply-dependent tools are then USB only. A Bluetooth connection test sends no motion, checks the diagnostics log for notifications, and reports whether replies arrived. When no reply arrives, the app stays in timed mode and shows a one-line status, Bluetooth: timed mode. USB, including USB (phone), is the path for position reads and camera. A stray notification does not leave timed mode. The connection probe sends `M115`, `M1008 A3`, `M1008 A2`, and `M1114`, and logs whether any notification arrived.

The notify listener is attached to `6E400003` before `startNotifications`, and again after reconnect. Writes go to `6E400002`. Replies are decoded with TextDecoder, including partial chunks, `\n`, and `\r\n`. Every raw notification byte is logged in Bluetooth diagnostics.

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

No-camera placement is repeatable without detection. The user lines the workpiece up with the printed grid and places the lower-left corner on a chosen grid point. The default point is the (1, 1) inch intersection. Tape or a corner stop can stay as extra references fixed to the mat. The same mat map shows the entered size and shape.

## Pointer, PVC, and StallGuard

Pointer mode uses the same `M1601` power scale as the burn. Calibration runs once on the PVC reference mat and that one level is used everywhere. The ramp uses short pulses, starts at zero, stops at the first clearly visible level, and never exceeds `S5` (0.5%). Even 1% of the 2.5 W laser is about 25 mW, so goggles, a session confirmation, and the watchdog apply to pointer mode. The pointer is not fired when there is no mat surface under the pose, including poses outside the reachable sector.

PVC can release chlorine if the laser marks the mat. Burn paths stay inside the workpiece with at least a 3 mm margin. Laser-on moves are clipped to that inset; travel moves stay, and the laser turns off at the boundary. Masking tape or paper on the mat corner is the recommended pointer target.

`M122` and `M914` are sent only as hardware checks. Firmware strings examined here include `M906`, StallGuard threshold text, and TMC connection errors. `M122` was not found in that firmware string table. Community notes say `M122 B` is system information. The checks show the raw reply and a supported, unsupported, or unknown verdict. StallGuard is used as an extra contact signal only when `M914` is judged supported.

Experimental encoder touch-off is off by default. It is for a spring-loaded probe, never the laser lens. The fallback is a guided paper test in 0.1 mm steps until the paper drags.

## Safety used by the app

- Laser off on stop, job end, and disconnect
- Watchdog turns the laser off if it stays on with no acknowledged motion for 8 seconds
- Hidden, frozen, or closing pages stop the stream and send the existing stop sequence (`M1601 S0`, `M4100`, camera cancel, laser disable). The browser may not finish that write. Firmware strings show `!! KILL caused by too much inactive time` but no `M85` and no laser inactivity timeout this app can enable. Do not send unverified timeout commands.
- Confirm before the first burn of a session
- Never send `G28`
- Multi-pass jobs repeat the path in G-code (`PASS n/N`) and can step Z down each pass, because a pass count left only in the sender is easy for firmware or host software to ignore
