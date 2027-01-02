# Stock HUENIT camera protocol

Protocol facts only. Sources: official Android app `com.huenit.app` 1.0.2, HUENIT LAB 2.1.2, HUENIT OS AI Models guide, LAB camera helper modules, and the factory camera files in the public `camera_flash_dump` (`main.py`, `robot.py`). The APK and decompiled sources are not part of this repository.

## Official Android app

The Android app controls the arm. It does not select a camera AI mode and it does not receive camera results.

- Bluetooth is Nordic UART only. There is no camera characteristic.
- App strings include `Camera`, `CameraFocus`, and `captureTextFromCamera`. Those are phone UI and text-capture labels, not arm or camera commands.
- The app sends no `M118`, no camera ping, and no AI-mode command.

## HUENIT LAB and the camera USB port

LAB talks to the camera on the camera’s own USB port, not through the arm.

Camera firmware 2.1.0 prints `plc: console path ready (USB-C direct)` and starts a MicroPython REPL. The K210 itself has no USB device controller, so that USB-C port is a USB-serial bridge. Neither the camera firmware nor LAB names the bridge chip. Community camera code treats the camera as an FTDI device whose serial number contains `HUECAM`, while the arm serial contains `HUEARM`. Both can share the FTDI vendor id, so the phone must not open the camera as the arm. The Camera USB button opens the chosen device, uses the FTDI driver when the vendor is FTDI, leaves DTR and RTS off so the camera does not reset, sets the stock stream baud of 1,500,000, and reports the VID, PID, and serial it saw. A CH340-style bridge is still handled if that is what the phone reports. A picture arrives only while the camera script is streaming. If the factory screen is showing, hold the camera button. This camera USB path has not been confirmed on Jeff's phone.

- Camera USB starts as a MicroPython REPL at 115200.
- A streaming session reopens that port at 1,500,000 baud.
- LAB camera helpers are a host sidecar. Each call is one line, then a reply:
  - `__huenit_cam_call__:{"op":"<name>","args":{...}}`
  - `__huenit_cam_reply__:{"ok":true,"result":...}`
- Operations include `load_model`, `select_model`, `infer`, `get_result`, `snapshot`, `preview`, `ai_init`, `compute`, and `get_output`.
- Built-in model names include `classification_Huenit` and `yolo_Huenit`.
- `ai_init` takes a model name, or a custom slot number 1–6.
- Result fields depend on the model: `idx`, `percent`, `rect`, `class_name`, `isMask`, `tagId`, `qrInfo`. A field that the active model does not produce is absent.
- LAB Blockly labels include color recognition, object detection, and YOLO object detection.

This path needs the camera USB cable and a host that can speak the camera REPL. It is not an arm G-code path.

## HUENIT OS AI modes

AI Models requires camera firmware 2.0.9 or later. The camera menu offers six modes:

1. Face recognition
2. Image classification
3. Tag recognition
4. Object detection
5. Color recognition
6. QR code recognition

Those modes run on the camera. The guide says AI Models can be used whenever the camera is powered, including when it is not attached to the arm. No arm command in the Android app or in LAB selects these modes or returns their boxes over Bluetooth.

## What RobotDriver reuses from the public camera tools

Sources studied before this camera update:

- [ledicarus/huenit-control-center](https://github.com/ledicarus/huenit-control-center) `camera.py`, `armcam.py`, and `camera_programs/bridge.py`
- [jpwilhelms/huenit-robot-arm](https://github.com/jpwilhelms/huenit-robot-arm) `HOWTO.md`, `camera_flash_dump/main.py`, and `Huenit_ai_cam_demo/micropython_scripts/camera_robot_bridge.py`
- MaixPy memory notes: GC heap holds Python objects; image, LCD, and KPU buffers live in the system heap. Read both with `gc.mem_free()` and `Maix.utils.heap_free()`. `utils.gc_heap_size()` reports the GC size.

Reused capture and link behavior:

- Direct USB live view in the control center starts at the 115200 REPL, interrupts with Ctrl-C and Ctrl-B, paste-runs a stream script, then talks at 1,500,000 baud. Frames are QVGA RGB565. The script calls `sensor.reset()`, `set_pixformat(RGB565)`, `set_framesize(QVGA)`, `set_windowing((320, 240))`, `set_vflip(1)`, `set_hmirror(1)`, shows the frame with `lcd.display(img)`, and calls `gc.collect()` every 50 frames. Leaving that stream pulses RTS and reboots the stock screen.
- The dumped stock `main.py` and `camera_robot_bridge.py` also use QVGA, `lcd.display(img)`, and JPEG quality 60 on the REPL UART at 1,500,000. RobotDriver keeps QVGA and `lcd.display` for the preview. It does not copy the JPEG onto the GC heap with `to_bytes()`, because that copy failed on this camera at 136704 bytes.
- While the camera is on the arm, the control center does not open the camera USB port. `camera_programs/bridge.py` listens on UART1 pins 6 and 7 at 115200, answers `CAMSNAP`, and prints the JPEG as `CAMIMG` / `CAMD` / `CAMEND` through `M118 P0`. Each `CAMD` line is 45 bytes of base64. RobotDriver uses that same arm framing for an optional picture. Placement keeps the camera on the arm. The phone stays on the arm over USB or Bluetooth. Shape results travel as one short `CAMSH` line. Live view turns on only when a measured picture arrives fast enough on that link. Camera USB stays for setup and Teach.
- REPL entry in the jpwilhelms notes is Ctrl-C, Ctrl-B, then Ctrl-A for raw REPL. RobotDriver uses that sequence to install and to read files. `CAMREPL` leaves the running bridge and returns the port to the REPL. Control-center live view leaves by rebooting the camera. RobotDriver does not reboot during install.
- Touch uses the MaixPy call from `HOWTO.md`: `touchscreen.init()` and `touchscreen.read()`, which returns status, x, and y. `STATUS_PRESS`, `STATUS_MOVE`, `STATUS_RELEASE`, and `STATUS_IDLE` are the status values. The panel on this camera is mounted opposite the upright picture, so the point is turned 180 degrees. `HOWTO.md` notes that `lcd.draw_string` is pixelated; the menu draws short labels on an image and shows that image with `lcd.display`.
- The control center blocks G28. RobotDriver does the same.

Heap logging writes `gc.mem_free()`, `Maix.utils.heap_free()`, and `utils.gc_heap_size()` into `/flash/rd_crash.txt` at boot, menu, sensor, snap, find, and job. The camera copies `freq.conf` to `freq.conf.bak` once and does not change `freq.conf` or the GC heap size.

## Launch path

Live camera finding, 2027-01-02: Jeff's camera now runs official kendryte/canmv v1.0.7 (`canmv_k210_standard.bin`). A normal boot runs `/flash/boot.py` and auto-starts RobotDriver. Install writes RobotDriver `boot.py`, which launches `/flash/main.py` directly. It does not write HUENIT startup code, does not replace `/flash/led.py`, and does not remap USB pins 4 and 5. The LED file wraps `modules.ws2812(8, 50)` and provides `init`, `setColor`, `set_color`, and `show`. The LCD is 320x240 on pins 36-39. UART1 stays on pins 6 TX and 7 RX. The original `boot.py` stays in the phone backup. If the script is quiet after connect, setup can still start `/flash/main.py` over the camera USB REPL. Restore original camera software writes the saved boot files back.

Earlier notes below describe the delayed `boot.py` launcher and the stock button start. Those are no longer the installed boot path.

Setup force-installs when the bundled version is newer, syncs the writes, and reads `rd_version` and `bridge.py` back, including after a reset. The boot write uses the discovered root, lists that directory before each file operation, creates a missing directory, and treats a missing rename or remove as already done. A failed write names the path in the setup report. The original `boot.py` is confirmed from the phone backup. If the RobotDriver boot files already verify, the boot write is skipped. If install fails and `boot.py` can still start the camera, auto-restore leaves that file unchanged. A camera already at the raw `>` prompt is returned to raw REPL before that write. Install does not wait for a script reply. Setup finishes once install and launch are done, even if the camera sends nothing back. The setup screen then says `Installed, launch sent`. A reply check runs later in the background and shows its status on Home.

## Stock camera scripts

Factory `robot.py` talks from the camera to the arm:

- UART1, pins 6 TX and 7 RX, 115200 8N1
- Connection check: send `M400`, treat a reply containing `ok` as connected
- Motion and queries used by the module: `G0`, `G1`, `M400`, `M1008 A3`, `M1008 A2`
- The camera waits for `ok`. The arm does not send detection requests to this module.
- The camera REPL is the camera USB serial. When the camera is on the arm, that serial is wired to the arm, not the phone. The phone talks to the arm as a Marlin host. Raw REPL bytes are not a camera file write. Bridge 22 accepts `CAMFILE` lines on UART1 after the arm forwards `M118`, so a later update can use the arm when that script is already running and the phone receives the camera reply. A first install, and any camera still on stock software or bridge 21, still needs the camera USB cable.

The dumped `main.py` streams pictures on the camera USB port:

- Sensor QVGA, then JPEG quality 60
- REPL UART set to 1,500,000 baud
- If the arm answers `M400`, the script sends `M155 S0` and then `M400` about once a second
- It does not run color, shape, blob, or line detection
- It does not accept host commands that return a bounding box

After install, CanMV runs `/flash/boot.py` on a normal boot and starts RobotDriver. If the script is quiet, the phone starts `/flash/main.py` over the camera USB cable when it connects. The picture is taken over the phone USB cable. The arm is not used for that setup picture. UART1 on pins 6 and 7 sends G-code to the arm. USB pins 4 and 5 stay unmapped.

## On-camera vision APIs

When a script is running, the K210 image library can find blobs, rectangles, and lines, and the KPU can run classification or YOLO. YOLO list rows are:

`[classid, x, y, w, h, rect, value]`

`rect` is `(x, y, w, h)`. These calls are local to the camera. They are not commands the arm forwards, and the stock scripts above do not print them to the arm.

## What the stock camera does not provide

Through the arm link, stock firmware does not provide:

- a camera snapshot
- color, shape, object, or line results
- a bounding box, center, or rotation
- mat ruler corners

The official Android app does not compensate for that, because it does not use the camera for arm placement.

A host that already has a camera frame can measure the workpiece itself. A YOLO or color result, when a LAB session returns one, can include a box. Those results do not include mat corners, and a color or class result does not include rotation.

## Bridge commands are not stock

`CAMFIND`, `CAMSNAP`, `CAMREG`, and camera-run jobs need the optional camera bridge. They are not part of the stock camera protocol.
