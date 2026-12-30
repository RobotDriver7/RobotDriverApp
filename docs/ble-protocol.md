# HUENIT Bluetooth protocol

Protocol facts from the official Android app `com.huenit.app` version 1.0.2 (versionCode 13), HUENIT LAB 2.1.2, and arm firmware 2.1.0. The APK and decompiled sources are not part of this repository.

The phone app is a Flutter program. Its Bluetooth GATT work is native Android. The notes below are the wire behavior, not a copy of that code.

## What the official Android app uses

| Item | Official app |
| --- | --- |
| Device name | Scan is unfiltered. Only names that start with `HUENIT` are kept. Firmware advertises `HUENIT_%04X`. |
| Service | Nordic UART `6E400001-B5A3-F393-E0A9-E50E24DCCA9E` only |
| Write | `6E400002-B5A3-F393-E0A9-E50E24DCCA9E` |
| Notify | `6E400003-B5A3-F393-E0A9-E50E24DCCA9E` |
| CCCD | `00002902-0000-1000-8000-00805F9B34FB`, notifications enabled. Indications are not used. |
| Extra characteristics | None. No second UART, auth characteristic, or camera characteristic. |
| Connect | `connectGatt(..., autoConnect=false)`. No connection-priority request. |
| After connect | Wait 600 ms, request ATT MTU 247, then discover services. If the MTU request throws, discover services immediately. |
| Ready | Connection is complete only after the CCCD write succeeds. If the CCCD is missing, the app continues without notifications. |
| After ready | The Dart layer waits another 800 ms, then treats the link as established. |
| Write type | Android default write-with-response. The app never selects write-without-response. |
| Payload | One Java string per command. No binary header, length prefix, checksum, or encryption at the GATT layer. |
| Chunking | The native send path does not split the string. MTU 247 leaves 244 bytes of ATT payload, enough for the firmware line limit. |
| Line ending | If the command does not already end with `\n`, the app appends `\n`. It does not send `\r\n`. |
| Pacing | Commands are serialized. A new send waits until the previous send finishes, and at least 150 ms after the previous send. A busy send is polled every 10 ms. |
| Reply wait | `sendCommand` returns when the GATT write is accepted. It does not wait for `ok`. |
| Receive | Notify callback only, decoded as a string, then split on `\n`. A leftover buffer longer than 1024 characters is discarded. `\r` is removed by trim. |
| Polling | No characteristic reads and no indication subscription. |

## Handshake

There is no unlock key, no binary auth packet, and no `M1711` in the Android app.

`enableBluetooth` only asks whether the phone adapter is on. Holding the arm button for 3 seconds is what starts advertising.

Firmware 2.1.0 still contains `Bluetooth not enabled. Use M1711 first.` The official app never sends `M1711`. On an arm that the official app can already control, Bluetooth commands are accepted after that button pairing.

After the control screen opens, the app syncs position. That sequence is not a connect secret:

1. `M1008 A7`
2. wait 100 ms
3. `M1114`
4. wait 100 ms
5. `M1008 A3`

`M1008 A3` is the XYZ read. The app parses `X: … Y: … Z: …` and rounds each axis. `M1114` is followed by a parse of `angleRot`, `angleLeft`, and `angleRight`. `M1008 A7` is sent by the official app; this repository does not send it, because its motion effect is not confirmed here.

The app does not wait for `ok` before the next jog. It updates the displayed pose from the command it just sent, and later from notification lines.

## Commands the official app sends

Plain G-code lines, LF terminated:

- Move: `G0 X{x} Y{y} Z{z} F{feed}` with one decimal on each axis
- Home: `M1008 A5`. This moves the arm. This app homes by raising Z, then `G1 X0 Y180` with Z at least 30 mm, and never sends `G28`.
- Motors off: `M84`
- Reset: `M999`, wait 500 ms, `M17`, wait 200 ms, then the position sync above
- Motor restore also uses `M17`, `M1008 A1`, `G90`
- E-stop: `M4100`
- Gripper / module: `M1400 A0`, `M1400 A1023`, `M1400 A623`, `M1401 A0`, `M1401 A1`

The Android app has no `M1601`, no `M118`, and no camera command. It does not talk to the camera through the arm.

## Replies

The official app expects notifications. It logs each completed line and parses position and angle reports from those lines. A missing reply does not block the next send, but live XYZ in the official app depends on those notifications.

Jeff's Android log on the latest live build showed zero notifications for the whole session, including the `M115` probe, jogs, and Home, even with write-with-response and the official connect order. Writes succeeded and the arm moved. Later the link dropped with `gattserverdisconnected` and reconnected.

What the official app actually does:

- It enables notifications with `setCharacteristicNotification` and a CCCD write of `ENABLE_NOTIFICATION_VALUE`. It does not use indications.
- After connect it waits 600 ms, requests MTU 247, then discovers services.
- `_syncRobotPosition` sends `M1008 A7`, waits 100 ms, sends `M1114`, waits 100 ms, then `M1008 A3`. It parses `X: … Y: … Z: …` and `angleRot` / `angleLeft` / `angleRight` from notifications.
- `M4100` is sent as a command. The app does not wait for `ok`. `sendCommand` returns when the GATT write is accepted.
- Marlin `ok` is not a special Bluetooth packet. If the firmware writes a reply to the Nordic UART TX characteristic, it arrives as a notification. A short `ok` or `X:` line fits even at the default 23-byte MTU, so a missing MTU 247 does not explain zero notifications.

Chrome on Android has requested a larger ATT MTU by itself since Chrome 98. Web Bluetooth still cannot request or read that MTU. This app logs `maxWriteWithoutResponseSize` when the browser exposes it.

Firmware 2.1.0 contains the Nordic UART UUIDs, NimBLE notify support, and `Bluetooth not enabled. Use M1711 first.` It does not contain `M118` or a serial-port select command. The official app never sends `M1711`, and Jeff's arm already accepts Bluetooth writes without it. This app does not send `M1711` automatically.

Scan Bluetooth services re-reads the open GATT server when a link is already connected. It does not call `requestDevice`, connect, or disconnect in that case, so a scan cannot drop a job. The Bluetooth log keeps the last 2000 lines in local storage on the device and is never uploaded. Diagnostics Listen resubscribes on the current notify characteristic and may send only `M115`.

The connection probe now sends `M115`, then `M1008 A3`, then `M1008 A2`, then `M1114`, waits for notifications after each, and logs the count. If none arrive, the app stays in timed mode. `M1008 A7` is not probed, because its motion effect is not confirmed.

Firmware receive is still line based: a Bluetooth line longer than 94 characters is dropped, a full receive buffer drops a line, and a busy link drops a command.

## HUENIT LAB

LAB 2.1.2 talks to the arm over USB serial at 115200. It has no Nordic UART UUID and no `M1711`. Its Bluetooth labels send the user to USB. LAB is not the Bluetooth reference.

LAB does confirm two arm commands that matter here:

- Quick-stop is `M4100`, not Marlin `M410`. LAB says the HUENIT firmware replaced the old quick-stop with `M4100`.
- Laser control remains `M1601`.
- Camera scripts in LAB need the camera’s own USB connection.

## What Web Bluetooth can and cannot copy

This app follows the official sequence as far as the browser allows:

1. Connect.
2. Wait 600 ms.
3. Open the Nordic UART service, attach the notify listener, and start notifications.
4. Wait 800 ms.
5. Write each command as one LF-terminated line, with response.
6. Keep at least 150 ms between Bluetooth writes.
7. If a notification arrives, use acknowledged mode and allow reply-dependent tools.
8. If no notification arrives, keep timed streaming and show the one-line status Bluetooth: timed mode. Position reads stay on USB, including USB (phone).

Web Bluetooth cannot request MTU 247, and the page cannot read the negotiated MTU. The official app relies on that MTU so one write carries the whole line. If the browser rejects a whole-line write, this app falls back to 20-byte chunks. A line that the firmware would accept still has to arrive as one assembled line, so chunking is safe only when the peripheral reassembles the writes. That reassembly is what the earlier HUENIT_94E1 test already showed: chunked writes moved the arm.

The earlier silent log wrote `M1711` without response and saw no notifications. That log did not follow the official connect order, write type, or line ending. Whether replies appear after this sequence still has to be confirmed on the arm. The Bluetooth connection test sends `M115` only, does not move the arm, and reports whether the diagnostics log shows replies. Jog in timed mode does not wait for `ok`. A write-with-response that never finishes times out so the next jog line can be sent.

## Camera-run jobs

Camera-run stays available when Bluetooth notifications do not arrive, because that path was built for a write-only link. It is no longer the Bluetooth default merely because replies were assumed missing. If notifications arrive, Preview and Burn use the same reply-dependent camera path as USB. The Bluetooth hop from the phone to the camera UART is still unverified on hardware. USB G-code streaming is unchanged.
