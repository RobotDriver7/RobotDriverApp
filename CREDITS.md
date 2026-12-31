# About and credits

RobotDriver is unofficial software. It is not affiliated with, endorsed by, or supported by HUENIT or its manufacturer.

## Laser safety

The laser module is a class 4, 2.5 W diode. Wear wavelength-rated goggles, keep the beam path clear, and never leave a running job unattended. The green PVC mat can release chlorine if the laser marks it. Burns stay inside the workpiece. Stop turns the laser off and sends the quick stop. A browser cannot promise that command arrives if the page is already closed.

## Community sources

- [ledicarus/huenit-control-center](https://github.com/ledicarus/huenit-control-center) — MIT License, Copyright (c) 2026 Huenit Control Center contributors. Camera-bridge protocol notes and the optional `/camera/bridge.py` path are derived from that project. The MIT notice is kept with those files.
- jpwilhelms camera flash dump notes — used only as protocol facts for the stock camera stream. The dump itself is not in this repository. The bundled `stock-main.py` is a reconstruction of the documented stream behavior, not a copy of the dump. The public jpwilhelms/huenit-robot-arm repository has no license and includes manufacturer `robot.py`; that file is not bundled.
- [elandivar/huenit_community_sdk](https://github.com/elandivar/huenit_community_sdk) — unofficial documentation. No license is published, and no SDK files are bundled.

## Other bundled software

- Inter, SIL Open Font License 1.1
- Liberation Sans, Serif, and Mono, renamed for the filled-text engraver, SIL Open Font License 1.1
- three.js, MIT
- jsQR, Apache-2.0
- QRCode for JavaScript, MIT

## What is not in this repository

No official APK, decompiled app sources, LAB installers, or manufacturer `robot.py` are included. Protocol facts live in `PROTOCOL.md` and `docs/`.

## Sharing notes

The elandivar SDK and the jpwilhelms repositories publish no license. This app links to them and does not redistribute their files. The reconstructed stock camera script is a fallback only; the installer prefers a backup of the camera’s own `main.py`.
