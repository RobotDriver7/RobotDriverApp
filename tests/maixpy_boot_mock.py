# Stock boot runs first. The delayed thread starts only after boot.py returns.
import os
import sys
import types

events = []
files = {
    "/flash/main.py": "events.append('main')\nfiles.pop('/flash/rd_auto_pending', None)\n",
}
pending_threads = []
uart_reads = []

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
time_mod.sleep_ms = lambda ms: None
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

machine = types.ModuleType("machine")


class FakeUART:
    UART1 = 1

    def __init__(self, *args, **kwargs):
        events.append("uart")

    def read(self):
        if uart_reads:
            return uart_reads.pop(0)
        raise SystemExit("listen-idle")

    def write(self, data):
        events.append(data)


machine.UART = FakeUART
sys.modules["machine"] = machine
fpioa = types.ModuleType("fpioa_manager")


class FakeFm:
    class fpioa:
        UART1_TX = 1
        UART1_RX = 2

    def register(self, *args, **kwargs):
        return None


fpioa.fm = FakeFm()
sys.modules["fpioa_manager"] = fpioa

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
    exec(boot, {"events": events, "files": files, "__name__": "boot"})
    assert "main" not in events, events
    started = list(pending_threads)
    pending_threads.clear()
    for fn in started:
        try:
            fn()
        except SystemExit:
            pass


events.clear()
run_boot()
assert "stock" in events, events
assert events.index("stock") < events.index("main"), events
assert events.count("main") == 1, events
assert "launch-auto" in files.get("/flash/rd_crash.txt", "")
assert "/flash/rd_auto_pending" not in files

files["/flash/rd_auto_pending"] = "1"
events.clear()
run_boot()
assert events.count("main") == 1, events
assert "launch-auto" in files.get("/flash/rd_crash.txt", "")
assert "/flash/rd_auto_pending" not in files

files["/flash/rd_session_stock"] = "1"
events.clear()
pending_threads.clear()
exec(boot, {"events": events, "files": files, "__name__": "boot"})
assert events == ["stock"], events
assert pending_threads == [], pending_threads
assert "launch-auto-stock" in files.get("/flash/rd_crash.txt", "")
assert "/flash/rd_session_stock" not in files

events.clear()
uart_reads.append(b"M118 P0 CAMSTART\n")
run_boot()
assert events.count("main") == 2, events
assert b"M118 P0 CAMSTART OK\n" in events, events
assert "launch-auto" in files.get("/flash/rd_crash.txt", "")
print("boot retry ok")
