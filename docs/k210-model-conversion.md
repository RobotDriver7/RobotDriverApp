# Convert a Teach model for the HUENIT K210

Teach trains a small classifier on the phone with TensorFlow.js and a MobileNet backbone. The camera itself is not updated from Teach.

## What the export contains

The K210 package includes:

- `labels.txt`
- `head-weights.json` from the phone training run
- `calibration/224` images at 224×224
- `calibration/320x240` images at 320×240
- `convert_tflite.py`

The phone export is the handoff for conversion. It is not a finished `.kmodel`.

## Conversion

1. Rebuild the MobileNet backbone and the trained head on a computer.
2. Export TensorFlow Lite with int8 quantization, using the calibration images.
3. Convert that TFLite file with nncase to a K210 `.kmodel`.
4. Keep the input size at 224×224 for this classifier. The 320×240 frames are included when a later detector uses the camera’s native preview size.

## Putting a model on the camera

Writing camera files stays in the camera installer. Save a backup first. The installer stops if the backup fails. Teach never writes to the camera.

## Privacy

Labeled images stay on this device unless you turn on “Share my labeled images with the RobotDriver community model” and then share the zip yourself. That toggle is off by default. Nothing is uploaded automatically.
