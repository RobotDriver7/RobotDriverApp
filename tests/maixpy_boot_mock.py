# Stock boot text stays first. The append waits, then starts main.py.
# A pending auto start falls back to stock home on the next boot.
import sys
import types

events = []
files = {
    "/flash/main.py": "events.append('main')\n",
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
time_mod = types.ModuleType("time")
time_mod.sleep = lambda seconds: events.append("sleep-%s" % seconds)
sys.modules["time"] = time_mod
thread_mod = types.ModuleType("_thread")
thread_mod.start_new_thread = lambda fn, args: fn()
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

stock = "events.append('stock')\n"
append = real_open("/workspace/public/camera/rd_boot_append.py").read()
boot = append + "\n" + stock

events.clear()
exec(boot, {"events": events, "__name__": "boot"})
assert "sleep-2" in events, events
assert events.index("main") > events.index("sleep-2"), events
assert "stock" not in events or events.index("main") < events.index("stock"), events
assert "launch-auto" in files.get("/flash/rd_crash.txt", "")
assert "/flash/rd_auto_pending" in files

# Next boot sees the unfinished auto start and stays on stock home.
events.clear()
exec(boot, {"events": events, "__name__": "boot"})
assert events == ["stock"], events
assert "launch-auto-fallback" in files.get("/flash/rd_crash.txt", "")
assert "/flash/rd_auto_pending" not in files

# The boot after that retries auto launch and does not start stock.
events.clear()
exec(boot, {"events": events, "__name__": "boot"})
assert "main" in events, events
assert "stock" not in events or events.index("main") < events.index("stock"), events

# A requested HUENIT home session starts stock and does not launch the script.
files.pop("/flash/rd_auto_pending", None)
files["/flash/rd_session_stock"] = "1"
events.clear()
exec(boot, {"events": events, "__name__": "boot"})
assert events == ["stock"], events
assert "/flash/rd_session_stock" not in files
print("boot fallback ok")
