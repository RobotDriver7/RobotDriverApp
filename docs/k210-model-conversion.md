# Convert a Teach model for the HUENIT K210

Teach trains a small classifier on the phone with TensorFlow.js and a MobileNet backbone. The camera itself is not updated from Teach.

Putting that model on the HUENIT K210 is not done on the phone. The K210 needs a `.kmodel` built with nncase on a computer, and the phone cannot run that conversion. Trained models stay on the phone. The export package is only a handoff for that computer step.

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

Labeled images stay on this device. Export a dataset zip only when you choose to save or share that file. Nothing is uploaded automatically.
