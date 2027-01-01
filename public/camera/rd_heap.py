# Stage heap log for the HUENIT K210.
# gc.mem_free() is the MicroPython GC heap. Maix.utils.heap_free() is the system heap
# that holds image, LCD, and KPU buffers. This file never writes freq.conf and never
# changes the GC heap size. A bad heap value can keep MaixPy from booting.

LOG = "/flash/rd_crash.txt"


def numbers():
    gc_free = -1
    sys_free = -1
    gc_size = -1
    try:
        import gc
        gc_free = gc.mem_free()
    except Exception:
        pass
    try:
        from Maix import utils
        sys_free = utils.heap_free()
        try:
            gc_size = utils.gc_heap_size()
        except Exception:
            gc_size = -1
    except Exception:
        pass
    return gc_free, sys_free, gc_size


def line(stage):
    gc_free, sys_free, gc_size = numbers()
    return "stage %s gc %s sys %s gcsz %s" % (stage, gc_free, sys_free, gc_size)


def log(stage, extra=""):
    text = line(stage)
    if extra:
        text = text + " " + str(extra).replace("\n", " ")[:80]
    try:
        old = ""
        try:
            f = open(LOG)
            old = f.read()
            f.close()
            if not isinstance(old, str):
                old = old.decode()
        except Exception:
            old = ""
        # Keep the last few stage lines so a later crash still shows the heap.
        rows = [row for row in old.split("\n") if row]
        rows.append(text)
        rows = rows[-8:]
        f = open(LOG, "w")
        f.write("\n".join(rows)[:700])
        f.close()
    except Exception:
        pass
    return text


def backup_freq_once():
    # Write-once copy only. Do not change freq.conf or the GC heap size.
    try:
        f = open("/flash/freq.conf.bak")
        f.close()
        return "kept"
    except Exception:
        pass
    try:
        src = open("/flash/freq.conf")
        data = src.read()
        src.close()
    except Exception:
        return "missing"
    try:
        dst = open("/flash/freq.conf.bak", "w")
        dst.write(data)
        dst.close()
        return "saved"
    except Exception:
        return "failed"
