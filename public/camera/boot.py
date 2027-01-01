# Opt-in auto launcher. Install does not write this file.
# The proven launch is stock boot.py, then HUENIT home, then hold the unlabeled
# button so stock firmware starts /flash/main.py. Auto-launch stays off until
# that path is proven on this camera. Without /flash/rd_auto_launch this file
# only runs the saved stock boot.py.

def _log(text):
    try:
        f = open("/flash/rd_boot.log", "w")
        f.write(text)
        f.close()
    except Exception:
        pass


def _run_stock():
    for path in ("/flash/rd_original_boot.py", "rd_original_boot.py"):
        try:
            f = open(path)
            src = f.read()
            f.close()
            if src.strip():
                exec(src)
                return True
        except Exception as e:
            _log("stock boot failed: " + str(e))
    return False


def _opt_in():
    try:
        f = open("/flash/rd_auto_launch")
        f.close()
        return True
    except Exception:
        return False


def launch():
    if not _opt_in():
        _log("launch stock: auto-launch is off")
        _run_stock()
        return "stock"
    try:
        import gc
        gc.collect()
        try:
            import rd_heap
            rd_heap.log("launch-auto")
        except Exception:
            pass
        import bridge
        return "bridge"
    except Exception as e:
        _log("launch-auto failed: " + str(e))
        _run_stock()
        return "fallback"


launch()
