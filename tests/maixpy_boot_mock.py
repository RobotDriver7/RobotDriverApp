# Mock MaixPy boot fallback: button skip, bridge crash, and a normal launch.
import sys
import types

events = []


class FakeTime(types.ModuleType):
    def sleep_ms(self, ms):
        return None


class FakeGPIO:
    GPIOHS0 = 0
    IN = 0
    PULL_UP = 1

    def __init__(self, *_args, **_kwargs):
        pass

    def value(self):
        return 0 if sys.modules["__main__"].held else 1


class FakeMaix(types.ModuleType):
    GPIO = FakeGPIO
    utils = types.SimpleNamespace(heap_free=lambda: 2500000, gc_heap_size=lambda: 768432)


class FakeFm(types.ModuleType):
    class fpioa:
        GPIOHS0 = 0

    def register(self, *args, **kwargs):
        return None


held = False
bridge_mod = types.ModuleType("bridge")
bridge_src = "events.append('bridge')\n"
original_src = "events.append('stock')\n"
files = {
    "/flash/bridge.py": bridge_src,
    "/flash/rd_original_boot.py": original_src,
}

import builtins
real_open = builtins.open


def fake_open(path, mode="r"):
    if path in files and "w" not in mode:
        class Reader:
            def read(self_inner):
                return files[path]

            def close(self_inner):
                return None
        return Reader()
    if "w" in mode:
        class Writer:
            def write(self_inner, text):
                files[path] = text

            def close(self_inner):
                return None
        return Writer()
    raise OSError(path)


builtins.open = fake_open
class FakeOs(types.ModuleType):
    def remove(self, path):
        files.pop(path, None)


sys.modules["os"] = FakeOs("os")
sys.modules["time"] = FakeTime("time")
sys.modules["Maix"] = FakeMaix("Maix")
fm_mod = FakeFm("fpioa_manager")
fm_mod.fm = fm_mod
sys.modules["fpioa_manager"] = fm_mod
board = types.ModuleType("board")
board.board_info = lambda: types.SimpleNamespace(BOOT_KEY=16)
sys.modules["board"] = board

gc = types.ModuleType("gc")
gc.collect = lambda: events.append("gc")
gc.mem_free = lambda: 180000
sys.modules["gc"] = gc
sys.path.insert(0, "/workspace/public/camera")

class BridgeModule(types.ModuleType):
    def __init__(self):
        super().__init__("bridge")

    def __getattr__(self, name):
        raise AttributeError(name)

def load_bridge():
    events.append("bridge")

sys.modules["bridge"] = BridgeModule()
# Importing the module is the launch. Record it when boot imports bridge.
import builtins
real_import = builtins.__import__

def fake_import(name, *args, **kwargs):
    if name == "bridge":
        if files.get("/flash/bridge.py", "").startswith("raise"):
            raise RuntimeError("boom")
        events.append("bridge")
        return sys.modules["bridge"]
    return real_import(name, *args, **kwargs)

builtins.__import__ = fake_import

# Normal launch runs the bridge.
held = False
events.clear()
code = real_open("/workspace/public/camera/boot.py").read()
exec(code, {"events": events, "__name__": "boot"})
assert events == ["gc", "bridge"], events

# A held button skips the bridge and runs the saved stock boot.
held = True
events.clear()
exec(code, {"events": events, "__name__": "boot"})
assert events == ["stock"], events

# HUENIT home sets a one-boot flag. The flag is removed before stock starts.
held = False
files["/flash/bridge.py"] = "events.append('bridge')\n"
files["/flash/rd_session_stock"] = "1"
events.clear()
exec(code, {"events": events, "__name__": "boot"})
assert events == ["stock"], events
assert "/flash/rd_session_stock" not in files

# The next boot, with no flag, launches RobotDriver again.
events.clear()
exec(code, {"events": events, "__name__": "boot"})
assert events == ["gc", "bridge"], events

# A bridge crash falls back to the saved stock boot.
held = False
files["/flash/bridge.py"] = "raise RuntimeError('boom')\n"
events.clear()
exec(code, {"events": events, "__name__": "boot"})
assert events == ["gc", "stock"], events
assert "stage boot import bridge" in files.get("/flash/rd_boot.log", "")
print("boot fallback ok")
