# RobotDriver camera boot
# Stock HUENIT boot stays after this launcher and loads the home screen first.
# The unlabeled-button hold at that home screen runs /flash/main.py.
# This launcher returns at once, waits 12 seconds (about 10 s for HUENIT to
# load, then the 2 s hold), and runs /flash/main.py the same way.
def _rd_exists(path):
    try:
        f = open(path)
        f.close()
        return True
    except Exception:
        return False

def _rd_remove(path):
    try:
        import os
        os.remove(path)
    except Exception:
        pass

def _rd_write(path, text):
    try:
        f = open(path, "w")
        f.write(text)
        f.close()
    except Exception:
        pass

def _rd_start_main():
    try:
        import gc
        gc.collect()
        try:
            import rd_heap
            rd_heap.log("launch-auto")
        except Exception:
            pass
        _rd_write("/flash/rd_auto_pending", "1")
        f = open("/flash/main.py")
        src = f.read()
        f.close()
        exec(src)
    except Exception as e:
        try:
            import rd_heap
            rd_heap.log("launch-auto-fail", e)
        except Exception:
            pass

def _rd_later():
    try:
        import time
        time.sleep(12)
    except Exception:
        pass
    if _rd_exists("/flash/rd_auto_pending"):
        return
    _rd_start_main()

def _rd_schedule():
    if _rd_exists("/flash/rd_auto_pending"):
        # Last auto start did not reach ready. Stay on stock home this boot.
        _rd_remove("/flash/rd_auto_pending")
        try:
            import rd_heap
            rd_heap.log("launch-auto-fallback")
        except Exception:
            pass
        return
    if _rd_exists("/flash/rd_session_stock"):
        _rd_remove("/flash/rd_session_stock")
        return
    try:
        import _thread
        _thread.start_new_thread(_rd_later, ())
    except Exception:
        pass

_rd_schedule()
