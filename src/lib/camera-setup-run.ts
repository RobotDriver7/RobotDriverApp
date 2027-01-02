import { CAMERA_BRIDGE_VERSION, emptyAssembly, finishCameraImage, ingestCameraLine } from "./camera-bridge";
import {
  backupCameraMain,
  connectCameraInstallOnPort,
  disconnectCameraInstall,
  useCameraInstallPort,
  healCameraBootLauncher,
  installCameraBridge,
  inspectInstalledCamera,
  confirmCameraFilesPersisted,
  startCameraSoftware,
  relaunchCameraScript,
} from "./camera-install";
import { cameraNeedsUpdate } from "./setup-assistant";
import { planCameraConnect } from "./camera-connect";
import { classifyCameraState, nextCameraSetupMove, type CameraSeenState } from "./camera-setup-machine";
import { CameraSerialSim } from "./camera-serial-sim";
import { cameraScriptHeard } from "./camera-wait";
import { sleep } from "./camera-repl";

export interface CameraSetupRunResult {
  state: CameraSeenState;
  move: string;
  pictureBytes: number;
  installedVersion: number | null;
  reinstalled: boolean;
  bootHealed: boolean;
  armWrites: number;
  log: string[];
}

async function readFor(sim: CameraSerialSim, ms: number): Promise<string> {
  let text = "";
  await sim.start((chunk) => {
    text += new TextDecoder().decode(chunk);
  });
  await sleep(ms);
  return text;
}

async function snapScript(sim: CameraSerialSim): Promise<number> {
  const lines: string[] = [];
  let pending = "";
  await sim.start((chunk) => {
    pending += new TextDecoder().decode(chunk);
    const parts = pending.split(/\r?\n/);
    pending = parts.pop() ?? "";
    for (const line of parts) if (line.trim()) lines.push(line.trim());
  });
  await sim.write(new TextEncoder().encode("CAMPING 1\n"));
  await sleep(20);
  await sim.write(new TextEncoder().encode("CAMSNAP 35 half\n"));
  const state = emptyAssembly();
  const started = Date.now();
  while (Date.now() - started < 1000) {
    for (const line of lines) ingestCameraLine(state, line);
    if (state.done) return finishCameraImage(state).length;
    await sleep(10);
  }
  throw new Error("The simulator picture did not finish.");
}

/** Run camera setup against one simulated owner log, through the test picture when the camera is on the phone. */
export async function runSimulatedCameraSetup(
  sim: CameraSerialSim,
  launch: "auto" | "manual" = "auto",
): Promise<CameraSetupRunResult> {
  const log: string[] = [];
  const note = (line: string) => {
    log.push(line);
  };
  if (sim.mode === "camera-on-arm" || sim.mode === "no-camera") {
    const state = classifyCameraState({
      text: "",
      cameraOnArm: sim.mode === "camera-on-arm",
      cameraOnPhone: false,
    });
    return {
      state,
      move: nextCameraSetupMove(state),
      pictureBytes: 0,
      installedVersion: null,
      reinstalled: false,
      bootHealed: false,
      armWrites: sim.armWrites.length,
      log,
    };
  }

  let text = await readFor(sim, 15);
  note(text.replace(/\s+/g, " ").trim() || "no bytes");
  let state = classifyCameraState({ text, cameraOnPhone: true });
  if (state === "loading") {
    sim.finishLoadingToHome();
    text += OWNER_CAMERA_BYTES_HOME();
    state = classifyCameraState({ text: OWNER_CAMERA_BYTES_HOME(), cameraOnPhone: true });
  }
  if (launch === "manual" && (state === "stock-home" || state === "loading")) {
    sim.holdButton();
    state = "button-mid";
  }
  let move = nextCameraSetupMove(state);
  note(`state ${state} -> ${move}`);

  if (move === "picture" && (state === "script-current" || state === "button-mid" || state === "script-error")) {
    const pictureBytes = await snapScript(sim);
    return { state, move, pictureBytes, installedVersion: sim.scriptVersion, reinstalled: false, bootHealed: false, armWrites: sim.armWrites.length, log };
  }

  if (move === "picture" || move === "update" || move === "enter-repl" || state === "script-outdated") {
    if (state === "script-outdated" || state === "script-error") {
      await sim.write(new TextEncoder().encode("CAMREPL\n"));
      await sleep(10);
    }
    useCameraInstallPort(sim, { label: "Simulator HUECAM", mock: true });
    let ready = false;
    for (let attempt = 1; attempt <= 3 && !ready; attempt++) {
      try {
        await connectCameraInstallOnPort(sim, { label: "Simulator HUECAM", mock: true }, note);
        ready = true;
      } catch (error) {
        note(`repl attempt ${attempt}: ${error instanceof Error ? error.message : "failed"}`);
      }
    }
    if (!ready) throw new Error("The simulated camera did not enter the REPL.");
    await healCameraBootLauncher(note);
    const inspected = await inspectInstalledCamera(note, true);
    const fileVersion = inspected.version;
    const plan = planCameraConnect({
      pingVersion: state === "script-outdated" ? sim.scriptVersion : null,
      fileVersion,
      filesCurrent: inspected.filesCurrent,
    });
    let reinstalled = false;
    if (plan === "install" || cameraNeedsUpdate(fileVersion || 0) || !inspected.filesCurrent) {
      await backupCameraMain(note, true);
      await installCameraBridge(note, true);
      await confirmCameraFilesPersisted(note, true);
      reinstalled = true;
    }
    await connectCameraInstallOnPort(sim, { label: "Simulator HUECAM", mock: true }, note);
    await startCameraSoftware(note, true);
    let heard = cameraScriptHeard(await readFor(sim, 15));
    if (!heard) {
      note("script was not up after the USB start");
      await connectCameraInstallOnPort(sim, { label: "Simulator HUECAM", mock: true }, note);
      await relaunchCameraScript(note, true);
      heard = cameraScriptHeard(await readFor(sim, 15));
    }
    if (!heard) throw new Error("The simulated script did not start.");
    const pictureBytes = await snapScript(sim);
    const boot = sim.files.get("/flash/boot.py") || "";
    return {
      state,
      move,
      pictureBytes,
      installedVersion: CAMERA_BRIDGE_VERSION,
      reinstalled,
      bootHealed: boot.includes("RobotDriver camera boot") && boot.includes("main.py") && !sim.files.has("/flash/_boot_huenitOS.py") && !sim.files.has("/flash/rd_auto_pending"),
      armWrites: sim.armWrites.length,
      log,
    };
  }

  return {
    state,
    move,
    pictureBytes: 0,
    installedVersion: null,
    reinstalled: false,
    bootHealed: false,
    armWrites: sim.armWrites.length,
    log,
  };
}

function OWNER_CAMERA_BYTES_HOME(): string {
  return "init i2c:2 freq:100000 [CANMV]: find ov2640 viewPage - switch_view 2\n";
}

export async function closeSimulatedSetup(): Promise<void> {
  await disconnectCameraInstall();
  useCameraInstallPort(null);
}
