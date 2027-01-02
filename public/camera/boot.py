# RobotDriver camera boot
# CanMV runs this file on a normal boot and starts RobotDriver directly.
# Keep /flash/led.py. Do not remap USB pins 4 and 5.

def _close(handle):
    try:
        if handle:
            handle.close()
    except Exception:
        pass


f = None
src = ""
try:
    f = open("/flash/main.py")
    src = f.read()
except Exception:
    src = ""
finally:
    _close(f)
if src.strip():
    exec(src)
