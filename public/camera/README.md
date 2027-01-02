# Camera bridge files

These files are the current camera bridge for RobotDriver. The zip emailed on Dec 29 is outdated and does not include CAMFIND or camera-run. Use this set.

## Files

- `rd_heap.py` — logs `gc.mem_free()` and `Maix.utils.heap_free()` at each camera stage. It copies `freq.conf` to `freq.conf.bak` once and does not change the heap size.
- `bridge.py` — camera bridge v30. It answers CAMPING with CAMPONG and the version, finds the mat and workpiece with CAMFIND, stores the mat pose with CAMREG, and runs a camera-run job that traces the pointer frame before the burn. It also draws the English camera screen. LED calls use `init`, `setColor`, `set_color`, and `show` so the CanMV `/flash/led.py` wrapper keeps working.
- `menu.py` — English 320x240 camera screen. Robot Control, AI Models, Examples, Robot Data, Trained AI Models, and Language stay on the same tiles.
- `LICENSE-MIT.txt` — MIT notice for the community bridge notes.
- `boot.py` — CanMV runs this file on a normal boot and starts `/flash/main.py` directly. Install does not write HUENIT startup code and does not replace `/flash/led.py`.
- `main.py` — launcher. CanMV starts it from `boot.py`. The phone can also start this script over the camera USB cable when it connects.
- `rd_lcd.py` — 320x240 LCD helper. It restores pins 36-39 before `lcd.init()`.
- `stock-main.py` — fallback stock stream script used only if no backup of the original `main.py` is available. It does not remap USB pins 4 and 5.

## Manual install

1. Take the camera off the arm. Plug the camera USB-C into the computer with a data cable.
2. Open the camera serial port at 115200. The camera serial often contains `HUECAM`.
3. Interrupt the camera with Ctrl-C, then enter raw mode with Ctrl-A.
4. Download a backup of `/flash/main.py` first. Do not continue unless that backup succeeded.
5. Write `bridge.py` and `main.py` to `/flash`. Read each file back and check the size and hash.
6. Keep the original `boot.py` in the backup. Write the RobotDriver `boot.py`. Leave `/flash/led.py` unchanged. Do not remap USB pins 4 and 5. Keep UART1 on pins 6 and 7.
7. Soft-reset the camera. CanMV runs `boot.py` and starts RobotDriver. If the script is quiet, reconnect over USB and start `main.py` from the phone.
8. Keep the camera on the phone USB for the test picture. The picture is taken over the phone USB cable. The arm is not used for that setup picture.

## Restore

Write the saved original `boot.py` back, remove any leftover `_boot_huenitOS.py`, and restore `main.py` only if the stock camera had one. Leave `/flash/led.py` unchanged. If no backup is available, write `stock-main.py` as `/flash/main.py`.

The guided installer in RobotDriver does these steps for you.
