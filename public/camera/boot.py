# RobotDriver camera boot append.
# Install keeps the saved stock boot.py first and appends this delayed launcher.
# Stock HUENIT boot runs first and returns. This append starts a thread,
# waits 12 seconds so HUENIT home can finish loading, then runs /flash/main.py
# the same way the unlabeled-button hold does. It does not exec main.py
# before stock init. A pending auto start that never became ready falls back
# to stock home on the next boot. The boot after that retries auto launch.
