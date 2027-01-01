# RobotDriver camera boot
# MaixPy runs boot.py, then main.py only if boot.py returns in the friendly REPL.
# This file returns normally. Stock HUENIT is saved apart and runs only after a
# failed auto start or when HUENIT home was requested. sys.exit is not used,
# because a boot error lets the stock UI start and main.py never runs.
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

def _rd_run_stock():
    path = "/flash/rd_stock_boot.py"
    try:
        f = open(path)
        src = f.read()
        f.close()
        exec(src)
    except Exception:
        pass

if _rd_exists("/flash/rd_auto_pending"):
    # Last auto start did not reach ready. Stay on stock home this boot.
    _rd_remove("/flash/rd_auto_pending")
    try:
        import rd_heap
        rd_heap.log("launch-auto-fallback")
    except Exception:
        pass
    _rd_run_stock()
elif _rd_exists("/flash/rd_session_stock"):
    _rd_remove("/flash/rd_session_stock")
    try:
        import rd_heap
        rd_heap.log("launch-stock-session")
    except Exception:
        pass
    _rd_run_stock()
else:
    try:
        import rd_heap
        rd_heap.log("launch-auto")
    except Exception:
        pass
    # boot.py ends here. Firmware then runs main.py.
