# Stock boot runs first. The delayed thread starts only after boot.py returns.
import os
import sys
import types

events = []
files = {
    "/flash/main.py": "events.append('main')\n",
}
pending_threads = []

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
time_mod = types.ModuleType("time")
time_mod.sleep = lambda seconds: events.append("sleep-%s" % seconds)
sys.modules["time"] = time_mod
thread_mod = types.ModuleType("_thread")


def start_new_thread(fn, args):
    # Real MaixPy does not run the thread before boot.py finishes.
    pending_threads.append(fn)


thread_mod.start_new_thread = start_new_thread
sys.modules["_thread"] = thread_mod
gc = types.ModuleType("gc")
gc.collect = lambda: events.append("gc")
gc.mem_free = lambda: 180000
sys.modules["gc"] = gc

real_import = builtins.__import__


def fake_import(name, *args, **kwargs):
    if name == "rd_heap":
        mod = types.ModuleType("rd_heap")
        def log(stage, extra=""):
            files["/flash/rd_crash.txt"] = "stage %s gc 180000 sys 2500000" % stage
        mod.log = log
        return mod
    return real_import(name, *args, **kwargs)


builtins.__import__ = fake_import

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
stock = "events.append('stock')\n"
append = real_open(os.path.join(ROOT, "public", "camera", "rd_boot_append.py")).read()
boot = append + "\n" + stock
assert "time.sleep(12)" in append
assert "sys.exit()" not in append
assert "launch-auto-nothread" in append


def run_boot():
    pending_threads.clear()
    exec(boot, {"events": events, "__name__": "boot"})
    assert "main" not in events, events
    started = list(pending_threads)
    pending_threads.clear()
    for fn in started:
        fn()


events.clear()
run_boot()
assert "stock" in events, events
assert "sleep-12" in events, events
assert events.index("stock") < events.index("main"), events
assert events.index("main") > events.index("sleep-12"), events
assert "launch-auto" in files.get("/flash/rd_crash.txt", "")
assert "/flash/rd_auto_pending" in files

files["/flash/rd_auto_pending"] = "1"
events.clear()
pending_threads.clear()
exec(boot, {"events": events, "__name__": "boot"})
assert events == ["stock"], events
assert pending_threads == [], pending_threads
assert "launch-auto-fallback" in files.get("/flash/rd_crash.txt", "")
assert "/flash/rd_auto_pending" not in files

events.clear()
run_boot()
assert "main" in events, events
print("boot fallback ok")
