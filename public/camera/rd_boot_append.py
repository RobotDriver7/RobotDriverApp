# RobotDriver camera boot
# Auto launch stays on this thread. Stock HUENIT stays stopped, so only this
# script owns the LCD, touch, LEDs, and UARTs. Stock starts only after a failed
# auto start or when HUENIT home was requested.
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
        try:
            import rd_heap
            rd_heap.log("launch-stock-session")
        except Exception:
            pass
        return
    try:
        import time
        time.sleep(2)
    except Exception:
        pass
    _rd_start_main()

_rd_schedule()
