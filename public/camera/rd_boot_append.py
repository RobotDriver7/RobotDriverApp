# RobotDriver camera boot
# MaixPy runs boot.py, then main.py only if boot.py returns in the friendly REPL.
# Stock HUENIT boot never returns, so auto launch must leave boot.py before stock
# starts. Firmware then runs main.py. Stock runs only after a failed auto start
# or when HUENIT home was requested.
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
    if _rd_exists("/flash/rd_auto_pending"):
        # Last auto start did not reach ready. Stay on stock home this boot.
        _rd_remove("/flash/rd_auto_pending")
        try:
            import rd_heap
            rd_heap.log("launch-auto-fallback")
        except Exception:
            pass
        return True
    if _rd_exists("/flash/rd_session_stock"):
        _rd_remove("/flash/rd_session_stock")
        try:
            import rd_heap
            rd_heap.log("launch-stock-session")
        except Exception:
            pass
        return True
    try:
        import rd_heap
        rd_heap.log("launch-auto")
    except Exception:
        pass
    return False

if not _rd_run_stock():
    # Leave friendly REPL so MaixPy runs main.py. Stock stays stopped.
    import sys
    sys.exit()
