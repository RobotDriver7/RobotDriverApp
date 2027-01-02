# Workpiece find. Imported only when a find or calibration command arrives.
import bridge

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


TPL = {"pts": [], "kind": "unknown"}


def note_template(line):
    parts = line.split()
    if len(parts) >= 2 and parts[1] == "B":
        TPL["pts"] = []
        TPL["kind"] = "unknown"
        return
    if len(parts) >= 5 and parts[1] == "P" and len(TPL["pts"]) < 12:
        TPL["pts"].append((int(parts[3]), int(parts[4])))
        return
    if len(parts) >= 3 and parts[1] == "E":
        TPL["kind"] = parts[2]


def _span(pts):
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return max(max(xs) - min(xs), max(ys) - min(ys), 1)


def _norm(pts):
    cx = sum([p[0] for p in pts]) / float(len(pts))
    cy = sum([p[1] for p in pts]) / float(len(pts))
    size = float(_span(pts))
    return [((p[0] - cx) / size, (p[1] - cy) / size) for p in pts]


def _match_score(template, detected):
    if len(template) < 3 or len(detected) < 3:
        return 0.0, 0.0
    left = _norm(template)
    right = _norm(detected)
    best = 0.0
    best_deg = 0.0
    import math
    for deg in range(0, 180, 10):
        rad = deg * math.pi / 180.0
        cos = math.cos(rad)
        sin = math.sin(rad)
        turned = [(p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos) for p in left]
        total = 0.0
        count = min(len(turned), len(right))
        for i in range(count):
            dx = turned[i][0] - right[i][0]
            dy = turned[i][1] - right[i][1]
            total += (dx * dx + dy * dy) ** 0.5
        score = max(0.0, 1.0 - (total / float(count)) / 0.45)
        if score > best:
            best = score
            best_deg = float(deg)
    return best, best_deg


def find_work():
    payload = detect_payload()
    try:
        import ujson as json
    except Exception:
        import json
    bridge.send_wait("CAMFOUND " + json.dumps(payload))
    return payload


def detect_payload():
    import sensor
    bridge.ensure_sensor()
    img = sensor.snapshot()
    greens = img.find_blobs([bridge.GREEN_LAB], pixels_threshold=200, area_threshold=400, merge=True)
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
    works = img.find_blobs([bridge.GREEN_LAB], invert=True, roi=roi, pixels_threshold=80, area_threshold=80, merge=True)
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
            line = img.get_regression([bridge.GREEN_LAB], invert=True, roi=work.rect())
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
        "v": bridge.BRIDGE_VERSION,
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
    return payload


def handle_shape_command(line, send, sample):
    if line.startswith("CAMTPL"):
        try:
            note_template(line)
            send("CAMACK tpl")
        except Exception as e:
            send("CAMERR " + str(e)[:40].replace(" ", "_"))
        return True
    if line.startswith("CAMSHAPE"):
        try:
            find_shape()
        except Exception:
            try:
                sample()
                find_shape()
            except Exception as e:
                send("CAMERR " + str(e)[:40].replace(" ", "_"))
        return True
    return False


def find_shape():
    payload = detect_payload()
    poly = [(p[0], p[1]) for p in payload["p"]]
    score, angle = _match_score(TPL["pts"], poly)
    mode = "d" if score >= 0.62 and len(TPL["pts"]) >= 3 else "w"
    conf = int(round((score if mode == "d" else payload["q"]) * 100))
    if mode == "d":
        payload["a"] = angle
    corners = []
    for point in payload["c"]:
        corners.append(str(int(point[0])))
        corners.append(str(int(point[1])))
    line = "CAMSH %d %s %d %d %d %d %d %d %s" % (
        conf,
        mode,
        int(payload["x"]),
        int(payload["y"]),
        int(round(float(payload["a"]) * 10)),
        1000,
        int(payload["w"]),
        int(payload["h"]),
        " ".join(corners),
    )
    bridge.send_wait(line[:120])
    return line

def _load_json(path):
    try:
        import ujson as json
    except Exception:
        import json
    f = None
    try:
        f = open(path)
        text = f.read()
        return json.loads(text)
    except Exception:
        return None
    finally:
        try:
            if f:
                f.close()
        except Exception:
            pass


def _save_text(path, text):
    f = None
    try:
        f = open(path, "w")
        f.write(text)
        return True
    except Exception:
        return False
    finally:
        try:
            if f:
                f.close()
        except Exception:
            pass


def load_lab():
    saved = _load_json("/flash/camlab.json")
    if saved and isinstance(saved, list) and len(saved) == 6:
        bridge.GREEN_LAB = tuple(saved)


def save_reg(ox, oy, ang, scale):
    _save_text("/flash/camreg.txt", "%0.3f %0.3f %0.3f %0.5f" % (ox, oy, ang, scale))


def load_reg():
    f = None
    try:
        f = open("/flash/camreg.txt")
        parts = f.read().split()
        if len(parts) != 4:
            return None
        return (float(parts[0]), float(parts[1]), float(parts[2]), float(parts[3]))
    except Exception:
        return None
    finally:
        try:
            if f:
                f.close()
        except Exception:
            pass


def sample_lab():
    import sensor
    bridge.ensure_sensor()
    img = sensor.snapshot()
    greens = img.find_blobs([bridge.GREEN_LAB], pixels_threshold=200, area_threshold=400, merge=True)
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
    bridge.GREEN_LAB = lab
    try:
        import ujson as json
    except Exception:
        import json
    _save_text("/flash/camlab.json", json.dumps(list(lab)))
    return lab


def calibrate_lab():
    sample_lab()
    bridge.send_wait("CAMACK cal")
