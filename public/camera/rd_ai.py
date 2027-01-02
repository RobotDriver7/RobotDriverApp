# On-camera color, face, and teach classifier. No kmodel conversion.
# Results stay short enough for the arm relay.
import bridge

SAMPLES = []
COLOR_LAB = (
    ("red", (15, 80, 25, 80, 5, 70)),
    ("orange", (25, 85, 10, 60, 20, 75)),
    ("yellow", (40, 95, -25, 25, 25, 80)),
    ("green", (15, 85, -80, -8, -10, 55)),
    ("blue", (8, 70, -15, 45, -80, -8)),
)
SKIN_LAB = (25, 85, 4, 42, 4, 42)


def _label(text):
    out = []
    for ch in str(text or ""):
        if ("a" <= ch <= "z") or ("A" <= ch <= "Z") or ("0" <= ch <= "9") or ch in ("_", "-"):
            out.append(ch)
        elif ch == " ":
            out.append("_")
    name = "".join(out)[:16]
    return name or "object"


def _snap():
    import sensor
    bridge.ensure_sensor()
    return sensor.snapshot()


def _best_blob(img, lab, pixels):
    blobs = img.find_blobs([lab], pixels_threshold=pixels, area_threshold=pixels, merge=True)
    if not blobs:
        return None
    return max(blobs, key=lambda b: b.pixels())


def find_color(prefer=""):
    img = _snap()
    best = None
    best_name = "none"
    want = _label(prefer).lower() if prefer else ""
    for name, lab in COLOR_LAB:
        blob = _best_blob(img, lab, 60)
        if not blob:
            continue
        if want and name == want:
            best = blob
            best_name = name
            break
        if best is None or blob.pixels() > best.pixels():
            best = blob
            best_name = name
    if not best:
        return "CAMCO none"
    conf = min(99, 40 + int(best.pixels() / 20))
    return "CAMCO %s %d %d %d %d %d" % (best_name, conf, int(best.cx()), int(best.cy()), int(best.w()), int(best.h()))


def find_face():
    img = _snap()
    blob = _best_blob(img, SKIN_LAB, 80)
    if not blob:
        return "CAMFA none"
    # A face-like region is taller than a thin strip and sits in the frame.
    if blob.w() < 18 or blob.h() < 18:
        return "CAMFA none"
    conf = min(99, 45 + int(blob.pixels() / 30))
    return "CAMFA face %d %d %d %d %d" % (conf, int(blob.cx()), int(blob.cy()), int(blob.w()), int(blob.h()))


def _features(img):
    stats = img.get_statistics()
    return (int(stats.l_mean()), int(stats.a_mean()), int(stats.b_mean()))


def class_clear():
    global SAMPLES
    SAMPLES = []
    return "CAMACK class"


def class_add(label):
    name = _label(label)
    img = _snap()
    SAMPLES.append((name, _features(img)))
    count = 0
    for item in SAMPLES:
        if item[0] == name:
            count += 1
    return "CAMACK class %s %d" % (name, count)


def class_run():
    if not SAMPLES:
        return "CAMCI none"
    img = _snap()
    feat = _features(img)
    best = None
    best_dist = 1 << 30
    for name, sample in SAMPLES:
        dist = 0
        for i in range(3):
            delta = feat[i] - sample[i]
            dist += delta * delta
        if dist < best_dist:
            best_dist = dist
            best = name
    conf = max(1, min(99, 100 - int(best_dist ** 0.5)))
    return "CAMCI %s %d" % (best, conf)


def handle(line, send):
    text = (line or "").strip()
    try:
        if text.startswith("CAMCOLOR"):
            parts = text.split()
            send(find_color(parts[1] if len(parts) > 1 else ""))
            return True
        if text.startswith("CAMFACE"):
            send(find_face())
            return True
        if text.startswith("CAMCLASS"):
            parts = text.split()
            op = parts[1].upper() if len(parts) > 1 else "RUN"
            if op == "CLEAR":
                send(class_clear())
            elif op == "ADD":
                send(class_add(parts[2] if len(parts) > 2 else "object"))
            else:
                send(class_run())
            return True
    except Exception as e:
        send("CAMERR " + str(e)[:40].replace(" ", "_"))
        return True
    return False
