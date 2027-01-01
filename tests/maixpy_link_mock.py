# UART1 noise is not an arm link. Only a real ok line counts.
import sys
import types

sys.path.insert(0, "public/camera")

import rd_link

assert rd_link.arm_reply_ok(b"ok\n") is True
assert rd_link.arm_reply_ok("ok T:20\n") is True
assert rd_link.arm_reply_ok(b"NNNNNNNN") is False
assert rd_link.arm_reply_ok(b"look\n") is False
assert rd_link.arm_reply_ok(b"") is False
assert rd_link.arm_command_ok("CAMSNAP 35") is True
assert rd_link.arm_command_ok("noise") is False
print("arm link ok")
