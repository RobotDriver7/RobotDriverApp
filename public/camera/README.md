# Camera bridge files

These files are the current camera bridge for RobotDriver. The zip emailed on Dec 29 is outdated and does not include CAMFIND or camera-run. Use this set.

## Files

- `rd_heap.py` — logs `gc.mem_free()` and `Maix.utils.heap_free()` at each camera stage. It copies `freq.conf` to `freq.conf.bak` once and does not change the heap size.
- `bridge.py` — camera bridge v14, derived from the MIT-licensed ledicarus/huenit-control-center notes. It answers CAMPING with CAMPONG and the version, finds the mat and workpiece with CAMFIND, stores the mat pose with CAMREG, and runs a camera-run job that traces the pointer frame before the burn. It also draws the English camera screen.
- `menu.py` — English 320x240 camera screen. Robot Control, AI Models, Examples, Robot Data, Trained AI Models, and Language stay on the same tiles.
- `LICENSE-MIT.txt` — MIT notice for the community bridge notes.
- `main.py` — launcher. On arm power the camera starts this script after HUENIT loads. No phone and no button press are required. Hold the unlabeled button for 2 seconds while the camera starts to keep stock HUENIT for that boot.
- `stock-main.py` — fallback stock stream script used only if no backup of the original `main.py` is available.

## Manual install

1. Take the camera off the arm. Plug the camera USB-C into the computer with a data cable.
2. Open the camera serial port at 115200. The camera serial often contains `HUECAM`.
3. Interrupt the camera with Ctrl-C, then enter raw mode with Ctrl-A.
4. Download a backup of `/flash/main.py` first. Do not continue unless that backup succeeded.
5. Write `bridge.py` and `main.py` to `/flash`. Read each file back and check the size and hash.
6. Soft-reset the camera and confirm the bridge version.
7. Keep the camera on the phone USB for the test picture. Setup starts the script itself. If the loading screen stays stuck, short-press Standby once. Pictures do not go through the arm.

## Restore

Write the backup of `main.py` back to `/flash/main.py`. If no backup is available, write `stock-main.py` as `/flash/main.py`.

The guided installer in RobotDriver does these steps for you.
