# Arm jobs. UART1 carries G-code. Pictures stay on the phone USB cable.
import time
import bridge

def _solve(src, dst):
    # 4-point homography, pixel -> mat millimetres.
    a = []
    b = []
    for i in range(4):
        x, y = src[i]
        u, v = dst[i]
        a.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        b.append(u)
        a.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        b.append(v)
    n = 8
    for col in range(n):
        pivot = col
        for row in range(col + 1, n):
            if abs(a[row][col]) > abs(a[pivot][col]):
                pivot = row
        a[col], a[pivot] = a[pivot], a[col]
        b[col], b[pivot] = b[pivot], b[col]
        div = a[col][col]
        if abs(div) < 1e-9:
            return None
        for j in range(col, n):
            a[col][j] /= div
        b[col] /= div
        for row in range(n):
            if row == col:
                continue
            factor = a[row][col]
            for j in range(col, n):
                a[row][j] -= factor * a[col][j]
            b[row] -= factor * b[col]
    return b


def _apply_h(h, x, y):
    den = h[6] * x + h[7] * y + 1
    if abs(den) < 1e-9:
        return None
    return ((h[0] * x + h[1] * y + h[2]) / den, (h[3] * x + h[4] * y + h[5]) / den)


def _mat_to_arm(reg, mx, my):
    import math
    ox, oy, ang, scale = reg
    rad = ang * math.pi / 180.0
    c = math.cos(rad)
    s = math.sin(rad)
    return (ox + scale * (c * mx - s * my), oy + scale * (s * mx + c * my))


def _reachable(x, y, z):
    import math
    leng = math.sqrt(x * x + y * y)
    if leng <= 213.44 and z >= 2.182:
        if z <= 9.066:
            ok = leng > 61 + math.sqrt(max(0, 55 * 55 - (z - 30) ** 2))
        elif z <= 100.1:
            ok = leng > math.sqrt(max(0, 152 * 152 - (z - 147) ** 2)) + 48
        else:
            ok = leng > math.sqrt(max(0, 3600 - (z - 148) ** 2)) + 153.5
        if not ok:
            return False
    elif leng <= 224.566 and z <= 3.241:
        if not (leng > math.sqrt(max(0, 144 * 144 - (z + 138) ** 2)) + 81):
            return False
    elif not ((leng < (16500 + 100 * z) / 17) and ((leng - 228) ** 2 + (z + 4) ** 2 < 150 ** 2)):
        return False
    if y < 0 and leng > 0 and (-y) / leng > 0.98:
        return False
    return True



def _arm(cmd):
    # Stock camera robot.py writes G-code on this UART and waits for ok.
    bridge.u.write((cmd + "\n").encode())
    t = time.ticks_ms()
    got = b""
    while time.ticks_diff(time.ticks_ms(), t) < 8000:
        d = bridge.u.read(32)
        if d:
            got = (got + d)[-80:]
            if b"CAMJOB STOP" in got:
                bridge.JOB["stop"] = True
            if b"ok" in got:
                bridge.JOB["last"] = time.ticks_ms()
                return True
        if bridge.JOB["laser"] and time.ticks_diff(time.ticks_ms(), bridge.JOB["last"] or t) > 8000:
            bridge.u.write(b"M1601 S0\n")
            bridge.JOB["laser"] = False
            return False
    return False


def _laser_off():
    _arm("M1601 S0")
    _arm("M1601 S-2")
    bridge.JOB["laser"] = False


def _b64(text):
    import ubinascii
    return ubinascii.a2b_base64(text)


def assemble_job(expected):
    raw = b""
    for chunk in bridge.JOB["chunks"]:
        raw += _b64(chunk)
    if (sum(raw) & 0xFFFF) != expected:
        return None
    try:
        import ujson as json
    except Exception:
        import json
    return json.loads(raw)


def run_job():
    import math
    bridge.JOB["stop"] = False
    bridge.JOB["last"] = time.ticks_ms()
    reg = bridge.load_reg()
    design = bridge.JOB["design"]
    params = bridge.JOB["params"]
    if not reg or not design or not params:
        bridge.send("CAMERR job_incomplete")
        return
    found = bridge.find_work()
    if bridge.JOB["stop"]:
        _laser_off()
        return
    corners = found["c"]
    h = _solve(corners, [(0, 0), (203.2, 0), (203.2, 152.4), (0, 152.4)])
    if not h:
        bridge.send("CAMERR homography")
        return
    center = _apply_h(h, found["x"], found["y"])
    if not center:
        bridge.send("CAMERR map")
        return
    arm_c = _mat_to_arm(reg, center[0], center[1])
    # Pixel size to mat millimetres, using the mapped centre and a nearby pixel.
    edge = _apply_h(h, found["x"] + max(1, found["w"]), found["y"])
    px_mm = 1.0
    if edge:
        px_mm = math.sqrt((edge[0] - center[0]) ** 2 + (edge[1] - center[1]) ** 2) / float(max(1, found["w"]))
    work_w = found["w"] * px_mm * reg[3]
    work_h = found["h"] * px_mm * reg[3]
    margin = params["m"]
    avail_w = work_w - margin * 2
    avail_h = work_h - margin * 2
    if avail_w <= 1 or avail_h <= 1:
        bridge.send("CAMERR no_fit")
        _laser_off()
        return
    scale = min(avail_w / float(design["w"]), avail_h / float(design["h"]))
    ang = found["a"] + reg[2]
    rad = ang * math.pi / 180.0
    cos_a = math.cos(rad)
    sin_a = math.sin(rad)
    z = params["z"]
    pointer = max(1, min(5, int(params["d"])))
    power = max(0, min(1000, int(params["s"])))
    feed = int(params["f"])

    def place(px, py):
        x = (px - design["w"] / 2.0) * scale
        y = (design["h"] / 2.0 - py) * scale
        return (arm_c[0] + x * cos_a - y * sin_a, arm_c[1] + x * sin_a + y * cos_a)

    paths = []
    for line in design["p"]:
        pts = [place(p[0], p[1]) for p in line]
        for pt in pts:
            if not _reachable(pt[0], pt[1], z):
                bridge.send("CAMERR unreachable")
                return
        paths.append(pts)
    if not paths:
        bridge.send("CAMERR empty")
        return
    bridge.send("CAMJOB START")
    _arm("G21")
    _arm("G90")
    _arm("M1601 S-1")
    _arm("M1601 S%d" % pointer)
    bridge.JOB["laser"] = True
    frame = paths[0]
    _arm("G0 X%.2f Y%.2f Z%.2f F3000" % (frame[0][0], frame[0][1], z))
    for pt in frame[1:]:
        if bridge.JOB["stop"]:
            break
        _arm("G1 X%.2f Y%.2f F1800" % (pt[0], pt[1]))
    _arm("M1601 S0")
    if bridge.JOB["stop"]:
        _laser_off()
        bridge.send("CAMJOB STOPPED")
        return
    _arm("M1601 S%d" % power)
    bridge.JOB["laser"] = True
    for pts in paths:
        if bridge.JOB["stop"]:
            break
        _arm("G0 X%.2f Y%.2f Z%.2f F3000" % (pts[0][0], pts[0][1], z))
        for pt in pts[1:]:
            if bridge.JOB["stop"]:
                break
            if not _arm("G1 X%.2f Y%.2f F%d" % (pt[0], pt[1], feed)):
                bridge.JOB["stop"] = True
                break
    _laser_off()
    bridge.send("CAMJOB STOPPED" if bridge.JOB["stop"] else "CAMJOB DONE")
