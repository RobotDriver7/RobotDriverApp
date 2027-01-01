# RobotDriver camera launcher.
# The factory screen starts first. This script runs after Standby returns to
# HUENIT home and the unlabeled button is held about 2 seconds, or after the
# phone starts the script. Stock firmware starts this file. boot.py is left stock.
try:
    import gc
    gc.collect()
    try:
        import rd_heap
        rd_heap.log("launch-manual")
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
