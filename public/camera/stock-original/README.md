# Original HUENIT camera files

This folder is a read-only backup set. Do not replace these files.

## Owner's real original

On 2026-12-31, before any bridge write, the owner's camera `/flash` listed:

`freq.conf`, `RobotData.json`, `HuenitDatainfo.json`, `RobotDatainfo.json`, `boot.py`, `model_info.json`, `camOption.json`

There was no `main.py`. Later reads still saw `boot.py` at 1194 characters. The phone log kept the sizes, not the file bytes. After the app reinstall, that phone backup was gone.

Restore for this camera removes the bridge `main.py`, `bridge.py`, and `menu.py`. It does not write the community `main.py`.

## Community dump, fallback only

`community-dump/` is the public dump from `github.com/jpwilhelms/huenit-robot-arm/camera_flash_dump`. The Dec 29 zip `stock-backup/main.py` is the same 2404-byte file. That dump has `main.py`, which the owner's camera did not. It is not the owner's original.

`community-demo/boot.py` is a 100-byte demo script from the same repository. It is not the owner's 1194-character `boot.py`.

See `MANIFEST.json` for sizes and SHA-256.
