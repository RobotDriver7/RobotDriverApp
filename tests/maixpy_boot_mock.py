# CanMV boot.py starts main.py directly and leaves led.py alone.
import os
import sys
import types

events = []
files = {
    "/flash/main.py": "events.append('main')\n",
    "/flash/led.py": "# CanMV led.py\n",
    "/flash/boot.py": "# RobotDriver camera boot\n",
}

import builtins
real_open = builtins.open


def fake_open(path, mode="r"):
    if "w" not in mode:
        if path not in files:
            raise OSError(path)
        class Reader:
            def read(self_inner):
                return files[path]

            def close(self_inner):
                return None
        return Reader()
    class Writer:
        def write(self_inner, text):
            files[path] = text

        def close(self_inner):
            return None
    return Writer()


builtins.open = fake_open
os_mod = types.ModuleType("os")
os_mod.remove = lambda path: files.pop(path, None)
sys.modules["os"] = os_mod

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
boot = real_open(os.path.join(ROOT, "public", "camera", "boot.py")).read()
assert "RobotDriver camera boot" in boot
assert "main.py" in boot
assert "exec(src)" in boot
assert "rd_huenit_once" not in boot
assert "_boot_huenitOS" not in boot
assert "UART2" not in boot
assert "led.py" in boot

events.clear()
exec(boot, {"events": events, "files": files, "__name__": "boot"})
assert events == ["main"], events
assert files.get("/flash/led.py") == "# CanMV led.py\n"
print("boot retry ok")
