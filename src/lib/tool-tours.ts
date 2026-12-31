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
    { id: "design-1", page: "design", target: "#canvas-panel", title: "Arrange the drawing", body: "Drag, scale, and rotate the drawing on the canvas. The canvas is the job, not a preview of the mat." },
    { id: "design-2", page: "design", target: "#to-preview", title: "See placement", body: "See placement opens the mat map so you can put this drawing on the workpiece." },
  ],
  photo: [
    { id: "photo-1", page: "photo", target: "#photo-gallery-label", title: "Choose a photo", body: "Gallery loads a picture from the phone. The laser burns tone, so a clear photo works better than a dark one." },
    { id: "photo-2", page: "photo", target: "#to-preview", title: "See placement", body: "After the photo is ready, See placement puts it on the mat map." },
  ],
  text: [
    { id: "text-1", page: "text", target: "#design-text", title: "Type the letters", body: "Type the words, then choose outline or filled letters. Arc text is under More design tools." },
    { id: "text-2", page: "text", target: "#to-preview", title: "See placement", body: "See placement opens the mat map with this text on the workpiece." },
  ],
  snowflake: [
    { id: "snow-1", page: "snowflake", target: "#snow-size", title: "Pick a size", body: "Set the snowflake size. Paper can ignite, so stay with the arm for the cut." },
    { id: "snow-2", page: "snowflake", target: "#snow-fill", title: "Fill the sheet", body: "Fill the sheet repeats the snowflake. One snowflake keeps a single cut." },
  ],
  array: [
    { id: "array-1", page: "array", target: "#array-cols", title: "Set the grid", body: "Columns, rows, and gap decide how the current drawing repeats." },
    { id: "array-2", page: "array", target: "#array-apply", title: "Make the array", body: "Make array copies the drawing. Check the canvas before you place it." },
  ],
  focus: [
    { id: "focus-1", page: "focus", target: "#focus-var-seg", title: "Choose what to vary", body: "Z changes focus height. Power and Speed keep the height and change the burn." },
    { id: "focus-2", page: "focus", target: "#focus-prepare", title: "Prepare the strip", body: "Prepare focus strip builds the numbered squares. Stay with the arm, because paper can ignite." },
  ],
  materials: [
    { id: "materials-1", page: "materials", target: "#material-cards", title: "Pick a material", body: "A material card fills in power, speed, and passes for this 2.5 W laser." },
    { id: "materials-2", page: "materials", target: "#power", title: "Check power and speed", body: "Power is a percent. Speed is the feed rate. Change them after the card if the test burn needs it." },
  ],
  live: [
    { id: "live-1", page: "live", target: "#live-start", title: "Start the HUENIT camera", body: "Plug the K210 into the phone. Live view does not use the phone camera." },
    { id: "live-2", page: "live", target: "#live-canvas", title: "Place on the picture", body: "Drag the design. The gold corner scales it and the gold dot rotates it." },
    { id: "live-3", page: "live", target: "#live-move", title: "Move to the camera view", body: "Move arm to camera view uses the saved capture pose. Freeze holds the last frame." },
  ],
  coin: [
    { id: "coin-1", page: "coin", target: "#coin-kind", title: "Pick the coin", body: "Place a known coin near the workpiece. A quarter is 24.26 mm. This uses the HUENIT camera, not the phone camera." },
    { id: "coin-2", page: "coin", target: "#coin-detect", title: "Detect the coin", body: "One coin plus the arm pose gives scale. Two coins at a known spacing give position and rotation." },
    { id: "coin-3", page: "coin", target: "#coin-fallback", title: "No camera", body: "If the camera is unplugged, Quick re-locate jogs the pointer to two touch points." },
  ],
  teach: [
    { id: "teach-1", page: "teach", target: "#teach-live", title: "Use the HUENIT camera", body: "Plug the K210 camera into the phone. Teach does not use the phone camera." },
    { id: "teach-2", page: "teach", target: "#teach-canvas", title: "Label a frame", body: "Capture a frame, choose a class, and drag a box." },
    { id: "teach-3", page: "teach", target: "#teach-train", title: "Train on the phone", body: "Train after a few labeled frames. Teach never writes to the camera." },
  ],
  camera: [
    { id: "camera-1", page: "camera", target: "#camera-connect", title: "Connect the camera", body: "Pick the camera port, often named HUECAM. Do not pick the arm." },
    { id: "camera-2", page: "camera", target: "#camera-backup", title: "Save a backup first", body: "Save backup copies the current camera software. Install stops if that backup fails." },
  ],
  report: [
    { id: "report-1", page: "report", target: "#usb-info-refresh", title: "Read the camera USB details", body: "Refresh lists the HUENIT camera chip, serial, and whether live view is available." },
    { id: "report-2", page: "report", target: "#cam-report-share", title: "Share a read-only report", body: "The report can include boot text, a MicroPython probe, and test frames. It does not write camera files." },
  ],
  diagnostics: [
    { id: "diagnostics-1", page: "diagnostics", target: "#test-connection-diag", title: "Test the link", body: "Test connection checks the arm link. It does not start a burn." },
    { id: "diagnostics-2", page: "diagnostics", target: "#run-checks", title: "Run hardware checks", body: "Run checks reads the drivers. These checks do not home the arm." },
  ],
  setup: [
    { id: "setup-1", page: "setup", target: "#setup-open-tools", title: "Move this setup", body: "Move setup to another device opens a QR code or a file. Nothing is uploaded." },
    { id: "setup-2", page: "setup", target: "#setup-card", title: "Calibration stays here", body: "The other phone imports that code or file. Mock setup stays separate from the real arm." },
  ],
  mat: [
    { id: "mat-1", page: "mat", target: "#reg-start", title: "Teach the ruler corners", body: "Start corner registration, then jog the pointer to each outer ruler corner and save it." },
    { id: "mat-2", page: "mat", target: "#mat-unmoved", title: "Re-locate the mat", body: "Re-locate mat runs again if the arm or the mat moved. Mount both on one baseboard." },
  ],
  lineup: [
    { id: "lineup-1", page: "lineup", target: "#snap-arm", title: "Take a picture", body: "Snap camera uses the HUENIT camera at the capture pose. This is not the phone camera." },
    { id: "lineup-2", page: "lineup", target: "#lineup", title: "Line up the workpiece", body: "Line up workpiece finds the piece and fits the design. Accept lineup when the outline looks right." },
  ],
  placement: [
    { id: "placement-1", page: "placement", target: "#frame", title: "Frame the job", body: "Frame job traces the outline with the pointer. Watch that path before the burn." },
    { id: "placement-2", page: "burn", target: "#run", title: "Burn", body: "Burn traces the outline, then engraves. Stop stays on screen while the arm is moving." },
  ],
  grid: [
    { id: "grid-1", page: "grid", target: "#grid-p0", title: "Set the power range", body: "Power from and Power to set the lightest and darkest columns of the test grid." },
    { id: "grid-2", page: "grid", target: "#grid-generate", title: "Generate the grid", body: "Generate test grid builds the cells. Stay with the arm while it burns." },
  ],
  jobs: [
    { id: "jobs-1", page: "jobs", target: "#save-job", title: "Save this job", body: "Save current job keeps the prepared job on this device." },
    { id: "jobs-2", page: "jobs", target: "#jobs-card", title: "Open a saved job", body: "The list opens a saved job so you can frame it again." },
  ],
  path: [
    { id: "path-1", page: "path", target: "#sim", title: "Watch the arm path", body: "The 3D view shows the planned path. The orange ring is reachable at the current Z." },
    { id: "path-2", page: "path", target: "#play", title: "Play the path", body: "Play runs the simulation. Pause stops it. This does not move the real arm." },
  ],
  commands: [
    { id: "commands-1", page: "commands", target: "#gcode-file", title: "Open a command file", body: "Choose a G-code file to preview the lines before anything is sent." },
    { id: "commands-2", page: "commands", target: "#save-reference", title: "Save a reference pose", body: "Jog to a marked point, then save the current pose as the reference." },
  ],
  assistant: [
    { id: "assistant-1", page: "assistant", target: "#plug-title", title: "Setup starts when you plug in", body: "The assistant opens for the camera or the arm. It reads the USB product name and shows each step." },
    { id: "assistant-2", page: "assistant", target: "#plug-steps", title: "Watch the checks", body: "A checkmark means that step finished. Camera writing waits for Install update. The arm moves only after Confirm Z self-test." },
  ],
  stop: [
    { id: "stop-1", page: "stop", target: "#corner-stop-svg", title: "Download the corner stop", body: "Download SVG or STL. Print the L at 100% scale, or cut the SVG." },
    { id: "stop-2", page: "stop", target: "#stop-card", title: "Set it on the grid", body: "The inner corner sits on the grid point you choose. The default is (1, 1)." },
  ],
};

export function toolTourDefs(id: string): ToolTourDef[] {
  return TOOL_TOURS[id] ?? [];
}

export function guidedTourDefs(toolIds: readonly string[]): ToolTourDef[] {
  return toolIds.flatMap((id) => toolTourDefs(id));
}
