# HUENIT G-code runner

Browser app for placing and running light laser jobs on a HUENIT modular arm. Desktop Chrome or Edge over the arm’s USB-C serial link is the primary connection. Android Chrome can stream the same jobs over Bluetooth. A mock arm is included for trying the controls with no hardware attached.

Live app: anyone with the published link can open it. USB and Bluetooth still need a browser that supports them.

## Phone flow

Connect, Design, Preview, Burn.

1. Connect USB, or hold the arm button 3 seconds until the blue light blinks and connect Bluetooth. The app remembers the paired Bluetooth arm and a previously allowed USB port for one-tap reconnect, and tries to reconnect after a dropout. Mock arm tries the flow with no hardware.
2. Choose the design to burn: a photo, text, a shape, or a QR code.
3. Locate the mat again for each job. A camera picture does this automatically. Without a picture, jog the pointer to the bottom-left and bottom-right ruler corners once for that job. A saved registration may be stale if the arm or the mat moved, after a reconnect, or after a position-estimate reset. Mount the arm base and the mat on a shared baseboard so they move together. Preview then finds the workpiece on the mat picture, or you line the piece up with the printed grid and place it at the matching spot on the mat map. Tape or a corner stop can stay as extra references fixed to the mat. The mat map is the photo flattened onto the inch grid. Drag to move, use the rotate handle, then Confirm.
4. Burn traces the outline with the low-power pointer, then engraves. Stop stays available. If Bluetooth sends no replies, **Camera-run job (wireless)** uploads the path to the camera. If the arm answers over Bluetooth, Preview and Burn use the camera the same way as USB. The Bluetooth hop to the camera is not yet verified on hardware. USB still streams G-code from the browser.

Jog is its own tab. Tools holds materials, mat setup, and jobs. Diagnostics holds Test connection, hardware checks, the Bluetooth log, and the console. Help holds the short guide and settings. A floating Stop stays on screen while the arm is connected.

Calibration stays in the browser that saved it. **Move setup to another device** copies the mat registration, pointer, height, reference, and skew with a QR code, a file, or the share sheet. The other device scans the code or opens the link. Nothing is uploaded. Mock setup stays separate from the real arm. Importing never moves the arm or turns the laser on. Trace the frame before the next burn.

## Use

1. Open the app in Chrome or Edge.
2. Connect USB at 115200 baud, or connect Bluetooth.
3. Load a design or a `.gcode` file.
4. Preview the path. Multi-pass jobs repeat the path in the simulation.
5. Re-reference to a marked point, then **Burn**. The app waits for `ok` before the next line, and sends `M400` after moves when that option is on.
6. **Stop** turns the laser off and sends `M4100`, the quick-stop used by HUENIT LAB and the official Android app. `M112` remains an unconfirmed halt fallback.

Jog uses `G1`, not `G0`. Hold a jog button to keep moving, including a diagonal. Smooth is the default. Release sends `M4100`. If Bluetooth sends no replies, jog stays in timed mode and does not wait for `ok`. The Jog screen shows XYZ, marks the pose as estimated, and draws a live dot on the reach map. A refused move says **At reach limit, move inward**, and a move back toward the safe zone is still allowed. **Reset position estimate** sets the displayed pose to Home or the last confirmed USB pose and does not move the arm. **Home** raises Z, then moves to X0 Y180 with `G1`, and never sends `G28` or `M1008 A5`. On a phone, **USB (phone)** talks to the arm's FTDI chip over a USB-C cable and can read replies. **Camera USB** opens the camera's own USB-C port. The camera serial contains `HUECAM`; the arm serial contains `HUEARM`. A hung Bluetooth write times out and frees the queue. **Jog not responding? Reset** clears the app controls and does not move the arm. Test connection reports whether the Bluetooth diagnostics log shows replies.

Home raises Z first, then moves to X0 Y180 with `G1`, keeping Z at least 30 mm. Do not send `G28`: the arm has no limit switches. The app blocks `G28` everywhere, including the console. Jog sends the accel settings once per connection. Every jog, Home, nudge, and job move is an absolute `G1` computed from the tracked pose, and those moves share one queue. Stop discards moves that have not been sent.

## Camera

The default path uses the stock camera and installs nothing. The official Android app does not receive camera results over Bluetooth, and the stock camera does not send shape, color, rotation, or mat-corner results through the arm. Details are in `docs/camera-stock-protocol.md`.

Mock mode shows a rendered mat photo and finds the workpiece on it. If the stock camera USB stream is open, the app finds the workpiece in that picture. If no picture is available, locate the mat from the bottom ruler corners, then line the piece up with the printed grid. The pointer trace still checks the frame before a burn. A burn does not use a registration from an earlier job or session unless the frame was traced and that earlier registration is confirmed.

The optional camera bridge stays under Advanced. It can find the workpiece through the arm after both camera files are installed and the camera button is pressed. Connect DC power before attaching the camera.

The preview draws the official reachable sector. See `PROTOCOL.md` for the firmware and LAB sources, mat registration, pointer limits, and PVC clipping. Jobs that leave that sector are blocked.

No camera picture: line the piece up with the printed grid, enter the caliper size in mm or inches, and tap the matching spot on the mat map. Tape or the printable corner stop can stay as extra references fixed to the mat.

## Laser

The laser module is 2.5 W (2500 mW), for light surface engraving only, not cutting. It is a class 4 laser.

Official LAB commands: `M1601 S-1` enable, `M1601 S` with power×10, `M1601 S0` off, `M1601 S-2` disable.

Material presets are starting points: power, speed, passes, raster interval, thickness, and focus Z. You can edit them and save your own presets on this device.

Clear acrylic will not engrave with a diode laser.

The test grid engraves a power-versus-speed matrix. Power increases left to right. Speed increases bottom to top.

A watchdog turns the laser off if it stays on with no acknowledged motion for 8 seconds. The first burn of a session asks for confirmation. Any disconnect commands the laser off.

During a job or calibration the screen stays awake. If the page is hidden, frozen, or closed, the app stops sending moves and commands the laser off, then shows **Job interrupted** with the lines sent, the percent, and the last position. Re-frame, restart, or resume from a laser-off point only after you confirm. Nothing restarts by itself. A browser cannot promise the stop command arrives if the page is already closed. Firmware strings include an inactivity kill message, but no timeout value and no command this app can use to turn a laser timeout on. The page watchdog also depends on the page staying alive. Long laser-on moves are split so a stop can land sooner, and generated jobs already turn the laser off at the end of each segment. An app update waits until the arm is idle.

## Repeatability

Jog to a marked point or corner and save it as the reference. Before each job the arm returns to that mark and asks you to confirm. Optional skew correction uses one measured mark, or two marks for rotation and scale.

## Protocol notes

See [PROTOCOL.md](PROTOCOL.md) and [docs/ble-protocol.md](docs/ble-protocol.md).

Confirmed from manufacturer `robot.py`, official docs, LAB, and firmware strings:

- USB serial, 115200 8N1, line feed, wait for `ok`
- `G90` / `G91` / `G21`, `G0` / `G1`, `M400`
- `M1008 A3` pose read. `M1008 A5` is the official home move and is not sent automatically.
- Laser `M1601` from official LAB
- Bluetooth Nordic UART UUIDs from firmware 2.1.0 and the official Android app
- Official Android Bluetooth writes are LF-terminated G-code with response, and the app reads replies from notifications

Not confirmed on a live arm in this environment:

- That firmware 2.1.0 accepts `M1601` even though LAB sends it
- Camera bridge snapshots on a real arm
- Bluetooth streaming on a real arm. If Android Chrome reports GATT disconnected, keep the phone close, close the HUENIT phone app, and use Tools → Bluetooth diagnostics → Copy log.
- Bluetooth replies on a real arm after the official connect sequence
- `M112` halt
- Wi-Fi G-code control. Firmware can join a network, but no browser-reachable port was found.
