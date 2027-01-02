# RobotDriver camera launcher.
# Stock HUENIT home loads first. This script runs after the delayed launcher.
# Arm power is enough. No phone and no button press are required.
try:
    import gc
    gc.collect()
    try:
        import rd_heap
        rd_heap.log("launch-manual")
    except Exception:
        pass
    try:
        f = open("/flash/rd_auto_pending", "w")
        f.write("1")
        f.close()
    except Exception:
        pass
    import bridge
except Exception as e:
    try:
        import rd_heap
        rd_heap.log("launch-manual-fail", e)
    except Exception:
        pass
    try:
        import led
        led.init()
        for i in range(50):
            led.setColor(i, 150, 80, 0)
        led.show()
    except Exception:
        pass
