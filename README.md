# HUENIT G-code runner

Private browser app for sending G-code to a HUENIT modular arm. Desktop Chrome or Edge over the arm’s USB-C serial link is the primary connection. A mock arm is included for trying the controls with no hardware attached.

## Use

1. Open the app in Chrome or Edge on the computer connected to the arm.
2. Choose 115200 baud and press **Connect USB**. Allow the HUENIT serial port.
3. Load a `.gcode`, `.nc`, or `.txt` file, or place a design on the Place tab and generate G-code.
4. Preview the path, then **Run**. The app waits for `ok` before the next line, and sends `M400` after moves when that option is on.
5. **Stop** turns the laser off and sends a quick-stop. `M410` and `M112` are assumed Marlin commands and are not confirmed on HUENIT firmware.

Home is `G90`, `G21`, `G0 X0 Y180 Z0`, `M400`. The official home pose is X0 Y180 Z0. Do not send `G28`: the arm has no limit switches.

## Camera

The AI camera is mounted on the arm. The primary capture path is the arm’s single USB-C link: move to the capture pose, then **Snap from arm USB link**.

No published HUENIT command returns camera frames or detections on that G-code serial port. If no JPEG arrives, the app says so. Use the phone or webcam, then calibrate that view at the same capture pose.

A second serial connection to the camera’s own USB port is only under **Advanced camera fallback**. Community tools read raw JPEG from that port at 1,500,000 baud when a streaming script is running on the camera. Official docs say the camera cannot be connected to the PC and the arm at the same time.

## Laser

The laser module is 2.5 W (2500 mW), for light surface engraving only, not cutting. It is a class 4 laser.

Material presets are starting points: power percent, speed, passes, and raster line interval. You can edit them and save your own presets on this device, next to job history.

Clear acrylic will not engrave with a diode laser.

The test grid engraves a power-versus-speed matrix so a new material can be dialed in on a scrap. Power increases left to right. Speed increases bottom to top.

Laser wire commands are assumed Marlin `M3 S` / `M5`. HUENIT LAB shows laser power as a percentage; the S scale is selectable because the firmware scale is unpublished.

## Protocol notes

Confirmed from manufacturer `robot.py`, official docs, and serial captures:

- USB serial, 115200 8N1, line feed, wait for `ok`
- `G90` / `G91` / `G21`, `G0` / `G1`, `M400`
- `M1008 A5` returns `COORD` and is a pose query, not home
- `M1400` vacuum, `M1401` valve, `M17` / `M84` motors
- FTDI USB id `0403:6015` reported by community detectors

Assumed, not confirmed on this arm:

- Laser `M3` / `M4` / `M5` and the S scale
- `M410` quick-stop and `M112` halt
- Bluetooth GATT layout. The official app uses Bluetooth, but the browser protocol is unpublished, so Bluetooth here is experimental.

Android wired USB serial works only when the phone exposes the serial device. Otherwise the port list is empty.
