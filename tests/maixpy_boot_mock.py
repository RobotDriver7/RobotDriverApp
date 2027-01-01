# Stock boot stays the default. Auto-launch runs only with the opt-in flag.
import sys
import types

events = []


class FakeTime(types.ModuleType):
    def sleep_ms(self, ms):
        return None


held = False
files = {
    "/flash/rd_original_boot.py": "events.append('stock')\n",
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
gc = types.ModuleType("gc")
gc.collect = lambda: events.append("gc")
gc.mem_free = lambda: 180000
sys.modules["gc"] = gc
sys.path.insert(0, "/workspace/public/camera")
maix = types.ModuleType("Maix")
maix.utils = types.SimpleNamespace(heap_free=lambda: 2500000, gc_heap_size=lambda: 768432)
sys.modules["Maix"] = maix

real_import = builtins.__import__


def fake_import(name, *args, **kwargs):
    if name == "bridge":
        if files.get("/flash/bridge.py", "").startswith("raise"):
            raise RuntimeError("boom")
        events.append("bridge")
        return types.ModuleType("bridge")
    return real_import(name, *args, **kwargs)


builtins.__import__ = fake_import

code = real_open("/workspace/public/camera/boot.py").read()
main = real_open("/workspace/public/camera/main.py").read()

# Default boot leaves the stock launcher in charge.
events.clear()
exec(code, {"events": events, "__name__": "boot"})
assert events == ["stock"], events
assert "launch stock" in files.get("/flash/rd_boot.log", "")

# Opt-in auto-launch logs the heap and imports the bridge.
files["/flash/rd_auto_launch"] = "1"
files["/flash/bridge.py"] = "ok\n"
events.clear()
exec(code, {"events": events, "__name__": "boot"})
assert events == ["gc", "bridge"], events
assert "launch-auto" in files.get("/flash/rd_crash.txt", "")

# Manual main.py logs the other launch path, then imports the bridge.
events.clear()
exec(main, {"events": events, "__name__": "main"})
assert events == ["gc", "bridge"], events
assert "launch-manual" in files.get("/flash/rd_crash.txt", "")
print("boot fallback ok")
