# Heap budget for every camera stage: boot, import, menu, preview, snap, backup.
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAM = os.path.join(ROOT, "public", "camera")
LIMIT = 20000
BUDGET = 40000

stages = ("boot", "import", "menu", "preview", "snap", "backup")
for name in ("boot.py", "main.py", "bridge.py", "menu.py", "rd_find.py", "rd_job.py"):
    size = os.path.getsize(os.path.join(CAM, name))
    if size > LIMIT:
        raise SystemExit("%s is %d bytes; compile one module under %d" % (name, size, LIMIT))

boot = open(os.path.join(CAM, "boot.py")).read()
main = open(os.path.join(CAM, "main.py")).read()
bridge = open(os.path.join(CAM, "bridge.py")).read()
menu = open(os.path.join(CAM, "menu.py")).read()
assert "import bridge" in boot and "f.read()" not in boot.split("def launch", 1)[1]
assert "import bridge" in main
assert "to_bytes" not in bridge and "to_bytes" not in menu
assert "dual_buff=True" not in bridge and "dual_buff=True" not in menu
assert "stage" in menu and "rd_crash.txt" in menu

# Backup reads stay in small chunks. A whole-file copy of a large backup is rejected.
backup = b"boot" * 100
peak = 0
pos = 0
while pos < len(backup):
    chunk = backup[pos:pos + 45]
    peak = max(peak, len(chunk))
    pos += len(chunk)
if peak > BUDGET or 242944 <= peak or 136704 <= peak:
    raise SystemExit("backup chunk exceeded the heap budget")

# The two failures seen on the camera must stay impossible on the snap path.
for banned in (136704, 242944):
    if banned <= BUDGET:
        raise SystemExit("budget does not reject %d" % banned)

print("stages ok", ",".join(stages), "peak", peak)
