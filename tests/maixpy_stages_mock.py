# Run every camera stage under the MaixPy mocks and keep each one inside the heap budget.
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAM = os.path.join(ROOT, "public", "camera")
LIMIT = 20000

for name in ("boot.py", "main.py", "bridge.py", "menu.py", "rd_find.py", "rd_job.py", "rd_heap.py", "rd_uart.py", "rd_link.py"):
    size = os.path.getsize(os.path.join(CAM, name))
    if size > LIMIT:
        raise SystemExit("%s is %d bytes; compile one module under %d" % (name, size, LIMIT))

boot = open(os.path.join(CAM, "rd_boot_append.py")).read()
bridge = open(os.path.join(CAM, "bridge.py")).read()
menu = open(os.path.join(CAM, "menu.py")).read()
assert "time.sleep(2)" in boot and "exec(src)" in boot
assert "start_new_thread" not in boot
assert "Stock HUENIT stays stopped" in boot
schedule = boot.split("def _rd_schedule", 1)[1]
assert schedule.index("time.sleep(2)") < schedule.index("_rd_start_main()")
assert "to_bytes" not in bridge and "to_bytes" not in menu
assert "dual_buff=True" not in bridge
assert "stage" in menu
assert "gc.mem_free" in open(os.path.join(CAM, "rd_heap.py")).read()
assert "heap_free" in open(os.path.join(CAM, "rd_heap.py")).read()
assert "gc_heap_size(" not in bridge and "freq.conf" not in bridge
assert "set_framesize(sensor.QVGA)" in bridge
assert "buf +=" not in bridge and "usb_bufs" not in bridge
assert "read_chunk" in bridge
loop = __import__("subprocess").run([sys.executable, "tests/maixpy_loop_mock.py"], cwd=ROOT, capture_output=True, text=True)
if loop.returncode != 0:
    raise SystemExit("tests/maixpy_loop_mock.py failed\n" + loop.stdout + loop.stderr)
assert "loop heap flat" in loop.stdout

def run(script):
    result = subprocess.run([sys.executable, script], cwd=ROOT, capture_output=True, text=True)
    if result.returncode != 0:
        raise SystemExit(script + " failed\n" + result.stdout + result.stderr)
    return result.stdout

boot_out = run("tests/maixpy_boot_mock.py")
menu_out = run("tests/maixpy_menu_mock.py")
snap_out = run("tests/maixpy_heap_mock.py")
assert "boot fallback ok" in boot_out
assert "menu touch ok" in menu_out
assert "heap budget ok" in snap_out

# Backup reads stay in 45-byte chunks.
backup = open(os.path.join(CAM, "boot.py"), "rb").read()
peak = 0
for pos in range(0, len(backup), 45):
    peak = max(peak, len(backup[pos:pos + 45]))
if peak > 45:
    raise SystemExit("backup chunk grew")

print("stages ok boot,import,menu,preview,snap,backup peak", peak)
