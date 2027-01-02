export interface ToolTourDef {
  id: string;
  /** Page or tab `openTool` should show before this step is measured. */
  page: string;
  target: string;
  title: string;
  body: string;
}

export const TOOL_TOURS: Record<string, ToolTourDef[]> = {
  design: [
    { id: "design-1", page: "design", target: "#canvas-panel", title: "Arrange the drawing", body: "**Drag, scale, and rotate** the drawing. *The canvas is the job, not the mat photo.*" },
    { id: "design-2", page: "design", target: "#to-preview", title: "See placement", body: "**See placement** opens the mat map." },
  ],
  photo: [
    { id: "photo-1", page: "photo", target: "#photo-gallery-label", title: "Choose a photo", body: "**Choose a clear photo.** *The laser burns tone, so a dark picture comes out muddy.*" },
    { id: "photo-2", page: "photo", target: "#to-preview", title: "See placement", body: "**See placement** puts the photo on the mat map." },
  ],
  text: [
    { id: "text-1", page: "text", target: "#design-text", title: "Type the letters", body: "**Type the words**, then choose outline or filled letters. *Arc text is under More design tools.*" },
    { id: "text-2", page: "text", target: "#to-preview", title: "See placement", body: "**See placement** puts this text on the workpiece." },
  ],
  snowflake: [
    { id: "snow-1", page: "snowflake", target: "#snow-size", title: "Pick a size", body: "**Set the size.** *Stay with the arm. Paper can ignite.*" },
    { id: "snow-2", page: "snowflake", target: "#snow-fill", title: "Fill the sheet", body: "**Fill the sheet** repeats the snowflake. One snowflake keeps a single cut." },
  ],
  array: [
    { id: "array-1", page: "array", target: "#array-cols", title: "Set the grid", body: "**Set columns, rows, and gap.**" },
    { id: "array-2", page: "array", target: "#array-apply", title: "Make the array", body: "**Make array**, then check the canvas before you place it." },
  ],
  focus: [
    { id: "focus-1", page: "focus", target: "#focus-var-seg", title: "Choose what to vary", body: "**Z changes focus.** Power and Speed keep the height and change the burn." },
    { id: "focus-2", page: "focus", target: "#focus-prepare", title: "Prepare the strip", body: "**Prepare the strip.** *Stay with the arm. Paper can ignite.*" },
  ],
  materials: [
    { id: "materials-1", page: "materials", target: "#material-cards", title: "Pick a material", body: "**Pick a material card.** It fills power, speed, and passes." },
    { id: "materials-2", page: "materials", target: "#power", title: "Check power and speed", body: "**Check power and speed** after the card if the test burn needs it." },
  ],
  live: [
    { id: "live-1", page: "live", target: "#live-start", title: "Optional live view", body: "**Live view is optional.** It turns on only when the arm link is fast enough. *Auto-position does not need it.*" },
    { id: "live-2", page: "live", target: "#live-canvas", title: "Place on the picture", body: "**Drag with one finger.** Pinch to scale and rotate." },
    { id: "live-3", page: "live", target: "#live-move", title: "Move to the camera view", body: "**Move arm to camera view** uses the saved pose. Freeze holds the last frame." },
  ],
  coin: [
    { id: "coin-1", page: "coin", target: "#coin-kind", title: "Pick the coin", body: "**Place a known coin** near the workpiece. *Use the HUENIT camera, not the phone camera.*" },
    { id: "coin-2", page: "coin", target: "#coin-detect", title: "Detect the coin", body: "**Detect the coin.** One coin gives scale. Two coins give position and rotation." },
    { id: "coin-3", page: "coin", target: "#coin-fallback", title: "No camera", body: "**No camera?** Quick re-locate jogs the pointer to two touch points." },
  ],
  teach: [
    { id: "teach-1", page: "teach", target: "#teach-live", title: "Start the camera", body: "**Start camera.** Teach uses the HUENIT camera. It does not use the phone camera." },
    { id: "teach-2", page: "teach", target: "#teach-capture", title: "Capture photos", body: "**Capture photos freely.** Do not pick a class first. Real objects do not need a physical label." },
    { id: "teach-3", page: "teach", target: "#teach-label-input", title: "Type the labels", body: "**Review the captures and type a label.** Select several photos to label them together. You can rename a label later." },
    { id: "teach-4", page: "teach", target: "#teach-train", title: "Train on this phone", body: "**Train after the captures are labeled.** The model stays on this phone." },
    { id: "teach-5", page: "teach", target: "#teach-test-live", title: "Test live", body: "**Test on live view** shows the class and the confidence." },
  ],
  camera: [
    { id: "camera-1", page: "camera", target: "#camera-connect", title: "Connect the camera", body: "**Pick the camera port**, often HUECAM. *Do not pick the arm.*" },
    { id: "camera-2", page: "camera", target: "#camera-backup", title: "Save a backup first", body: "**Save a backup first.** Install stops if that backup fails." },
  ],
  report: [
    { id: "report-1", page: "report", target: "#usb-info-refresh", title: "Read the camera USB details", body: "**Refresh** lists the camera chip and whether live view is available." },
    { id: "report-2", page: "report", target: "#cam-report-share", title: "Share a read-only report", body: "**Share a read-only report.** It does not write camera files." },
  ],
  diagnostics: [
    { id: "diagnostics-1", page: "diagnostics", target: "#test-connection-diag", title: "Test the link", body: "**Test connection** checks the link. It does not start a burn." },
    { id: "diagnostics-2", page: "diagnostics", target: "#run-checks", title: "Run hardware checks", body: "**Run checks** reads the drivers. These checks do not home the arm." },
  ],
  setup: [
    { id: "setup-1", page: "setup", target: "#setup-open-tools", title: "Move this setup", body: "**Move setup** opens a QR code or a file. *Nothing is uploaded.*" },
    { id: "setup-2", page: "setup", target: "#setup-card", title: "Calibration stays here", body: "**The other phone imports it.** Mock setup stays separate from the real arm." },
  ],
  mat: [
    { id: "mat-1", page: "mat", target: "#reg-start", title: "Teach the ruler corners", body: "**Jog to each outer ruler corner** and save it." },
    { id: "mat-2", page: "mat", target: "#mat-unmoved", title: "Re-locate the mat", body: "**Re-locate the mat** if the arm or mat moved. *Mount both on one baseboard.*" },
  ],
  lineup: [
    { id: "lineup-1", page: "lineup", target: "#snap-arm", title: "Camera stays on the arm", body: "**The camera stays on the arm.** A picture through the arm is optional. *This is not the phone camera.*" },
    { id: "lineup-2", page: "lineup", target: "#lineup", title: "Line up the workpiece", body: "**Line up the workpiece**, then accept when the outline looks right." },
  ],
  placement: [
    { id: "placement-0", page: "preview", target: "#auto-position", title: "Auto-position", body: "**Leave the camera on the arm.** Connect the phone to the arm with USB or Bluetooth, then Auto-position." },
    { id: "placement-1", page: "preview", target: "#place-frame", title: "Trace the outline", body: "**Review and fine-tune**, then watch the pointer trace the outline." },
    { id: "placement-2", page: "burn", target: "#run", title: "Burn", body: "**Stay with the job.** Stop stays on screen while the arm moves." },
  ],
  grid: [
    { id: "grid-1", page: "grid", target: "#grid-p0", title: "Set the power range", body: "**Set the lightest and darkest power.**" },
    { id: "grid-2", page: "grid", target: "#grid-generate", title: "Generate the grid", body: "**Generate the grid.** *Stay with the arm while it burns.*" },
  ],
  jobs: [
    { id: "jobs-1", page: "jobs", target: "#save-job", title: "Save this job", body: "**Save current job** keeps it on this device." },
    { id: "jobs-2", page: "jobs", target: "#jobs-card", title: "Open a saved job", body: "**Open a saved job** to frame it again." },
  ],
  path: [
    { id: "path-1", page: "path", target: "#sim", title: "Watch the arm path", body: "**Watch the planned path.** The orange ring is reachable at this Z." },
    { id: "path-2", page: "path", target: "#play", title: "Play the path", body: "**Play the path.** *This does not move the real arm.*" },
  ],
  commands: [
    { id: "commands-1", page: "commands", target: "#gcode-file", title: "Open a command file", body: "**Open a file** to preview the lines before anything is sent." },
    { id: "commands-2", page: "commands", target: "#save-reference", title: "Save a reference pose", body: "**Jog to a marked point**, then save that pose." },
  ],
  assistant: [
    { id: "assistant-1", page: "assistant", target: "#plug-title", title: "Setup starts when you plug in", body: "**Plug in the camera or the arm.** The assistant shows each step." },
    { id: "assistant-2", page: "assistant", target: "#plug-steps", title: "Watch the checks", body: "**A checkmark means that step finished.** Camera writing waits for Install update. The arm moves only after Confirm Z self-test." },
  ],
  "sim-burn": [
    { id: "sim-burn-1", page: "sim-burn", target: "#sim-burn-stage", title: "Watch the practice burn", body: "**Your design burns into the block.** *This stays on the phone. No laser and no arm.*" },
    { id: "sim-burn-2", page: "sim-burn", target: "#sim-burn-power", title: "Learn power and speed", body: "**Raise power or slow the speed.** The mark gets darker and deeper." },
    { id: "sim-burn-3", page: "sim-burn", target: "#sim-burn-play", title: "Play the burn", body: "**Play, pause, or change the play speed.** Drag the block to look around." },
  ],
  make3d: [
    { id: "make3d-1", page: "make3d", target: "#make3d-modes", title: "Pick a print", body: "**Choose raised, engraved, lithophane, cookie cutter, stamp, or keychain.**" },
    { id: "make3d-2", page: "make3d", target: "#make3d-stage", title: "Check the preview", body: "**Drag to turn the model.** Size, thickness, relief, and border are in millimeters." },
    { id: "make3d-3", page: "make3d", target: "#make3d-export", title: "Share the STL", body: "**Share or download the STL.** It is ready for a slicer." },
  ],
  stop: [
    { id: "stop-1", page: "stop", target: "#corner-stop-svg", title: "Download the corner stop", body: "**Download SVG or STL.** Print the L at 100% scale." },
    { id: "stop-2", page: "stop", target: "#stop-card", title: "Set it on the grid", body: "**Set the inner corner** on the grid point. The default is (1, 1)." },
  ],
};

export function toolTourDefs(id: string): ToolTourDef[] {
  return TOOL_TOURS[id] ?? [];
}

export function guidedTourDefs(toolIds: readonly string[]): ToolTourDef[] {
  return toolIds.flatMap((id) => toolTourDefs(id));
}
