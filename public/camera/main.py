# RobotDriver camera launcher.
# Stock HUENIT home loads first. This script runs after the delayed launcher
# or after Standby, about 10 seconds, and a 2 second hold of the unlabeled button.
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
