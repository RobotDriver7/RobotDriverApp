# Huenit camera <-> PC bridge v4 (runs ON the camera; started by main.py when the camera's button is held, or from the REPL).
# Derived from ledicarus/huenit-control-center camera-bridge notes. MIT License, Copyright (c) 2026 Huenit Control Center contributors. See LICENSE-MIT.txt.
#
# Proven on hardware (2026-12-20): UART1 pins 6(TX)/7(RX) at 115200 reach the arm's Marlin.
#   camera -> PC :  "M118 P0 <text>"   (Marlin prints <text> on the arm's USB port, so the PC app sees it)
#   PC -> camera :  "M118 P0 <text>"   sent by the PC; Marlin also prints it on the camera's UART (to be verified by this bridge)
# Plain "M118 <text>" only goes back to whoever sent it, so the camera always uses the P0 form.
#
# Commands the camera understands (lines arriving from the arm):
#   CAMPING <x>   -> replies  CAMPONG <x> v4
#   CAMEYES <blue|green|orange>  -> sets eye colour, replies CAMACK eyes <name>
#   CAMFIND  -> CAMFOUND {json} with mat corners and the workpiece, or CAMERR <why>
#   CAMCAL   -> sample the green mat once and store LAB limits on /flash
#   CAMREG ox oy ang scale  -> store the mat-to-arm pose on /flash
#   CAMJOB BEGIN / CAMJOB P ... / CAMJOB D <base64> / CAMJOB END <sum16> / CAMJOB RUN / CAMJOB STOP
#   CAMSNAP <quality 1-100> [half]  -> CAMIMG <bytes> <chunks> <sum16> / CAMD <i> <base64> ... / CAMEND  (or CAMERR <why>)
#   CAMREC <0|1>  -> recording look (steady eyes + blinking red centre dots), replies CAMACK rec <n>
# The camera sends   CAMREADY v4 once, then  CAMALIVE <n>  every 3 s.
# CAMFIND keeps the picture on the camera and returns pixel coordinates only.
# CAMJOB RUN finds the workpiece, fits the uploaded design, and writes G-code to the arm UART.
# That camera-to-arm motion path matches stock robot.py. Bluetooth delivery of CAMJOB is unverified.
import time
from machine import UART
from fpioa_manager import fm
import led

BRIDGE_VERSION = 11
COLORS = {"blue": (0, 0, 120), "green": (0, 120, 0), "orange": (160, 60, 0)}
# LAB thresholds for the green PVC mat. Tune on the real camera if the mat is a different green.
GREEN_LAB = (15, 90, -80, -8, -25, 55)
WHITE_LAB = (70, 100, -25, 25, -25, 25)
OPEN = []
for k in (1, 2, 3):
    OPEN += [k, 20 + k, 5 * k, 5 * k + 4]
OPEN += [25 + p for p in OPEN]
SHUT = [10, 11, 12, 13, 14, 35, 36, 37, 38, 39]


def draw(c, shut, rec, dot):
    for i in range(50):
        led.setColor(i, 0, 0, 0)
    for i in (SHUT if shut else OPEN):
        led.setColor(i, c[0], c[1], c[2])
    if rec and dot:
        led.setColor(12, 160, 0, 0)
        led.setColor(37, 160, 0, 0)
    led.show()


fm.register(6, fm.fpioa.UART1_TX, force=True)
fm.register(7, fm.fpioa.UART1_RX, force=True)
u = UART(UART.UART1, 115200, 8, 1, 0, timeout=20, read_buf_len=2048)
led.init()
try:
    import menu
    menu.boot(u)
except Exception:
    menu = None


# Phone USB-C is the camera REPL serial. The arm UART is pins 6/7.
# The camera is on the phone or on the arm, never both. Replies go back on the port that asked.
usb_ports = []
reply_port = None
try:
    repl = UART.repl_uart()
    try:
        repl.init(115200, 8, None, 1, read_buf_len=2048)
    except Exception:
        pass
    usb_ports.append(repl)
except Exception:
    pass
try:
    fm.register(4, fm.fpioa.UART2_TX, force=True)
    fm.register(5, fm.fpioa.UART2_RX, force=True)
    usb_ports.append(UART(UART.UART2, 115200, 8, 0, 0, timeout=20, read_buf_len=2048))
except Exception:
    pass
usb = usb_ports[0] if usb_ports else None


def send(text):
    if reply_port:
        reply_port.write((text + "\n").encode())
        return
    u.write(("M118 P0 " + text + "\n").encode())


def send_wait(text):
    # USB replies do not wait for the arm. Arm replies wait for Marlin ok.
    if reply_port:
        reply_port.write((text + "\n").encode())
        time.sleep_ms(8)
        return True
    # one line at a time: Marlin answers "ok" on THIS port when it has taken the line (keeps its small RX buffer from overflowing)
    u.write(("M118 P0 " + text + "\n").encode())
    t = time.ticks_ms()
    got = b""
    while time.ticks_diff(time.ticks_ms(), t) < 500:
        d = u.read()
        if d:
            got += d
            if b"ok" in got:
                return True
    return False


SENSOR_OK = False


def ensure_sensor():
    global SENSOR_OK
    import sensor
    if not SENSOR_OK:
        if menu and menu.state.get("sensor"):
            SENSOR_OK = True
            return
        sensor.reset()
        sensor.set_pixformat(sensor.RGB565)
        # QQVGA is 160x120. A QVGA JPEG copy of about 136704 bytes does not fit
        # beside the menu canvas on the stock 768432-byte GC heap.
        sensor.set_framesize(getattr(sensor, "QQVGA", sensor.QVGA))
        sensor.run(1)
        sensor.set_vflip(1)
        sensor.set_hmirror(1)
        SENSOR_OK = True
        for _ in range(8):
            sensor.snapshot()                       # let exposure settle
        try:
            sensor.set_auto_gain(False)
            sensor.set_auto_whitebal(False)
            sensor.set_auto_exposure(False)
        except Exception:
            pass


def _jpeg_view(img):
    # Prefer a view. MaixPy 0.5.0 to_bytes() copies the whole JPEG onto the GC heap.
    try:
        return memoryview(img)
    except Exception:
        if hasattr(img, "to_bytes"):
            return img.to_bytes()
        return img


def snap(q, half):
    import sensor, ubinascii
    if menu:
        try:
            menu.release_for_capture()
        except Exception:
            pass
    try:
        import gc
        gc.collect()
    except Exception:
        pass
    ensure_sensor()
    try:
        sensor.set_framesize(getattr(sensor, "QQVGA", sensor.QVGA))
    except Exception:
        pass
    img = sensor.snapshot()
    # Capture is already QQVGA. Do not resize: resize allocates a second image.
    jpg = img.compress(quality=q)
    data = _jpeg_view(jpg)
    n = (len(data) + 44) // 45
    total = 0
    for b in data:
        total = (total + b) & 0xFFFF
    send_wait("CAMIMG %d %d %d" % (len(data), n, total))
    for i in range(n):
        piece = data[i * 45:(i + 1) * 45]
        c = ubinascii.b2a_base64(piece).strip().decode()
        send_wait("CAMD %d %s" % (i, c))
        piece = None
        c = None
    send_wait("CAMEND")
    data = None
    jpg = None
    img = None
    try:
        import gc
        gc.collect()
    except Exception:
        pass
    try:
        import os
        os.remove("/flash/rd_crash.txt")
    except Exception:
        pass


def _corners_of(blob):
    try:
        pts = blob.mini_corners()
        if pts and len(pts) >= 4:
            return [(int(p[0]), int(p[1])) for p in pts[:4]]
    except Exception:
        pass
    try:
        pts = blob.corners()
        if pts and len(pts) >= 4:
            return [(int(p[0]), int(p[1])) for p in pts[:4]]
    except Exception:
        pass
    r = blob.rect()
    return [(r[0], r[1]), (r[0] + r[2], r[1]), (r[0] + r[2], r[1] + r[3]), (r[0], r[1] + r[3])]


def _order_cycle(pts):
    cx = sum([p[0] for p in pts]) / len(pts)
    cy = sum([p[1] for p in pts]) / len(pts)
    import math
    ranked = sorted(pts, key=lambda p: math.atan2(p[1] - cy, p[0] - cx))
    return ranked


def _origin_score(img, corner, inward):
    # The (1,1) corner has the 30/45/60 degree fan. Count non-green, non-white marks just inside that corner.
    x0 = int(corner[0] + inward[0])
    y0 = int(corner[1] + inward[1])
    hits = 0
    for dy in range(-8, 9, 2):
        for dx in range(-8, 9, 2):
            x = x0 + dx
            y = y0 + dy
            if x < 1 or y < 1 or x >= img.width() - 1 or y >= img.height() - 1:
                continue
            pix = img.get_pixel(x, y)
            if isinstance(pix, tuple):
                r, g, b = pix[0], pix[1], pix[2]
            else:
                r = ((pix >> 11) & 31) * 8
                g = ((pix >> 5) & 63) * 4
                b = (pix & 31) * 8
            if g > r + 10 and g > b + 6:
                continue
            if r > 180 and g > 180 and b > 180:
                continue
            hits += 1
    return hits


def _order_mat_corners(img, pts):
    cycle = _order_cycle(pts)
    cx = sum([p[0] for p in cycle]) / 4.0
    cy = sum([p[1] for p in cycle]) / 4.0
    best_i = 0
    best = -1
    second = -1
    for i in range(4):
        inward = ((cx - cycle[i][0]) * 0.18, (cy - cycle[i][1]) * 0.18)
        score = _origin_score(img, cycle[i], inward)
        if score > best:
            second = best
            best = score
            best_i = i
        elif score > second:
            second = score
    ordered = [cycle[(best_i + k) % 4] for k in range(4)]
    # Keep the long side as the first edge when the winding put the short side first.
    def dist(a, b):
        return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5
    if dist(ordered[0], ordered[1]) < dist(ordered[0], ordered[3]):
        ordered = [ordered[0], ordered[3], ordered[2], ordered[1]]
    certain = best >= 4 and best >= second + 2
    return ordered, certain


def _simplify(points, limit):
    if len(points) <= limit:
        return points
    out = []
    last = len(points) - 1
    for i in range(limit):
        out.append(points[int(round(i * last / float(limit - 1)))])
    return out


def _classify(img, blob):
    kind = "rectangle"
    roi = blob.rect()
    try:
        circles = img.find_circles(threshold=2500, x_margin=10, y_margin=10, r_margin=10, roi=roi)
    except Exception:
        circles = []
    if circles:
        circle = max(circles, key=lambda c: c.r())
        if abs(circle.r() * 2 - max(blob.w(), blob.h())) < max(8, blob.w() * 0.25):
            kind = "circle" if abs(blob.w() - blob.h()) < max(6, blob.w() * 0.18) else "oval"
            return kind
    corners = []
    try:
        corners = blob.mini_corners() or []
    except Exception:
        corners = []
    if len(corners) == 3:
        kind = "triangle"
    else:
        long_side = max(blob.w(), blob.h())
        short_side = max(1, min(blob.w(), blob.h()))
        kind = "square" if long_side / float(short_side) < 1.18 else "rectangle"
        try:
            lines = img.find_line_segments(merge_distance=8, max_theta_diff=15, roi=roi)
            if lines and len(lines) <= 3:
                kind = "triangle"
        except Exception:
            pass
    return kind


def find_work():
    import sensor
    ensure_sensor()
    img = sensor.snapshot()
    greens = img.find_blobs([GREEN_LAB], pixels_threshold=200, area_threshold=400, merge=True)
    if not greens:
        raise ValueError("no_mat")
    mat = max(greens, key=lambda b: b.pixels())
    corners = None
    try:
        rects = img.find_rects(threshold=12000)
    except Exception:
        rects = []
    best_rect = None
    best_mag = 0
    for rect in rects or []:
        mag = rect.magnitude()
        if mag > best_mag and rect.w() > 40 and rect.h() > 30:
            best_mag = mag
            best_rect = rect
    if best_rect:
        corners = [(int(p[0]), int(p[1])) for p in best_rect.corners()]
    if not corners:
        corners = _corners_of(mat)
    ordered, certain = _order_mat_corners(img, corners)
    roi = mat.rect()
    # Keep the search inside the green field so the white ruler is not the workpiece.
    inset = 8
    if roi[2] > inset * 3 and roi[3] > inset * 3:
        roi = (roi[0] + inset, roi[1] + inset, roi[2] - inset * 2, roi[3] - inset * 2)
    works = img.find_blobs([GREEN_LAB], invert=True, roi=roi, pixels_threshold=80, area_threshold=80, merge=True)
    if not works:
        raise ValueError("no_workpiece")
    # Drop thin white grid marks. A white workpiece is large and filled, not a one-pixel line.
    candidates = []
    for blob in works:
        if blob.pixels() < 80:
            continue
        fill = blob.pixels() / float(max(1, blob.w() * blob.h()))
        if fill < 0.28 and min(blob.w(), blob.h()) < 8:
            continue
        if blob.w() > roi[2] * 0.86 and blob.h() > roi[3] * 0.86:
            continue
        candidates.append(blob)
    if not candidates:
        raise ValueError("no_workpiece")
    work = max(candidates, key=lambda b: b.pixels())
    kind = _classify(img, work)
    angle = 0
    try:
        angle = work.rotation() * 57.2958
    except Exception:
        try:
            line = img.get_regression([GREEN_LAB], invert=True, roi=work.rect())
            if line:
                angle = line.theta()
        except Exception:
            angle = 0
    poly = []
    try:
        raw = work.corners()
        if raw:
            poly = [(int(p[0]), int(p[1])) for p in raw]
    except Exception:
        poly = []
    if len(poly) < 3:
        poly = _corners_of(work)
    poly = _simplify(poly, 16)
    conf = 0.45
    if certain:
        conf += 0.25
    if work.pixels() > 200:
        conf += 0.15
    if kind != "rectangle" or work.pixels() > 400:
        conf += 0.1
    if conf > 0.95:
        conf = 0.95
    payload = {
        "v": BRIDGE_VERSION,
        "c": [[p[0], p[1]] for p in ordered],
        "k": kind,
        "x": int(work.cx()),
        "y": int(work.cy()),
        "a": round(angle, 1),
        "w": int(work.w()),
        "h": int(work.h()),
        "p": [[p[0], p[1]] for p in poly],
        "q": round(conf, 2),
        "o": 1 if certain else 0,
    }
    try:
        import ujson as json
    except Exception:
        import json
    send_wait("CAMFOUND " + json.dumps(payload))
    return payload


def _load_json(path):
    try:
        import ujson as json
    except Exception:
        import json
    try:
        f = open(path)
        text = f.read()
        f.close()
        return json.loads(text)
    except Exception:
        return None


def _save_text(path, text):
    try:
        f = open(path, "w")
        f.write(text)
        f.close()
        return True
    except Exception:
        return False


def load_lab():
    saved = _load_json("/flash/camlab.json")
    if saved and isinstance(saved, list) and len(saved) == 6:
        global GREEN_LAB
        GREEN_LAB = tuple(saved)


def save_reg(ox, oy, ang, scale):
    _save_text("/flash/camreg.txt", "%0.3f %0.3f %0.3f %0.5f" % (ox, oy, ang, scale))


def load_reg():
    try:
        f = open("/flash/camreg.txt")
        parts = f.read().split()
        f.close()
        if len(parts) != 4:
            return None
        return (float(parts[0]), float(parts[1]), float(parts[2]), float(parts[3]))
    except Exception:
        return None


def sample_lab():
    global GREEN_LAB
    import sensor
    ensure_sensor()
    img = sensor.snapshot()
    greens = img.find_blobs([GREEN_LAB], pixels_threshold=200, area_threshold=400, merge=True)
    if not greens:
        # The stored window missed this mat. Sample the middle of the frame.
        roi = (img.width() // 4, img.height() // 4, img.width() // 2, img.height() // 2)
        stats = img.get_statistics(roi=roi)
    else:
        mat = max(greens, key=lambda b: b.pixels())
        stats = img.get_statistics(roi=mat.rect())
    # Keep a window around the sampled mat colour.
    lab = (
        max(0, int(stats.l_mean() - 25)),
        min(100, int(stats.l_mean() + 25)),
        max(-128, int(stats.a_mean() - 20)),
        min(127, int(stats.a_mean() + 20)),
        max(-128, int(stats.b_mean() - 20)),
        min(127, int(stats.b_mean() + 20)),
    )
    GREEN_LAB = lab
    try:
        import ujson as json
    except Exception:
        import json
    _save_text("/flash/camlab.json", json.dumps(list(lab)))
    return lab


def calibrate_lab():
    sample_lab()
    send_wait("CAMACK cal")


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


JOB = {"chunks": [], "params": None, "design": None, "stop": False, "laser": False, "last": 0}


def _arm(cmd):
    # Stock camera robot.py writes G-code on this UART and waits for ok.
    u.write((cmd + "\n").encode())
    t = time.ticks_ms()
    got = b""
    while time.ticks_diff(time.ticks_ms(), t) < 8000:
        d = u.read()
        if d:
            got += d
            if b"CAMJOB STOP" in got:
                JOB["stop"] = True
            if b"ok" in got:
                JOB["last"] = time.ticks_ms()
                return True
        if JOB["laser"] and time.ticks_diff(time.ticks_ms(), JOB["last"] or t) > 8000:
            u.write(b"M1601 S0\n")
            JOB["laser"] = False
            return False
    return False


def _laser_off():
    _arm("M1601 S0")
    _arm("M1601 S-2")
    JOB["laser"] = False


def _b64(text):
    import ubinascii
    return ubinascii.a2b_base64(text)


def assemble_job(expected):
    raw = b""
    for chunk in JOB["chunks"]:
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
    JOB["stop"] = False
    JOB["last"] = time.ticks_ms()
    reg = load_reg()
    design = JOB["design"]
    params = JOB["params"]
    if not reg or not design or not params:
        send("CAMERR job_incomplete")
        return
    found = find_work()
    if JOB["stop"]:
        _laser_off()
        return
    corners = found["c"]
    h = _solve(corners, [(0, 0), (203.2, 0), (203.2, 152.4), (0, 152.4)])
    if not h:
        send("CAMERR homography")
        return
    center = _apply_h(h, found["x"], found["y"])
    if not center:
        send("CAMERR map")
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
        send("CAMERR no_fit")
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
                send("CAMERR unreachable")
                return
        paths.append(pts)
    if not paths:
        send("CAMERR empty")
        return
    send("CAMJOB START")
    _arm("G21")
    _arm("G90")
    _arm("M1601 S-1")
    _arm("M1601 S%d" % pointer)
    JOB["laser"] = True
    frame = paths[0]
    _arm("G0 X%.2f Y%.2f Z%.2f F3000" % (frame[0][0], frame[0][1], z))
    for pt in frame[1:]:
        if JOB["stop"]:
            break
        _arm("G1 X%.2f Y%.2f F1800" % (pt[0], pt[1]))
    _arm("M1601 S0")
    if JOB["stop"]:
        _laser_off()
        send("CAMJOB STOPPED")
        return
    _arm("M1601 S%d" % power)
    JOB["laser"] = True
    for pts in paths:
        if JOB["stop"]:
            break
        _arm("G0 X%.2f Y%.2f Z%.2f F3000" % (pts[0][0], pts[0][1], z))
        for pt in pts[1:]:
            if JOB["stop"]:
                break
            if not _arm("G1 X%.2f Y%.2f F%d" % (pt[0], pt[1], feed)):
                JOB["stop"] = True
                break
    _laser_off()
    send("CAMJOB STOPPED" if JOB["stop"] else "CAMJOB DONE")


load_lab()
col = COLORS["green"]
rec = 0
lit = None
buf = b""
n = 0
t0 = time.ticks_ms()
last_beat = time.ticks_add(t0, -3000)
send("CAMREADY v%d" % BRIDGE_VERSION)
for port in usb_ports:
    reply_port = port
    send("CAMREADY v%d" % BRIDGE_VERSION)
reply_port = None
usb_bufs = [b"" for _ in usb_ports]
exit_to_repl = False


def crash_text():
    try:
        f = open("/flash/rd_crash.txt")
        text = f.read().replace("\n", " ").strip()
        f.close()
        return text
    except Exception:
        return ""


def pong_line(token):
    note = crash_text()
    if note:
        return "CAMPONG " + token + " v%d ERR %s" % (BRIDGE_VERSION, note[:70])
    return "CAMPONG " + token + " v%d" % BRIDGE_VERSION


def want_repl(raw):
    return raw and (b"\x03" in raw)


while True:
    try:
        d = u.read()
        for index, port in enumerate(usb_ports):
            usb_d = port.read()
            if not usb_d:
                continue
            if want_repl(usb_d):
                reply_port = port
                send("CAMACK repl")
                reply_port = None
                exit_to_repl = True
                break
            usb_bufs[index] += usb_d
            if len(usb_bufs[index]) > 1024:
                usb_bufs[index] = usb_bufs[index][-512:]
            while b"\n" in usb_bufs[index]:
                usb_line, usb_bufs[index] = usb_bufs[index].split(b"\n", 1)
                try:
                    usb_text = usb_line.decode().strip()
                except Exception:
                    usb_text = ""
                if usb_text:
                    reply_port = port
                    if usb_text.startswith("CAMREPL") or usb_text.startswith("CAMEXIT"):
                        send("CAMACK repl")
                        exit_to_repl = True
                    elif usb_text.startswith("CAMPING"):
                        token = usb_text[7:].strip() or "1"
                        send(pong_line(token))
                    elif usb_text.startswith("CAMLOG"):
                        text = ""
                        for path in ("/flash/rd_crash.txt", "/flash/rd_boot.log"):
                            try:
                                f = open(path)
                                text += path + " " + f.read()[:120] + " | "
                                f.close()
                            except Exception:
                                pass
                        send("CAMLOG " + (text or "none").replace("\n", " ")[:160])
                    elif usb_text.startswith("CAMCOUNT"):
                        try:
                            if menu:
                                menu.show_countdown(3)
                        except Exception:
                            pass
                        send("CAMACK count")
                    elif usb_text.startswith("CAMSNAP"):
                        try:
                            if menu:
                                menu.set_mode("Capturing")
                                menu.tick()
                            parts = usb_text.split()
                            q = int(parts[1]) if len(parts) > 1 else 25
                            snap(max(1, min(40, q)), True)
                            if menu:
                                menu.set_mode("Ready")
                        except Exception as e:
                            if menu:
                                menu.set_mode("Failed")
                            send("CAMERR " + str(e)[:40].replace(" ", "_"))
                    reply_port = None
        if d:
            reply_port = None
            buf += d
            if len(buf) > 1024:
                buf = buf[-512:]
        while b"\n" in buf:
            line, buf = buf.split(b"\n", 1)
            try:
                s = line.decode().strip()
            except Exception:
                continue
            if s.startswith("M118 "):
                s = s.split(" ", 2)[-1] if s.startswith("M118 P") else s[5:].strip()
            if s.startswith("CAMEYES "):
                name = s[8:].strip()
                if name in COLORS:
                    col = COLORS[name]
                    lit = None
                    send("CAMACK eyes " + name)
            elif s.startswith("CAMREC "):
                rec = 1 if s[7:8] == "1" else 0
                lit = None
                send("CAMACK rec %d" % rec)
            elif s.startswith("CAMFIND"):
                try:
                    find_work()
                except Exception:
                    try:
                        # On-device fallback: sample the mat colour, then look again.
                        sample_lab()
                        find_work()
                    except Exception as e:
                        send("CAMERR " + str(e)[:40].replace(" ", "_"))
                buf = b""
            elif s.startswith("CAMCAL"):
                try:
                    calibrate_lab()
                except Exception as e:
                    send("CAMERR " + str(e)[:40].replace(" ", "_"))
                buf = b""
            elif s.startswith("CAMREG "):
                try:
                    parts = s.split()
                    save_reg(float(parts[1]), float(parts[2]), float(parts[3]), float(parts[4]))
                    send("CAMACK reg")
                except Exception as e:
                    send("CAMERR " + str(e)[:40].replace(" ", "_"))
            elif s.startswith("CAMJOB"):
                try:
                    parts = s.split()
                    op = parts[1] if len(parts) > 1 else ""
                    if op == "BEGIN":
                        JOB["chunks"] = []
                        JOB["design"] = None
                        JOB["stop"] = False
                        send("CAMACK job")
                    elif op == "P" and len(parts) >= 6:
                        JOB["params"] = {
                            "s": int(parts[2][1:]),
                            "f": int(parts[3][1:]),
                            "z": float(parts[4][1:]),
                            "m": float(parts[5][1:]),
                            "d": int(parts[6][1:]) if len(parts) > 6 else 5,
                        }
                    elif op == "D" and len(parts) > 2:
                        JOB["chunks"].append(parts[2])
                    elif op == "END" and len(parts) > 2:
                        JOB["design"] = assemble_job(int(parts[2]))
                        if not JOB["design"]:
                            send("CAMERR job_crc")
                    elif op == "STOP":
                        JOB["stop"] = True
                        _laser_off()
                        send("CAMJOB STOPPED")
                    elif op == "RUN":
                        run_job()
                except Exception as e:
                    try:
                        _laser_off()
                    except Exception:
                        pass
                    send("CAMERR " + str(e)[:40].replace(" ", "_"))
                buf = b""
            elif s.startswith("CAMSNAP") or s.startswith("M118 P0 CAMSNAP") or s.startswith("M118 CAMSNAP"):
                try:
                    if menu:
                        menu.set_mode("Capturing")
                        menu.tick()
                    parts = s.split()
                    q = int(parts[1]) if len(parts) > 1 else 35
                    snap(max(1, min(40, q)), True)
                    if menu:
                        menu.set_mode("Ready")
                except Exception as e:
                    if menu:
                        menu.set_mode("Failed")
                    send("CAMERR " + str(e)[:40].replace(" ", "_"))
                buf = b""
            elif s.startswith("CAMREPL") or s.startswith("CAMEXIT"):
                send("CAMACK repl")
                exit_to_repl = True
            elif s.startswith("CAMPING"):
                token = s[7:].strip() or "1"
                send(pong_line(token))
        now = time.ticks_ms()
        if time.ticks_diff(now, last_beat) >= 3000:
            last_beat = now
            n += 1
            reply_port = None
            send("CAMALIVE %d" % n)
            for port in usb_ports:
                reply_port = port
                send("CAMALIVE %d" % n)
            reply_port = None
        ph = time.ticks_diff(now, t0) % 3000
        closed = ph >= 2400
        want = (col, closed and not rec, rec, not closed)
        if want != lit:
            draw(col, want[1], rec, want[3])
            lit = want
        if menu:
            if menu.state.get("status") not in ("Capturing", "Failed"):
                menu.set_mode("Ready")
            menu.set_status(model="Bridge" if rec else "")
            menu.tick()
        if exit_to_repl:
            break
    except Exception as e:
        try:
            f = open("/flash/rd_crash.txt", "w")
            f.write(str(e))
            f.close()
        except Exception:
            pass
        if menu:
            try:
                menu.show_error(e)
            except Exception:
                pass
        # Stay on the USB link after the error screen. CAMPING, CAMLOG,
        # CAMSNAP, and CAMREPL still have to be read.
        try:
            for index, port in enumerate(usb_ports):
                usb_d = port.read()
                if not usb_d:
                    continue
                if want_repl(usb_d) or b"CAMREPL" in usb_d or b"CAMEXIT" in usb_d:
                    reply_port = port
                    send("CAMACK repl")
                    reply_port = None
                    exit_to_repl = True
                    break
                usb_bufs[index] += usb_d
                if b"CAMPING" in usb_bufs[index]:
                    reply_port = port
                    send(pong_line("1"))
                    reply_port = None
                    usb_bufs[index] = b""
                elif b"CAMLOG" in usb_bufs[index]:
                    reply_port = port
                    send("CAMLOG " + (crash_text() or "none")[:160])
                    reply_port = None
                    usb_bufs[index] = b""
        except Exception:
            pass
        if exit_to_repl:
            break
        time.sleep(0.2)
    time.sleep_ms(20)
