import {
  BLUETOOTH_DISCONNECTED_HINT,
  BluetoothSerialPort,
  NO_REPLY_HINT,
  bleDiagnosticLog,
  logBle,
  bluetoothPermissionReport,
  bluetoothSupported,
  classifyArmFailure,
  explainBleError,
  onBleDiagnostics,
  rememberedBleDevice,
  rememberBleDevice,
  findGrantedHuenitDevice,
  clearBleDiagnostics,
  listenCommandAllowed,
  scanBluetoothDevice,
  formatBleScan,
  bleScanStatusText,
} from "./lib/bluetooth";
import { applyHomography, composeHomography, fitHomography, invertHomography, mapPolygon, type CalibrationPair, type Homography } from "./lib/calibration";
import { clipLaserGcode } from "./lib/clip";
import { judgeM122, judgeM914, stallIndicated } from "./lib/drivers";
import { detectMat, detectWorkpieceOnMat, type MatDetection, type WorkpieceOnMat } from "./lib/mat";
import {
  blankMatMap,
  downscaleImage,
  drawMatMap,
  mapSize,
  matMmToMap,
  mapToMatMm,
  outlineCenter,
  outlineReadout,
  rectifyMat,
  scaleHomographyToFull,
} from "./lib/mat-map";
import {
  clampStop,
  convertDisplayedSize,
  loadManualPiece,
  manualLabel,
  manualOutline,
  needsHeight,
  orientManualShape,
  parseManualDraft,
  saveManualPiece,
  shapeFromManual,
  isManualKind,
  unitOf,
  type ManualDraft,
  type ManualPiece,
  type ManualUnit,
} from "./lib/manual-place";
import {
  defaultSampleMatPose,
  fitMatPose,
  armToMatMm,
  matMmToArm,
  matReachWarning,
  predictPose,
  RULER_CORNERS,
  type MatFit,
  type MatPose,
  type MatTeachPoint,
} from "./lib/mat-pose";
import {
  burnRegistrationAllowed,
  cameraModelFromCorners,
  captureZUsable,
  fitTwoCornerPose,
  jobRegistrationCurrent,
  matMoved,
  normalizeCameraModel,
  parseWristDeg,
  poseChange,
  relocateFromCorners,
  thirdCornerResidual,
  type CameraModel,
  type CapturePose,
} from "./lib/mat-locate";
import { MAT_HEIGHT_MM, MAT_INCH_MM, MAT_WIDTH_MM, renderPhotoMat, type RgbaImage } from "./lib/mat-synth";
import { STOCK_CAMERA_UNAVAILABLE, chooseCameraPath } from "./lib/stock-camera";
import { CAMERA_RESET_STANDBY, CAMERA_START_SCRIPT } from "./lib/camera-buttons";
import { chooseCameraSource, mockCameraAllowed } from "./lib/camera-source";
import { captureCameraBootOutput, pingCameraUsbScript, readCameraCrashLog, snapCameraUsbScript } from "./lib/camera-usb-script";
import { ARM_CAMERA_INSTALL_BLOCKED, cameraFileMatches, cameraRelaySupportsFiles, installCameraFilesThroughArm, queryCameraFileThroughArm } from "./lib/camera-arm-file";
import { bluetoothPreviewAllowed, receiveArmCameraImage } from "./lib/camera-ble-snap";
import { startCameraPhoneHeartbeat, stopCameraPhoneHeartbeat } from "./lib/camera-phone-link";
import { runCameraFirstStep } from "./lib/camera-first-step";
import { cameraReplEcho, exitRunningCameraScript, nextCameraSetupAction, probeRunningCameraScript, runningCameraStatus, stockHomeHeard } from "./lib/camera-wait";
import { CAMERA_MANUAL_PROMPT, waitForManualCameraLaunch } from "./lib/camera-manual-launch";
import { openCameraDiagPort } from "./lib/camera-report";
import { cameraTraceLastHeard, formatCameraTrace, noteCameraTrace, resetCameraTrace, withCameraTimeout } from "./lib/camera-trace";
import { cameraConnectFailure, planCameraConnect } from "./lib/camera-connect";
import { CAMERA_BRIDGE_VERSION } from "./lib/camera-bridge";
import { armStatusLabel, cameraStatusLabel } from "./lib/link-status";
import { retryCameraInstall } from "./lib/camera-retry";
import { calibrationFromPicks, pointerBlockReason, pointerCommand, POINTER_LEVELS } from "./lib/pointer";
import { fitMatPlane, heightToMm, planeZ, surfaceNote, workZFromSurface, type MatPlane } from "./lib/surface";
import { detectFace, trackColor } from "./lib/builtin-vision";
import { TEACH_PROJECTS, teachProject, type TeachProject } from "./lib/teach-projects";
import { chooseTeachCamera } from "./lib/teach-camera";
import { DEFAULT_TOUCH_LIMITS, judgeTouchSample, paperStepZ } from "./lib/touchoff";
import { detectLaserDot, workpieceHeightFromDot, type HeightCalibration } from "./lib/triangulate";
import {
  CAMERA_HEARTBEAT_STALE_MS,
  CAMERA_PING_COMMAND,
  CAMERA_START_COMMAND,
  CAMERA_SNAP_COMMAND,
  classifyCameraPing,
  emptyAssembly,
  finishCameraImage,
  ingestCameraLine,
  isCameraHeartbeat,
} from "./lib/camera-bridge";
import { envelopeMessage, firstUnreachable, poseReachable, reachPenalty, reachable } from "./lib/envelope";
import {
  cameraJobStopLines,
  cameraJobUploadLines,
  cameraRegLine,
} from "./lib/camera-job";
import {
  backupCameraMain,
  cameraBackupCount,
  cameraOriginalBackupSkipped,
  cameraBackupListing,
  cameraBackupReady,
  captureCameraTestPicture,
  disconnectCameraInstall,
  startCameraSoftware,
  relaunchCameraScript,
  writeCameraModelFile,
  checkCameraBridgeVersion,
  connectCameraInstall,
  downloadBridgeZip,
  installCameraBridge,
  cameraArmInstallPayload,
  healCameraBootLauncher,
  restoreCameraBridge,
  cameraBootStillStarts,
  cameraInstallWroteFiles,
  cameraInstallSupported,
  cameraInstallConnected,
  cameraInstallReplReady,
  cameraInstallStatusText,
  inspectInstalledCamera,
  confirmCameraFilesPersisted,
} from "./lib/camera-install";
import { downloadText, rememberedCameraBackup } from "./lib/camera-repl";
import {
  RECOMMENDED_ACCEL,
  RECOMMENDED_SPEED_MULTIPLIER,
  armSelfTestCommands,
  armSetupSteps,
  cameraNeedsUpdate,
  cameraSetupSteps,
  markStep,
  reachCheckSummary,
  renderSetupSteps,
  selfTestStayedOnZ,
  type SetupStep,
} from "./lib/setup-assistant";
import { formatSetupProgress, holdSetupProgress, parsePartProgress, setupProgress, shortSetupLine } from "./lib/setup-progress";
import { advancedIsOn, applyAdvanced, friendlyDiagLine, friendlyUserStatus, fullTechnicalReport, readAdvanced, writeAdvanced } from "./lib/advanced";
import { wirePress } from "./lib/press";
import { markScreenEnter, paintThenLoad } from "./lib/nav-motion";
import { usbRole, usbRoleLabel, type UsbIdentity } from "./lib/usb-role";
import { applyI18n, currentLang, loadLang, setLang, t, type Lang } from "./lib/i18n";
import { sceneQuality } from "./lib/scene-quality";
import { styleName } from "./lib/style-cards";
import { markTipSeen, resetTutorialState, tourSeen, Tutorial } from "./lib/tutorial";
import { CameraSerialLink } from "./lib/camera-port";
import { detectWorkpieceBorder, type Point2 } from "./lib/contour";
import { fitDesignToCorners } from "./lib/corners";
import { circleOutline, qrRaster, rectangleBorder, textDesign, triangleOutline } from "./lib/designs";
import { dxfToPolylines } from "./lib/dxf";
import { arcPolylines, arcTextPolylines, arrayPolylines, loadProject, offsetClosedPolylines, saveProject } from "./lib/design-tools";
import { CanvasHistory, canvasBounds, cloneDoc, emptyCanvas, flattenCanvas, makeObject, objectBounds, type CanvasDoc, type LayerMode } from "./lib/canvas-doc";
import { canvasToGcode } from "./lib/canvas-job";
import { alignCanvas, bindCanvasPanel, distributeCanvas } from "./lib/canvas-panel";
import { duplicateLibraryProject, listProjects, loadLibraryProject, parseProjectFile, projectFile, saveLibraryProject } from "./lib/project-library";
import { tonePhotoPixels } from "./lib/image-gcode";
import {
  EMPTY_QR_PROMPT,
  EMPTY_TEXT_PROMPT,
  IMAGE_OPEN_ERROR,
  NO_DESIGN_PROMPT,
  convertPhotoPreview,
  designTextReady,
  estimatePolylineSeconds,
  gcodeBurnPaths,
  readyStatus,
  readyStatusWithLines,
  type PhotoStyle,
} from "./lib/design-preview";
import { estimateJobSeconds, formatDuration } from "./lib/estimate";
import { ensureFilledFonts, renderFilledText, type FilledFontId } from "./lib/filled-font";
import { focusForThickness } from "./lib/focus";
import { fileContainsG28, parseGcode, type GcodeCommand } from "./lib/gcode";
import { deleteCustomPreset, deleteJob, listCustomPresets, listJobs, newJobId, saveCustomPreset, saveJob, type JobRecord } from "./lib/history";
import { frameGcode, polylinesToGcode, rasterToGcode, svgToPolylines, type Polyline } from "./lib/image-gcode";
import {
  defaultLetterSheet,
  fillSheet,
  makeSnowflake,
  paperTestSquare,
  snowflakeCountLabel,
  snowflakeLines,
  PAPER_LASER_MOVE_MM,
  SHEET_MARGIN_MM,
  SNOWFLAKE_DEFAULT_MM,
} from "./lib/snowflake";
import {
  focusSquareGcode,
  focusStripGcode,
  focusStripLines,
  planFocusStrip,
  type FocusStripPlan,
  type FocusVariable,
} from "./lib/focus-strip";
import {
  POWER_LADDER_SPEED_MM_MIN,
  powerLadderGcode,
  powerLadderLegend,
  powerLadderPreviewLines,
  powerLadderSize,
} from "./lib/power-ladder";
import {
  applyLaserCommand,
  emptyLaser,
  fileUsesLaser,
  laserOffCommands,
  laserOnCommand,
  LASER_ARM_COMMAND,
  LASER_GUIDE_COMMAND,
  rewriteLaserGcode,
  setLaserDialect,
  type LaserDialect,
  type PowerScale,
} from "./lib/laser";
import { fitDesignToShape } from "./lib/lineup";
import { BUILTIN_PRESETS, CLEAR_ACRYLIC_NOTE, clampPreset, findPreset, newPresetId, type MaterialPreset } from "./lib/materials";
import { MockArmPort, mockCamShapeResult } from "./lib/mock-arm";
import { designShapeTemplate, templateCommandLines } from "./lib/shape-template";
import {
  CAMERA_SHAPE_COMMAND,
  liveViewGateMessage,
  liveViewSupported,
  parseCamShape,
  type CamShapeResult,
  type LinkSample,
} from "./lib/shape-link";
import { noteBusy, noteWaitingUpdate, shouldActivateUpdate, type UpdateGate } from "./lib/app-update";
import {
  clearInterrupt,
  interruptSummary,
  loadInterrupt,
  loadInterruptCommands,
  safeResumePlan,
  saveInterrupt,
  saveInterruptCommands,
  ScreenWakeLock,
  splitLongLaserMoves,
  type InterruptKind,
  type InterruptReason,
  type InterruptRecord,
} from "./lib/job-guard";
import { calibrationKey, type CalibrationField, type SetupScope } from "./lib/setup-store";
import {
  applySetupPayload,
  buildSetupPayload,
  calibrationSummary,
  decodeSetupWire,
  encodeSetupWire,
  SETUP_FILE_NAME,
  setupShareCodes,
  SetupChunkBag,
  wireFromScan,
  type SetupPayload,
} from "./lib/setup-transfer";
import { decodeQrImage, drawSetupQr } from "./lib/setup-qr";
import { countPasses } from "./lib/multipass";
import { anchorCoords, designPointToArm, fitPlacementInside, placeFromAnchor, placementCorners, resetPlacement, snapCenter, snapRotation, type JobPlacement, type PlaceAnchor } from "./lib/placement";
import { fillRichText } from "./lib/rich-text";
import {
  CMD_ENABLE_BLUETOOTH,
  CMD_HALT,
  CMD_MOTORS_OFF,
  CMD_MOTORS_ON,
  CMD_QUERY_MODULE,
  CMD_QUERY_JOINTS,
  CMD_QUERY_POSE,
  CMD_QUERY_POSE_ALT,
  CMD_QUICKSTOP,
  applyMotionPose,
  formatPose,
  homeCommands,
  parsePose,
  HUENIT_BAUD_CHOICES,
  HUENIT_BAUD_DEFAULT,
  timeoutForCommand,
  type Pose,
} from "./lib/protocol";
import { rememberUsb, rememberedUsb } from "./lib/reconnect";
import { applySkew, rewriteMotionWithSkew, type ReferenceMark, type SkewCalibration } from "./lib/reference";
import { CommandError, GcodeSession } from "./lib/session";
import { detectWorkpieceShape, mapShape, type CenterMode, type ShapeDetection } from "./lib/shape";
import { GcodeStreamer } from "./lib/streamer";
import { testGridGcode, testGridSizeMm } from "./lib/test-grid";
import { pointAlong, simulatePath, type SimulatedPath } from "./lib/toolpath";
import { traceOutline, traceSketch } from "./lib/trace";
import {
  FULL_CROP,
  canvasToNorm,
  clampCrop,
  cropHandleHit,
  drawPhotoCrop,
  photoAspect,
  preparePhoto,
  rotateRgba,
  sizeFromHeight,
  sizeFromWidth,
  suggestPhotoStyle,
  type PhotoCrop,
  type RgbaBuffer,
} from "./lib/photo-prep";
import { bindSelectChoices, bindSelectSheet } from "./lib/pickers";
import { LaserWatchdog } from "./lib/watchdog";
import {
  BURN_MOTION_COMMANDS,
  JOG_HOLD_MS,
  combineJogSpecs,
  commandedFeed,
  jogHoldSegmentMm,
  jogHoldSpeedMmS,
  jogHoldStartCommands,
  jogMotionCommands,
  jogMoveCommand,
  POSE_UNCERTAIN_MESSAGE,
  jogReleaseCommands,
  jogSegmentMs,
  jogSpeedMmS,
  jogRefuseReason,
  jogTapCommands,
  jogTargetReachable,
  jogVectorLength,
  lookaheadDepth,
  nextJogPose,
  type JogFeel,
} from "./lib/jog";
import { MotionDiscarded, MotionQueue, assertAbsoluteMotionLine, isMotionLine } from "./lib/motion-queue";
import { drawReachMap } from "./lib/reach-map";
import { previouslyGrantedPorts, requestArmPort, serialSupported, WebSerialPort } from "./lib/web-serial";
import { FtdiPort, previouslyGrantedArmUsb, requestArmUsbDevice, webUsbSupported } from "./lib/ftdi";
import { CameraUsbLink, requestCameraUsbDevice } from "./lib/camera-usb";
import { setTaughtBands } from "./lib/envelope";
import { loadTaughtLimits, saveTaughtLimits, upsertTaughtBand } from "./lib/teach-limits";
import { HOME_SAFE_POSE } from "./lib/protocol";
import { ArmScene, type SceneView } from "./sim/scene";
import { deletePublicDiagReport, installNativeLink, listNativeUsb, listPublicDiagReports, markNativeUiReady, nativeLinkActive, permitNativeUsb, readPublicDiagReport, requestNativeUsbAccess, savePublicDiagReport, setNativeAllowLandscape, setNativeKeepScreenOn } from "./lib/native-link";
import { APK_RELEASE_TAG } from "./lib/apk-download";
import { compactDiagSummary, diagReportFileName, formatDiagReport, loadDiagReports, rotateDiagReports, saveDiagReports, type DiagReport } from "./lib/diag-reports";
import {
  isLandscapeViewport,
  landscapeDataset,
  phoneLikeViewport,
  readLandscapeAllowed,
  shouldHoldPortrait,
  writeLandscapeAllowed,
} from "./lib/orientation";
import { describeUsbDevice, formatUsbInfo, type UsbInfoRow } from "./lib/camera-usb-info";
import { USB_ALLOW, USB_NONE, usbAccessMessage, usbFailureMessage } from "./lib/usb-guard";
import { drawLiveOverlay, liveHandleHit } from "./lib/live-overlay";
import { liveCameraPaused } from "./lib/live-view";
import { cameraPixelToArm } from "./lib/mat-locate";
import {
  CameraConsole,
  cameraReportZip,
  captureCameraFrames,
  formatCameraReport,
  probeCameraRepl,
  type CameraReportData,
} from "./lib/camera-report";
import { durationChip, durationLabel, renderAiHome, renderLearnHome, renderToolsHome, toolIcon } from "./lib/tools-ui";
import { mountSimTools, openSimBurn, prefillSimBurn, syncSimTools } from "./lib/sim-tools-ui";
import { aiProject, laserProject, type AiProject, type LaserProject } from "./lib/learn-projects";
import { CAMERA_FIND_COMMAND, matFromCamFind, parseCamFound } from "./lib/camfind";
import {
  cameraCoinCommand,
  cameraCoinTeachCommand,
  coinPointMoves,
  coinTallyText,
  coinsForCurrency,
  currencyForLanguage,
  drawCoinMap,
  parseCamCoinHeader,
  parseCamCoins,
  sortCoins,
  type CoinTally,
} from "./lib/coin-sort";
import {
  CAMERA_CLASS_CLEAR,
  CAMERA_CLASS_RUN,
  CAMERA_FACE_COMMAND,
  cameraClassAddCommand,
  cameraColorCommand,
  friendlyAiResult,
  parseCameraAiLine,
} from "./lib/camera-ai";
import {
  GUIDED_PROJECTS,
  markToolTourSeen,
  rememberTool,
  toolTourSeen,
} from "./lib/tools-catalog";
import { guidedTourDefs, toolTourDefs, type ToolTourDef } from "./lib/tool-tours";
import {
  deleteTeachModel,
  deleteTeachSample,
  labelTeachSamples,
  listTeachModels,
  listTeachSamples,
  loadTeachModelById,
  loadTeachModelRecord,
  renameTeachModel,
  sampleLabel,
  saveTeachModelRecord,
  saveTeachSample,
  teachExportZip,
  teachImportZip,
  type TeachBox,
  type TeachSample,
} from "./lib/teach-dataset";
import { shareCanceled, shareOrSaveFile } from "./lib/file-share";
import {
  focusResultsFile,
  parseFocusResultsFile,
  parsePresetsFile,
  parseTeachModelFile,
  presetsFile,
  projectBlob,
  projectDownloadName,
  readFocusResults,
  replaceFocusResults,
  saveFocusResult,
  savedWorkKind,
  teachModelFile,
} from "./lib/saved-work";
import { teachSweepPoses } from "./lib/teach-sweep";
import { encodeJpeg } from "./lib/jpeg-encode";
import {
  coinDiameterMm,
  coinPixelToArm,
  ellipseOutline,
  measureWithCoins,
  renderCoinScene,
  type CoinMeasurement,
} from "./lib/coin-size";

installNativeLink();

const $ = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
};

const baudSelect = $<HTMLSelectElement>("baud");
for (const baud of HUENIT_BAUD_CHOICES) {
  const option = document.createElement("option");
  option.value = String(baud);
  option.textContent = String(baud);
  if (baud === HUENIT_BAUD_DEFAULT) option.selected = true;
  baudSelect.append(option);
}

if (!serialSupported() && !bluetoothSupported() && !webUsbSupported()) $("unsupported").classList.remove("hidden");
if (!serialSupported()) $("connect").classList.add("hidden");
if (!webUsbSupported()) $("connect-usb-phone").classList.add("hidden");
if (!webUsbSupported() && !nativeLinkActive()) $("connect-camera-usb").classList.add("hidden");

const WATCHDOG_MS = 8000;
function activeScope(): SetupScope {
  return session.isOpen && lastLink === "mock" ? "mock" : "real";
}

function calKey(field: CalibrationField): string {
  return calibrationKey(activeScope(), field);
}

const session = new GcodeSession({
  onLog: (entry) => {
    const line = `${entry.kind === "tx" ? ">" : entry.kind === "rx" ? "<" : "!"} ${entry.text}`;
    logLine(line);
    logBle(line);
  },
  onPose: (pose) => {
    currentPose = pose;
    session.notePose(pose);
    lastConfirmedPose = { ...pose };
    poseEstimated = false;
    poseUncertain = false;
    renderPose();
    scene?.setPose(pose, laser.on, laser.power);
    refreshBurnMonitor();
    updatePill();
  },
  onClosed: (reason) => {
    haltMotion("link closed");
    if (lastLink === "ble" || /bluetooth|gatt/i.test(reason ?? "")) noteBluetoothDrop();
    reloadCalibration();
    watchdog.stop();
    laser = emptyLaser();
    const bleDrop = lastLink === "ble" || /bluetooth|gatt/i.test(reason ?? "");
    setLaserState(bleDrop ? "Laser unknown" : "Laser off");
    $("disconnect").setAttribute("disabled", "true");
    $("disconnect").classList.add("hidden");
    lastHeartbeat = 0;
    linkPhase = "disconnected";
    paintCameraBridgeStatus("Camera ready. No update needed.");
    if (bleDrop) {
      setLink(BLUETOOTH_DISCONNECTED_HINT);
      showBusyBanner("Bluetooth disconnected.", BLUETOOTH_DISCONNECTED_HINT);
    } else {
      setLink(reason ? `Disconnected: ${reason}. Laser should be off; reconnecting if this was a dropout.` : "Disconnected");
    }
    updateStopButton();
    if (!intentionalClose) void autoReconnect(reason);
  },
});

let jobSeconds = 0;
let jobStartedAt = 0;

let streamAbsolute = true;

const streamer = new GcodeStreamer({
  command: (line, timeoutMs) => sendStreamLine(line, timeoutMs),
  get repliesExpected() {
    return session.repliesExpected;
  },
}, (progress) => {
  const pct = progress.total ? Math.round((progress.sent / progress.total) * 100) : 0;
  $("bar").style.width = `${pct}%`;
  streamSent = progress.sent;
  streamTotal = progress.total;
  updateBurnRing(progress.total ? progress.sent / progress.total : 0);
  if (progress.status === "done" || progress.message === "Finished") {
    celebrateBurn();
  }
  const interrupted = loadInterrupt(sessionStorage);
  if (interrupted && (progress.status === "stopped" || progress.status === "stopping" || progress.status === "error")) {
    $("progress-text").textContent = interrupted.laserOffSent
      ? "Job interrupted. Laser commanded off."
      : "Job interrupted. Check that the laser is off.";
  } else {
    $("progress-text").textContent = `${progress.message} · ${progress.sent}/${progress.total}`;
  }
  if (progress.current) {
    laser = applyLaserCommand(laser, progress.current.command, currentScale());
    setLaserState(laser.on ? `Laser on · ${Math.round(laser.power * 100)}%` : "Laser off");
    refreshBurnMonitor();
    watchdog.setLaser(laser.on);
    watchdog.kick();
  }
  updateStopButton();
  if (jobSeconds > 0 && progress.total > 0) {
    const left = jobSeconds * (1 - progress.sent / progress.total);
    $("time-left").textContent = progress.status === "running" || progress.status === "paused"
      ? `About ${formatDuration(left)} remaining`
      : "";
  }
});

const watchdog = new LaserWatchdog(WATCHDOG_MS, () => {
  logLine("! Laser watchdog: no acknowledged motion, turning the laser off");
  void emergencyStop();
});

let commands: GcodeCommand[] = [];
let gcodeText = "";
let sourceName = "untitled";
let sourceKind: JobRecord["sourceKind"] = "gcode";
let sourceText = "";
let currentPose: Pose = { x: 0, y: 180, z: 0 };
let lastConfirmedPose: Pose | null = { x: 0, y: 180, z: 0 };
let poseEstimated = false;
let poseUncertain = true;
let navRoot: "laser" | "jog" | "ai" | "tools" | "learn" | "diagnostics" | "help" = "laser";
let homeStep = "design";
let activeAiProject: AiProject | null = null;
let aiTeachCounts = new Map<string, number>();
let aiTeachLabel = 0;
let toolsPage = "";
let laser = emptyLaser();
let scene: ArmScene | null = null;
let burnScene: ArmScene | null = null;
let previewSceneLive = false;
let burnSceneLive = false;
let burnRenderTimer = 0;
let path: SimulatedPath | null = null;
let previewT = 0;
let previewPlaying = false;
let customPresets: MaterialPreset[] = [];
let selectedPresetId = "softwood";
let designImage: ImageData | { data: Uint8ClampedArray; width: number; height: number } | null = null;
let photoSource: RgbaBuffer | null = null;
let photoRotation = 0;
let photoCrop: PhotoCrop = { ...FULL_CROP };
let photoUnit: "mm" | "in" = "mm";
let previewZoom = 1;
let suggestedPhotoStyle: PhotoStyle | "" = "";
let shapeStyle: "outline" | "filled" = "outline";
let tutorial: Tutorial | null = null;
let photoCropDrag: { mode: "move" | "nw" | "ne" | "sw" | "se"; start: { x: number; y: number }; crop: PhotoCrop } | null = null;
let photoPinch = 0;
let photoCropStart: PhotoCrop | null = null;
let designLines: { lines: Polyline[]; width: number; height: number } | null = null;
let layoutDoc: CanvasDoc = emptyCanvas();
const layoutHistory = new CanvasHistory();
let addingAnother = false;
let syncingLayout = false;
let layoutPanel: { draw: () => void } | null = null;
let designEditor: "none" | "text" | "shape" | "qr" | "snowflake" | "photo" | "art" = "none";
let snowUnit: "mm" | "in" = "mm";
let snowFill = false;
let paperCutJob = false;
let focusVariable: FocusVariable = "z";
let focusPlan: FocusStripPlan | null = null;
let focusStripJob = false;
let powerLadderJob = false;
let focusPauseWait: (() => void) | null = null;
let focusPauseCancelled = false;
let focusHandZ = 0;
const focusBurnedZ = new Map<number, number>();
let textStyle: "outline" | "filled" = "outline";
let gcodePreview: { lines: Polyline[]; width: number; height: number } | null = null;
let designEditTimer = 0;
let viewImage: ImageData | null = null;
let borderPixels: Point2[] = [];
let detectedShape: ShapeDetection | null = null;
let homography: Homography | null = null;
let calibration: CalibrationPair[] = [];
let pendingPixel: Point2 | null = null;
let capturePose: Pose | null = null;
let placement: JobPlacement = { centerX: 0, centerY: 200, widthMm: 40, heightMm: 40, rotationDeg: 0 };
let cameraJobRunning = false;
let cameraLink: { latestFrame(): Uint8Array | null; isOpen(): boolean; close(): Promise<void> } | null = null;
let lastLiveFrameRef: Uint8Array | null = null;
let liveRunning = false;
let liveFrozen = false;
let liveStatusHoldUntil = 0;

function setLiveStatus(text: string, holdMs = 0): void {
  $("live-status").textContent = text;
  if (holdMs) liveStatusHoldUntil = Date.now() + holdMs;
}

function refreshLiveStatus(text: string): void {
  if (Date.now() < liveStatusHoldUntil) return;
  $("live-status").textContent = text;
}
let liveBusy = false;
let liveTimer = 0;
let liveWristDeg = 0;
let liveBitmap: ImageBitmap | null = null;
let coinSceneActive = false;
let coinMeasurement: CoinMeasurement | null = null;
let coinFrameImage: RgbaImage | null = null;
let liveDrag: { mode: "move" | "scale" | "rotate"; startArm: Point2; place: JobPlacement } | null = null;
let usbInfoText = "USB info has not been read yet.";
let teachClass = "workpiece";
let teachBoxes: TeachBox[] = [];
let teachDraft: { x: number; y: number } | null = null;
let teachJpeg: Uint8Array | null = null;
let teachSize = { width: 320, height: 240 };
let teachLiveTest = false;
const cameraConsole = new CameraConsole();
let cameraConsoleTimer = 0;
let cameraBootText = "";
let cameraReplText = "";
let cameraReportFiles: Array<{ name: string; text: string }> = [];
let cameraReportFrames: CameraReportData["frames"] = [];
let cameraFrameNotes: string[] = [];
let cameraReportTimings: CameraReportData["timings"] = [];
let cameraReportText = "";
let webcamStream: MediaStream | null = null;
let dragStart: { x: number; y: number; cx: number; cy: number } | null = null;
let taughtCorners: Point2[] = [];
let reference: ReferenceMark | null = loadJson<ReferenceMark>(calibrationKey("real", "reference"));
let skew: SkewCalibration | null = loadJson<SkewCalibration>(calibrationKey("real", "skew"));
let sessionBurnConfirmed = false;
let intentionalClose = false;
let lastLink: "usb" | "ble" | "mock" | null = null;
let reconnecting = false;
let blePort: BluetoothSerialPort | null = null;
let lastBleScanText = "";
let linkPhase: "offline" | "connected" | "reconnecting" | "disconnected" = "offline";
let motionBusy = false;
let lastHeartbeat = 0;
let linkSample: LinkSample | null = null;
let shapeConfidence = 0;
let envelopeBlock = "";
let matDetection: MatDetection | null = null;
let workpieceOnMat: WorkpieceOnMat | null = null;
let workpieceArmOutline: Point2[] = [];
let matFit: MatFit | null = loadJson<MatFit>(calibrationKey("real", "mat-fit"));
if (matFit && !Array.isArray(matFit.pose?.points)) matFit = null;
let matPlane: MatPlane | null = matFit ? fitMatPlane(matFit.pose.points) : null;
let regPoints: MatTeachPoint[] = [];
let regIndex = 0;
let registering = false;
let locateMode: "full" | "quick" = "full";
let sessionToken = "";
let registrationSession = "";
let jobToken = "";
let registrationJob = "";
let cameraModel: CameraModel | null = null;
let frameTraced = false;
let staleConfirmed = false;
let mockPicture = true;
let locateCount = 0;
let locateNote = "";
let locateBusy = false;
const wakeLock = new ScreenWakeLock();
let plugBusy = false;
let cameraWorkBusy = false;
let activeKind: InterruptKind | null = null;
let streamSent = 0;
let streamTotal = 0;
let streamedCommands: GcodeCommand[] = [];
let interruptBusy = false;
let interruptDismissed = false;
let pointerPulseActive = false;
let pendingWorker: ServiceWorker | null = null;
let updateGate: UpdateGate = { busy: false, waiting: false };
let reloadWhenIdle = false;
let autoConfirm: ((ok: boolean) => void) | null = null;
let pointerConfirmed = false;
let scrapConfirmed = false;
let heightCal: HeightCalibration | null = loadJson<HeightCalibration>(calibrationKey("real", "dot-cal"));
let bareDotPixel: { x: number; y: number } | null = loadJson(calibrationKey("real", "dot-bare"));
let stallguardReady = false;
let previewView: "map" | "photo" = "map";
let rectifiedCache: RgbaImage | null = null;
let manualStop: { x: number; y: number } | null = null;
let preferManual = false;
let manualApplied = false;
let manualDrag: { startX: number; startY: number; stopX: number; stopY: number; moved: boolean } | null = null;
const MANUAL_UNIT_KEY = "huenit-manual-unit";

const view = $<HTMLCanvasElement>("view");
const viewPhoto = $<HTMLCanvasElement>("view-photo");
const placeOverlay = $<HTMLCanvasElement>("place-overlay");
const viewPhotoCtx = viewPhoto.getContext("2d")!;
const placeOverlayCtx = placeOverlay.getContext("2d")!;
let placeAnchor: PlaceAnchor = "center";
let placeStepMm = 1;
let placementBaseline: JobPlacement = { centerX: 0, centerY: 200, widthMm: 40, heightMm: 40, rotationDeg: 0 };
let placementBaselineReady = false;
let mapLayerKey = "";
let photoLayerKey = "";
let placeGesture: {
  kind: "drag" | "pinch";
  start: JobPlacement;
  startX: number;
  startY: number;
  dist: number;
  angle: number;
} | null = null;
const placePointers = new Map<number, { x: number; y: number }>();
let placeFrame = 0;
let pendingPlace: JobPlacement | null = null;
const viewCtx = view.getContext("2d")!;

function currentScale(): PowerScale {
  return $<HTMLSelectElement>("scale").value as PowerScale;
}

function currentDialect(): LaserDialect {
  return $<HTMLSelectElement>("dialect").value as LaserDialect;
}

const consoleLines: string[] = [];

function logLine(text: string): void {
  consoleLines.push(text);
  if (consoleLines.length > 200) consoleLines.splice(0, consoleLines.length - 200);
  const box = $("console");
  box.textContent = consoleLines.join("\n");
  box.scrollTop = box.scrollHeight;
}

function setLink(text: string): void {
  $("link-status").textContent = text;
  updatePill();
}

function setLaserState(text: string): void {
  $("laser-state").textContent = text;
  updatePill();
  updateStopButton();
}

function bridgeEnabled(): boolean {
  const box = document.getElementById("use-bridge") as HTMLInputElement | null;
  return !!box?.checked;
}

let realCameraUsb = false;
let cameraInstallMock = false;

async function refreshRealCameraUsb(): Promise<boolean> {
  try {
    const native = nativeLinkActive() ? await listNativeUsb() : [];
    const granted = navigator.usb ? await navigator.usb.getDevices() : [];
    realCameraUsb = [...native, ...granted].some((device) => usbRole(device) === "camera");
  } catch {
    realCameraUsb = false;
  }
  paintCameraSource();
  updatePill();
  return realCameraUsb;
}

function cameraPrefersMock(): boolean {
  const choice = chooseCameraSource({
    realUsbCamera: realCameraUsb,
    armLinkOpen: session.isOpen,
    armIsMock: lastLink === "mock",
    bridgeHeard: !!lastHeartbeat && Date.now() - lastHeartbeat <= CAMERA_HEARTBEAT_STALE_MS,
  });
  return choice.mock;
}

function paintCameraSource(): void {
  const choice = chooseCameraSource({
    realUsbCamera: realCameraUsb,
    armLinkOpen: session.isOpen,
    armIsMock: lastLink === "mock",
    bridgeHeard: !!lastHeartbeat && Date.now() - lastHeartbeat <= CAMERA_HEARTBEAT_STALE_MS,
  });
  for (const id of ["camera-source", "camera-source-lineup", "camera-source-diag"]) {
    const node = document.getElementById(id);
    if (node) node.textContent = `Camera: ${choice.label}`;
  }
}

function showLineupPreview(image: ImageData | null): void {
  const canvas = document.getElementById("lineup-preview") as HTMLCanvasElement | null;
  if (!canvas || !image) return;
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d")?.putImageData(image, 0, 0);
}

function noteCameraFailure(where: string, message: string): void {
  $("camera-status").textContent = message;
  showCameraNext(message);
  logBle(`! ${where}: ${message}`);
  logLine(`! ${where}: ${message}`);
}

function updateAppState(): void {
  const status = streamer.currentStatus;
  const running = status === "running" || status === "paused" || status === "stopping" || motionBusy || laser.on;
  const errored = linkPhase === "disconnected" || document.documentElement.dataset.fault === "1";
  let state = "setup";
  if (errored) state = "error";
  else if (session.isOpen && running) state = "running";
  else if (session.isOpen) state = "ready";
  document.documentElement.dataset.state = state;
  const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  const colors = {
    setup: theme === "light" ? "#f3e2a8" : "#3a3420",
    ready: theme === "light" ? "#cfe8d6" : "#1c3328",
    running: theme === "light" ? "#b7dfc4" : "#173828",
    error: theme === "light" ? "#f0c8c4" : "#3a2222",
  } as const;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colors[state as keyof typeof colors]);
}

function haptic(ms = 8): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* Some browsers expose vibrate and still reject it. */
  }
}

function currentCameraChoice() {
  return chooseCameraSource({
    realUsbCamera: realCameraUsb,
    armLinkOpen: session.isOpen,
    armIsMock: lastLink === "mock",
    bridgeHeard: !!lastHeartbeat && Date.now() - lastHeartbeat <= CAMERA_HEARTBEAT_STALE_MS,
  });
}

async function applyOrientationLock(allow: boolean): Promise<void> {
  document.documentElement.dataset.landscape = landscapeDataset(allow);
  const phone = phoneLikeViewport(window, nativeLinkActive());
  const holdPortrait = shouldHoldPortrait(allow, phone);
  const lock = document.getElementById("rotate-lock");
  if (lock) lock.classList.toggle("hidden", !(holdPortrait && isLandscapeViewport(window)));
  void setNativeAllowLandscape(allow);
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (mode: string) => Promise<void>;
    unlock?: () => void;
  };
  try {
    if (!phone) return;
    if (allow) orientation.unlock?.();
    else await orientation.lock?.("portrait");
  } catch {
    /* Browsers that refuse the lock still get the rotate overlay. */
  }
}

function wireLandscapeToggle(): void {
  const box = document.getElementById("allow-landscape") as HTMLInputElement | null;
  const allow = readLandscapeAllowed();
  if (box) box.checked = allow;
  void applyOrientationLock(allow);
  box?.addEventListener("change", () => {
    const next = box.checked;
    writeLandscapeAllowed(next);
    void applyOrientationLock(next);
  });
  const refresh = () => {
    void applyOrientationLock(readLandscapeAllowed());
  };
  window.addEventListener("orientationchange", refresh);
  window.addEventListener("resize", refresh);
}

function realHardwareOpen(): boolean {
  return session.isOpen && (lastLink === "usb" || lastLink === "ble");
}

function mockHardwareOpen(): boolean {
  return session.isOpen && lastLink === "mock";
}

function jogHardwareReady(): boolean {
  return realHardwareOpen() || mockHardwareOpen();
}

let startupConnectOpen = false;
let connectPopupShown = false;
let liveConnectRequested = false;
let livePromptOpen = false;
let stayInMockUntilLive = false;
let usbCameraInstallRequested = false;

function refreshLinkChip(): void {
  const chip = document.getElementById("link-chip");
  if (!chip) return;
  let label = "Not connected";
  let state = "off";
  if (linkPhase === "reconnecting") {
    label = "Reconnecting";
    state = "wait";
  } else if (session.isOpen && lastLink === "mock") {
    label = "Mock";
    state = "mock";
  } else if (session.isOpen && lastLink === "ble") {
    label = "Bluetooth";
    state = "live";
  } else if (session.isOpen && lastLink === "usb") {
    label = "USB";
    state = "live";
  }
  chip.textContent = label;
  chip.dataset.state = state;
}

function refreshHardwarePrompts(): void {
  const jogReady = jogHardwareReady();
  const aiReady = realHardwareOpen();
  document.getElementById("jog-connect-prompt")?.classList.toggle("hidden", jogReady);
  document.getElementById("ai-connect-prompt")?.classList.toggle("hidden", aiReady);
  refreshModePill();
}

function refreshModePill(): void {
  const pill = document.getElementById("mode-pill");
  if (!pill) return;
  const onScreen = navRoot === "laser" || navRoot === "jog";
  pill.classList.toggle("hidden", !onScreen);
  const mode = realHardwareOpen() ? "live" : "mock";
  pill.dataset.mode = mode;
  pill.setAttribute("aria-checked", mode === "live" ? "true" : "false");
  const label = pill.querySelector(".mode-pill-label");
  if (label) label.textContent = mode === "live" ? "Live" : "Mock";
}

function introBlockingConnect(): boolean {
  const tour = document.getElementById("tour");
  const disclaimer = document.getElementById("disclaimer-sheet");
  return (!!tour && !tour.classList.contains("hidden")) || (!!disclaimer && !disclaimer.classList.contains("hidden"));
}

function openConnectPopup(note?: string): void {
  if (introBlockingConnect() || plugBusy || cameraWorkBusy) return;
  const sheet = document.getElementById("connect-sheet");
  if (!sheet) return;
  if (note) {
    const copy = document.getElementById("connect-sheet-note");
    if (copy) copy.textContent = note;
  }
  if (!sheet.classList.contains("hidden")) return;
  sheet.classList.remove("hidden");
  $("sheet-backdrop").classList.remove("hidden");
  const card = sheet.querySelector(".connect-sheet-card");
  if (card instanceof HTMLElement) card.scrollTop = 0;
  connectPopupShown = true;
  syncModalLock();
}

function forceMockAfterConnectSkip(): void {
  if (!startupConnectOpen) return;
  startupConnectOpen = false;
  liveConnectRequested = false;
  if (realHardwareOpen()) return;
  if (!mockHardwareOpen()) startMockMode();
}

function closeConnectPopup(): void {
  document.getElementById("connect-sheet")?.classList.add("hidden");
  const disclaimerOpen = !document.getElementById("disclaimer-sheet")?.classList.contains("hidden");
  const cautionOpen = !document.getElementById("caution-sheet")?.classList.contains("hidden");
  if (!disclaimerOpen && !cautionOpen) $("sheet-backdrop").classList.add("hidden");
  syncModalLock();
  forceMockAfterConnectSkip();
}

function offerConnectPopup(note: string): void {
  if (plugBusy || cameraWorkBusy) return;
  if (realHardwareOpen()) return;
  openConnectPopup(note);
  if (mockHardwareOpen()) setLink("Mock is on. Connect the real arm when you want Live.");
  void autoDetectHardware().then((found) => {
    if (found && realHardwareOpen()) closeConnectPopup();
  });
}

function offerLiveSwitch(): void {
  if (livePromptOpen || stayInMockUntilLive || liveConnectRequested) return;
  if (!mockHardwareOpen()) return;
  livePromptOpen = true;
  $("live-switch-sheet").classList.remove("hidden");
  $("sheet-backdrop").classList.remove("hidden");
  syncModalLock();
}

function closeLiveSwitch(): void {
  livePromptOpen = false;
  $("live-switch-sheet").classList.add("hidden");
  const connectOpen = !document.getElementById("connect-sheet")?.classList.contains("hidden");
  const disclaimerOpen = !document.getElementById("disclaimer-sheet")?.classList.contains("hidden");
  const cautionOpen = !document.getElementById("caution-sheet")?.classList.contains("hidden");
  if (!connectOpen && !disclaimerOpen && !cautionOpen) $("sheet-backdrop").classList.add("hidden");
  syncModalLock();
}

let armCameraSetupQueued = false;

async function setupCameraAfterArm(): Promise<void> {
  if (!realHardwareOpen() || plugBusy || armCameraSetupQueued) return;
  armCameraSetupQueued = true;
  try {
    await runCameraSetup(false);
  } catch (error) {
    logBle(`setup: camera after arm failed: ${error instanceof Error ? error.message : "camera"}`);
  } finally {
    armCameraSetupQueued = false;
  }
}

function afterArmConnected(kind: "usb" | "ble" | "mock"): void {
  if (kind !== "mock") {
    startupConnectOpen = false;
    liveConnectRequested = false;
    stayInMockUntilLive = false;
  }
  refreshHomeMode();
  refreshHardwarePrompts();
  refreshLinkChip();
  closeConnectPopup();
  if (kind !== "mock") void setupCameraAfterArm();
}

async function connectUsbArm(): Promise<void> {
  try {
    if (nativeLinkActive()) {
      await requestNativeUsbAccess();
      const devices = await listNativeUsb();
      const arm = devices.find((device) => usbRole(device) === "arm");
      if (!arm) {
        setLink("Plug the arm into the phone with USB-C, then tap USB arm.");
        return;
      }
      await handleUsbAttach(arm);
      return;
    }
    if (webUsbSupported()) {
      $("connect-usb-phone").click();
      return;
    }
    if (serialSupported()) {
      $("connect").click();
      return;
    }
    setLink("USB arm needs the Android app or Chrome.");
  } catch (error) {
    setLink(error instanceof Error ? error.message : "Could not open the arm over USB");
  }
}

async function autoDetectHardware(): Promise<boolean> {
  if (realHardwareOpen()) return true;
  if (mockHardwareOpen() && !liveConnectRequested) {
    const waiting = await armIsWaiting();
    if (waiting) offerLiveSwitch();
    return false;
  }
  try {
    if (nativeLinkActive()) {
      const devices = await listNativeUsb();
      const arm = devices.find((device) => device.permitted !== false && usbRole(device) === "arm");
      if (arm) {
        await preferRealArm();
        if (realHardwareOpen()) return true;
      }
      const camera = devices.find((device) => device.permitted !== false && usbRole(device) === "camera");
      if (camera) await runCameraSetup(false);
    } else {
      const usb = await previouslyGrantedArmUsb();
      if (usb) {
        const baud = rememberedUsb()?.baud ?? (Number(baudSelect.value) || 115200);
        await connectPort(new FtdiPort(usb, baud), `USB phone at ${baud} baud`, "usb");
        if (realHardwareOpen()) return true;
      }
      const ports = await previouslyGrantedPorts();
      if (ports[0]) {
        const baud = rememberedUsb()?.baud ?? Number(baudSelect.value);
        await connectPort(new WebSerialPort(ports[0], baud), `USB serial at ${baud} baud`, "usb");
        if (realHardwareOpen()) return true;
      }
    }
  } catch (error) {
    logBle(`setup: USB auto-detect failed: ${error instanceof Error ? error.message : "usb"}`);
  }
  try {
    if (bluetoothSupported() && rememberedBleDevice()) {
      const port = new BluetoothSerialPort();
      bindBlePort(port);
      const name = await port.reconnectRemembered();
      if (name) {
        await connectPort(port, `Bluetooth: ${name}`, "ble");
        return realHardwareOpen();
      }
    }
  } catch (error) {
    logBle(`setup: Bluetooth auto-detect failed: ${error instanceof Error ? error.message : "ble"}`);
  }
  return realHardwareOpen();
}

async function armIsWaiting(): Promise<boolean> {
  try {
    if (nativeLinkActive()) {
      const devices = await listNativeUsb();
      return devices.some((device) => usbRole(device) === "arm");
    }
    if (await previouslyGrantedArmUsb()) return true;
    const ports = await previouslyGrantedPorts();
    if (ports[0]) return true;
  } catch {
    return false;
  }
  return !!rememberedBleDevice();
}

async function beginHardwareConnect(): Promise<void> {
  showLaserHome();
  if (connectPopupShown && !startupConnectOpen) return;
  const found = await autoDetectHardware();
  if (found) {
    startupConnectOpen = false;
    closeConnectPopup();
    return;
  }
  startupConnectOpen = true;
  openConnectPopup("RobotDriver looks for a connected arm and finishes the handshake on its own.");
}

function updatePill(): void {
  updateAppState();
  refreshLinkChip();
  refreshHardwarePrompts();
  const cameraLabel = cameraStatusLabel(currentCameraChoice());
  const cameraNode = document.getElementById("pill-camera");
  if (cameraNode) cameraNode.textContent = cameraLabel;
  if (linkPhase === "reconnecting") {
    $("pill-link").textContent = t("status.reconnecting");
    $("pill-arm").textContent = "—";
    $("pill-laser").textContent = t("status.laserUnknown");
    $("pill-laser").classList.remove("hot");
    return;
  }
  if (!session.isOpen || linkPhase === "disconnected") {
    $("pill-link").textContent = armStatusLabel(lastLink, false);
    $("pill-arm").textContent = t("status.idle");
    $("pill-laser").textContent = linkPhase === "disconnected" && lastLink === "ble" ? t("status.laserUnknown") : t("status.laserOff");
    $("pill-laser").classList.remove("hot");
    refreshHomeMode();
    return;
  }
  const pose = `X${currentPose.x.toFixed(0)} Y${currentPose.y.toFixed(0)}${poseIsEstimated() ? " est." : ""}`;
  $("pill-link").textContent = `${armStatusLabel(lastLink, true)}, ${pose}`;
  refreshHomeMode();
  $("pill-arm").textContent = pose;
  const laserText = $("laser-state").textContent || "Laser off";
  $("pill-laser").textContent = laserText;
  $("pill-laser").classList.toggle("hot", /laser on|guide beam|pointer on/i.test(laserText));
  const next = document.getElementById("connect-next");
  if (next) next.classList.toggle("hidden", !session.isOpen || navRoot === "jog" || navRoot === "ai");
  const regPose = document.getElementById("reg-pose");
  if (regPose) regPose.textContent = $("pose").textContent;
  updateLinkQuality();
}

function poseIsEstimated(): boolean {
  return poseUncertain || poseEstimated || (lastLink === "ble" && !session.repliesExpected);
}

function showPoseConfirm(show: boolean): void {
  for (const node of document.querySelectorAll<HTMLElement>(".confirm-pose")) {
    node.classList.toggle("hidden", !show);
  }
}

function markPoseUncertain(message = POSE_UNCERTAIN_MESSAGE): void {
  poseUncertain = true;
  poseEstimated = true;
  showPoseConfirm(true);
  setJogStatus(message);
  renderPose();
}

async function syncPoseFromArm(): Promise<boolean> {
  if (!session.isOpen || !session.repliesExpected) return false;
  for (const command of [CMD_QUERY_MODULE, CMD_QUERY_POSE]) {
    try {
      const result = await session.command(command, INTERACTIVE_TIMEOUT_MS);
      const pose = result.pose ?? parsePose(result.lines.join("\n"));
      if (!pose) {
        logBle(`pose sync ${command} returned no XYZ`);
        continue;
      }
      currentPose = pose;
      lastConfirmedPose = { ...pose };
      session.notePose(pose);
      poseUncertain = false;
      poseEstimated = false;
      showPoseConfirm(false);
      logBle(`pose sync ${command} X${pose.x.toFixed(2)} Y${pose.y.toFixed(2)} Z${pose.z.toFixed(2)}`);
      renderPose();
      return true;
    } catch (error) {
      logBle(`pose sync ${command} failed: ${error instanceof Error ? error.message : "no reply"}`);
    }
  }
  return false;
}

function refuseUncertainJog(): boolean {
  if (!poseUncertain) return false;
  showPoseConfirm(true);
  setJogStatus(POSE_UNCERTAIN_MESSAGE);
  return true;
}

function renderPose(): void {
  const text = formatPose(currentPose);
  $("pose").textContent = poseIsEstimated() ? `${text} · estimated` : text;
  const jogPose = document.getElementById("jog-pose");
  if (jogPose) jogPose.textContent = text;
  const kind = document.getElementById("pose-kind");
  if (kind) {
    kind.textContent = poseUncertain
      ? POSE_UNCERTAIN_MESSAGE
      : poseIsEstimated()
        ? "Estimated position. Bluetooth is not confirming XYZ."
        : "Confirmed position.";
  }
  const map = document.getElementById("reach-map") as HTMLCanvasElement | null;
  if (map) drawReachMap(map, currentPose, poseIsEstimated());
  scene?.setEnvelopeZ(currentPose.z, num("work-z") || 0);
  refreshBurnMonitor();
  updateReachCaption();
  const regPose = document.getElementById("reg-pose");
  if (regPose) regPose.textContent = $("pose").textContent;
  updateLinkQuality();
}

function updateReachCaption(): void {
  const caption = document.getElementById("reach-caption");
  if (!caption) return;
  const burnZ = num("work-z") || 0;
  const same = Math.abs(currentPose.z - burnZ) < 0.05;
  caption.textContent = same
    ? `Orange ring: reachable at Z ${currentPose.z.toFixed(1)} mm. The shaded area is outside the arm.`
    : `Orange ring: reachable at the current Z ${currentPose.z.toFixed(1)} mm. Green ring: reachable at burn height Z ${burnZ.toFixed(1)} mm.`;
}

function updateLinkQuality(): void {
  const el = document.getElementById("link-quality");
  if (!el) return;
  if (linkPhase === "reconnecting") {
    el.textContent = "Reconnecting. Keep the phone close.";
    return;
  }
  if (!session.isOpen) {
    el.textContent = linkPhase === "disconnected" ? "Disconnected. Reconnect to continue." : "Offline. Connect the arm, or start Mock on Laser.";
    return;
  }
  const link = lastLink === "usb" ? "USB" : lastLink === "ble" ? "Bluetooth" : "Mock";
  const replies = session.repliesExpected ? "replies arriving" : "no replies, timed mode";
  const pose = poseIsEstimated() ? "position estimated" : "position confirmed";
  el.textContent = `${link} · ${replies} · ${pose}`;
}

function updateStopButton(): void {
  const status = streamer.currentStatus;
  const streaming = status === "running" || status === "paused" || status === "stopping";
  $("estop").classList.toggle("hidden", !session.isOpen);
  $("pause").classList.toggle("hidden", !streaming);
  $("resume").classList.toggle("hidden", status !== "paused");
  $("stop").classList.toggle("hidden", !streaming);
  updateAppState();
  syncWakeLock();
}

const motion = new MotionQueue();
let motionToken = 0;

function noteBluetoothDrop(): void {
  if (!streamedCommands.length || streamSent <= 0 || streamSent >= streamTotal) return;
  const record = interruptRecord("bluetooth");
  saveInterrupt(sessionStorage, record);
  saveInterruptCommands(sessionStorage, streamedCommands.map((item) => item.command));
  $("progress-text").textContent = "Bluetooth dropped. Laser should be off. Reconnect, then resume from the last confirmed line.";
  showInterruptSheet(record);
}

function haltMotion(reason: string): void {
  jogEpoch += 1;
  heldJog.clear();
  jogReleaseRequested = true;
  motion.discard();
  streamer.stop();
  session.dropQueued(reason);
  motionBusy = false;
  updateStopButton();
}

async function withMotion<T>(task: (token: number) => Promise<T>): Promise<T> {
  // Always queue. A second tap must not run inside the tap that is already sending,
  // or both taps read the same pose and the later G90 can land between them.
  return motion.run(async (token) => {
    motionToken = token;
    return await task(token);
  });
}

function motionTargetAllowed(next: Pose): boolean {
  if (poseReachable(next)) return true;
  if (poseReachable(currentPose)) return false;
  return reachPenalty(next) < reachPenalty(currentPose) - 0.05;
}

/** Recheck the target from the pose tracked at send time. */
function guardMotionLine(line: string, absolute: boolean): void {
  assertAbsoluteMotionLine(line, absolute);
  if (!isMotionLine(line)) return;
  const next = applyMotionPose(line, currentPose, true);
  if (!motionTargetAllowed(next)) throw new Error(envelopeMessage(next));
}

function noteMotionLine(line: string, absolute: boolean): void {
  if (!isMotionLine(line) || !absolute) return;
  currentPose = applyMotionPose(line, currentPose, true);
  session.notePose(currentPose);
  renderPose();
}

async function sendStreamLine(line: string, timeoutMs: number) {
  if (/^G90\b/i.test(line.trim())) streamAbsolute = true;
  guardMotionLine(line, streamAbsolute);
  const result = await session.command(line, timeoutMs);
  noteMotionLine(line, streamAbsolute);
  return result;
}

function assertMotionAlive(token: number): void {
  if (!motion.alive(token)) throw new MotionDiscarded();
}

function num(id: string): number {
  return Number($<HTMLInputElement>(id).value);
}

function axisValue(command: string, letter: string): number | null {
  const match = command.match(new RegExp(`${letter}\\s*(-?\\d*\\.?\\d+)`, "i"));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function syncSliderLabels(): void {
  $("power-out").textContent = `${Math.round(num("power"))}%`;
  $("feed-out").textContent = `${Math.round(num("feed"))} mm/min`;
  $("margin-out").textContent = `${num("margin")} mm`;
  const laserOut = document.getElementById("laser-power-out");
  if (laserOut) laserOut.textContent = `${Math.round(num("laser-power"))}%`;
}

function shownStatus(text: string): string {
  return friendlyUserStatus(text, advancedIsOn()) || shortSetupLine(text);
}

function paintCameraBridgeStatus(technical: string): void {
  $("camera-bridge-status").textContent = advancedIsOn() ? technical : shownStatus(technical);
}

function wireAdvanced(): void {
  const on = readAdvanced();
  applyAdvanced(on);
  const toggle = document.getElementById("advanced-toggle") as HTMLInputElement | null;
  if (!toggle) return;
  toggle.checked = on;
  toggle.addEventListener("change", () => {
    writeAdvanced(toggle.checked);
    applyAdvanced(toggle.checked);
    renderToolsHome();
    renderLearnHome();
    const reports = loadDiagReports();
    renderDiagReports(reports);
  });
}

function wireChrome(): void {
  const saved = localStorage.getItem("huenit-theme");
  const theme = saved === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  $("theme-toggle-label").textContent = theme === "dark" ? "Use light theme" : "Use dark theme";
  scene?.applyTheme(theme === "dark");
  $("theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("huenit-theme", next);
    $("theme-toggle-label").textContent = next === "dark" ? "Use light theme" : "Use dark theme";
    scene?.applyTheme(next === "dark");
    updateAppState();
  });
  for (const id of ["power", "feed", "margin", "laser-power"]) {
    $(id).addEventListener("input", () => syncSliderLabels());
  }
  $("work-z").addEventListener("change", () => {
    scene?.setEnvelopeZ(currentPose.z, num("work-z") || 0);
    updateReachCaption();
  });
  const mode = $<HTMLSelectElement>("raster-mode");
  const syncSeg = () => {
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-seg='raster-mode'] button")) {
      button.classList.toggle("active", button.dataset.value === mode.value);
    }
  };
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-seg='raster-mode'] button")) {
    button.addEventListener("click", () => {
      mode.value = button.dataset.value ?? "outline";
      syncSeg();
      noteDesignEdited();
      refreshDesignPreview();
    });
  }
  syncSeg();
  syncSliderLabels();
  updatePill();
}

function loadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function saveJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

function placementFromInputs(): JobPlacement {
  placement = {
    centerX: num("place-x"),
    centerY: num("place-y"),
    widthMm: Math.max(1, num("place-w")),
    heightMm: Math.max(1, num("place-h")),
    rotationDeg: snapRotation(num("place-r"), $<HTMLInputElement>("snap-rot").checked),
  };
  $<HTMLInputElement>("place-r").value = String(placement.rotationDeg);
  return placement;
}

function writePlacement(next: JobPlacement): void {
  placement = next;
  $<HTMLInputElement>("place-x").value = next.centerX.toFixed(1);
  $<HTMLInputElement>("place-y").value = next.centerY.toFixed(1);
  $<HTMLInputElement>("place-w").value = next.widthMm.toFixed(1);
  $<HTMLInputElement>("place-h").value = next.heightMm.toFixed(1);
  $<HTMLInputElement>("place-r").value = String(Math.round(next.rotationDeg));
  syncPlaceFields();
  if (placeGesture) return;
  drawPlacementOverlay();
}

function markDesignReady(): void {
  $<HTMLButtonElement>("to-preview").disabled = !(designImage || designLines || commands.length);
  const empty = document.getElementById("design-empty");
  if (empty) empty.classList.toggle("hidden", !!(designImage || designLines || commands.length));
  refreshDesignPreview();
}

function photoStyle(): PhotoStyle {
  const value = $<HTMLSelectElement>("raster-mode").value;
  if (value === "dither" || value === "grayscale" || value === "threshold" || value === "sketch") return value;
  return "outline";
}

function setPhotoStyle(style: PhotoStyle): void {
  $<HTMLSelectElement>("raster-mode").value = style;
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-seg='raster-mode'] button")) {
    button.classList.toggle("active", button.dataset.value === style);
  }
  refreshStyleCards();
}

function photoIsVector(style = photoStyle()): boolean {
  return style === "outline" || style === "sketch";
}

function tonedDesignImage(): { data: Uint8ClampedArray; width: number; height: number } | null {
  if (!designImage) return null;
  return {
    data: tonePhotoPixels(designImage.data, designImage.width, designImage.height, {
      contrast: photoContrast(),
      gamma: num("photo-gamma") || 1,
      sharpen: num("photo-sharpen") || 0,
    }),
    width: designImage.width,
    height: designImage.height,
  };
}

function tracePhotoLines(): Polyline[] {
  const toned = tonedDesignImage();
  if (!toned) return [];
  const smooth = num("photo-smooth") || 1.6;
  return photoStyle() === "sketch"
    ? traceSketch(toned.data, toned.width, toned.height, photoThreshold(), 0, { simplifyPx: smooth })
    : traceOutline(toned.data, toned.width, toned.height, photoThreshold(), 0, { simplifyPx: smooth });
}

function displaySize(mm: number): string {
  return photoUnit === "in" ? (mm / 25.4).toFixed(2) : mm.toFixed(0);
}

function parseDisplaySize(value: string): number {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 40;
  return photoUnit === "in" ? amount * 25.4 : amount;
}

function syncPhotoSizeControls(): void {
  const place = placementFromInputs();
  const width = place.widthMm || 40;
  const height = place.heightMm || 40;
  const size = document.getElementById("photo-size") as HTMLInputElement | null;
  if (size) size.value = String(Math.round(width));
  const out = document.getElementById("photo-size-out");
  if (out) out.textContent = `${displaySize(width)} ${photoUnit}`;
  const widthInput = document.getElementById("photo-w") as HTMLInputElement | null;
  const heightInput = document.getElementById("photo-h") as HTMLInputElement | null;
  if (widthInput) widthInput.value = displaySize(width);
  if (heightInput) heightInput.value = displaySize(height);
  for (const button of document.querySelectorAll<HTMLButtonElement>("#photo-unit-seg button")) {
    button.classList.toggle("active", button.dataset.unit === photoUnit);
  }
}

function applyPhotoSize(widthMm: number): void {
  const aspect = designImage ? photoAspect(designImage) : 1;
  const size = sizeFromWidth(widthMm, aspect);
  writePlacement({
    ...placementFromInputs(),
    widthMm: size.widthMm,
    heightMm: size.heightMm,
  });
  syncPhotoSizeControls();
}

function applyPreparedPhoto(): void {
  if (!photoSource) return;
  const prepared = preparePhoto(photoSource, { rotationDeg: photoRotation, crop: photoCrop });
  designImage = prepared;
  designLines = null;
  gcodePreview = null;
  const aspect = photoAspect(prepared);
  const width = Math.max(8, num("place-w") || 40);
  writePlacement({
    ...placementFromInputs(),
    widthMm: width,
    heightMm: sizeFromWidth(width, aspect).heightMm,
  });
  adoptImageLayout(sourceName || "photo");
  drawPhotoCropEditor();
  refreshDesignPreview();
}

function drawPhotoCropEditor(): void {
  const canvas = document.getElementById("photo-crop") as HTMLCanvasElement | null;
  if (!canvas || !photoSource) return;
  const rotated = rotateRgba(photoSource, photoRotation);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  drawPhotoCrop(ctx, rotated, photoCrop, canvas.width, canvas.height);
}

function photoThreshold(): number {
  return Math.max(20, Math.min(230, num("photo-threshold") || 140));
}

function photoContrast(): number {
  return Math.max(-80, Math.min(80, num("photo-contrast") || 0));
}

function syncDesignEditors(): void {
  $("text-editor").classList.toggle("hidden", designEditor !== "text");
  $("shape-editor").classList.toggle("hidden", designEditor !== "shape");
  $("qr-editor").classList.toggle("hidden", designEditor !== "qr");
  $("snowflake-editor").classList.toggle("hidden", designEditor !== "snowflake");
  $("photo-editor").classList.toggle("hidden", designEditor !== "photo" || !photoSource);
  const ditherNote = document.getElementById("dither-note");
  if (ditherNote) ditherNote.classList.toggle("hidden", photoStyle() !== "dither");
  const suggest = document.getElementById("style-suggest");
  if (suggest) {
    suggest.textContent = suggestedPhotoStyle
      ? `Suggested: ${styleName(suggestedPhotoStyle)}.`
      : "";
  }
  syncPhotoSizeControls();
  $("make-text").classList.toggle("primary", designEditor === "text");
  $("make-shape").classList.toggle("primary", designEditor === "shape");
  $("make-qr").classList.toggle("primary", designEditor === "qr");
  $("make-snowflake").classList.toggle("primary", designEditor === "snowflake");
  const thresholdWrap = document.getElementById("photo-threshold-wrap");
  if (thresholdWrap) thresholdWrap.classList.toggle("hidden", photoStyle() === "grayscale");
  $("text-size-out").textContent = `${Math.round(num("text-size") || 8)} mm`;
  $("shape-size-out").textContent = `${Math.round(num("shape-size") || 40)} mm`;
  $("photo-threshold-out").textContent = String(Math.round(photoThreshold()));
  $("photo-contrast-out").textContent = String(Math.round(photoContrast()));
  const gammaOut = document.getElementById("photo-gamma-out");
  if (gammaOut) gammaOut.textContent = (num("photo-gamma") || 1).toFixed(1);
  const sharpenOut = document.getElementById("photo-sharpen-out");
  if (sharpenOut) sharpenOut.textContent = (num("photo-sharpen") || 0).toFixed(1);
  const smoothOut = document.getElementById("photo-smooth-out");
  if (smoothOut) smoothOut.textContent = (num("photo-smooth") || 1.6).toFixed(1);
}

function noteDesignEdited(): void {
  if (!placementConfirmed) return;
  placementConfirmed = false;
  flowStatus("The design changed. Confirm the placement again before burning.");
}

function clearLoadedDesign(): void {
  designImage = null;
  photoSource = null;
  photoRotation = 0;
  photoCrop = { ...FULL_CROP };
  suggestedPhotoStyle = "";
  designLines = null;
  gcodePreview = null;
  commands = [];
  gcodeText = "";
  markDesignReady();
}

function designPreviewSize(): { widthMm: number; heightMm: number } {
  const place = placementFromInputs();
  return { widthMm: place.widthMm || 40, heightMm: place.heightMm || 40 };
}

function estimateDesignSeconds(): number {
  const size = designPreviewSize();
  const feed = num("feed") || 1800;
  if (designLines) {
    return estimatePolylineSeconds(designLines.lines, designLines.width, designLines.height, size.widthMm, size.heightMm, feed);
  }
  if (gcodePreview) {
    return estimatePolylineSeconds(gcodePreview.lines, gcodePreview.width, gcodePreview.height, size.widthMm, size.heightMm, feed);
  }
  if (designImage) {
    const style = photoStyle();
    if (photoIsVector(style)) {
      const traced = tracePhotoLines();
      return estimatePolylineSeconds(traced, designImage.width, designImage.height, size.widthMm, size.heightMm, feed) * Math.max(1, num("passes") || 1);
    }
    const preview = convertPhotoPreview(designImage, style, photoThreshold(), photoContrast());
    let ink = 0;
    for (let i = 0; i < preview.width * preview.height; i++) if (preview.data[i * 4]! < 140) ink += 1;
    const coverage = ink / Math.max(1, preview.width * preview.height);
    const interval = Math.max(0.05, num("interval") || 0.15);
    const lines = Math.max(1, size.heightMm / interval);
    return ((lines * size.widthMm * Math.max(0.08, coverage)) / Math.max(1, feed)) * 60 * Math.max(1, num("passes") || 1);
  }
  if (commands.length) return estimateJobSeconds(commands).seconds;
  return 0;
}

function drawPolylinePreview(
  ctx: CanvasRenderingContext2D,
  lines: readonly Polyline[],
  width: number,
  height: number,
  canvasWidth: number,
  canvasHeight: number,
): void {
  const pad = 18;
  const scale = Math.min((canvasWidth - pad * 2) / Math.max(1, width), (canvasHeight - pad * 2) / Math.max(1, height));
  const ox = (canvasWidth - width * scale) / 2;
  const oy = (canvasHeight - height * scale) / 2;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const line of lines) {
    if (line.points.length < 2) continue;
    const shade = line.power == null ? 1 : 0.22 + 0.78 * (Math.max(0, Math.min(100, line.power)) / 100);
    ctx.strokeStyle = `rgba(42, 36, 16, ${shade.toFixed(3)})`;
    ctx.beginPath();
    line.points.forEach((point, index) => {
      const x = ox + point.x * scale;
      const y = oy + (height - point.y) * scale;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}

function designLineCount(): number {
  if (designLines) return designLines.lines.length;
  if (gcodePreview) return gcodePreview.lines.length;
  if (designImage && photoIsVector()) return tracePhotoLines().length;
  if (designImage) {
    const size = designPreviewSize();
    return Math.max(1, Math.round(size.heightMm / Math.max(0.05, num("interval") || 0.15)));
  }
  return 0;
}

function refreshDesignPreview(): void {
  const canvas = document.getElementById("design-preview") as HTMLCanvasElement | null;
  const stage = document.getElementById("design-preview-stage");
  const zoomWrap = document.getElementById("preview-zoom-wrap");
  if (!canvas) return;
  const ready = !!(designImage || designLines || gcodePreview || commands.length);
  canvas.classList.toggle("hidden", !ready);
  stage?.classList.toggle("hidden", !ready);
  zoomWrap?.classList.toggle("hidden", !ready);
  syncDesignEditors();
  if (!ready) {
    if (designEditor === "text" && !designTextReady($<HTMLInputElement>("design-text").value)) {
      $("file-meta").textContent = EMPTY_TEXT_PROMPT;
    } else if (designEditor === "qr" && !designTextReady($<HTMLInputElement>("qr-text").value)) {
      $("file-meta").textContent = EMPTY_QR_PROMPT;
    } else if (!$("file-meta").textContent || /paths\.|image\.|commands/.test($("file-meta").textContent || "")) {
      $("file-meta").textContent = NO_DESIGN_PROMPT;
    }
    return;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const size = designPreviewSize();
  const pxPerMm = 3.2 * previewZoom;
  canvas.width = Math.max(240, Math.round(size.widthMm * pxPerMm + 36));
  canvas.height = Math.max(180, Math.round(size.heightMm * pxPerMm + 36));
  canvas.style.width = `${canvas.width}px`;
  canvas.style.height = `${canvas.height}px`;
  ctx.fillStyle = "#f7f1e4";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (designLines) {
    drawPolylinePreview(ctx, designLines.lines, designLines.width, designLines.height, canvas.width, canvas.height);
  } else if (gcodePreview) {
    drawPolylinePreview(ctx, gcodePreview.lines, gcodePreview.width, gcodePreview.height, canvas.width, canvas.height);
  } else if (designImage && photoIsVector()) {
    const lines = tracePhotoLines();
    drawPolylinePreview(ctx, lines, designImage.width, designImage.height, canvas.width, canvas.height);
  } else if (designImage) {
    const preview = convertPhotoPreview(designImage, photoStyle(), photoThreshold(), photoContrast());
    const pad = 18;
    const scale = Math.min((canvas.width - pad * 2) / preview.width, (canvas.height - pad * 2) / preview.height);
    const w = preview.width * scale;
    const h = preview.height * scale;
    const image = ctx.createImageData(preview.width, preview.height);
    image.data.set(preview.data);
    const buffer = document.createElement("canvas");
    buffer.width = preview.width;
    buffer.height = preview.height;
    buffer.getContext("2d")!.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buffer, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    ctx.imageSmoothingEnabled = true;
  }
  ctx.fillStyle = "#5e6872";
  ctx.font = "12px sans-serif";
  ctx.fillText(`${size.widthMm.toFixed(0)} × ${size.heightMm.toFixed(0)} mm`, 10, canvas.height - 10);
  if (powerLadderJob) ctx.fillText("5% to 100%, step 5%", 10, 16);
  $("file-meta").textContent = powerLadderJob
    ? `Power test ladder. ${powerLadderLegend()}`
    : focusStripJob && focusPlan
    ? `${focusPlan.squares.length} focus squares. Stay with the arm, paper can ignite.`
    : designEditor === "snowflake" && $("snow-count").textContent
      ? `${$("snow-count").textContent}. Stay with the arm, paper can ignite.`
      : readyStatusWithLines(size.widthMm, size.heightMm, estimateDesignSeconds(), designLineCount());
  if (designImage && layoutDoc.objects.length === 1 && layoutDoc.objects[0]?.mode === "image") {
    const current = layoutDoc.objects[0];
    if (Math.abs(current.width * current.scale - size.widthMm) > 0.2 || Math.abs(current.height * current.scale - size.heightMm) > 0.2) {
      current.scale = 1;
      current.width = size.widthMm;
      current.height = size.heightMm;
      current.lines = rectangleBorder(size.widthMm, size.heightMm);
    }
    syncLayoutPreview();
  } else if ((designImage || designLines) && !layoutDoc.objects.length) {
    if (designLines) adoptVector(designLines.lines, designLines.width, designLines.height, sourceName || "design");
    else adoptImageLayout(sourceName || "photo");
  }
  refreshStyleCards();
}

function paintStyleCanvas(canvas: HTMLCanvasElement, image: { data: Uint8ClampedArray; width: number; height: number }): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#f7f1e4";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const buffer = document.createElement("canvas");
  buffer.width = image.width;
  buffer.height = image.height;
  const data = buffer.getContext("2d")!.createImageData(image.width, image.height);
  data.data.set(image.data);
  buffer.getContext("2d")!.putImageData(data, 0, 0);
  const scale = Math.min((canvas.width - 8) / image.width, (canvas.height - 8) / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(buffer, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  ctx.imageSmoothingEnabled = true;
}

function paintVectorThumb(canvas: HTMLCanvasElement, lines: readonly Polyline[], width: number, height: number): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#f7f1e4";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const pad = 8;
  const scale = Math.min((canvas.width - pad * 2) / Math.max(1, width), (canvas.height - pad * 2) / Math.max(1, height));
  const ox = (canvas.width - width * scale) / 2;
  const oy = (canvas.height - height * scale) / 2;
  ctx.strokeStyle = "#1b1b1b";
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const line of lines) {
    if (line.points.length < 2) continue;
    ctx.beginPath();
    line.points.forEach((point, index) => {
      const x = ox + point.x * scale;
      const y = oy + (height - point.y) * scale;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}

function refreshStyleCards(): void {
  if (designEditor === "photo" && designImage) {
    for (const button of document.querySelectorAll<HTMLButtonElement>("#photo-style-cards .style-card")) {
      const canvas = button.querySelector("canvas");
      const style = (button.dataset.value || "outline") as PhotoStyle;
      if (!canvas) continue;
      if (style === "outline" || style === "sketch") {
        const lines = style === "sketch"
          ? traceSketch(designImage.data, designImage.width, designImage.height, photoThreshold(), photoContrast())
          : traceOutline(designImage.data, designImage.width, designImage.height, photoThreshold(), photoContrast());
        paintVectorThumb(canvas, lines, designImage.width, designImage.height);
      } else {
        paintStyleCanvas(canvas, convertPhotoPreview(designImage, style, photoThreshold(), photoContrast()));
      }
    }
  }
  if (designEditor === "text") {
    const text = $<HTMLInputElement>("design-text").value.trim() || "Aa";
    const outline = textDesign(text, 8);
    for (const button of document.querySelectorAll<HTMLButtonElement>("#text-style-cards .style-card")) {
      const canvas = button.querySelector("canvas");
      if (!canvas) continue;
      if (button.dataset.value === "filled") {
        paintStyleCanvas(canvas, renderFilledText(text, "sans", 64));
      } else {
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        ctx.fillStyle = "#f7f1e4";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        drawPolylinePreview(ctx, outline.lines, outline.width, outline.height, canvas.width, canvas.height);
      }
    }
  }
  if (designEditor === "shape") {
    const kind = $<HTMLSelectElement>("quick-shape").value;
    for (const button of document.querySelectorAll<HTMLButtonElement>("#shape-style-cards .style-card")) {
      const canvas = button.querySelector("canvas");
      if (!canvas) continue;
      if (button.dataset.value === "filled") paintStyleCanvas(canvas, filledShapeImage(kind));
      else {
        const lines = kind === "circle" ? circleOutline(40) : kind === "triangle" ? triangleOutline(40) : rectangleBorder(40, 28);
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        ctx.fillStyle = "#f7f1e4";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        drawPolylinePreview(ctx, lines, 40, kind === "rect" ? 28 : 40, canvas.width, canvas.height);
      }
    }
  }
}

function filledShapeImage(kind: string): { data: Uint8ClampedArray; width: number; height: number } {
  const width = 160;
  const height = kind === "rect" ? 112 : 160;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#111";
  if (kind === "circle") {
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 62, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "triangle") {
    ctx.beginPath();
    ctx.moveTo(width / 2, 12);
    ctx.lineTo(width - 12, height - 12);
    ctx.lineTo(12, height - 12);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillRect(16, 16, width - 32, height - 32);
  }
  const image = ctx.getImageData(0, 0, width, height);
  return { data: image.data, width, height };
}

function scheduleDesignRefresh(): void {
  window.clearTimeout(designEditTimer);
  designEditTimer = window.setTimeout(() => {
    noteDesignEdited();
    refreshDesignPreview();
  }, 60);
}

function designSize(): { width: number; height: number } {
  if (designLines) return { width: designLines.width, height: designLines.height };
  if (designImage) return { width: designImage.width, height: designImage.height };
  return { width: placement.widthMm || 40, height: placement.heightMm || 40 };
}

const DISCLAIMER_KEY = "robotdriver-disclaimer";
const MOCK_TUTORIAL_KEY = "robotdriver-mock-tutorial";

function disclaimerAccepted(): boolean {
  try { return localStorage.getItem(DISCLAIMER_KEY) === "1"; } catch { return false; }
}

function showDisclaimer(after?: () => void): void {
  const sheet = $("disclaimer-sheet");
  const box = $<HTMLInputElement>("disclaimer-accept");
  const go = $<HTMLButtonElement>("disclaimer-continue");
  box.checked = disclaimerAccepted();
  go.disabled = !box.checked;
  sheet.classList.remove("hidden");
  $("sheet-backdrop").classList.remove("hidden");
  box.onchange = () => { go.disabled = !box.checked; };
  go.onclick = () => {
    if (!box.checked) return;
    try { localStorage.setItem(DISCLAIMER_KEY, "1"); } catch { /* Storage can be blocked. */ }
    sheet.classList.add("hidden");
    $("sheet-backdrop").classList.add("hidden");
    after?.();
  };
}

let cautionAction: (() => void) | null = null;

function showCaution(text: string, tone: "caution" | "error" = "caution"): void {
  const sheet = $("caution-sheet");
  if (!sheet.classList.contains("hidden") && $("caution-text").textContent === text) return;
  sheet.dataset.tone = tone;
  $("caution-kicker").textContent = tone === "error" ? "Error" : "Caution";
  $("caution-title").textContent = tone === "error" ? "Something needs attention" : "Please check this";
  $("caution-text").textContent = text;
  const action = $("caution-action");
  const wantsConnect = /connect/i.test(text);
  action.classList.toggle("hidden", !wantsConnect);
  action.textContent = "Connect";
  cautionAction = wantsConnect ? () => { offerConnectPopup("Connect the arm to continue."); } : null;
  sheet.classList.remove("hidden");
  $("sheet-backdrop").classList.remove("hidden");
}

function hideCaution(): void {
  $("caution-sheet").classList.add("hidden");
  const connectOpen = !document.getElementById("connect-sheet")?.classList.contains("hidden");
  if ($("disclaimer-sheet").classList.contains("hidden") && !connectOpen) $("sheet-backdrop").classList.add("hidden");
  cautionAction = null;
}

async function confirmAction(text: string): Promise<boolean> {
  const dialog = $<HTMLDialogElement>("confirm");
  $("confirm-text").textContent = text;
  dialog.showModal();
  const value = await new Promise<string>((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true });
  });
  return value === "ok";
}

const INTERACTIVE_TIMEOUT_MS = 4000;

function showBusyBanner(detail: string, hint = ""): void {
  $("busy-banner").classList.remove("hidden");
  $("busy-text").textContent = detail;
  $("busy-hint").textContent = hint;
}

function timedChipKey(): string {
  return `huenit-timed-chip:${rememberedBleDevice()?.id || "bluetooth"}`;
}

function showTimedChip(): void {
  const chip = document.getElementById("timed-chip");
  if (!chip) return;
  if (localStorage.getItem(timedChipKey()) === "1") {
    chip.classList.add("hidden");
    return;
  }
  chip.classList.remove("hidden");
}

function hideTimedChip(): void {
  document.getElementById("timed-chip")?.classList.add("hidden");
}

function showArmFailure(error: unknown, fallback: string): void {
  const message = error instanceof Error ? error.message : fallback;
  const kind = classifyArmFailure(message);
  if (kind === "bluetooth-disconnected" || lastLink === "ble" && /disconnect|gatt/i.test(message)) {
    linkPhase = session.isOpen ? "reconnecting" : "disconnected";
    setLaserState("Laser unknown");
    showBusyBanner("Bluetooth disconnected.", BLUETOOTH_DISCONNECTED_HINT);
    updatePill();
    return;
  }
  if (kind === "no-reply") {
    if (lastLink === "ble" && session.isOpen) {
      enableBleNoAck();
      showTimedChip();
      return;
    }
    showBusyBanner("No reply from the arm.", NO_REPLY_HINT);
    return;
  }
  showBusyBanner(message, "");
}

function hideBusyBanner(): void {
  $("busy-banner").classList.add("hidden");
}

function replyText(lines: readonly string[] | undefined, fallback: string): string {
  const text = (lines ?? []).map((line) => line.trim()).filter(Boolean).join(" | ");
  return text || fallback;
}

async function sendLines(lines: string[], timeoutMs?: number, checkReach = true): Promise<string[]> {
  return withMotion((token) => sendLinesNow(lines, timeoutMs, token, checkReach));
}

async function sendLinesNow(lines: string[], timeoutMs: number | undefined, token: number, checkReach = true): Promise<string[]> {
  const replies: string[] = [];
  const moving = lines.some((line) => /^G0\b|^G1\b|^M400\b/i.test(line.trim()));
  if (moving) {
    motionBusy = true;
    updateStopButton();
  }
  try {
    let absolute = true;
    for (const line of lines) {
      assertMotionAlive(token);
      if (/^G90\b/i.test(line.trim())) absolute = true;
      if (checkReach) guardMotionLine(line, absolute);
      else assertAbsoluteMotionLine(line, absolute);
      try {
        const result = await session.command(line, timeoutMs ?? timeoutForCommand(line));
        noteMotionLine(line, absolute);
        replies.push(...result.lines);
      } catch (error) {
        if (error instanceof MotionDiscarded || (error instanceof Error && /discarded/i.test(error.message))) throw error;
        showArmFailure(error, `No ok after ${line}`);
        throw error;
      }
    }
    hideBusyBanner();
    return replies;
  } finally {
    if (moving) {
      motionBusy = false;
      updateStopButton();
    }
  }
}

async function testConnection(): Promise<void> {
  if (!session.isOpen) {
    $("test-status").textContent = lastLink === "ble" ? BLUETOOTH_DISCONNECTED_HINT : "Connect the arm first.";
    if (lastLink === "ble") showBusyBanner("Bluetooth disconnected.", BLUETOOTH_DISCONNECTED_HINT);
    return;
  }
  if (lastLink === "ble" || !session.repliesExpected) {
    $("test-status").textContent = lastLink === "ble" ? "Testing Bluetooth writes…" : "Testing the connection…";
    const bytesBefore = session.receivedBytes;
    const notesBefore = blePort?.notificationCount ?? 0;
    try {
      await session.command("M115", INTERACTIVE_TIMEOUT_MS);
    } catch (error) {
      const message = error instanceof Error ? error.message : "no reply";
      if (/disconnect|gatt/i.test(message)) {
        showArmFailure(error, "no reply");
        $("test-status").textContent = `Test failed: ${message}`;
        return;
      }
    }
    if (!session.repliesExpected) await new Promise((resolve) => setTimeout(resolve, 500));
    const sawReply = session.receivedBytes > bytesBefore || (blePort?.notificationCount ?? 0) > notesBefore;
    if (!sawReply && (session.receivedBytes === 0 || !session.repliesExpected)) {
      if (lastLink === "ble") enableBleNoAck();
      else session.setNoAck(true);
      showTimedChip();
      const timed = bleReplySummary();
      $("test-status").textContent = timed;
      const diag = document.getElementById("diag-test-status");
      if (diag) diag.textContent = timed;
      refreshBleDiagnostics();
      renderPose();
      return;
    }
    if (sawReply) session.setNoAck(false);
    if (lastLink === "ble") $("test-status").textContent = bleReplySummary();
  }
  $("test-status").textContent = "Testing the connection…";
  try {
    const firmware = await session.command("M115", INTERACTIVE_TIMEOUT_MS);
    const pose = await session.command(CMD_QUERY_POSE_ALT, INTERACTIVE_TIMEOUT_MS);
    hideBusyBanner();
    const ok = lastLink === "ble" || !session.repliesExpected
      ? `Connection looks good. The arm answered and the position was read. ${bleReplySummary()}`
      : "Connection looks good. The arm answered and the position was read.";
    $("test-status").textContent = ok;
    const diag = document.getElementById("diag-test-status");
    if (diag) diag.textContent = ok;
    logLine(`Test ${replyText(firmware.lines, "ok")} · ${replyText(pose.lines, "ok")}`);
  } catch (error) {
    const lines = error instanceof CommandError ? error.lines : [];
    const message = error instanceof Error ? error.message : "no reply";
    showArmFailure(error, "no reply");
    const failed = lastLink === "ble" || !session.repliesExpected
      ? `Test failed: ${message}. Raw reply: ${replyText(lines, "none")}. ${bleReplySummary()}`
      : `Test failed: ${message}. Raw reply: ${replyText(lines, "none")}`;
    $("test-status").textContent = failed;
    const diag = document.getElementById("diag-test-status");
    if (diag) diag.textContent = failed;
  }
}

function enableBleNoAck(): void {
  session.setNoAck(true);
  setLink("Bluetooth connected");
  showTimedChip();
}

function bleReplySummary(): string {
  const notes = blePort?.notificationCount ?? 0;
  const bytes = session.receivedBytes;
  const logHasNotify = /(?:^|\n)notify [1-9]\d* bytes/.test(bleDiagnosticLog());
  if (bytes > 0 || notes > 0 || logHasNotify) {
    return `Bluetooth replies: yes. Diagnostics log: ${notes} notification${notes === 1 ? "" : "s"}, ${bytes} byte${bytes === 1 ? "" : "s"} received.`;
  }
  return "Bluetooth replies: none. The diagnostics log shows no notifications. Jog uses timed mode and does not wait for ok.";
}

function usbOnlyNote(): string | null {
  if (lastLink === "ble" && !session.repliesExpected) {
    return "USB only. Bluetooth can stream timed moves, but position reads, hardware checks, camera snapshots, touch-off, and full corner registration need USB arm. Quick re-locate uses the estimated position.";
  }
  return null;
}

function cameraRunSelected(): boolean {
  const box = document.getElementById("camera-run") as HTMLInputElement | null;
  return bridgeEnabled() && !!box?.checked;
}

function syncCameraRunDefault(): void {
  const box = document.getElementById("camera-run") as HTMLInputElement | null;
  const wrap = document.getElementById("camera-run-wrap");
  if (wrap) wrap.classList.toggle("hidden", !bridgeEnabled());
  if (!box) return;
  if (!bridgeEnabled()) {
    box.checked = false;
    return;
  }
  if (lastLink === "ble") box.checked = !session.repliesExpected;
  if (lastLink === "usb") box.checked = false;
  if (lastLink === "mock") {
    wrap?.classList.remove("hidden");
    box.checked = true;
  }
}

async function laserOff(reason: string): Promise<void> {
  watchdog.stop();
  laser = emptyLaser();
  setLaserState(session.isOpen ? "Laser off" : lastLink === "ble" ? "Laser unknown" : "Laser off");
  if (!session.isOpen) return;
  try {
    for (const command of laserOffCommands()) await session.command(command, 5000);
  } catch {
    logLine(`! Laser off failed after ${reason}`);
  }
}

async function connectPort(
  port: WebSerialPort | MockArmPort | BluetoothSerialPort | FtdiPort,
  label: string,
  kind: "usb" | "ble" | "mock",
): Promise<void> {
  intentionalClose = false;
  if ("open" in port) await port.open();
  await session.attach(port);
  lastLink = kind;
  if (port instanceof MockArmPort && !port.replies) session.setNoAck(true);
  poseEstimated = true;
  poseUncertain = true;
  showPoseConfirm(true);
  reloadCalibration();
  beginSession();
  syncCameraRunDefault();
  linkPhase = "connected";
  updateStopButton();
  renderPose();
  delete document.documentElement.dataset.fault;
  lastHeartbeat = 0;
  $("disconnect").removeAttribute("disabled");
  $("disconnect").classList.remove("hidden");
  setLink(label);
  hideBusyBanner();
  refreshBlePermissionUi();
  if (kind !== "ble" && !(port instanceof MockArmPort && !port.replies)) hideTimedChip();
  try {
    if (kind === "ble") {
      session.setNoAck(false);
      const replied = port instanceof BluetoothSerialPort ? await port.probeForReplies() : false;
      if (replied || session.receivedBytes > 0) {
        session.setNoAck(false);
        syncCameraRunDefault();
        await sendLines(["G21", "G90", "M115", CMD_QUERY_POSE], INTERACTIVE_TIMEOUT_MS);
        if (!(await syncPoseFromArm())) markPoseUncertain();
      } else {
        enableBleNoAck();
        syncCameraRunDefault();
        await sendLines(["G21", "G90"], INTERACTIVE_TIMEOUT_MS);
        showTimedChip();
        markPoseUncertain("Bluetooth sent no position reply. Jogs stay blocked until you confirm the shown position matches the arm.");
      }
      await queueJogMotion();
      renderPose();
      afterArmConnected(kind);
      return;
    }
    if (kind === "usb") {
      try {
        if (lastLink !== "ble") await session.command(CMD_ENABLE_BLUETOOTH, INTERACTIVE_TIMEOUT_MS);
      } catch (error) {
        logLine(`! ${error instanceof Error ? error.message : "M1711 was not acknowledged"}`);
      }
    }
    await sendLines(["G21", "G90", "M115", CMD_QUERY_POSE], INTERACTIVE_TIMEOUT_MS);
    if (!(await syncPoseFromArm())) markPoseUncertain();
    await queueJogMotion();
  } catch (error) {
    logLine(`! ${error instanceof Error ? error.message : "Handshake failed"}`);
    showArmFailure(error, "Handshake failed");
  }
  if (poseUncertain) poseEstimated = true;
  else if (session.repliesExpected) lastConfirmedPose = { ...currentPose };
  renderPose();
  updateStopButton();
  afterArmConnected(kind);
}

function bindBlePort(port: BluetoothSerialPort): void {
  blePort = port;
  port.onLinkState((state, reason) => {
    refreshBleDiagnostics();
    if (state === "reconnecting") {
      linkPhase = "reconnecting";
      haltMotion(reason || "Bluetooth disconnected");
      noteBluetoothDrop();
      setLaserState("Laser unknown");
      setLink("Bluetooth reconnecting…");
      showBusyBanner("Bluetooth disconnected.", BLUETOOTH_DISCONNECTED_HINT);
      updatePill();
      return;
    }
    if (state === "disconnected") {
      linkPhase = "disconnected";
      setLaserState("Laser unknown");
      setLink(BLUETOOTH_DISCONNECTED_HINT);
      updatePill();
      return;
    }
    if (state === "connected" && session.isOpen) {
      linkPhase = "connected";
      delete document.documentElement.dataset.fault;
      setLink(`Bluetooth: ${rememberedBleDevice()?.name || "HUENIT"}`);
      hideBusyBanner();
      updatePill();
    }
  });
  port.onReconnected(() => {
    void (async () => {
      if (!session.isOpen) return;
      try {
        if (lastLink !== "ble") await session.command(CMD_ENABLE_BLUETOOTH, INTERACTIVE_TIMEOUT_MS);
      } catch (error) {
        logLine(`! ${error instanceof Error ? error.message : "M1711 was not acknowledged"}`);
      }
      await laserOff("bluetooth reconnect");
      markPoseUncertain("Bluetooth reconnected. Jogs stay blocked until the arm reports XYZ, or you confirm the shown position matches the arm.");
      if (session.repliesExpected) await syncPoseFromArm();
    })();
  });
}

function refreshBleDiagnostics(): void {
  const box = document.getElementById("ble-diag-out");
  if (!box) return;
  const scan = blePort?.scan?.length
    ? formatBleScan(blePort.deviceName, blePort.scan)
    : lastBleScanText || "No services listed yet. Connect Bluetooth or scan.";
  box.textContent = `${scan}\n\n${bleDiagnosticLog() || "No Bluetooth events yet."}`;
}

function showAllowBluetooth(show: boolean): void {
  const button = document.getElementById("allow-ble");
  if (!button) return;
  button.classList.toggle("hidden", !show);
  button.classList.toggle("primary", show);
}

function refreshBlePermissionUi(): void {
  const remembered = rememberedBleDevice();
  const reconnect = document.getElementById("reconnect-ble");
  if (reconnect) reconnect.textContent = remembered ? `Reconnect to ${remembered.name}` : "Reconnect Bluetooth";
  if (blePort?.connected) showAllowBluetooth(false);
}

function noteBleFailure(error: unknown): void {
  const message = explainBleError(error);
  setLink(message);
  showAllowBluetooth(true);
  logLine(`! ${message}`);
}

async function connectChosenBluetooth(): Promise<void> {
  if (!bluetoothSupported()) {
    setLink("This browser does not support Web Bluetooth. Use Chrome on Android or desktop Chrome/Edge.");
    return;
  }
  try {
    const port = new BluetoothSerialPort();
    bindBlePort(port);
    const name = await port.connect();
    await connectPort(port, `Bluetooth: ${name}`, "ble");
    showAllowBluetooth(false);
    showBleScanConnect(false);
  } catch (error) {
    noteBleFailure(error);
  }
}

async function autoReconnect(reason?: string): Promise<void> {
  if (reconnecting || intentionalClose || lastLink === "mock" || !lastLink) return;
  reconnecting = true;
  linkPhase = "reconnecting";
  updatePill();
  for (let attempt = 1; attempt <= 3; attempt++) {
    setLink(`Link dropped${reason ? `: ${reason}` : ""}. Reconnecting (${attempt}/3)…`);
    await new Promise((resolve) => setTimeout(resolve, 700 * attempt));
    try {
      if (lastLink === "ble") {
        const port = new BluetoothSerialPort();
        bindBlePort(port);
        const name = await port.reconnectRemembered();
        if (!name) {
          showAllowBluetooth(true);
          continue;
        }
        await connectPort(port, `Bluetooth reconnected: ${name}`, "ble");
        await laserOff("reconnect");
        reconnecting = false;
        return;
      }
      if (lastLink === "usb") {
        const ports = await previouslyGrantedPorts();
        const serialPort = ports[0];
        if (!serialPort) {
          const usb = await previouslyGrantedArmUsb();
          if (!usb) continue;
          const baud = rememberedUsb()?.baud ?? (Number(baudSelect.value) || 115200);
          await connectPort(new FtdiPort(usb, baud), `USB phone reconnected at ${baud} baud`, "usb");
          await laserOff("reconnect");
          reconnecting = false;
          return;
        }
        const baud = rememberedUsb()?.baud ?? Number(baudSelect.value);
        await connectPort(new WebSerialPort(serialPort, baud), `USB reconnected at ${baud} baud`, "usb");
        await laserOff("reconnect");
        reconnecting = false;
        return;
      }
    } catch (error) {
      logLine(`! Reconnect failed: ${error instanceof Error ? error.message : "unknown"}`);
    }
  }
  reconnecting = false;
  linkPhase = "disconnected";
  setLaserState(lastLink === "ble" ? "Laser unknown" : "Laser off");
  setLink(
    lastLink === "ble"
      ? `${BLUETOOTH_DISCONNECTED_HINT} If Chrome asks for permission, tap Allow Bluetooth.`
      : "Disconnected. Laser off could not be confirmed after the dropout. Reconnect and check the arm.",
  );
  if (lastLink === "ble") showAllowBluetooth(true);
  updatePill();
}

$("connect").addEventListener("click", () => {
  void (async () => {
    try {
      const serialPort = await requestArmPort($<HTMLInputElement>("show-all-ports").checked);
      const baud = Number(baudSelect.value);
      rememberUsb(baud);
      await connectPort(new WebSerialPort(serialPort, baud), `USB serial at ${baud} baud`, "usb");
    } catch (error) {
      setLink(error instanceof Error ? error.message : "Could not open the serial port");
    }
  })();
});

$("connect-usb-phone").addEventListener("click", () => {
  void (async () => {
    if (!webUsbSupported()) {
      setLink("USB arm needs Chrome on Android and a USB-C cable to the arm.");
      return;
    }
    try {
      const device = await requestArmUsbDevice();
      const baud = Number(baudSelect.value) || 115200;
      await connectPort(new FtdiPort(device, baud), `USB phone at ${baud} baud`, "usb");
    } catch (error) {
      setLink(error instanceof Error ? error.message : "Could not open the arm over USB");
    }
  })();
});

$("reconnect-usb").addEventListener("click", () => {
  void (async () => {
    try {
      const ports = await previouslyGrantedPorts();
      const serialPort = ports[0];
      if (!serialPort) {
        const usb = await previouslyGrantedArmUsb();
        if (usb) {
          const baud = rememberedUsb()?.baud ?? (Number(baudSelect.value) || 115200);
          await connectPort(new FtdiPort(usb, baud), `USB phone at ${baud} baud`, "usb");
          return;
        }
        setLink("No remembered USB port yet. Connect USB once and allow the port.");
        return;
      }
      const baud = rememberedUsb()?.baud ?? Number(baudSelect.value);
      baudSelect.value = String(baud);
      await connectPort(new WebSerialPort(serialPort, baud), `USB serial at ${baud} baud`, "usb");
    } catch (error) {
      setLink(error instanceof Error ? error.message : "USB reconnect failed");
    }
  })();
});

function requestLiveMode(): void {
  stayInMockUntilLive = false;
  if (realHardwareOpen()) {
    refreshHomeMode();
    return;
  }
  liveConnectRequested = true;
  refreshHomeMode();
  offerConnectPopup("Live uses the real HUENIT. Connect the arm.");
}

function startMockMode(): void {
  liveConnectRequested = false;
  const camera = new URLSearchParams(location.search).get("mockCamera");
  const mode = camera === "missing" || camera === "silent" || camera === "bridge" ? camera : "stock";
  mockPicture = mode !== "missing" && mode !== "silent";
  const noreply = new URLSearchParams(location.search).get("mockLink") === "ble-noreply";
  void connectPort(new MockArmPort(mode, !noreply), noreply ? "Mock mode is on. This practice link sends no replies." : "Mock mode is on. The pretend arm and camera stay on this phone.", "mock").then(() => {
    if (noreply) showTimedChip();
    if (mode === "bridge") {
      const box = document.getElementById("use-bridge") as HTMLInputElement | null;
      if (box) box.checked = true;
      syncCameraRunDefault();
    }
    refreshHomeMode();
  });
  if (noreply) showTimedChip();
}

$("mock").addEventListener("click", () => startMockMode());
$("mode-mock")?.addEventListener("click", () => startMockMode());
$("mode-real")?.addEventListener("click", () => requestLiveMode());
$("mode-pill")?.addEventListener("click", () => {
  if (realHardwareOpen()) {
    stayInMockUntilLive = true;
    liveConnectRequested = false;
    startMockMode();
    return;
  }
  requestLiveMode();
});
$("live-switch-yes")?.addEventListener("click", () => {
  closeLiveSwitch();
  stayInMockUntilLive = false;
  liveConnectRequested = true;
  void preferRealArm();
});
$("live-switch-stay")?.addEventListener("click", () => {
  stayInMockUntilLive = true;
  liveConnectRequested = false;
  closeLiveSwitch();
});
$("live-switch-sheet")?.addEventListener("click", (event) => {
  if (event.target !== event.currentTarget) return;
  stayInMockUntilLive = true;
  liveConnectRequested = false;
  closeLiveSwitch();
});
$("connect-sheet")?.addEventListener("click", (event) => {
  if (event.target !== event.currentTarget) return;
  closeConnectPopup();
});
$("link-chip")?.addEventListener("click", () => {
  if (realHardwareOpen()) openConnectPopup("The arm is connected.");
  else if (mockHardwareOpen()) openConnectPopup("Mock is on. Connect the real arm when you want Live.");
  else offerConnectPopup("Connect the arm.");
});
$("connect-sheet-close")?.addEventListener("click", () => closeConnectPopup());
$("connect-usb-arm")?.addEventListener("click", () => { void connectUsbArm(); });
$("caution-ok")?.addEventListener("click", () => hideCaution());
$("caution-action")?.addEventListener("click", () => {
  const run = cautionAction;
  hideCaution();
  run?.();
});

$("bluetooth").addEventListener("click", () => {
  void connectChosenBluetooth();
});
$("ble-other-arm").addEventListener("click", () => {
  void connectChosenBluetooth();
});
$("allow-ble").addEventListener("click", () => {
  void connectChosenBluetooth();
});

$("reconnect-ble").addEventListener("click", () => {
  void (async () => {
    if (!bluetoothSupported()) {
      setLink("This browser does not support Web Bluetooth.");
      return;
    }
    try {
      const port = new BluetoothSerialPort();
      bindBlePort(port);
      const name = await port.reconnectRemembered();
      if (!name) {
        const remembered = rememberedBleDevice();
        showAllowBluetooth(true);
        setLink(
          remembered
            ? `Remembered ${remembered.name}, but Chrome needs permission again. Tap Allow Bluetooth and choose ${remembered.name}.`
            : "No remembered Bluetooth arm yet. Tap Allow Bluetooth and choose HUENIT_xxxx.",
        );
        return;
      }
      await connectPort(port, `Bluetooth: ${name}`, "ble");
      showAllowBluetooth(false);
    } catch (error) {
      noteBleFailure(error);
    }
  })();
});

async function runBleScan(targetId: "ble-scan-out" | "ble-diag-out"): Promise<void> {
  const statusId = targetId === "ble-scan-out" ? "ble-scan-status" : "ble-scan-status-tools";
  const status = document.getElementById(statusId);
  try {
    const result = await scanBluetoothDevice(blePort);
    const text = formatBleScan(result.name, result.rows);
    lastBleScanText = text;
    $(targetId).textContent = text;
    if (status) status.textContent = bleScanStatusText(result);
    showBleScanConnect(!result.stayedConnected);
    refreshBleDiagnostics();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bluetooth scan failed";
    if (status) status.textContent = message;
    if (targetId === "ble-scan-out") $(targetId).textContent = message;
    showBleScanConnect(false);
    refreshBleDiagnostics();
  }
}

function showBleScanConnect(show: boolean): void {
  for (const id of ["ble-scan-connect", "ble-scan-connect-tools"]) {
    document.getElementById(id)?.classList.toggle("hidden", !show);
  }
}

$("ble-scan").addEventListener("click", () => void runBleScan("ble-scan-out"));
$("ble-scan-tools").addEventListener("click", () => void runBleScan("ble-diag-out"));
$("ble-scan-connect").addEventListener("click", () => {
  void connectChosenBluetooth();
});
$("ble-scan-connect-tools").addEventListener("click", () => {
  void connectChosenBluetooth();
});
let diagCopyToastTimer = 0;

function showDiagCopiedToast(): void {
  const toast = document.getElementById("diag-copy-toast");
  if (!toast) return;
  toast.classList.remove("hidden");
  window.clearTimeout(diagCopyToastTimer);
  diagCopyToastTimer = window.setTimeout(() => toast.classList.add("hidden"), 1200);
}

async function copyDiagEntry(text: string): Promise<void> {
  const value = text.trim();
  if (!value || value === "No report yet." || value === "No detail yet." || value === "No setup details yet.") return;
  const toast = document.getElementById("diag-copy-toast");
  try {
    await navigator.clipboard.writeText(value);
    if (toast) toast.textContent = "Copied";
  } catch {
    if (toast) toast.textContent = "Copy failed";
  }
  showDiagCopiedToast();
}

function bindDiagEntryCopy(id: string): void {
  const node = document.getElementById(id);
  if (!node) return;
  node.addEventListener("click", () => {
    void copyDiagEntry(node.textContent || "");
  });
}

bindDiagEntryCopy("diag-report-out");
bindDiagEntryCopy("diag-report-detail");
bindDiagEntryCopy("setup-detail-log");
bindDiagEntryCopy("camera-heap-log");
$("ble-diag-refresh").addEventListener("click", () => refreshBleDiagnostics());
$("ble-perm-check").addEventListener("click", () => {
  void bluetoothPermissionReport().then((text) => {
    $("ble-perm-out").textContent = text;
  });
});
refreshBlePermissionUi();
$("ble-diag-share").addEventListener("click", () => {
  void (async () => {
    refreshBleDiagnostics();
    const text = $("ble-diag-out").textContent || bleDiagnosticLog() || "No Bluetooth events yet.";
    try {
      if (navigator.share) await navigator.share({ title: "Bluetooth log", text });
      else {
        await navigator.clipboard.writeText(text);
        $("ble-diag-share").textContent = "Copied";
        window.setTimeout(() => {
          $("ble-diag-share").textContent = "Share log";
        }, 1200);
      }
    } catch {
      $("ble-diag-out").textContent = `${text}\n\nShare failed. Copy the log instead.`;
    }
  })();
});
$("ble-diag-clear").addEventListener("click", () => {
  clearBleDiagnostics();
  refreshBleDiagnostics();
  const status = document.getElementById("ble-scan-status-tools");
  if (status) status.textContent = "Bluetooth log cleared on this device.";
});
$("ble-listen").addEventListener("click", () => {
  void (async () => {
    $("ble-listen-form").classList.remove("hidden");
    $("ble-listen-status").classList.remove("hidden");
    if (!blePort?.connected) {
      $("ble-listen-status").textContent = "Connect Bluetooth first. Listen does not open a second connection.";
      return;
    }
    try {
      await blePort.resubscribeNotifications();
      $("ble-listen-status").textContent = "Listening. Every notification byte is added to the log. Only M115 can be sent from here.";
      refreshBleDiagnostics();
    } catch (error) {
      $("ble-listen-status").textContent = error instanceof Error ? error.message : "Listen could not subscribe.";
    }
  })();
});
$("ble-listen-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void (async () => {
    const command = $<HTMLInputElement>("ble-listen-cmd").value.trim() || "M115";
    if (!listenCommandAllowed(command)) {
      $("ble-listen-status").textContent = "Listen sends only M115. That query does not move the arm.";
      return;
    }
    if (!blePort?.connected) {
      $("ble-listen-status").textContent = "Connect Bluetooth first. Listen does not open a second connection.";
      return;
    }
    if (motionBusy || cameraJobRunning || streamer.currentStatus === "running" || jogHoldActive) {
      $("ble-listen-status").textContent = "Wait until the arm is idle before sending M115.";
      return;
    }
    try {
      await blePort.write(new TextEncoder().encode("M115\n"));
      $("ble-listen-status").textContent = "Sent M115. Watch the log for notification bytes.";
      refreshBleDiagnostics();
    } catch (error) {
      $("ble-listen-status").textContent = error instanceof Error ? error.message : "M115 was not sent.";
    }
  })();
});
$("ble-diag-copy").addEventListener("click", () => {
  void (async () => {
    refreshBleDiagnostics();
    const text = $("ble-diag-out").textContent || bleDiagnosticLog();
    try {
      await navigator.clipboard.writeText(text);
      $("ble-diag-copy").textContent = "Copied";
      window.setTimeout(() => {
        $("ble-diag-copy").textContent = "Copy log";
      }, 1200);
    } catch {
      $("ble-diag-out").textContent = `${text}\n\nCopy failed. Select the log and copy it manually.`;
    }
  })();
});
$("banner-dismiss").addEventListener("click", () => hideBusyBanner());
$("timed-dismiss").addEventListener("click", () => {
  localStorage.setItem(timedChipKey(), "1");
  hideTimedChip();
});
$("banner-reconnect").addEventListener("click", () => {
  hideBusyBanner();
  if (lastLink === "usb") $("reconnect-usb").click();
  else $("reconnect-ble").click();
});
onBleDiagnostics(() => refreshBleDiagnostics());

$("disconnect").addEventListener("click", () => {
  void (async () => {
    intentionalClose = true;
    jogEpoch += 1;
    heldJog.clear();
    jogReleaseRequested = true;
    motion.discard();
    streamer.stop();
    session.dropQueued("disconnect");
    await laserOff("disconnect");
    appliedJogFeel = null;
    await session.detach();
    linkPhase = "offline";
    reloadCalibration();
    setLink("Not connected");
    $("disconnect").setAttribute("disabled", "true");
    $("disconnect").classList.add("hidden");
    updatePill();
    refreshHomeMode();
    updateStopButton();
  })();
});

async function emergencyStop(): Promise<void> {
  document.documentElement.dataset.fault = "1";
  updateAppState();
  const cancelledCameraJob = cameraJobRunning;
  heldJog.clear();
  jogGesture.clear();
  jogPointers.clear();
  jogReleaseRequested = true;
  jogHoldActive = false;
  jogLoop = null;
  jogEpoch += 1;
  window.clearTimeout(jogHoldTimer);
  motion.discard();
  streamer.stop();
  session.dropQueued("Stopped");
  blePort?.abandonHungWrites();
  watchdog.stop();
  cameraJobRunning = false;
  focusPauseCancelled = true;
  focusPauseWait?.();
  focusPauseWait = null;
  document.getElementById("focus-pause-bar")?.classList.add("hidden");
  if (!session.isOpen) {
    laser = emptyLaser();
    setLaserState("Laser off");
    return;
  }
  try {
    // Laser off and motion stop go to the arm directly. Camera cancel is a second write.
    for (const command of cameraJobStopLines()) await session.command(command, 3000);
  } catch {
    try {
      for (const command of laserOffCommands()) await session.command(command, 3000);
      await session.command(CMD_QUICKSTOP, 3000);
    } catch {
      try {
        await session.command(CMD_HALT, 3000);
      } catch {
        logLine("! Stop command was not acknowledged");
      }
    }
  }
  laser = emptyLaser();
  setLaserState("Laser off");
  motionBusy = false;
  updateStopButton();
  const progress = document.getElementById("progress-text");
  if (progress) {
    progress.textContent = cancelledCameraJob
      ? "Stopped. Laser off, and the camera job was cancelled."
      : t("stop.done");
  }
  const confirm = document.getElementById("stop-confirm");
  if (confirm && !cancelledCameraJob) {
    confirm.textContent = t("stop.done");
    confirm.classList.remove("hidden");
  }
}

$("estop").addEventListener("click", () => void emergencyStop());
$("stop").addEventListener("click", () => void emergencyStop());

function updateEstimate(): void {
  if (!commands.length) {
    $("time-estimate").textContent = "Job time appears after the job is prepared.";
    $("run-meta").textContent = "Drop a job file here.";
    return;
  }
  const estimate = estimateJobSeconds(commands);
  jobSeconds = estimate.seconds;
  const passes = countPasses(gcodeText);
  const text = `About ${formatDuration(estimate.seconds)} · ${estimate.moves} moves · ${passes} pass${passes === 1 ? "" : "es"}`;
  $("time-estimate").textContent = text;
  $("run-meta").textContent = `${sourceName}: ${commands.length} commands. ${text}.`;
}

function loadGcode(text: string, name: string): void {
  const margin = workpieceArmOutline.length >= 3 ? Math.max(3, num("margin") || 0) : 0;
  const clipped = workpieceArmOutline.length >= 3 ? clipLaserGcode(text, workpieceArmOutline, margin) : text;
  const rewritten = rewriteLaserGcode(clipped, num("power") || 70);
  const parsed = parseGcode(rewritten);
  commands = parsed.commands;
  gcodeText = rewritten;
  sourceName = name;
  sourceText = rewritten;
  if (!designImage && !designLines) {
    gcodePreview = gcodeBurnPaths(rewritten);
    designEditor = "art";
  }
  if (parsed.warnings.length) $("file-meta").textContent = parsed.warnings.join(" ");
  if (/no safe burn area/.test(rewritten)) {
    $("run-meta").textContent = "The design could not be kept inside the workpiece. Move it inward or use a larger piece.";
    flowStatus("The design could not be kept inside the workpiece. Move it inward or use a larger piece.");
  }
  $("preview-code").textContent = parsed.commands.slice(0, 40).map((item) => item.command).join("\n");
  markDesignReady();
  updateEstimate();
  refreshPreview();
}

function layerDefaults(): { powerPercent: number; speedMmMin: number; passes: number } {
  return { powerPercent: num("power") || 70, speedMmMin: num("feed") || 1800, passes: num("passes") || 1 };
}

function refreshProjectList(): void {
  const select = document.getElementById("project-list") as HTMLSelectElement | null;
  if (!select) return;
  const projects = listProjects();
  select.innerHTML = projects.length
    ? projects.map((project) => `<option value="${project.id}">${project.name}</option>`).join("")
    : `<option value="">No saved projects</option>`;
}

function layoutPose(): MatPose {
  return matFit?.pose ?? defaultSampleMatPose().pose;
}

function centerOnMat(width: number, height: number): { x: number; y: number } {
  return { x: (MAT_WIDTH_MM - width) / 2, y: (MAT_HEIGHT_MM - height) / 2 };
}

function syncPlacementFromLayout(): void {
  if (!layoutDoc.objects.length) return;
  const box = canvasBounds(layoutDoc);
  const center = matMmToArm(layoutPose(), { x: box.minX + box.width / 2, y: box.minY + box.height / 2 });
  const selected = layoutDoc.objects.length === 1 ? layoutDoc.objects[0] : null;
  writePlacement({
    ...placementFromInputs(),
    centerX: center.x,
    centerY: center.y,
    widthMm: box.width,
    heightMm: box.height,
    rotationDeg: selected ? selected.rotationDeg : placementFromInputs().rotationDeg,
  });
}

function syncLayoutPreview(): void {
  const panel = document.getElementById("canvas-panel");
  panel?.classList.toggle("hidden", layoutDoc.objects.length === 0);
  document.getElementById("canvas-empty")?.classList.toggle("hidden", layoutDoc.objects.length > 0);
  const selected = layoutDoc.objects.find((object) => object.id === layoutDoc.selectedId) ?? null;
  const readout = document.getElementById("canvas-readout");
  if (readout) {
    if (!selected) readout.textContent = layoutDoc.objects.length ? "Tap an object to select it." : "No object selected.";
    else {
      const box = objectBounds(selected);
      readout.textContent = `${(box.maxX - box.minX).toFixed(1)} × ${(box.maxY - box.minY).toFixed(1)} mm · X ${box.minX.toFixed(1)} · Y ${box.minY.toFixed(1)} · ${selected.rotationDeg.toFixed(0)}°`;
    }
  }
  const many = layoutDoc.objects.length >= 2;
  for (const button of document.querySelectorAll<HTMLButtonElement>("#canvas-align button")) button.disabled = !many;
  document.getElementById("layer-editor")?.classList.toggle("hidden", !selected);
  if (selected) {
    $<HTMLInputElement>("layer-power").value = String(selected.powerPercent);
    $<HTMLInputElement>("layer-speed").value = String(selected.speedMmMin);
    $<HTMLInputElement>("layer-passes").value = String(selected.passes);
    $<HTMLInputElement>("layer-interval").value = String(selected.fillIntervalMm);
    $<HTMLInputElement>("layer-angle").value = String(selected.fillAngleDeg);
    $<HTMLInputElement>("layer-overscan").value = String(selected.overscanMm);
    $<HTMLInputElement>("layer-bidir").checked = selected.bidirectional;
    for (const button of document.querySelectorAll<HTMLButtonElement>("#layer-mode-seg button")) {
      button.classList.toggle("active", button.dataset.mode === selected.mode);
    }
  }
  layoutPanel?.draw();
}

function adoptVector(lines: Polyline[], width: number, height: number, name: string): void {
  if (syncingLayout || name === "focus-strip") return;
  const defaults = layerDefaults();
  if (addingAnother && layoutDoc.objects.length) {
    layoutHistory.push(layoutDoc);
    const spot = centerOnMat(width, height);
    const object = makeObject(name, lines, width, height, { ...defaults, x: spot.x + 8 * layoutDoc.objects.length, y: spot.y });
    layoutDoc.objects.push(object);
    layoutDoc.selectedId = object.id;
    addingAnother = false;
  } else if (layoutDoc.objects.length === 1 && layoutDoc.objects[0]) {
    const current = layoutDoc.objects[0];
    current.name = name;
    current.lines = lines;
    current.width = width;
    current.height = height;
  } else if (layoutDoc.objects.length > 1 && layoutDoc.selectedId) {
    const current = layoutDoc.objects.find((object) => object.id === layoutDoc.selectedId);
    if (current) {
      current.lines = lines;
      current.width = width;
      current.height = height;
      current.name = name;
    }
  } else {
    const spot = centerOnMat(width, height);
    layoutDoc = { objects: [makeObject(name, lines, width, height, { ...defaults, x: spot.x, y: spot.y })], selectedId: null };
    layoutDoc.selectedId = layoutDoc.objects[0]!.id;
  }
  if (layoutDoc.objects.length > 1) {
    syncingLayout = true;
    const flat = flattenCanvas(layoutDoc);
    designLines = flat;
    syncingLayout = false;
  }
  syncLayoutPreview();
}

function setDesignImage(image: { data: Uint8ClampedArray; width: number; height: number }, name: string): void {
  focusStripJob = false;
  powerLadderJob = false;
  if (!name.startsWith("qr:")) paperCutJob = false;
  if (addingAnother && layoutDoc.objects.length) {
    const traced = traceOutline(image.data, image.width, image.height, 150, 0);
    adoptVector(traced, image.width, image.height, name);
    designImage = null;
    designLines = flattenCanvas(layoutDoc);
    sourceKind = "svg";
    sourceName = name;
    noteDesignEdited();
    markDesignReady();
    drawView();
    return;
  }
  designImage = image;
  designLines = null;
  gcodePreview = null;
  sourceKind = "image";
  sourceName = name;
  sourceText = name;
  if (!name.startsWith("filled:") && !name.startsWith("qr:")) designEditor = "photo";
  adoptImageLayout(name);
  noteDesignEdited();
  markDesignReady();
  drawView();
}

function adoptImageLayout(name: string): void {
  if (syncingLayout) return;
  const size = designPreviewSize();
  const border = rectangleBorder(size.widthMm, size.heightMm);
  const defaults = { ...layerDefaults(), mode: "image" as LayerMode };
  if (layoutDoc.objects.length === 1 && layoutDoc.objects[0]?.mode === "image") {
    const current = layoutDoc.objects[0];
    current.name = name;
    current.lines = border;
    current.width = size.widthMm;
    current.height = size.heightMm;
    layoutDoc.selectedId = current.id;
  } else {
    const spot = centerOnMat(size.widthMm, size.heightMm);
    const object = makeObject(name, border, size.widthMm, size.heightMm, { ...defaults, x: spot.x, y: spot.y });
    layoutDoc = { objects: [object], selectedId: object.id };
  }
  syncLayoutPreview();
}

function setDesignLines(lines: Polyline[], width: number, height: number, name: string): void {
  if (name !== "focus-strip") {
    focusStripJob = false;
    if (!name.startsWith("snowflake:") && name !== "paper-test-square") paperCutJob = false;
  }
  if (name !== "power-ladder") powerLadderJob = false;
  designLines = { lines, width, height };
  designImage = null;
  gcodePreview = null;
  sourceKind = "svg";
  sourceName = name;
  sourceText = name;
  if (!name.startsWith("text:") && !name.startsWith("snowflake:") && name !== "circle" && name !== "triangle" && name !== "border" && name !== "paper-test-square") designEditor = "art";
  adoptVector(lines, width, height, name);
  noteDesignEdited();
  markDesignReady();
  drawView();
}

async function readFile(file: File): Promise<void> {
  focusStripJob = false;
  powerLadderJob = false;
  paperCutJob = false;
  const name = file.name;
  const meta = document.getElementById("file-meta");
  meta?.classList.add("skeleton");
  try {
    if (/\.(gcode|nc|txt|gco)$/i.test(name)) {
      const text = await file.text();
      if (!text.trim()) throw new Error(IMAGE_OPEN_ERROR);
      designImage = null;
      designLines = null;
      sourceKind = "gcode";
      noteDesignEdited();
      loadGcode(text, name);
      return;
    }
    if (/\.dxf$/i.test(name)) {
      sourceText = await file.text();
      const dxf = dxfToPolylines(sourceText);
      if (!dxf.lines.length) throw new Error("That drawing could not be opened. Try another DXF file.");
      setDesignLines(dxf.lines, dxf.width, dxf.height, name);
      return;
    }
    if (/\.svg$/i.test(name) || file.type === "image/svg+xml") {
      sourceText = await file.text();
      const svg = svgToPolylines(sourceText);
      if (!svg.lines.length) throw new Error("That drawing could not be opened. Try another SVG file.");
      setDesignLines(svg.lines, svg.width, svg.height, name);
      return;
    }
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    photoSource = { data: image.data, width: image.width, height: image.height };
    photoRotation = 0;
    photoCrop = { ...FULL_CROP };
    suggestedPhotoStyle = suggestPhotoStyle(photoSource);
    setPhotoStyle(suggestedPhotoStyle);
    designEditor = "photo";
    sourceKind = "image";
    sourceName = name;
    designLines = null;
    gcodePreview = null;
    applyPreparedPhoto();
    markDesignReady();
  } catch (error) {
    clearLoadedDesign();
    $("file-meta").textContent = error instanceof Error && error.message !== IMAGE_OPEN_ERROR && /drawing|SVG/i.test(error.message)
      ? error.message
      : IMAGE_OPEN_ERROR;
  } finally {
    meta?.classList.remove("skeleton");
  }
}

$("gcode-file").addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void readFile(file);
});
$("design-file").addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void readFile(file);
});
$("photo-camera").addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void readFile(file);
});
$("photo-gallery").addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void readFile(file);
});

function applyTextDesign(): void {
  const text = $<HTMLInputElement>("design-text").value.trim();
  if (!designTextReady(text)) {
    clearLoadedDesign();
    $("file-meta").textContent = EMPTY_TEXT_PROMPT;
    return;
  }
  if (textStyle === "filled") {
    void (async () => {
      await ensureFilledFonts();
      if ($<HTMLInputElement>("design-text").value.trim() !== text) return;
      const font = $<HTMLSelectElement>("filled-font").value as FilledFontId;
      if ($<HTMLInputElement>("text-arc")?.checked) {
        applyFilledArc(text, font);
        return;
      }
      setDesignImage(renderFilledText(text, font, Math.max(48, (num("text-size") || 8) * 10)), `filled:${text}`);
      $<HTMLSelectElement>("raster-mode").value = "threshold";
      for (const button of document.querySelectorAll<HTMLButtonElement>("[data-seg='raster-mode'] button")) {
        button.classList.toggle("active", button.dataset.value === "threshold");
      }
    })();
    return;
  }
  const size = num("text-size") || 8;
  const design = $<HTMLInputElement>("text-arc")?.checked
    ? arcTextPolylines(text, size, num("text-arc-radius") || 40)
    : textDesign(text, size);
  setDesignLines(design.lines, design.width, design.height, `text:${text}`);
}

function applyFilledArc(text: string, font: FilledFontId): void {
  const image = renderFilledText(text, font, Math.max(48, (num("text-size") || 8) * 10));
  const traced = traceOutline(image.data, image.width, image.height, 160, 0, { simplifyPx: 1.2 });
  const bent = arcPolylines(traced, image.width, image.height, num("text-arc-radius") || 40);
  setDesignLines(bent.lines, bent.width, bent.height, `text:${text}`);
}

function applyQrDesign(): void {
  const text = $<HTMLInputElement>("qr-text").value.trim();
  if (!designTextReady(text)) {
    clearLoadedDesign();
    $("file-meta").textContent = EMPTY_QR_PROMPT;
    return;
  }
  try {
    setDesignImage(qrRaster(text), `qr:${text}`);
    $<HTMLSelectElement>("raster-mode").value = "threshold";
    for (const button of document.querySelectorAll<HTMLButtonElement>("[data-seg='raster-mode'] button")) {
      button.classList.toggle("active", button.dataset.value === "threshold");
    }
  } catch (error) {
    clearLoadedDesign();
    $("file-meta").textContent = error instanceof Error ? error.message : "Could not build the QR code";
  }
}

function setQuickShape(shape: string, sizeMm: number): void {
  $<HTMLSelectElement>("quick-shape").value = shape;
  $<HTMLInputElement>("shape-size").value = String(sizeMm);
  for (const item of document.querySelectorAll<HTMLButtonElement>("[data-seg='quick-shape'] button")) {
    item.classList.toggle("active", item.dataset.value === shape);
  }
}

function applyShapeDesign(): void {
  const kind = $<HTMLSelectElement>("quick-shape").value;
  const size = Math.max(10, num("shape-size") || 40);
  if (shapeStyle === "filled") {
    setDesignImage(filledShapeImage(kind), `filled-shape:${kind}`);
    $<HTMLSelectElement>("raster-mode").value = "threshold";
    return;
  }
  if (kind === "circle") setDesignLines(circleOutline(size), size, size, "circle");
  else if (kind === "triangle") setDesignLines(triangleOutline(size), size, size, "triangle");
  else setDesignLines(rectangleBorder(size, size * 0.7), size, size * 0.7, "border");
}

function openDesignEditor(kind: "text" | "shape" | "qr" | "snowflake"): void {
  designEditor = kind;
  focusStripJob = false;
  powerLadderJob = false;
  if (kind !== "snowflake") paperCutJob = false;
  document.getElementById("paper-safety")?.classList.toggle("hidden", kind !== "snowflake");
  syncDesignEditors();
  if (kind === "text") applyTextDesign();
  else if (kind === "qr") applyQrDesign();
  else if (kind === "snowflake") applySnowflakeDesign();
  else applyShapeDesign();
}

function snowSizeMm(): number {
  return Math.max(12, num("snow-size") || SNOWFLAKE_DEFAULT_MM);
}

function applyPaperPreset(): void {
  const preset = findPreset("copy-paper-cut", customPresets);
  if (preset) applyPreset(preset);
  paperCutJob = true;
}

function snowflakeKeep(sheet: { widthMm: number; heightMm: number }): ((point: { x: number; y: number }) => boolean) | undefined {
  const z = num("work-z") || 0;
  if (matFit) {
    const originX = (MAT_WIDTH_MM - sheet.widthMm) / 2;
    const originY = (MAT_HEIGHT_MM - sheet.heightMm) / 2;
    return (point) => {
      const arm = matMmToArm(matFit!.pose, { x: originX + point.x, y: originY + point.y });
      return reachable(arm.x, arm.y, z);
    };
  }
  return (point) => reachable(point.x - sheet.widthMm / 2, 180 - sheet.heightMm / 2 + point.y, z);
}

function applySnowflakeDesign(): void {
  applyPaperPreset();
  document.getElementById("paper-safety")?.classList.remove("hidden");
  const size = snowSizeMm();
  const seed = Math.max(1, Math.round(num("snow-seed") || 1));
  $<HTMLInputElement>("snow-seed").value = String(seed);
  const cut = makeSnowflake(seed, size);
  const tabs = $<HTMLInputElement>("snow-tabs").checked;
  $("snow-size-out").textContent = snowUnit === "in" ? `${(size / 25.4).toFixed(2)} in` : `${size.toFixed(1)} mm`;
  $("snow-gap-out").textContent = `${(num("snow-gap") || 3).toFixed(1)} mm`;
  if (snowFill) {
    const located = workpieceOnMat
      ? { widthMm: workpieceOnMat.widthMm, heightMm: workpieceOnMat.heightMm }
      : defaultLetterSheet();
    const filled = fillSheet(cut, {
      ...located,
      marginMm: SHEET_MARGIN_MM,
      gapMm: Math.max(1, num("snow-gap") || 3),
      sizeMm: size,
      tabs,
      keep: snowflakeKeep(located),
    });
    setDesignLines(filled.lines, filled.width, filled.height, `snowflake:${seed}`);
    designEditor = "snowflake";
    writePlacement({ ...placementFromInputs(), widthMm: filled.width, heightMm: filled.height });
    const seconds = estimatePolylineSeconds(filled.lines, filled.width, filled.height, filled.width, filled.height, num("feed") || 780);
    $("snow-count").textContent = snowflakeCountLabel(filled.count, seconds);
    $("file-meta").textContent = `${snowflakeCountLabel(filled.count, seconds)}. Stay with the arm, paper can ignite.`;
  } else {
    const lines = snowflakeLines(cut, tabs);
    setDesignLines(lines, size, size, `snowflake:${seed}`);
    designEditor = "snowflake";
    writePlacement({ ...placementFromInputs(), widthMm: size, heightMm: size });
    const seconds = estimatePolylineSeconds(lines, size, size, size, size, num("feed") || 780);
    $("snow-count").textContent = snowflakeCountLabel(1, seconds);
    $("file-meta").textContent = `${snowflakeCountLabel(1, seconds)}. Stay with the arm, paper can ignite.`;
  }
  syncDesignEditors();
  refreshDesignPreview();
}

$("make-text").addEventListener("click", () => openDesignEditor("text"));
$("make-qr").addEventListener("click", () => openDesignEditor("qr"));
$("make-shape").addEventListener("click", () => openDesignEditor("shape"));
$("make-snowflake").addEventListener("click", () => openDesignEditor("snowflake"));
$("snow-shuffle").addEventListener("click", () => {
  $<HTMLInputElement>("snow-seed").value = String(1 + Math.floor(Math.random() * 99999));
  applySnowflakeDesign();
});
$("snow-fill").addEventListener("click", () => {
  snowFill = true;
  applySnowflakeDesign();
});
$("snow-single").addEventListener("click", () => {
  snowFill = false;
  applySnowflakeDesign();
});
$("snow-test").addEventListener("click", () => {
  applyPaperPreset();
  const square = paperTestSquare(20);
  setDesignLines(square.lines, square.width, square.height, "paper-test-square");
  designEditor = "snowflake";
  writePlacement({ ...placementFromInputs(), widthMm: 20, heightMm: 20 });
  $("file-meta").textContent = "Paper test square. Starting point only. Stay with the arm, paper can ignite.";
  syncDesignEditors();
  refreshDesignPreview();
});
$("snow-seed").addEventListener("change", () => applySnowflakeDesign());
$("snow-size").addEventListener("input", () => applySnowflakeDesign());
$("snow-gap").addEventListener("input", () => {
  $("snow-gap-out").textContent = `${(num("snow-gap") || 3).toFixed(1)} mm`;
  if (snowFill) applySnowflakeDesign();
});
$("snow-tabs").addEventListener("change", () => applySnowflakeDesign());
for (const button of document.querySelectorAll<HTMLButtonElement>("#snow-unit-seg button")) {
  button.addEventListener("click", () => {
    snowUnit = button.dataset.unit === "in" ? "in" : "mm";
    for (const item of document.querySelectorAll<HTMLButtonElement>("#snow-unit-seg button")) {
      item.classList.toggle("active", item.dataset.unit === snowUnit);
    }
    applySnowflakeDesign();
  });
}

$("design-text").addEventListener("input", () => {
  if (designEditor !== "text") return;
  scheduleDesignRefresh();
  window.clearTimeout(designEditTimer);
  designEditTimer = window.setTimeout(() => {
    noteDesignEdited();
    applyTextDesign();
  }, 80);
});
$("qr-text").addEventListener("input", () => {
  if (designEditor !== "qr") return;
  window.clearTimeout(designEditTimer);
  designEditTimer = window.setTimeout(() => {
    noteDesignEdited();
    applyQrDesign();
  }, 80);
});
$("text-size").addEventListener("input", () => {
  syncDesignEditors();
  if (designEditor === "text") {
    noteDesignEdited();
    applyTextDesign();
  }
});
$("filled-font").addEventListener("change", () => {
  if (designEditor === "text") {
    noteDesignEdited();
    applyTextDesign();
  }
});
$("shape-size").addEventListener("input", () => {
  syncDesignEditors();
  if (designEditor === "shape") {
    noteDesignEdited();
    applyShapeDesign();
  }
});
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-seg='text-style'] button, #text-style-cards .style-card")) {
  button.addEventListener("click", () => {
    textStyle = button.dataset.value === "filled" ? "filled" : "outline";
    for (const item of document.querySelectorAll<HTMLButtonElement>("[data-seg='text-style'] button, #text-style-cards .style-card")) {
      item.classList.toggle("active", item.dataset.value === textStyle);
    }
    if (designEditor === "text") {
      noteDesignEdited();
      applyTextDesign();
    }
  });
}
for (const button of document.querySelectorAll<HTMLButtonElement>("#shape-style-cards .style-card")) {
  button.addEventListener("click", () => {
    shapeStyle = button.dataset.value === "filled" ? "filled" : "outline";
    for (const item of document.querySelectorAll<HTMLButtonElement>("#shape-style-cards .style-card")) {
      item.classList.toggle("active", item.dataset.value === shapeStyle);
    }
    if (designEditor === "shape") {
      noteDesignEdited();
      applyShapeDesign();
    }
  });
}
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-seg='quick-shape'] button")) {
  button.addEventListener("click", () => {
    $<HTMLSelectElement>("quick-shape").value = button.dataset.value ?? "rect";
    for (const item of document.querySelectorAll<HTMLButtonElement>("[data-seg='quick-shape'] button")) {
      item.classList.toggle("active", item.dataset.value === $<HTMLSelectElement>("quick-shape").value);
    }
    if (designEditor === "shape") {
      noteDesignEdited();
      applyShapeDesign();
    }
  });
}
for (const id of ["photo-threshold", "photo-contrast", "photo-gamma", "photo-sharpen", "photo-smooth"]) {
  $(id).addEventListener("input", () => {
    syncDesignEditors();
    if (designImage) {
      noteDesignEdited();
      refreshDesignPreview();
    }
  });
}

function wirePhotoEditor(): void {
  $("photo-rot-left").addEventListener("click", () => {
    if (!photoSource) return;
    photoRotation = (photoRotation + 270) % 360;
    photoCrop = { ...FULL_CROP };
    noteDesignEdited();
    applyPreparedPhoto();
  });
  $("photo-rot-right").addEventListener("click", () => {
    if (!photoSource) return;
    photoRotation = (photoRotation + 90) % 360;
    photoCrop = { ...FULL_CROP };
    noteDesignEdited();
    applyPreparedPhoto();
  });
  $("photo-crop-reset").addEventListener("click", () => {
    photoCrop = { ...FULL_CROP };
    noteDesignEdited();
    applyPreparedPhoto();
  });
  $("photo-size").addEventListener("input", () => {
    applyPhotoSize(num("photo-size") || 40);
    noteDesignEdited();
    refreshDesignPreview();
  });
  $("photo-w").addEventListener("change", () => {
    applyPhotoSize(parseDisplaySize($<HTMLInputElement>("photo-w").value));
    noteDesignEdited();
    refreshDesignPreview();
  });
  $("photo-h").addEventListener("change", () => {
    const aspect = designImage ? photoAspect(designImage) : 1;
    const size = sizeFromHeight(parseDisplaySize($<HTMLInputElement>("photo-h").value), aspect);
    applyPhotoSize(size.widthMm);
    noteDesignEdited();
    refreshDesignPreview();
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>("#photo-unit-seg button")) {
    button.addEventListener("click", () => {
      photoUnit = button.dataset.unit === "in" ? "in" : "mm";
      syncPhotoSizeControls();
    });
  }
  $("preview-zoom").addEventListener("input", () => {
    previewZoom = Math.max(1, Math.min(4, num("preview-zoom") || 1));
    $("preview-zoom-out").textContent = `${previewZoom}×`;
    refreshDesignPreview();
  });
  const crop = $<HTMLCanvasElement>("photo-crop");
  const pointers = new Map<number, { x: number; y: number }>();
  const pointOnCrop = (event: PointerEvent) => {
    const rect = crop.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * crop.width) / Math.max(1, rect.width),
      y: ((event.clientY - rect.top) * crop.height) / Math.max(1, rect.height),
    };
  };
  crop.addEventListener("pointerdown", (event) => {
    if (!photoSource) return;
    crop.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const pts = [...pointers.values()];
      photoPinch = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      photoCropStart = { ...photoCrop };
      photoCropDrag = null;
      return;
    }
    const canvasPoint = pointOnCrop(event);
    const rotated = rotateRgba(photoSource, photoRotation);
    const imageRect = drawPhotoCrop(crop.getContext("2d")!, rotated, photoCrop, crop.width, crop.height);
    const norm = canvasToNorm(canvasPoint.x, canvasPoint.y, imageRect);
    const hit = cropHandleHit(photoCrop, norm);
    if (!hit) return;
    photoCropDrag = { mode: hit, start: norm, crop: { ...photoCrop } };
  });
  crop.addEventListener("pointermove", (event) => {
    if (!photoSource || !pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2 && photoCropStart && photoPinch > 8) {
      const pts = [...pointers.values()];
      const span = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      const scale = photoPinch / Math.max(8, span);
      const cx = photoCropStart.x + photoCropStart.w / 2;
      const cy = photoCropStart.y + photoCropStart.h / 2;
      const w = photoCropStart.w * scale;
      const h = photoCropStart.h * scale;
      photoCrop = clampCrop({ x: cx - w / 2, y: cy - h / 2, w, h });
      drawPhotoCropEditor();
      return;
    }
    if (!photoCropDrag) return;
    const canvasPoint = pointOnCrop(event);
    const rotated = rotateRgba(photoSource, photoRotation);
    const imageRect = drawPhotoCrop(crop.getContext("2d")!, rotated, photoCrop, crop.width, crop.height);
    const norm = canvasToNorm(canvasPoint.x, canvasPoint.y, imageRect);
    const dx = norm.x - photoCropDrag.start.x;
    const dy = norm.y - photoCropDrag.start.y;
    const start = photoCropDrag.crop;
    if (photoCropDrag.mode === "move") {
      photoCrop = clampCrop({ ...start, x: start.x + dx, y: start.y + dy });
    } else {
      let { x, y, w, h } = start;
      if (photoCropDrag.mode.includes("w")) {
        x = start.x + dx;
        w = start.w - dx;
      }
      if (photoCropDrag.mode.includes("e")) w = start.w + dx;
      if (photoCropDrag.mode.includes("n")) {
        y = start.y + dy;
        h = start.h - dy;
      }
      if (photoCropDrag.mode.includes("s")) h = start.h + dy;
      photoCrop = clampCrop({ x, y, w, h });
    }
    drawPhotoCropEditor();
  });
  const endCrop = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) photoPinch = 0;
    if (!pointers.size && (photoCropDrag || photoCropStart)) {
      photoCropDrag = null;
      photoCropStart = null;
      noteDesignEdited();
      applyPreparedPhoto();
    }
  };
  crop.addEventListener("pointerup", endCrop);
  crop.addEventListener("pointercancel", endCrop);
}
wirePhotoEditor();

function wirePickers(): void {
  bindSelectChoices($<HTMLSelectElement>("filled-font"), $("filled-font-seg"));
  bindSelectChoices($<HTMLSelectElement>("reg-step"), $("reg-step-seg"));
  bindSelectChoices($<HTMLSelectElement>("center-mode"), $("center-mode-seg"));
  bindSelectChoices($<HTMLSelectElement>("height-unit"), $("height-unit-seg"));
  bindSelectChoices($<HTMLSelectElement>("dialect"), $("dialect-seg"));
  bindSelectChoices($<HTMLSelectElement>("scale"), $("scale-seg"));
  bindSelectChoices($<HTMLSelectElement>("step"), $("step-seg"));
  bindSelectChoices($<HTMLSelectElement>("jog-feel"), $("jog-feel-seg"));
  bindSelectSheet($<HTMLSelectElement>("baud"), $<HTMLButtonElement>("baud-pick"), $("picker-sheet"), $("picker-list"), $("sheet-backdrop"));
  $("picker-close").addEventListener("click", () => closeSheets());
  $("passes-minus").addEventListener("click", () => {
    $<HTMLInputElement>("passes").value = String(Math.max(1, (num("passes") || 1) - 1));
  });
  $("passes-plus").addEventListener("click", () => {
    $<HTMLInputElement>("passes").value = String(Math.min(8, (num("passes") || 1) + 1));
  });
}
wirePickers();

const drop = $("drop");
drop.addEventListener("dragover", (event) => {
  event.preventDefault();
  drop.classList.add("drag");
});
drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
drop.addEventListener("drop", (event) => {
  event.preventDefault();
  drop.classList.remove("drag");
  const file = event.dataTransfer?.files[0];
  if (file) void readFile(file);
});

async function ensureReference(): Promise<boolean> {
  if (!$<HTMLInputElement>("need-reference").checked) return true;
  if (!reference) {
    $("progress-text").textContent = "Save a reference mark first: jog to a marked point and press Save current pose as reference.";
    showTab("run");
    return false;
  }
  await sendLines(["G90", `G0 X${reference.x} Y${reference.y} Z${reference.z} F2400`, "M400", CMD_QUERY_POSE]);
  return confirmAction(
    `Re-reference: the tip should be on the marked point at X${reference.x.toFixed(1)} Y${reference.y.toFixed(1)}. Confirm before the job.`,
  );
}

function runnableCommands(): GcodeCommand[] {
  const corrected = rewriteMotionWithSkew(gcodeText, skew);
  return splitLongLaserMoves(parseGcode(corrected).commands, paperCutJob ? PAPER_LASER_MOVE_MM : undefined);
}

$("run").addEventListener("click", () => {
  void (async () => {
    if (!session.isOpen) {
      $("progress-text").textContent = "Connect the arm, or start Mock on Laser.";
      showCaution("Connect the arm, or start Mock on Laser.", "caution");
      offerConnectPopup("Connect the arm, or start Mock on Laser.");
      return;
    }
    if (commands.length === 0) {
      $("progress-text").textContent = "Prepare a job first.";
      return;
    }
    refreshEnvelope(simulatePath(commands, { x: 0, y: 180, z: 0 }, currentScale()).points);
    if (envelopeBlock) {
      $("progress-text").textContent = envelopeBlock;
      showTab("preview");
      setPreviewView("top");
      return;
    }
    if (fileContainsG28(commands)) {
      $("progress-text").textContent = "This file contains G28. G28 is blocked because the arm has no limit switches.";
      return;
    }
    if (!(await ensureReference())) return;
    if (fileUsesLaser(commands) && !(await confirmBurnSafety())) return;
    await withMotion(() => restoreBurnMotion());
    const runCommands = runnableCommands();
    jobStartedAt = Date.now();
    jobSeconds = estimateJobSeconds(runCommands).seconds;
    motionBusy = true;
    updateStopButton();
    try {
      await runGuardedStream(runCommands, { waitForMotion: $<HTMLInputElement>("wait-motion").checked }, "burn");
    } catch (error) {
      $("progress-text").textContent = error instanceof Error ? error.message : "Stream failed";
    } finally {
      motionBusy = false;
      await laserOff("job end");
      await queueJogMotion();
      updateStopButton();
      $("time-left").textContent = jobStartedAt ? `Last job ran in ${formatDuration((Date.now() - jobStartedAt) / 1000)}` : "";
      if (focusStripJob && streamer.currentStatus !== "stopped") {
        $("focus-status").textContent = "Strip finished. Tap the best square to save it on this material.";
        $("progress-text").textContent = "Strip finished. Open Tools, Focus test, and tap the best square.";
      }
      startNextJob();
    }
  })();
});

$("pause").addEventListener("click", () => streamer.pause());
$("resume").addEventListener("click", () => streamer.resume());

$("manual").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $<HTMLInputElement>("manual-cmd");
  const command = rewriteLaserGcode(input.value.trim(), num("power") || 70);
  if (!command || !session.isOpen) return;
  const next = {
    x: axisValue(command, "X") ?? currentPose.x,
    y: axisValue(command, "Y") ?? currentPose.y,
    z: axisValue(command, "Z") ?? currentPose.z,
  };
  if (/^G0?0?\b|^G1\b/i.test(command) && !poseReachable(next)) {
    logLine(`! ${envelopeMessage(next)}`);
    input.value = "";
    return;
  }
  input.value = "";
  void (async () => {
    try {
      await withMotion(async (token) => {
        assertMotionAlive(token);
        guardMotionLine(command, true);
        await session.command(command, timeoutForCommand(command));
        noteMotionLine(command, true);
        renderPose();
      });
    } catch (error) {
      logLine(`! ${error instanceof Error ? error.message : "Command failed"}`);
    }
  })();
});

function currentJogFeel(): JogFeel {
  const saved = localStorage.getItem("huenit-jog-feel");
  const selected = ($("jog-feel") as HTMLSelectElement | null)?.value || saved || "smooth";
  return selected === "normal" ? "normal" : "smooth";
}

async function applyMotionProfile(commands: readonly string[]): Promise<void> {
  if (!session.isOpen) return;
  for (const line of commands) {
    try {
      await session.command(line, INTERACTIVE_TIMEOUT_MS, { paceNoAck: false });
    } catch (error) {
      logLine(`! ${error instanceof Error ? error.message : `${line} was not acknowledged`}`);
    }
  }
}

let appliedJogFeel: JogFeel | null = null;

async function applyJogMotion(): Promise<void> {
  const feel = currentJogFeel();
  if (appliedJogFeel === feel) return;
  await applyMotionProfile(jogMotionCommands(feel));
  appliedJogFeel = feel;
}

async function queueJogMotion(): Promise<void> {
  await withMotion(() => applyJogMotion());
}

async function restoreBurnMotion(): Promise<void> {
  appliedJogFeel = null;
  await applyMotionProfile(BURN_MOTION_COMMANDS);
  if (session.isOpen) await session.command("G90", INTERACTIVE_TIMEOUT_MS);
}

const heldJog = new Set<string>();
let jogHoldTimer = 0;
let jogHoldActive = false;
let jogReleaseRequested = false;
let jogLoop: Promise<void> | null = null;
let jogEpoch = 0;
let lastJogProgress = 0;
const JOG_BUSY_LIMIT_MS = 12000;

function jogStepMm(): number {
  const step = Number($<HTMLSelectElement>("step").value);
  return Number.isFinite(step) && step > 0 ? step : 1;
}

async function sendJogLines(lines: readonly string[], paceNoAck = true, token = motionToken): Promise<string[]> {
  const replies: string[] = [];
  let absolute = true;
  for (const line of lines) {
    assertMotionAlive(token);
    if (/^G90\b/i.test(line.trim())) absolute = true;
    guardMotionLine(line, absolute);
    const timeout = /^M400\b/i.test(line) ? 20000 : INTERACTIVE_TIMEOUT_MS;
    const result = await session.command(line, timeout, { paceNoAck });
    replies.push(...result.lines);
  }
  return replies;
}

function setJogStatus(message: string): void {
  const status = document.getElementById("jog-status");
  if (status) status.textContent = message;
  for (const node of document.querySelectorAll<HTMLElement>(".jog-status")) node.textContent = message;
  if (/^Connect the arm|^Stop the job before jogging|^Jog failed|^Home failed/i.test(message)) {
    showCaution(message, /failed/i.test(message) ? "error" : "caution");
  }
}

function noteJogProgress(): void {
  lastJogProgress = Date.now();
}

function resetJogState(message: string): void {
  jogEpoch += 1;
  heldJog.clear();
  jogGesture.clear();
  jogPointers.clear();
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-jog].pressed")) button.classList.remove("pressed");
  jogReleaseRequested = true;
  window.clearTimeout(jogHoldTimer);
  jogHoldActive = false;
  jogLoop = null;
  motionBusy = false;
  if (activeKind === "jog") activeKind = null;
  session.dropQueued("Jog reset");
  blePort?.abandonHungWrites();
  motion.discard();
  delete document.documentElement.dataset.fault;
  setJogStatus(message);
  updateStopButton();
  updateAppState();
}

async function finishJog(message: string, epoch = jogEpoch): Promise<void> {
  if (epoch !== jogEpoch) return;
  try {
    await sendJogLines(jogReleaseCommands(), false);
    if (epoch !== jogEpoch) return;
    if (session.repliesExpected) {
      if (!(await syncPoseFromArm())) markPoseUncertain();
    } else {
      poseEstimated = true;
    }
    renderPose();
    updatePill();
    setJogStatus(message);
  } catch (error) {
    if (epoch !== jogEpoch) return;
    if (error instanceof MotionDiscarded || (error instanceof Error && /discarded/i.test(error.message))) return;
    const lines = error instanceof CommandError ? error.lines : [];
    setJogStatus(`Jog failed: ${error instanceof Error ? error.message : "no reply"}. Raw reply: ${replyText(lines, "none")}`);
    showArmFailure(error, "Jog failed");
  } finally {
    if (epoch === jogEpoch) {
      jogHoldActive = false;
      jogReleaseRequested = false;
      if (activeKind === "jog") activeKind = null;
      motionBusy = false;
      updateStopButton();
    }
  }
}

async function runJogTap(vector = combineJogSpecs([...heldJog])): Promise<void> {
  const distance = jogStepMm();
  const epoch = jogEpoch;
  if (!jogVectorLength(vector)) return;
  if (refuseUncertainJog()) return;
  if (streamer.currentStatus === "running" || cameraJobRunning) {
    setJogStatus("Stop the job before jogging.");
    return;
  }
  try {
    await withMotion(async (token) => {
      if (epoch !== jogEpoch) return;
      assertMotionAlive(token);
      // Reach is checked from the pose left by the previous queued move, not from the pose at tap time.
      if (!jogTargetReachable(currentPose, vector, distance)) {
        setJogStatus(jogRefuseReason(nextJogPose(currentPose, vector, distance)));
        return;
      }
      activeKind = "jog";
      motionBusy = true;
      noteJogProgress();
      updateStopButton();
      setJogStatus("Sending jog…");
      await applyJogMotion();
      if (epoch !== jogEpoch) return;
      assertMotionAlive(token);
      if (!jogTargetReachable(currentPose, vector, distance)) {
        setJogStatus(jogRefuseReason(nextJogPose(currentPose, vector, distance)));
        return;
      }
      const lines = await sendJogLines(jogTapCommands(vector, distance, currentJogFeel(), currentPose, session.repliesExpected), true, token);
      if (epoch !== jogEpoch) return;
      noteJogProgress();
      currentPose = nextJogPose(currentPose, vector, distance);
      if (session.repliesExpected) {
        if (!(await syncPoseFromArm())) markPoseUncertain();
      } else {
        poseEstimated = true;
      }
      renderPose();
      updatePill();
      hideBusyBanner();
      setJogStatus(session.repliesExpected ? `Jog reply: ${replyText(lines, "ok")}` : "Jog sent. Bluetooth is in timed mode, so the arm does not reply.");
    });
  } catch (error) {
    if (error instanceof MotionDiscarded || (error instanceof Error && /discarded/i.test(error.message))) return;
    if (epoch !== jogEpoch) return;
    const lines = error instanceof CommandError ? error.lines : [];
    setJogStatus(`Jog failed: ${error instanceof Error ? error.message : "no reply"}. Raw reply: ${replyText(lines, "none")}`);
    showArmFailure(error, "Jog failed");
  } finally {
    if (epoch === jogEpoch) {
      if (activeKind === "jog") activeKind = null;
      motionBusy = false;
      updateStopButton();
    }
  }
}

async function runJogHold(): Promise<void> {
  if (refuseUncertainJog()) return;
  activeKind = "jog";
  jogHoldActive = true;
  jogReleaseRequested = false;
  motionBusy = true;
  updateStopButton();
  noteJogProgress();
  setJogStatus("Jogging…");
  const epoch = jogEpoch;
  const ends: number[] = [];
  try {
    await withMotion(async (token) => {
      await applyJogMotion();
      await sendJogLines(jogHoldStartCommands(), false, token);
      const holdStarted = Date.now();
      while (epoch === jogEpoch && motion.alive(token) && !jogReleaseRequested && heldJog.size > 0) {
        const vector = combineJogSpecs([...heldJog]);
        if (!jogVectorLength(vector)) break;
        const feel = currentJogFeel();
        const heldMs = Date.now() - holdStarted;
        const distance = jogHoldSegmentMm(feel, jogStepMm(), heldMs);
        if (!jogTargetReachable(currentPose, vector, distance)) {
          setJogStatus(jogRefuseReason(nextJogPose(currentPose, vector, distance)));
          break;
        }
        const depth = lookaheadDepth(lastLink === "ble" || !session.repliesExpected ? "ble" : lastLink);
        while (epoch === jogEpoch && !jogReleaseRequested && ends.filter((end) => end > Date.now()).length >= depth) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        if (epoch !== jogEpoch || !motion.alive(token) || jogReleaseRequested || heldJog.size === 0) break;
        const speed = jogHoldSpeedMmS(feel, currentPose, vector, Date.now() - holdStarted);
        assertMotionAlive(token);
        const move = jogMoveCommand(currentPose, vector, distance, commandedFeed(speed));
        guardMotionLine(move, true);
        await session.command(move, INTERACTIVE_TIMEOUT_MS, { paceNoAck: false });
        currentPose = nextJogPose(currentPose, vector, distance);
        ends.push(Date.now() + jogSegmentMs(distance, speed));
        noteJogProgress();
        poseEstimated = !session.repliesExpected || poseUncertain;
        renderPose();
      }
      if (session.repliesExpected && epoch === jogEpoch) {
        if (!(await syncPoseFromArm())) markPoseUncertain();
      }
    });
  } catch (error) {
    if (error instanceof MotionDiscarded || (error instanceof Error && /discarded/i.test(error.message))) {
      // Stop or Home discarded the rest of this hold.
    } else if (epoch === jogEpoch) {
      setJogStatus(`Jog failed: ${error instanceof Error ? error.message : "no reply"}`);
      showArmFailure(error, "Jog failed");
    }
  }
  await finishJog(jogReleaseRequested ? "Jog stopped." : document.getElementById("jog-status")?.textContent || "Jog stopped.", epoch);
}

function beginJogHoldWatch(): void {
  window.clearTimeout(jogHoldTimer);
  jogHoldTimer = window.setTimeout(() => {
    if (heldJog.size === 0 || jogLoop) return;
    jogLoop = runJogHold().finally(() => {
      jogLoop = null;
    });
  }, JOG_HOLD_MS);
}

const jogGesture = new Set<string>();
const jogPointers = new Map<number, string>();
let jogTapLockUntil = 0;
let jogTapInFlight = false;
const JOG_TAP_LOCK_MS = 160;

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-jog]")) {
  button.addEventListener("contextmenu", (event) => event.preventDefault());
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (jogPointers.has(event.pointerId)) return;
    if (Date.now() < jogTapLockUntil || jogTapInFlight) return;
    const jogTab = !!button.closest("#tab-arm");
    if (jogTab && !jogHardwareReady()) {
      setJogStatus("Connect the arm, or switch to Mock, to jog.");
      offerConnectPopup("Connect the arm, or switch to Mock, to jog.");
      return;
    }
    if (!jogTab && !session.isOpen) {
      setJogStatus("Connect the arm, or start Mock on Laser.");
      offerConnectPopup("Connect the arm, or start Mock on Laser.");
      return;
    }
    if (refuseUncertainJog()) return;
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      /* Some browsers reject capture. Jog still starts. */
    }
    const spec = button.dataset.jog ?? "";
    if (!spec || heldJog.has(spec)) return;
    jogPointers.set(event.pointerId, spec);
    heldJog.add(spec);
    jogGesture.add(spec);
    button.classList.add("pressed");
    haptic(14);
    noteJogProgress();
    if (!jogHoldActive && !jogLoop) beginJogHoldWatch();
    else if (jogLoop && !jogHoldActive) {
      resetJogState("Jog was stuck. Controls are free. Press again to move.");
    }
  });
  const release = (event: PointerEvent) => {
    const spec = jogPointers.get(event.pointerId) ?? button.dataset.jog ?? "";
    button.classList.remove("pressed");
    if (!jogPointers.has(event.pointerId) && !heldJog.has(spec)) return;
    jogPointers.delete(event.pointerId);
    if (![...jogPointers.values()].includes(spec)) heldJog.delete(spec);
    if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
    if (heldJog.size > 0) return;
    window.clearTimeout(jogHoldTimer);
    const specs = [...jogGesture];
    jogGesture.clear();
    if (jogHoldActive || jogLoop) {
      jogReleaseRequested = true;
      haptic(10);
      return;
    }
    if (!specs.length && !spec) return;
    jogTapInFlight = true;
    jogTapLockUntil = Date.now() + JOG_TAP_LOCK_MS;
    void runJogTap(combineJogSpecs(specs.length ? specs : [spec])).finally(() => {
      jogTapInFlight = false;
      jogTapLockUntil = Date.now() + JOG_TAP_LOCK_MS;
    });
  };
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
}

$("jog-stop").addEventListener("click", () => void emergencyStop());

for (const button of document.querySelectorAll<HTMLButtonElement>(".confirm-pose")) {
  button.addEventListener("click", () => {
    poseUncertain = false;
    poseEstimated = !session.repliesExpected;
    showPoseConfirm(false);
    renderPose();
    setJogStatus("Position confirmed. Jog is allowed. A Z move changes only Z.");
    logBle(`pose confirmed by user X${currentPose.x.toFixed(2)} Y${currentPose.y.toFixed(2)} Z${currentPose.z.toFixed(2)}`);
  });
}

for (const button of document.querySelectorAll<HTMLButtonElement>(".jog-reset")) {
  button.addEventListener("click", () => {
    resetJogState("Jog controls reset. The arm was not moved.");
  });
}
window.setInterval(() => {
  if (!session.isOpen) return;
  if (!(jogHoldActive || jogLoop || (motionBusy && activeKind === "jog"))) return;
  if (!lastJogProgress || Date.now() - lastJogProgress < JOG_BUSY_LIMIT_MS) return;
  resetJogState("Jog timed out. Controls are free again. The arm was not reset.");
}, 500);

$("jog-feel").addEventListener("change", () => {
  localStorage.setItem("huenit-jog-feel", currentJogFeel());
  if (session.isOpen) void queueJogMotion();
});
if (localStorage.getItem("huenit-jog-feel") === "normal") $<HTMLSelectElement>("jog-feel").value = "normal";

$("home").addEventListener("click", () => {
  void (async () => {
    if (!jogHardwareReady()) {
      setJogStatus("Connect the arm, or switch to Mock, to jog.");
      offerConnectPopup("Connect the arm, or switch to Mock, to jog.");
      return;
    }
    try {
      const loop = jogLoop;
      jogEpoch += 1;
      heldJog.clear();
      jogGesture.clear();
      jogPointers.clear();
      jogReleaseRequested = true;
      jogHoldActive = false;
      window.clearTimeout(jogHoldTimer);
      jogLoop = null;
      motion.discard();
      streamer.stop();
      session.dropQueued("Home");
      blePort?.abandonHungWrites();
      if (loop) await loop.catch(() => undefined);
      await motion.whenIdle();
      markPoseUncertain("Home is moving. Jogs stay blocked until the position is confirmed.");
      await sendLines(homeCommands(currentPose, session.repliesExpected), undefined, false);
      currentPose = { ...HOME_SAFE_POSE, z: Math.max(currentPose.z, HOME_SAFE_POSE.z) };
      session.notePose(currentPose);
      poseEstimated = true;
      poseUncertain = true;
      if (session.repliesExpected && (await syncPoseFromArm())) {
        setJogStatus("Home raised Z, then moved to X0 Y180. Position confirmed from the arm.");
      } else {
        markPoseUncertain("Home finished, but the arm did not confirm XYZ. Jogs stay blocked until you confirm the shown position matches the arm.");
      }
      renderPose();
    } catch (error) {
      setJogStatus(`Home failed: ${error instanceof Error ? error.message : "no reply"}`);
    }
  })();
});

$("reset-estimate").addEventListener("click", () => {
  const pose = lastConfirmedPose ?? HOME_SAFE_POSE;
  currentPose = { ...pose };
  session.notePose(currentPose);
  poseEstimated = true;
  renderPose();
  updatePill();
  setJogStatus(`Position estimate reset to X${pose.x.toFixed(1)} Y${pose.y.toFixed(1)} Z${pose.z.toFixed(1)}. The arm was not moved.`);
  invalidateMatRegistration("Position estimate reset. Locate the mat again.");
});
function limitsDeviceKey(): string {
  return rememberedBleDevice()?.id || lastLink || "local";
}

let taughtDraft: { z: number; inner?: number; outer?: number } | null = null;

function applyTaughtLimits(): void {
  const bands = loadTaughtLimits(limitsDeviceKey());
  setTaughtBands(bands);
  const status = document.getElementById("limit-teach-status");
  if (!status) return;
  if (!bands.length) {
    status.textContent = "Teach limits if the inner stop does not match the arm. Jog to the stop, save it, and repeat at another height.";
    return;
  }
  status.textContent = `Using taught limits at ${bands.map((band) => `Z${band.z.toFixed(0)} ${band.inner.toFixed(0)}–${band.outer.toFixed(0)} mm`).join(", ")}.`;
}

function teachDraftKey(): string {
  return `huenit-taught-draft:${limitsDeviceKey()}`;
}

function loadTeachDraft(): { z: number; inner?: number; outer?: number } | null {
  try {
    const raw = localStorage.getItem(teachDraftKey());
    return raw ? JSON.parse(raw) as { z: number; inner?: number; outer?: number } : null;
  } catch {
    return null;
  }
}

function teachLimit(which: "inner" | "outer"): void {
  const radius = Math.hypot(currentPose.x, currentPose.y);
  const z = currentPose.z;
  const draft = loadTeachDraft();
  taughtDraft = draft && Math.abs(draft.z - z) <= 0.5 ? draft : { z };
  taughtDraft[which] = radius;
  localStorage.setItem(teachDraftKey(), JSON.stringify(taughtDraft));
  if (taughtDraft.inner && taughtDraft.outer && taughtDraft.outer > taughtDraft.inner) {
    const next = upsertTaughtBand(loadTaughtLimits(limitsDeviceKey()), {
      z: taughtDraft.z,
      inner: taughtDraft.inner,
      outer: taughtDraft.outer,
    });
    saveTaughtLimits(limitsDeviceKey(), next);
    localStorage.removeItem(teachDraftKey());
    taughtDraft = null;
    applyTaughtLimits();
    renderPose();
    setJogStatus(`Saved taught limits at Z${z.toFixed(1)}.`);
    return;
  }
  setJogStatus(`Saved ${which} radius ${radius.toFixed(1)} mm at Z${z.toFixed(1)}. Teach the other limit at this height.`);
}

$("teach-inner").addEventListener("click", () => teachLimit("inner"));
$("teach-outer").addEventListener("click", () => teachLimit("outer"));
$("teach-clear").addEventListener("click", () => {
  saveTaughtLimits(limitsDeviceKey(), []);
  localStorage.removeItem(teachDraftKey());
  taughtDraft = null;
  applyTaughtLimits();
  renderPose();
  setJogStatus("Taught limits cleared. The arm model is in use again.");
});
applyTaughtLimits();

async function beginUsbCameraInstall(): Promise<void> {
  startupConnectOpen = false;
  closeConnectPopup();
  if (plugBusy) return;
  usbCameraInstallRequested = true;
  openSetupAssistant("Plug the HUENIT camera into the phone, then allow USB.");
  plugStatus("Plug the HUENIT camera into the phone and allow USB. Setup waits for the serial connection and a REPL reply before it installs anything.");
  try {
    try {
      if (nativeLinkActive()) await requestNativeUsbAccess();
      else if (webUsbSupported()) await requestCameraUsbDevice();
      else if (!serialSupported()) {
        plugStatus("USB camera needs the Android app or Chrome. Nothing was installed.");
        return;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "USB permission was not granted.";
      plugStatus(`${message} Plug the camera in and try USB camera again. Nothing was installed.`);
      return;
    }
    await refreshRealCameraUsb();
    if (!realCameraUsb && !serialSupported()) {
      plugStatus("No camera serial port yet. Plug the HUENIT camera into the phone. The installer has not started.");
      return;
    }
    try {
      await connectCameraInstall(plugStatus, false, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The camera did not answer.";
      plugStatus(`The camera serial connection or REPL did not answer. ${message} The installer did not start.`);
      return;
    }
    if (!cameraInstallReplReady()) {
      plugStatus("The camera serial port opened, but the REPL did not answer. The installer did not start.");
      return;
    }
    await runCameraSetup(false);
  } finally {
    usbCameraInstallRequested = false;
  }
}

$("connect-camera-usb").addEventListener("click", () => {
  void beginUsbCameraInstall();
});

$("motors-off").addEventListener("click", () => {
  if (!jogHardwareReady()) {
    $("jog-status").textContent = "Connect the arm, or switch to Mock, to jog.";
    offerConnectPopup("Connect the arm, or switch to Mock, to jog.");
    return;
  }
  void session.command(CMD_MOTORS_OFF, 5000).then(() => {
    $("jog-status").textContent = "Motors off. The arm holds its last position.";
  }).catch((error: unknown) => {
    $("jog-status").textContent = error instanceof Error ? error.message : "Motors did not turn off.";
  });
});
$("motors-on").addEventListener("click", () => {
  if (!jogHardwareReady()) {
    $("jog-status").textContent = "Connect the arm, or switch to Mock, to jog.";
    offerConnectPopup("Connect the arm, or switch to Mock, to jog.");
    return;
  }
  void sendLines([CMD_MOTORS_ON, "M1008 A1", "G90"]).then(() => {
    $("jog-status").textContent = "Motors on.";
  }).catch((error: unknown) => {
    $("jog-status").textContent = error instanceof Error ? error.message : "Motors did not turn on.";
  });
});

$("laser-on").addEventListener("click", () => {
  void (async () => {
    const ok = await confirmAction("Turn the 2.5 W laser on? This is a class 4 laser. Use eye protection.");
    if (!ok || !session.isOpen) return;
    const power = Number($<HTMLInputElement>("laser-power").value) / 100;
    if (currentDialect() === "huenit") await session.command(LASER_ARM_COMMAND, 5000);
    await session.command(laserOnCommand(power, currentScale()), 5000);
    laser = { on: true, power, rawS: 0, mode: "constant", inlinePower: 0 };
    setLaserState(`Laser on · ${Math.round(power * 100)}%`);
    watchdog.setLaser(true);
  })();
});
$("laser-off").addEventListener("click", () => void laserOff("manual"));
$("laser-guide").addEventListener("click", () => {
  void (async () => {
    const ok = await confirmAction("Turn on the low-power guide beam? Wear eye protection.");
    if (!ok || !session.isOpen) return;
    if (currentDialect() === "huenit") {
      await session.command(LASER_ARM_COMMAND, 5000);
      await session.command(LASER_GUIDE_COMMAND, 5000);
    } else {
      await session.command(laserOnCommand(0.05, currentScale()), 5000);
    }
    laser = { on: true, power: 0.05, rawS: 50, mode: "constant", inlinePower: 0 };
    setLaserState("Guide beam on");
    watchdog.setLaser(true);
  })();
});

const MODAL_IDS = ["more-sheet", "setup-sheet", "interrupt-sheet", "burn-safety", "plug-sheet", "picker-sheet", "help-sheet", "disclaimer-sheet", "caution-sheet", "connect-sheet", "live-switch-sheet"];
let modalLockY = 0;
let modalLocked = false;

function anyModalOpen(): boolean {
  if (MODAL_IDS.some((id) => {
    const node = document.getElementById(id);
    return !!node && !node.classList.contains("hidden");
  })) return true;
  return $<HTMLDialogElement>("confirm").open;
}

function syncModalLock(): void {
  const open = anyModalOpen();
  $("sheet-backdrop").classList.toggle("hidden", !open || !$("tour").classList.contains("hidden"));
  if (open && !modalLocked) {
    modalLockY = window.scrollY;
    document.documentElement.classList.add("modal-lock");
    document.body.classList.add("modal-lock");
    document.body.style.position = "fixed";
    document.body.style.top = `-${modalLockY}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
    modalLocked = true;
    return;
  }
  if (!open && modalLocked) {
    document.documentElement.classList.remove("modal-lock");
    document.body.classList.remove("modal-lock");
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    modalLocked = false;
    window.scrollTo(0, modalLockY);
  }
}

function closeSheets(): void {
  const liveWasOpen = !document.getElementById("live-switch-sheet")?.classList.contains("hidden");
  $("more-sheet").classList.add("hidden");
  $("help-sheet").classList.add("hidden");
  $("setup-sheet").classList.add("hidden");
  document.getElementById("live-switch-sheet")?.classList.add("hidden");
  document.getElementById("picker-sheet")?.classList.add("hidden");
  if (liveWasOpen) {
    livePromptOpen = false;
    stayInMockUntilLive = true;
    liveConnectRequested = false;
  }
  $("more-toggle").setAttribute("aria-expanded", "false");
  stopSetupScan();
  syncModalLock();
}

const modalObserver = new MutationObserver(() => syncModalLock());
for (const id of MODAL_IDS) {
  const node = document.getElementById(id);
  if (node) modalObserver.observe(node, { attributes: true, attributeFilter: ["class"] });
}
$("confirm").addEventListener("close", () => syncModalLock());
const confirmDialog = $<HTMLDialogElement>("confirm");
const showModal = confirmDialog.showModal.bind(confirmDialog);
confirmDialog.showModal = () => {
  showModal();
  syncModalLock();
};

function reloadCalibration(): void {
  reference = loadJson<ReferenceMark>(calKey("reference"));
  skew = loadJson<SkewCalibration>(calKey("skew"));
  matFit = loadJson<MatFit>(calKey("mat-fit"));
  if (matFit && !Array.isArray(matFit.pose?.points)) matFit = null;
  matPlane = matFit ? fitMatPlane(matFit.pose.points) : null;
  heightCal = loadJson<HeightCalibration>(calKey("dot-cal"));
  bareDotPixel = loadJson(calKey("dot-bare"));
  const pointer = localStorage.getItem(calKey("pointer-s"));
  const threshold = localStorage.getItem(calKey("pointer-threshold"));
  if (pointer) {
    $<HTMLInputElement>("pointer-s").value = pointer;
    $("pointer-status").textContent = `Pointer saved at level ${pointer}.`;
  } else {
    $("pointer-status").textContent = "Pointer not calibrated.";
  }
  if (threshold) $<HTMLInputElement>("pointer-threshold").value = threshold;
  refreshReferenceStatus();
}

const TOOL_LABELS: Record<string, string> = {
  materials: "Materials",
  camera: "Camera",
  mat: "Mat setup",
  lineup: "Line up",
  placement: "Placement",
  grid: "Test grid",
  focus: "Focus test",
  jobs: "Jobs",
  path: "3D path",
  commands: "Commands and reference",
  stop: "Corner stop",
  setup: "Move setup",
  teach: "Teach",
  coin: "Size with a coin",
  "sim-burn": "Sim Burn",
  make3d: "Make 3D",
};

function rootForTab(name: string): typeof navRoot {
  if (name === "arm") return "jog";
  if (name === "ai") return "ai";
  if (name === "diagnostics" || name === "checks" || name === "help" || name === "settings") return "help";
  if (name === "learn") return "learn";
  if (name === "tools" || name === "jobs" || name === "preview" || name === "manual") return "tools";
  return "laser";
}

function resetPageScroll(): void {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  document.querySelector("main")?.scrollTo(0, 0);
  for (const id of ["laser-side", "jog-card", "laser-card", "burn-side", "preview-card"]) {
    const pane = document.getElementById(id);
    if (pane) pane.scrollTop = 0;
  }
}

function renderNav(): void {
  const crumbs: Array<{ label: string; go: () => void }> = [];
  if (navRoot === "laser") {
    crumbs.push({ label: "Laser", go: () => showRoot("laser") });
    if (homeStep === "design") crumbs.push({ label: "Design", go: () => showTab("place", "design") });
    if (homeStep === "preview") crumbs.push({ label: "Preview", go: () => showTab("place", "preview") });
    if (homeStep === "burn") crumbs.push({ label: "Burn", go: () => showTab("run", "burn") });
  } else if (navRoot === "jog") {
    crumbs.push({ label: "Jog", go: () => showRoot("jog") });
  } else if (navRoot === "ai") {
    crumbs.push({ label: "AI Models", go: () => showRoot("ai") });
  } else if (navRoot === "tools") {
    crumbs.push({ label: "Tools", go: () => showToolsPage("") });
    if (toolsPage) crumbs.push({ label: TOOL_LABELS[toolsPage] || toolsPage, go: () => showToolsPage(toolsPage) });
  } else if (navRoot === "learn") {
    crumbs.push({ label: "Learn", go: () => showRoot("learn") });
    if (toolsPage) crumbs.push({ label: TOOL_LABELS[toolsPage] || toolsPage, go: () => showToolsPage(toolsPage) });
  } else {
    crumbs.push({ label: "Help", go: () => showRoot("help") });
    if (document.getElementById("tab-diagnostics") && !document.getElementById("tab-diagnostics")!.classList.contains("hidden")) {
      crumbs.push({ label: "Diagnostics", go: () => showRoot("diagnostics") });
    }
  }
  const crumb = $("nav-crumb");
  crumb.replaceChildren();
  crumbs.forEach((item, index) => {
    if (index > 0) {
      const sep = document.createElement("span");
      sep.textContent = ">";
      crumb.append(sep);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = item.label;
    button.addEventListener("click", item.go);
    crumb.append(button);
  });
  const diagnosticsOpen = !!document.getElementById("tab-diagnostics") && !document.getElementById("tab-diagnostics")!.classList.contains("hidden");
  const sub = (navRoot === "laser" && homeStep !== "design") || ((navRoot === "tools" || navRoot === "learn") && !!toolsPage) || diagnosticsOpen;
  $("nav-back").classList.toggle("hidden", !sub);
  $("home-flow").classList.toggle("hidden", navRoot !== "laser");
  for (const button of document.querySelectorAll<HTMLButtonElement>(".flow button")) {
    button.classList.toggle("active", button.dataset.root === navRoot);
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>("#home-flow [data-flow]")) {
    button.classList.toggle("active", button.dataset.flow === homeStep);
  }
}

function showToolsPage(page: string): void {
  toolsPage = page;
  if (navRoot !== "learn") navRoot = "tools";
  if (page === "jobs") {
    showTab("jobs");
    return;
  }
  if (page === "path") {
    showTab("preview");
    return;
  }
  if (page === "commands") {
    showTab("manual");
    return;
  }
  paintThenLoad(() => {
    for (const tab of document.querySelectorAll<HTMLElement>(".tab")) tab.classList.add("hidden");
    $("tab-tools").classList.remove("hidden");
    $("tools-index").classList.toggle("hidden", !!page);
    for (const card of document.querySelectorAll<HTMLElement>("[data-tools-page]")) {
      card.classList.toggle("hidden", card.dataset.toolsPage !== page);
    }
    closeSheets();
    renderNav();
    resetPageScroll();
    tutorial?.dismissTip();
    markScreenEnter($("tab-tools"));
    refreshModePill();
    if (!page) renderToolsHome();
  }, () => {
    syncSimTools(page);
  });
}

function showLaserHome(): void {
  homeStep = "design";
  showRoot("laser");
}

function showRoot(root: typeof navRoot): void {
  navRoot = root;
  if (root === "laser") {
    if (homeStep === "preview") showTab("place", "preview");
    else if (homeStep === "burn") showTab("run", "burn");
    else {
      showTab("place", "design");
      $("design-card").classList.remove("hidden");
      $("preview-card").classList.add("hidden");
    }
    return;
  }
  if (root === "jog") {
    showTab("arm");
    renderPose();
    refreshHardwarePrompts();
    return;
  }
  if (root === "ai") {
    showTab("ai");
    renderAiHome(activeAiProject?.id ?? "");
    refreshHardwarePrompts();
    return;
  }
  if (root === "tools") {
    showToolsPage("");
    return;
  }
  if (root === "learn") {
    toolsPage = "";
    showTab("learn");
    renderLearnHome();
    return;
  }
  if (root === "diagnostics") {
    showTab("diagnostics");
    return;
  }
  showTab("help");
}

function showTab(name: string, flow = ""): void {
  paintThenLoad(() => {
    for (const tab of document.querySelectorAll<HTMLElement>(".tab")) tab.classList.add("hidden");
    $(`tab-${name}`).classList.remove("hidden");
    navRoot = rootForTab(name);
    if (navRoot === "laser") homeStep = flow || (name === "place" ? "design" : name === "run" ? "burn" : homeStep);
    if (name === "jobs") toolsPage = "jobs";
    else if (name === "preview") toolsPage = "path";
    else if (name === "manual") toolsPage = "commands";
    else if (name === "tools") toolsPage = "";
    if (name === "tools") {
      $("tools-index").classList.toggle("hidden", !!toolsPage);
      for (const card of document.querySelectorAll<HTMLElement>("[data-tools-page]")) {
        card.classList.toggle("hidden", card.dataset.toolsPage !== toolsPage);
      }
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>("#more-sheet [data-tab]")) {
      button.classList.toggle("active", button.dataset.tab === name);
    }
    closeSheets();
    renderNav();
    previewSceneLive = name === "preview";
    burnSceneLive = name === "run";
    if (name === "arm") renderPose();
    refreshHardwarePrompts();
    resetPageScroll();
    tutorial?.dismissTip();
    markScreenEnter($(`tab-${name}`));
  }, () => {
    if (name === "place") refreshHomeMode();
    if (name === "run") {
      ensureBurnScene();
      refreshBurnMonitor(true);
    }
    if (name === "preview") {
      ensureScene();
      scene?.resize();
      scene?.setEnvelopeZ(currentPose.z, num("work-z") || 0);
      updateReachCaption();
      scene?.render();
    }
    if (name === "jobs") void renderJobs();
    if (name !== "tools") syncSimTools("");
    if (name === "diagnostics" || name === "tools") refreshBleDiagnostics();
    if (name === "diagnostics") {
      void refreshDiagReports();
      void showCameraHeapLog();
    }
    tutorial?.maybeTip(name === "place" ? (homeStep === "preview" ? "preview" : "design") : name);
    if (document.documentElement.dataset.landscape === "on" && window.innerWidth > window.innerHeight) resetPageScroll();
  });
}

function setPreviewView(view: SceneView | "reset"): void {
  ensureScene();
  scene?.setView(view === "reset" ? "top" : view);
  scene?.render();
}

for (const button of document.querySelectorAll<HTMLButtonElement>("#more-sheet [data-tab]")) {
  button.addEventListener("click", () => showTab(button.dataset.tab ?? "place"));
}

$("more-toggle").addEventListener("click", () => {
  const sheet = $("more-sheet");
  const open = sheet.classList.contains("hidden");
  if (open) {
    $("help-sheet").classList.add("hidden");
    sheet.classList.remove("hidden");
    $("sheet-backdrop").classList.remove("hidden");
  } else {
    closeSheets();
  }
  $("more-toggle").setAttribute("aria-expanded", open ? "true" : "false");
});

for (const button of document.querySelectorAll<HTMLButtonElement>(".flow button")) {
  button.addEventListener("click", () => {
    const root = button.dataset.root as typeof navRoot | undefined;
    if (root) showRoot(root);
  });
}

for (const button of document.querySelectorAll<HTMLButtonElement>("#home-flow [data-flow]")) {
  button.addEventListener("click", () => {
    const step = button.dataset.flow;
    if (!step) return;
    if (step === "design") {
      showTab("place", "design");
      $("design-card").classList.remove("hidden");
      $("preview-card").classList.add("hidden");
      syncDesignEditors();
      refreshDesignPreview();
      return;
    }
    if (step === "preview") {
      showTab("place", "preview");
      $("design-card").classList.add("hidden");
      $("preview-card").classList.remove("hidden");
      drawView();
      if (registering) {
        showRegistration();
        return;
      }
      resumePreview();
      return;
    }
    if (step === "burn") {
      showTab("run", "burn");
    }
  });
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-tools]")) {
  button.addEventListener("click", () => openTool(button.dataset.tools ?? ""));
}

$("nav-back").addEventListener("click", () => {
  if (navRoot === "learn" && toolsPage) {
    showRoot("learn");
    return;
  }
  if (navRoot === "help" && !$("tab-diagnostics").classList.contains("hidden")) {
    showRoot("help");
    return;
  }
  if (navRoot === "tools" && toolsPage) {
    showToolsPage("");
    return;
  }
  if (navRoot === "laser" && homeStep === "burn") {
    showTab("place", "preview");
    $("design-card").classList.add("hidden");
    $("preview-card").classList.remove("hidden");
    return;
  }
  if (navRoot === "laser" && homeStep === "preview") {
    showTab("place", "design");
    $("design-card").classList.remove("hidden");
    $("preview-card").classList.add("hidden");
    syncDesignEditors();
    refreshDesignPreview();
    return;
  }
  if (navRoot === "laser") showRoot("laser");
  else showRoot("laser");
});

$("view-reset").addEventListener("click", () => setPreviewView("reset"));
$("view-top").addEventListener("click", () => setPreviewView("top"));
$("view-front").addEventListener("click", () => setPreviewView("front"));
$("view-iso").addEventListener("click", () => setPreviewView("iso"));

function refreshPreview(): void {
  path = simulatePath(commands, { x: 0, y: 180, z: 0 }, currentScale());
  scene?.setPath(path);
  previewT = 0;
  $<HTMLInputElement>("scrub").value = "0";
  const burns = path.segments.filter((segment) => segment.burn).length;
  const passes = countPasses(gcodeText);
  $("preview-status").textContent = path.segments.length
    ? `${path.segments.length} moves, ${burns} burned, ${passes} pass${passes === 1 ? "" : "es"}. Travel is blue-gray. Burned path follows laser power.`
    : "No motion in this file.";
  refreshEnvelope(path.points);
}

function ensureScene(): void {
  if (scene) return;
  scene = new ArmScene($<HTMLCanvasElement>("sim"));
  const tick = () => {
    if (!document.hidden && previewSceneLive) {
      if (previewPlaying && path) {
        previewT = Math.min(1, previewT + 0.002 * Number($<HTMLInputElement>("speed").value));
        if (previewT >= 1) previewPlaying = false;
        $<HTMLInputElement>("scrub").value = String(Math.round(previewT * 1000));
        const point = pointAlong(path, previewT);
        scene?.setPose(point, point.laserOn, point.power);
      }
      scene?.render();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function refreshHomeMode(): void {
  const mock = session.isOpen && lastLink === "mock";
  const real = session.isOpen && (lastLink === "usb" || lastLink === "ble");
  const mode = document.getElementById("home-mode");
  const note = document.getElementById("home-mode-note");
  if (mode) mode.textContent = mock ? "Mock mode" : real ? "Live arm connected" : "Not connected";
  if (note) {
    note.textContent = mock
      ? "Mock is for practice. The pretend arm stays on this phone. Jog moves the simulated arm."
      : real
        ? "The real arm is connected. The picture above is only a still. Watch the moving arm on the Burn tab."
        : "Mock practices on this phone. Live uses the real HUENIT.";
  }
  document.getElementById("mode-mock")?.classList.toggle("active", mock);
  document.getElementById("mode-real")?.classList.toggle("active", !mock);
  refreshLinkChip();
  refreshHardwarePrompts();
  if (!liveRunning) showLivePlaceholder(livePlaceholderPaused);
}

function ensureBurnScene(): void {
  const canvas = document.getElementById("burn-sim") as HTMLCanvasElement | null;
  const monitor = document.getElementById("burn-monitor");
  if (!canvas || burnScene) return;
  try {
    burnScene = new ArmScene(canvas, { monitor: true });
    burnScene.setView("iso");
    burnScene.setPose(currentPose, laser.on, laser.power);
    burnScene.resize();
    burnScene.render();
    monitor?.setAttribute("data-ready", "1");
  } catch {
    monitor?.removeAttribute("data-ready");
  }
}

function refreshBurnMonitor(force = false): void {
  if (!burnSceneLive && !force) return;
  ensureBurnScene();
  if (!burnScene) return;
  burnScene.setPose(currentPose, laser.on, laser.power);
  if (burnRenderTimer) return;
  burnRenderTimer = window.setTimeout(() => {
    burnRenderTimer = 0;
    if (!burnSceneLive && !force) return;
    burnScene?.resize();
    burnScene?.render();
  }, 50);
}

function updateBurnRing(progress: number): void {
  const ring = document.getElementById("progress-ring");
  if (!ring) return;
  const clamped = Math.max(0, Math.min(1, progress));
  ring.style.strokeDashoffset = String(138.2 * (1 - clamped));
  if (previewView === "map") drawView();
}

function celebrateBurn(): void {
  haptic();
  $("drop").classList.remove("burn-done");
  void $("drop").offsetWidth;
  $("drop").classList.add("burn-done");
  $("progress-text").textContent = t("burn.finished");
  updateBurnRing(1);
}

$("play").addEventListener("click", () => {
  ensureScene();
  previewPlaying = true;
});
$("pause-preview").addEventListener("click", () => {
  previewPlaying = false;
});
$("scrub").addEventListener("input", () => {
  previewPlaying = false;
  previewT = Number($<HTMLInputElement>("scrub").value) / 1000;
  if (path) {
    const point = pointAlong(path, previewT);
    scene?.setPose(point, point.laserOn, point.power);
  }
});

function drawSample(): void {
  view.width = 640;
  view.height = 480;
  viewCtx.fillStyle = "#d9d3c7";
  viewCtx.fillRect(0, 0, view.width, view.height);
  viewCtx.save();
  viewCtx.translate(320, 240);
  viewCtx.rotate((25 * Math.PI) / 180);
  viewCtx.fillStyle = "#3d342c";
  viewCtx.fillRect(-170, -110, 340, 220);
  viewCtx.restore();
  viewImage = viewCtx.getImageData(0, 0, view.width, view.height);
  rectifiedCache = null;
  mapLayerKey = "";
  photoLayerKey = "";
  const pairs: CalibrationPair[] = [
    { pixel: { x: 0, y: 0 }, arm: { x: -90, y: 140 } },
    { pixel: { x: 639, y: 0 }, arm: { x: 90, y: 140 } },
    { pixel: { x: 639, y: 479 }, arm: { x: 90, y: 260 } },
    { pixel: { x: 0, y: 479 }, arm: { x: -90, y: 260 } },
  ];
  homography = fitHomography(pairs);
  capturePose = { x: num("cap-x"), y: num("cap-y"), z: num("cap-z") };
  $("camera-status").textContent = "Sample work area. Pixel mapping is a stand-in until a real capture is calibrated.";
  drawView();
}

function scalePoint(point: Point2, factor: number): Point2 {
  return { x: point.x * factor, y: point.y * factor };
}

function liftMatDetection(mat: MatDetection, scale: number): MatDetection {
  if (scale === 1) return mat;
  const inv = 1 / scale;
  return {
    ...mat,
    cornersPx: mat.cornersPx.map((point) => scalePoint(point, inv)),
    homography: scaleHomographyToFull(mat.homography, scale),
    gridLinesPx: mat.gridLinesPx.map((line) => ({ a: scalePoint(line.a, inv), b: scalePoint(line.b, inv) })),
    angleLinesPx: mat.angleLinesPx.map((line) => ({ a: scalePoint(line.a, inv), b: scalePoint(line.b, inv) })),
  };
}

function liftWorkpiece(piece: WorkpieceOnMat, scale: number): WorkpieceOnMat {
  if (scale === 1) return piece;
  const inv = 1 / scale;
  const shape = piece.shape;
  return {
    ...piece,
    outlinePx: piece.outlinePx.map((point) => scalePoint(point, inv)),
    shape: {
      ...shape,
      outline: shape.outline.map((point) => scalePoint(point, inv)),
      vertices: shape.vertices.map((point) => scalePoint(point, inv)),
      centroid: scalePoint(shape.centroid, inv),
      incenter: shape.incenter ? scalePoint(shape.incenter, inv) : null,
      width: shape.width * inv,
      height: shape.height * inv,
      radius: shape.radius == null ? null : shape.radius * inv,
    },
  };
}

function detectOnPhoto(image: ImageData): { mat: MatDetection | null; piece: WorkpieceOnMat | null } {
  const prepared = downscaleImage(image);
  const matSmall = detectMat(prepared.image);
  if (!matSmall) return { mat: null, piece: null };
  const pieceSmall = detectWorkpieceOnMat(prepared.image, matSmall);
  return {
    mat: liftMatDetection(matSmall, prepared.scale),
    piece: pieceSmall ? liftWorkpiece(pieceSmall, prepared.scale) : null,
  };
}

function armFromCanvas(point: Point2): Point2 | null {
  if (previewView === "map" && matFit && view.width === mapSize().width) {
    return matMmToArm(matFit.pose, mapToMatMm(point, view.width, view.height));
  }
  return homography ? applyHomography(homography, point) : null;
}

function updateMapReadout(): void {
  if (!workpieceOnMat) {
    $("map-readout").textContent = "Object position appears after the mat is read.";
    $("reach-readout").textContent = "";
    return;
  }
  $("map-readout").textContent = outlineReadout(workpieceOnMat.outlineMatMm, workpieceOnMat.angleDeg, {
    width: workpieceOnMat.widthMm,
    height: workpieceOnMat.heightMm,
  });
  const reach = matFit ? matReachWarning(matFit.pose, num("work-z") || 0) : "";
  $("reach-readout").textContent = reach || (matFit ? "The mat is inside the reachable sector at the current work Z." : "Register the mat corners to show the reachable-sector edge.");
}

function setPreviewViewMode(mode: "map" | "photo"): void {
  previewView = mode;
  $("show-map").setAttribute("aria-pressed", mode === "map" ? "true" : "false");
  $("show-photo").setAttribute("aria-pressed", mode === "photo" ? "true" : "false");
  $("show-map").classList.toggle("primary", mode === "map");
  $("show-photo").classList.toggle("primary", mode === "photo");
  $("view").setAttribute("aria-label", mode === "map" ? "Top-down mat map with the workpiece and design" : "Raw camera photo of the mat");
  const stage = $("preview-stage");
  stage.classList.toggle("map-mode", mode === "map");
  stage.classList.toggle("photo-mode", mode === "photo");
  viewPhoto.classList.toggle("hidden", false);
  const ready = mode === "map" ? mapLayerKey !== "" : photoLayerKey !== "";
  if (!ready) drawView();
  else drawPlacementOverlay();
}

const NO_CAMERA_PICTURE =
  "No camera picture. Line the piece up with the printed grid, then place it at the matching spot on the mat map.";

function drawNoCameraPicture(): void {
  if (view.width !== 576 || view.height !== 432) {
    view.width = 576;
    view.height = 432;
  }
  viewCtx.fillStyle = "#1c2822";
  viewCtx.fillRect(0, 0, view.width, view.height);
  viewCtx.fillStyle = "#f4f1ea";
  viewCtx.font = "600 22px sans-serif";
  viewCtx.textAlign = "center";
  const lines = ["No camera picture", "Line the piece up with the printed grid,", "then place it on the mat map."];
  lines.forEach((line, index) => viewCtx.fillText(line, view.width / 2, 180 + index * 32));
  viewCtx.textAlign = "start";
  $("map-readout").textContent = NO_CAMERA_PICTURE;
  const note = document.getElementById("no-camera-picture");
  if (note) note.classList.toggle("hidden", liveRunning && !!liveBitmap);
}

function syncPlaceFields(): void {
  const place = placement;
  const point = anchorCoords(place, placeAnchor);
  const set = (id: string, value: string) => {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (input && document.activeElement !== input) input.value = value;
  };
  set("place-view-x", point.x.toFixed(1));
  set("place-view-y", point.y.toFixed(1));
  set("place-view-r", String(Math.round(place.rotationDeg)));
  set("place-view-w", place.widthMm.toFixed(1));
  set("place-view-h", place.heightMm.toFixed(1));
}

function rememberPlacementDefault(force = false): void {
  if (placementBaselineReady && !force) return;
  placementBaseline = resetPlacement(placementFromInputs());
  placementBaselineReady = true;
}

function mapBackgroundKey(): string {
  const pose = matFit?.pose;
  return [
    viewImage ? `${viewImage.width}x${viewImage.height}` : "none",
    matDetection ? "mat" : "blank",
    workpieceOnMat ? `${workpieceOnMat.outlineMatMm.length}:${workpieceOnMat.centerMatMm.x.toFixed(1)}:${workpieceOnMat.centerMatMm.y.toFixed(1)}` : "no-piece",
    manualStop ? `${manualStop.x},${manualStop.y}` : "",
    pose ? `${pose.origin.x.toFixed(2)},${pose.origin.y.toFixed(2)},${pose.angleDeg.toFixed(2)}` : "",
    String(num("work-z") || 0),
  ].join("|");
}

function paintMapBackground(): void {
  const size = mapSize();
  if (view.width !== size.width || view.height !== size.height) {
    view.width = size.width;
    view.height = size.height;
    mapLayerKey = "";
  }
  if (!rectifiedCache) {
    rectifiedCache = viewImage && matDetection ? rectifyMat(viewImage, matDetection.homography) : blankMatMap();
  }
  const key = mapBackgroundKey();
  if (key === mapLayerKey) return;
  drawMatMap(viewCtx, {
    base: rectifiedCache,
    outlineMatMm: workpieceOnMat?.outlineMatMm ?? [],
    placement: null,
    designLines: null,
    designSize: null,
    pose: matFit?.pose ?? null,
    workZ: num("work-z") || 0,
    stopInch: manualStop,
  });
  mapLayerKey = key;
}

function paintPhotoBackground(): void {
  if (!viewImage) return;
  const key = `${viewImage.width}x${viewImage.height}:${detectedShape?.kind ?? ""}:${calibration.length}:${matDetection ? 1 : 0}`;
  if (viewPhoto.width !== viewImage.width || viewPhoto.height !== viewImage.height) {
    viewPhoto.width = viewImage.width;
    viewPhoto.height = viewImage.height;
  }
  if (key === photoLayerKey) return;
  viewPhotoCtx.putImageData(viewImage, 0, 0);
  const outline = detectedShape?.outline ?? borderPixels;
  if (outline.length > 1) {
    viewPhotoCtx.strokeStyle = "#1f9d6a";
    viewPhotoCtx.lineWidth = 2;
    viewPhotoCtx.beginPath();
    viewPhotoCtx.moveTo(outline[0]!.x, outline[0]!.y);
    for (const point of outline) viewPhotoCtx.lineTo(point.x, point.y);
    viewPhotoCtx.closePath();
    viewPhotoCtx.stroke();
  }
  if (detectedShape) {
    viewPhotoCtx.fillStyle = "#1d4ed8";
    viewPhotoCtx.beginPath();
    viewPhotoCtx.arc(detectedShape.centroid.x, detectedShape.centroid.y, 5, 0, Math.PI * 2);
    viewPhotoCtx.fill();
    if (detectedShape.incenter) {
      viewPhotoCtx.fillStyle = "#7c3aed";
      viewPhotoCtx.beginPath();
      viewPhotoCtx.arc(detectedShape.incenter.x, detectedShape.incenter.y, 4, 0, Math.PI * 2);
      viewPhotoCtx.fill();
    }
  }
  for (const pair of calibration) {
    viewPhotoCtx.fillStyle = "#1d4ed8";
    viewPhotoCtx.beginPath();
    viewPhotoCtx.arc(pair.pixel.x, pair.pixel.y, 4, 0, Math.PI * 2);
    viewPhotoCtx.fill();
  }
  if (matDetection) {
    viewPhotoCtx.strokeStyle = "#7dd3fc";
    viewPhotoCtx.lineWidth = 1;
    for (const line of matDetection.gridLinesPx) {
      viewPhotoCtx.beginPath();
      viewPhotoCtx.moveTo(line.a.x, line.a.y);
      viewPhotoCtx.lineTo(line.b.x, line.b.y);
      viewPhotoCtx.stroke();
    }
    viewPhotoCtx.strokeStyle = "#fbbf24";
    for (const line of matDetection.angleLinesPx) {
      viewPhotoCtx.beginPath();
      viewPhotoCtx.moveTo(line.a.x, line.a.y);
      viewPhotoCtx.lineTo(line.b.x, line.b.y);
      viewPhotoCtx.stroke();
    }
    viewPhotoCtx.fillStyle = "#fb7185";
    matDetection.cornersPx.forEach((corner, index) => {
      viewPhotoCtx.beginPath();
      viewPhotoCtx.arc(corner.x, corner.y, 5, 0, Math.PI * 2);
      viewPhotoCtx.fill();
      viewPhotoCtx.fillText(RULER_CORNERS[index]?.label ?? "", corner.x + 6, corner.y - 6);
    });
  }
  photoLayerKey = key;
}

function strokeOverlay(points: Point2[], color: string, width: number, close = false): void {
  if (points.length < 2) return;
  placeOverlayCtx.strokeStyle = color;
  placeOverlayCtx.lineWidth = width;
  placeOverlayCtx.beginPath();
  placeOverlayCtx.moveTo(points[0]!.x, points[0]!.y);
  for (const point of points) placeOverlayCtx.lineTo(point.x, point.y);
  if (close) placeOverlayCtx.closePath();
  placeOverlayCtx.stroke();
}

function drawPlacementOverlay(): void {
  const source = previewView === "photo" && viewImage ? viewPhoto : view;
  if (placeOverlay.width !== source.width || placeOverlay.height !== source.height) {
    placeOverlay.width = source.width;
    placeOverlay.height = source.height;
  }
  placeOverlayCtx.clearRect(0, 0, placeOverlay.width, placeOverlay.height);
  if (!workpieceOnMat && !designLines && !designImage) return;
  const place = placement;
  if (previewView === "map" && matFit) {
    const width = placeOverlay.width;
    const height = placeOverlay.height;
    const corners = placementCorners(place).map((arm) => matMmToMap(armToMatMm(matFit!.pose, arm), width, height));
    strokeOverlay(corners, "#FFB020", 2, true);
    if (designLines) {
      for (const line of designLines.lines) {
        const mapped = line.points.map((point) => {
          const arm = designPointToArm(
            (point.x / designLines!.width) * place.widthMm,
            (point.y / designLines!.height) * place.heightMm,
            place,
          );
          return matMmToMap(armToMatMm(matFit!.pose, arm), width, height);
        });
        strokeOverlay(mapped, "#FF8A3D", 1.4);
        const progress = streamTotal ? streamSent / streamTotal : 0;
        if (progress > 0 && mapped.length > 1) {
          const count = Math.max(2, Math.ceil(mapped.length * Math.min(1, progress)));
          strokeOverlay(mapped.slice(0, count), "#7B6CFF", 2.2);
        }
      }
    }
    return;
  }
  const inverse = homography ? invertHomography(homography) : null;
  if (!inverse) return;
  const corners = placementCorners(place).map((corner) => applyHomography(inverse, corner)).filter((point): point is Point2 => !!point);
  strokeOverlay(corners, "#c2410c", 2, true);
  if (!designLines) return;
  for (const line of designLines.lines) {
    const mapped = line.points.map((point) => {
      const arm = designPointToArm(
        (point.x / designLines!.width) * place.widthMm,
        (point.y / designLines!.height) * place.heightMm,
        place,
      );
      return applyHomography(inverse, arm);
    }).filter((point): point is Point2 => !!point);
    strokeOverlay(mapped, "#9a3412", 1.5);
  }
}

function drawView(): void {
  const noPicture = document.getElementById("no-camera-picture");
  if (!viewImage && !preferManual && !workpieceOnMat && !matDetection) {
    drawNoCameraPicture();
    placeOverlayCtx.clearRect(0, 0, placeOverlay.width, placeOverlay.height);
    return;
  }
  noPicture?.classList.add("hidden");
  const locateNode = document.getElementById("mat-locate-note");
  if (locateNode) locateNode.textContent = locateNote;
  if (workpieceOnMat || matDetection || preferManual) paintMapBackground();
  if (viewImage) paintPhotoBackground();
  if (previewView === "map" && (workpieceOnMat || matDetection || preferManual)) {
    updateMapReadout();
    drawPlacementOverlay();
    return;
  }
  drawPlacementOverlay();
}

function canvasPoint(event: PointerEvent): Point2 {
  const canvas = previewView === "photo" && viewImage ? viewPhoto : view;
  const rect = canvas.getBoundingClientRect();
  const width = rect.width || 1;
  const height = rect.height || 1;
  return {
    x: ((event.clientX - rect.left) / width) * canvas.width,
    y: ((event.clientY - rect.top) / height) * canvas.height,
  };
}

function mapInchFromCanvas(point: Point2): Point2 {
  const mat = mapToMatMm(point, view.width, view.height);
  return { x: mat.x / MAT_INCH_MM, y: mat.y / MAT_INCH_MM };
}

function manualMapActive(): boolean {
  return preferManual && previewView === "map" && view.width === mapSize().width;
}

function snapPlaced(place: JobPlacement): JobPlacement {
  const box = document.getElementById("place-snap") as HTMLInputElement | null;
  if (box && !box.checked) return place;
  const pose = matFit?.pose;
  if (!pose) return snapCenter(place, [{ x: 0, y: 200 }], 25.4, 2.2);
  const mat = armToMatMm(pose, { x: place.centerX, y: place.centerY });
  const center = { x: MAT_WIDTH_MM / 2, y: MAT_HEIGHT_MM / 2 };
  let next = mat;
  if (Math.hypot(mat.x - center.x, mat.y - center.y) <= 4) next = center;
  else {
    const sx = Math.round(mat.x / MAT_INCH_MM) * MAT_INCH_MM;
    const sy = Math.round(mat.y / MAT_INCH_MM) * MAT_INCH_MM;
    next = {
      x: Math.abs(mat.x - sx) <= 2.2 ? sx : mat.x,
      y: Math.abs(mat.y - sy) <= 2.2 ? sy : mat.y,
    };
  }
  const arm = matMmToArm(pose, next);
  return { ...place, centerX: arm.x, centerY: arm.y };
}

function designCenterCss(): { x: number; y: number } {
  const place = placeGesture?.start ?? placement;
  const rect = placeOverlay.getBoundingClientRect();
  let pixel: Point2 | null = null;
  if (previewView === "map" && matFit) {
    pixel = matMmToMap(armToMatMm(matFit.pose, { x: place.centerX, y: place.centerY }), placeOverlay.width, placeOverlay.height);
  } else if (homography) {
    const inverse = invertHomography(homography);
    pixel = inverse ? applyHomography(inverse, { x: place.centerX, y: place.centerY }) : null;
  }
  if (!pixel || !placeOverlay.width) return { x: rect.width / 2, y: rect.height / 2 };
  return { x: (pixel.x / placeOverlay.width) * rect.width, y: (pixel.y / placeOverlay.height) * rect.height };
}

function paintPlaceGesture(): void {
  placeFrame = 0;
  if (!placeGesture || !pendingPlace) return;
  const start = placeGesture.start;
  const next = pendingPlace;
  let dx = 0;
  let dy = 0;
  if (placeGesture.kind === "drag") {
    const point = placePointers.values().next().value;
    dx = (point?.x ?? placeGesture.startX) - placeGesture.startX;
    dy = (point?.y ?? placeGesture.startY) - placeGesture.startY;
  } else if (placePointers.size >= 2) {
    const points = [...placePointers.values()];
    dx = (points[0]!.x + points[1]!.x) / 2 - placeGesture.startX;
    dy = (points[0]!.y + points[1]!.y) / 2 - placeGesture.startY;
  }
  const scale = start.widthMm ? next.widthMm / start.widthMm : 1;
  const turn = next.rotationDeg - start.rotationDeg;
  const center = designCenterCss();
  placeOverlay.style.transformOrigin = `${center.x}px ${center.y}px`;
  placeOverlay.style.transform = `translate(${dx}px, ${dy}px) rotate(${turn}deg) scale(${scale})`;
  placement = next;
  syncPlaceFields();
}

function queuePlaceGesture(next: JobPlacement): void {
  pendingPlace = next;
  if (placeFrame) return;
  placeFrame = requestAnimationFrame(paintPlaceGesture);
}

function finishPlaceGesture(): void {
  if (placeFrame) cancelAnimationFrame(placeFrame);
  placeFrame = 0;
  const next = pendingPlace;
  placeGesture = null;
  pendingPlace = null;
  placeOverlay.style.transform = "";
  if (next) writePlacement(snapPlaced(next));
  else drawPlacementOverlay();
}

placeOverlay.addEventListener("pointerdown", (event) => {
  const point = canvasPoint(event);
  pendingPixel = point;
  placePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  placeOverlay.setPointerCapture(event.pointerId);
  if (manualMapActive() && placePointers.size === 1) {
    const inch = mapInchFromCanvas(point);
    const parsed = parseManualDraft(readManualDraft());
    manualDrag = {
      startX: inch.x,
      startY: inch.y,
      stopX: parsed.ok ? parsed.piece!.stopX : inch.x,
      stopY: parsed.ok ? parsed.piece!.stopY : inch.y,
      moved: false,
    };
    return;
  }
  const start = placementFromInputs();
  if (placePointers.size >= 2) {
    const points = [...placePointers.values()];
    const a = points[0]!;
    const b = points[1]!;
    placeGesture = {
      kind: "pinch",
      start,
      startX: (a.x + b.x) / 2,
      startY: (a.y + b.y) / 2,
      dist: Math.hypot(b.x - a.x, b.y - a.y) || 1,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
    return;
  }
  placeGesture = { kind: "drag", start, startX: event.clientX, startY: event.clientY, dist: 1, angle: 0 };
});
placeOverlay.addEventListener("pointermove", (event) => {
  if (!placePointers.has(event.pointerId) && !manualDrag) return;
  if (placePointers.has(event.pointerId)) placePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (manualDrag) {
    const inch = mapInchFromCanvas(canvasPoint(event));
    if (Math.hypot(inch.x - manualDrag.startX, inch.y - manualDrag.startY) > 0.04) manualDrag.moved = true;
    if (!manualDrag.moved) return;
    moveManualStop(manualDrag.stopX + (inch.x - manualDrag.startX), manualDrag.stopY + (inch.y - manualDrag.startY), false);
    return;
  }
  if (!placeGesture) return;
  if (placeGesture.kind === "pinch" && placePointers.size >= 2) {
    const points = [...placePointers.values()];
    const a = points[0]!;
    const b = points[1]!;
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const scale = Math.max(0.2, Math.min(4, dist / placeGesture.dist));
    const turn = ((angle - placeGesture.angle) * 180) / Math.PI;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const startArm = armFromCanvas(canvasPoint({ clientX: placeGesture.startX, clientY: placeGesture.startY } as PointerEvent));
    const nowArm = armFromCanvas(canvasPoint({ clientX: midX, clientY: midY } as PointerEvent));
    queuePlaceGesture({
      ...placeGesture.start,
      centerX: placeGesture.start.centerX + (startArm && nowArm ? nowArm.x - startArm.x : 0),
      centerY: placeGesture.start.centerY + (startArm && nowArm ? nowArm.y - startArm.y : 0),
      widthMm: placeGesture.start.widthMm * scale,
      heightMm: placeGesture.start.heightMm * scale,
      rotationDeg: placeGesture.start.rotationDeg + turn,
    });
    return;
  }
  const startArm = armFromCanvas(canvasPoint({ clientX: placeGesture.startX, clientY: placeGesture.startY } as PointerEvent));
  const nowArm = armFromCanvas(canvasPoint(event));
  if (!startArm || !nowArm) return;
  queuePlaceGesture({
    ...placeGesture.start,
    centerX: placeGesture.start.centerX + (nowArm.x - startArm.x),
    centerY: placeGesture.start.centerY + (nowArm.y - startArm.y),
  });
});
function endPlacePointer(event: PointerEvent): void {
  placePointers.delete(event.pointerId);
  if (manualDrag) {
    const inch = mapInchFromCanvas(canvasPoint(event));
    if (!manualDrag.moved) moveManualStop(inch.x, inch.y, true);
    else moveManualStop(manualDrag.stopX + (inch.x - manualDrag.startX), manualDrag.stopY + (inch.y - manualDrag.startY), true);
    manualDrag = null;
    return;
  }
  if (placePointers.size === 0) finishPlaceGesture();
}
placeOverlay.addEventListener("pointerup", endPlacePointer);
placeOverlay.addEventListener("pointercancel", endPlacePointer);
placeOverlay.addEventListener("wheel", (event) => {
  event.preventDefault();
  const place = placementFromInputs();
  const factor = event.deltaY > 0 ? 0.95 : 1.05;
  writePlacement(snapPlaced({ ...place, widthMm: place.widthMm * factor, heightMm: place.heightMm * factor }));
}, { passive: false });

function nudgePlacement(dx: number, dy: number): void {
  const place = placementFromInputs();
  writePlacement(snapPlaced({ ...place, centerX: place.centerX + dx, centerY: place.centerY + dy }));
}

function wirePlacementControls(): void {
  syncPlaceFields();
  for (const button of document.querySelectorAll<HTMLButtonElement>("#place-anchor button")) {
    button.addEventListener("click", () => {
      placeAnchor = button.dataset.anchor === "corner" ? "corner" : "center";
      for (const item of document.querySelectorAll<HTMLButtonElement>("#place-anchor button")) {
        item.classList.toggle("active", item === button);
      }
      syncPlaceFields();
    });
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>("#place-step button")) {
    button.addEventListener("click", () => {
      placeStepMm = Number(button.dataset.step) || 1;
      for (const item of document.querySelectorAll<HTMLButtonElement>("#place-step button")) {
        item.classList.toggle("active", item === button);
      }
    });
  }
  $("place-nudge-up").addEventListener("click", () => nudgePlacement(0, placeStepMm));
  $("place-nudge-down").addEventListener("click", () => nudgePlacement(0, -placeStepMm));
  $("place-nudge-left").addEventListener("click", () => nudgePlacement(-placeStepMm, 0));
  $("place-nudge-right").addEventListener("click", () => nudgePlacement(placeStepMm, 0));
  $("place-reset").addEventListener("click", () => {
    writePlacement(resetPlacement(placementBaseline));
    flowStatus("Placement reset to the starting position, size, and rotation.");
  });
  $("place-center-pad").addEventListener("click", () => $("place-center").click());
  $("place-center").addEventListener("click", () => {
    const pose = matFit?.pose;
    const center = pose ? matMmToArm(pose, { x: MAT_WIDTH_MM / 2, y: MAT_HEIGHT_MM / 2 }) : { x: 0, y: 200 };
    writePlacement({ ...placementFromInputs(), centerX: center.x, centerY: center.y });
  });
  $("place-frame").addEventListener("click", () => $("frame").click());
  const applyFields = () => {
    const place = placementFromInputs();
    const x = Number((document.getElementById("place-view-x") as HTMLInputElement).value);
    const y = Number((document.getElementById("place-view-y") as HTMLInputElement).value);
    const width = Math.max(1, Number((document.getElementById("place-view-w") as HTMLInputElement).value) || place.widthMm);
    const height = Math.max(1, Number((document.getElementById("place-view-h") as HTMLInputElement).value) || place.heightMm);
    const rotation = Number((document.getElementById("place-view-r") as HTMLInputElement).value);
    const sized = { ...place, widthMm: width, heightMm: height, rotationDeg: Number.isFinite(rotation) ? rotation : place.rotationDeg };
    writePlacement(placeFromAnchor(sized, placeAnchor, Number.isFinite(x) ? x : place.centerX, Number.isFinite(y) ? y : place.centerY));
  };
  for (const id of ["place-view-x", "place-view-y", "place-view-r", "place-view-w", "place-view-h"]) {
    document.getElementById(id)?.addEventListener("change", applyFields);
  }
}

$("sample-view").addEventListener("click", () => drawSample());

function livePose(): CapturePose {
  return { x: currentPose.x, y: currentPose.y, z: currentPose.z, wristDeg: liveWristDeg };
}

function alignLivePlacement(): void {
  if (placementConfirmed) return;
  const current = livePlacement();
  if (Math.abs(current.centerX) > 0.05 || Math.abs(current.centerY - 200) > 0.05) return;
  if (lastLink !== "mock") return;
  const found = detectOnPhoto(imageFromRgba(renderPhotoMat()));
  if (!found.piece) return;
  const pose = matFit?.pose ?? defaultSampleMatPose().pose;
  const center = matMmToArm(pose, found.piece.centerMatMm);
  writePlacement({
    centerX: center.x,
    centerY: center.y,
    widthMm: Math.max(24, found.piece.widthMm * 0.72),
    heightMm: Math.max(24, found.piece.heightMm * 0.72),
    rotationDeg: found.piece.angleDeg,
  });
}

function livePlacement(): JobPlacement {
  return {
    centerX: num("place-x"),
    centerY: num("place-y"),
    widthMm: Math.max(1, num("place-w") || placement.widthMm),
    heightMm: Math.max(1, num("place-h") || placement.heightMm),
    rotationDeg: num("place-r"),
  };
}

function liveOverlayInput() {
  return {
    model: cameraModel,
    pose: livePose(),
    matPose: matFit?.pose ?? null,
    placement: livePlacement(),
    designLines: designLines?.lines ?? null,
    designSize: designLines ? { width: designLines.width, height: designLines.height } : null,
    workpiece: workpieceArmOutline.length >= 3 ? workpieceArmOutline : null,
  };
}

function liveAlignNote(): string {
  if (!cameraModel) return " Locate the mat once so the overlay can use the camera mapping.";
  if (!captureZUsable(cameraModel.captureZ, currentPose.z)) return " Move the arm to the camera view so the overlay can line up.";
  return "";
}

let lastLiveFrameAt = 0;
let livePlaceholderPaused = false;

function showLivePlaceholder(paused: boolean): void {
  livePlaceholderPaused = paused;
  document.getElementById("live-placeholder")?.classList.remove("hidden");
  document.getElementById("live-placeholder-copy")?.classList.remove("hidden");
  document.getElementById("live-canvas")?.classList.add("hidden");
  const caption = document.getElementById("live-placeholder-caption");
  const connect = document.getElementById("live-connect-camera");
  if (caption) {
    caption.textContent = paused
      ? "Camera paused"
      : lastLink === "mock"
        ? "Mock pictures stay on this phone. Start the optional live view to place the design."
        : session.isOpen
          ? "Camera stays on the arm. Start the optional live view."
          : "Camera stays on the arm. Connect the phone to the arm to see the view";
  }
  if (connect) {
    connect.textContent = "Connect the arm";
    connect.classList.toggle("hidden", session.isOpen);
  }
  document.getElementById("live-stage")?.setAttribute("data-live-state", paused ? "paused" : "placeholder");
}

function showLivePicture(): void {
  document.getElementById("live-placeholder")?.classList.add("hidden");
  document.getElementById("live-placeholder-copy")?.classList.add("hidden");
  document.getElementById("live-canvas")?.classList.remove("hidden");
  document.getElementById("live-empty")?.classList.add("hidden");
  document.getElementById("no-camera-picture")?.classList.add("hidden");
  document.getElementById("live-stage")?.setAttribute("data-live-state", "live");
}

function drawLiveCanvas(): void {
  const canvas = document.getElementById("live-canvas") as HTMLCanvasElement | null;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const stalled = liveCameraPaused({ running: liveRunning, frozen: liveFrozen, lastFrameAt: lastLiveFrameAt, now: Date.now() });
  if (liveBitmap && !stalled) {
    if (canvas.width !== liveBitmap.width || canvas.height !== liveBitmap.height) {
      canvas.width = liveBitmap.width;
      canvas.height = liveBitmap.height;
    }
    ctx.drawImage(liveBitmap, 0, 0);
    showLivePicture();
    drawLiveOverlay(ctx, liveOverlayInput());
    return;
  }
  showLivePlaceholder(stalled);
}

async function showLiveFrame(frame: Uint8Array): Promise<void> {
  if (liveFrozen && liveBitmap) {
    drawLiveCanvas();
    return;
  }
  const copy = new Uint8Array(frame.byteLength);
  copy.set(frame);
  liveBitmap = await createImageBitmap(new Blob([copy], { type: "image/jpeg" }));
  lastLiveFrameAt = Date.now();
  livePlaceholderPaused = false;
  drawLiveCanvas();
}

async function showMockLiveFrame(): Promise<void> {
  if (liveFrozen && liveBitmap) {
    drawLiveCanvas();
    return;
  }
  if (!mockPicture) {
    $("live-status").textContent = "The mock camera has no picture.";
    return;
  }
  const photo = coinSceneActive ? currentCoinScene() : renderPhotoMat();
  const canvas = document.createElement("canvas");
  canvas.width = photo.width;
  canvas.height = photo.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const image = ctx.createImageData(photo.width, photo.height);
  image.data.set(photo.data);
  ctx.putImageData(image, 0, 0);
  liveBitmap = await createImageBitmap(canvas);
  lastLiveFrameAt = Date.now();
  livePlaceholderPaused = false;
  drawLiveCanvas();
}

async function ensureLiveSource(): Promise<string> {
  if (lastLink === "mock") {
    seedMockCameraModel();
    if (!matFit) matFit = defaultSampleMatPose();
    return "Mock HUENIT camera";
  }
  if (session.isOpen) return "Camera stays on the arm";
  throw new Error("Leave the camera on the arm. Connect the phone to the arm with USB or Bluetooth, then start the view.");
}

function stopLiveView(): void {
  liveRunning = false;
  liveBusy = false;
  if (liveTimer) window.clearInterval(liveTimer);
  liveTimer = 0;
  liveBitmap = null;
  lastLiveFrameAt = 0;
  lastLiveFrameRef = null;
  showLivePlaceholder(false);
  $("live-status").textContent = "Live view is off.";
}

async function releaseCameraUsb(): Promise<void> {
  stopLiveView();
  await cameraLink?.close();
  cameraLink = null;
  await cameraConsole.close();
  if (cameraConsoleTimer) window.clearInterval(cameraConsoleTimer);
  cameraConsoleTimer = 0;
  if (cameraInstallConnected()) await disconnectCameraInstall();
}

async function pumpLiveView(): Promise<void> {
  if (!liveRunning || liveBusy) return;
  liveBusy = true;
  try {
    if (lastLink === "mock") {
      await showMockLiveFrame();
      refreshLiveStatus(`${liveFrozen ? "Frozen mock frame." : "Mock live view."} Drag the design on the picture.${liveAlignNote()}`);
      return;
    }
    if (session.isOpen) {
      if (!bluetoothPreviewAllowed({ jobRunning: cameraJobRunning, motionBusy })) {
        $("live-status").textContent = "Preview paused while the arm is moving.";
        return;
      }
      if (lastLink === "ble" && !session.repliesExpected) {
        $("live-status").textContent = "Pictures through the arm need Bluetooth replies.";
        return;
      }
      if (!liveViewSupported(linkSample)) {
        $("live-status").textContent = liveViewGateMessage(linkSample, lastLink ?? "none");
        stopLiveView();
        return;
      }
      if (Date.now() - lastLiveFrameAt < 4000 && liveBitmap) return;
      const started = Date.now();
      const snap = await snapArmCamera();
      linkSample = { bytes: snap.length, ms: Date.now() - started };
      if (!liveViewSupported(linkSample)) {
        $("live-status").textContent = liveViewGateMessage(linkSample, lastLink ?? "none");
        stopLiveView();
        return;
      }
      await showLiveFrame(snap);
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      $("live-status").textContent = `Picture through the arm in ${seconds} s. The camera stays on the arm. Drag the design on the picture.${liveAlignNote()}`;
      return;
    }
    $("live-status").textContent = "Leave the camera on the arm. Connect the phone to the arm with USB or Bluetooth.";
  } catch (error) {
    $("live-status").textContent = error instanceof Error ? error.message : "Live view stopped.";
  } finally {
    liveBusy = false;
  }
}

$("live-connect-camera")?.addEventListener("click", () => {
  if (!session.isOpen) {
    offerConnectPopup("Connect the arm, or start Mock on Laser.");
    return;
  }
  $("live-start")?.click();
});
$("live-start")?.addEventListener("click", () => {
  void (async () => {
    try {
      const label = await ensureLiveSource();
      if (lastLink !== "mock") {
        setLiveStatus("Measuring the arm link with one picture…");
        const started = Date.now();
        const snap = await snapArmCamera();
        linkSample = { bytes: snap.length, ms: Math.max(1, Date.now() - started) };
        if (!liveViewSupported(linkSample)) {
          $("live-status").textContent = liveViewGateMessage(linkSample, lastLink ?? "none");
          showLivePlaceholder(false);
          return;
        }
        await showLiveFrame(snap);
      }
      alignLivePlacement();
      liveRunning = true;
      liveFrozen = false;
      $("live-freeze").setAttribute("aria-pressed", "false");
      setLiveStatus(`${label}. Waiting for a picture.`);
      if (liveTimer) window.clearInterval(liveTimer);
      liveTimer = window.setInterval(() => {
        void pumpLiveView();
        if (liveCameraPaused({ running: liveRunning, frozen: liveFrozen, lastFrameAt: lastLiveFrameAt, now: Date.now() })) {
          showLivePlaceholder(true);
          $("live-status").textContent = "Camera paused";
        }
      }, lastLink === "mock" ? 200 : 500);
      await pumpLiveView();
    } catch (error) {
      const raw = error instanceof Error ? error.message : "Could not start the view.";
      $("live-status").textContent = raw;
      showLivePlaceholder(false);
    }
  })();
});
$("live-stop")?.addEventListener("click", () => stopLiveView());
$("live-freeze")?.addEventListener("click", () => {
  liveFrozen = !liveFrozen;
  if (liveFrozen && liveBitmap) lastLiveFrameAt = Date.now();
  $("live-freeze").setAttribute("aria-pressed", liveFrozen ? "true" : "false");
  if (!liveFrozen) drawLiveCanvas();
  const paused = document.getElementById("live-stage")?.getAttribute("data-live-state") === "paused";
  setLiveStatus(liveFrozen ? "Frame frozen." : paused ? "Camera paused" : "Live view resumed.", 2500);
});
$("live-move")?.addEventListener("click", () => {
  void (async () => {
    if (!session.isOpen) {
      $("live-status").textContent = "Connect the arm before moving to the camera view.";
      return;
    }
    const pose = cameraModel
      ? { x: cameraModel.captureX, y: cameraModel.captureY, z: cameraModel.captureZ }
      : { x: num("cap-x"), y: num("cap-y"), z: num("cap-z") };
    await sendLines(["G90", `G0 X${pose.x} Y${pose.y} Z${pose.z} F2400`, "M400", CMD_QUERY_POSE]);
    await readCapturePose();
    setLiveStatus("Arm is at the camera view. The overlay uses this pose.", 4000);
    drawLiveCanvas();
  })().catch((error: unknown) => {
    $("live-status").textContent = error instanceof Error ? error.message : "Could not move to the camera view.";
  });
});

function liveCanvasPoint(event: PointerEvent): Point2 {
  const canvas = $<HTMLCanvasElement>("live-canvas");
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}

$("live-canvas")?.addEventListener("pointerdown", (event) => {
  const pixel = liveCanvasPoint(event);
  const hit = liveHandleHit(pixel, liveOverlayInput());
  if (!hit || !cameraModel) {
    $("live-status").textContent = cameraModel ? "Drag inside the design outline." : "Locate the mat once so the camera mapping is saved.";
    return;
  }
  const arm = cameraPixelToArm(pixel, cameraModel, livePose());
  if (!arm) return;
  liveDrag = { mode: hit, startArm: arm, place: livePlacement() };
  $<HTMLCanvasElement>("live-canvas").setPointerCapture(event.pointerId);
});
$("live-canvas")?.addEventListener("pointermove", (event) => {
  if (!liveDrag || !cameraModel) return;
  const arm = cameraPixelToArm(liveCanvasPoint(event), cameraModel, livePose());
  if (!arm) return;
  if (liveDrag.mode === "move") {
    writePlacement({
      ...liveDrag.place,
      centerX: liveDrag.place.centerX + (arm.x - liveDrag.startArm.x),
      centerY: liveDrag.place.centerY + (arm.y - liveDrag.startArm.y),
    });
  } else if (liveDrag.mode === "scale") {
    const start = Math.hypot(liveDrag.startArm.x - liveDrag.place.centerX, liveDrag.startArm.y - liveDrag.place.centerY) || 1;
    const now = Math.hypot(arm.x - liveDrag.place.centerX, arm.y - liveDrag.place.centerY);
    const scale = Math.max(0.2, Math.min(4, now / start));
    writePlacement({ ...liveDrag.place, widthMm: liveDrag.place.widthMm * scale, heightMm: liveDrag.place.heightMm * scale });
  } else {
    const angle = (Math.atan2(arm.y - liveDrag.place.centerY, arm.x - liveDrag.place.centerX) - Math.atan2(liveDrag.startArm.y - liveDrag.place.centerY, liveDrag.startArm.x - liveDrag.place.centerX)) * 180 / Math.PI;
    writePlacement({ ...liveDrag.place, rotationDeg: liveDrag.place.rotationDeg + angle });
  }
  drawLiveCanvas();
  drawPlacementOverlay();
});
$("live-canvas")?.addEventListener("pointerup", () => {
  liveDrag = null;
});
$("live-canvas")?.addEventListener("pointercancel", () => {
  liveDrag = null;
});

function cameraHostLabel(): string {
  if (nativeLinkActive()) return "Android app";
  if (webUsbSupported() || serialSupported()) return "Chrome";
  return "Browser without camera USB";
}

function pushUsbRow(rows: UsbInfoRow[], device: { vendorId: number; productId: number; serialNumber?: string; manufacturerName?: string; productName?: string; permitted?: boolean }, source: "usb" | "serial"): void {
  rows.push({
    vendorId: device.vendorId,
    productId: device.productId,
    manufacturer: device.manufacturerName || "",
    product: device.productName || "",
    serial: device.serialNumber || "",
    source,
    permitted: device.permitted,
  });
}

function noteAppError(where: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error || "Unknown error");
  try {
    logBle(`! ${where}: ${message}`);
  } catch {
    // The diagnostics log must never take the screen down.
  }
}

async function collectUsbRows(askPermission: boolean): Promise<{ rows: UsbInfoRow[]; denied: boolean }> {
  const rows: UsbInfoRow[] = [];
  let denied = false;
  if (lastLink === "mock") {
    rows.push({ vendorId: 0x0403, productId: 0x6001, manufacturer: "Mock", product: "HUENIT camera", serial: "HUECAM", source: "usb" });
    return { rows, denied };
  }
  if (nativeLinkActive()) {
    let devices = await listNativeUsb();
    if (askPermission && devices.some((device) => device.permitted === false)) {
      try {
        await requestNativeUsbAccess();
        devices = await listNativeUsb();
      } catch (error) {
        denied = true;
        noteAppError("USB permission", error);
      }
    }
    for (const device of devices) {
      if (device.permitted === false) denied = true;
      pushUsbRow(rows, device, "usb");
    }
    return { rows, denied };
  }
  if (navigator.usb) {
    try {
      let devices = await navigator.usb.getDevices();
      if (askPermission && !devices.length) {
        try {
          await navigator.usb.requestDevice({ acceptAllDevices: true });
          devices = await navigator.usb.getDevices();
        } catch (error) {
          denied = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError");
          if (!denied && !(error instanceof DOMException && error.name === "NotFoundError")) noteAppError("WebUSB", error);
          if (error instanceof DOMException && error.name === "NotFoundError") denied = false;
        }
      }
      for (const device of devices) {
        try {
          pushUsbRow(rows, device, "usb");
        } catch (error) {
          noteAppError("WebUSB device", error);
        }
      }
    } catch (error) {
      noteAppError("WebUSB list", error);
      denied = true;
    }
  }
  if (navigator.serial) {
    try {
      for (const port of await navigator.serial.getPorts()) {
        const info = port.getInfo();
        rows.push({
          vendorId: info.usbVendorId ?? 0,
          productId: info.usbProductId ?? 0,
          manufacturer: "",
          product: "",
          serial: "",
          source: "serial",
        });
      }
    } catch (error) {
      noteAppError("Serial list", error);
    }
  }
  return { rows, denied };
}

async function readUsbInfo(askPermission = false): Promise<void> {
  const started = Date.now();
  try {
    const host = { installerApi: cameraInstallSupported(), liveApi: webUsbSupported() || serialSupported() || nativeLinkActive() || lastLink === "mock" };
    const { rows, denied } = await collectUsbRows(askPermission);
    const access = usbAccessMessage(rows.map((row) => ({ serialNumber: row.serial, permitted: row.permitted })), denied);
    if (!rows.length) usbInfoText = denied ? USB_ALLOW : USB_NONE;
    else {
      usbInfoText = formatUsbInfo(rows.map((row) => describeUsbDevice(row, host)));
      if (access) usbInfoText = `${access}\n\n${usbInfoText}`;
    }
    if (!nativeLinkActive() && lastLink !== "mock") {
      usbInfoText += "\n\nChrome lists a USB device after this page is allowed to use it. The Android app lists every plugged-in device.";
    }
    cameraReportTimings = cameraReportTimings.filter((item) => item.name !== "USB list");
    cameraReportTimings.push({ name: "USB list", ms: Date.now() - started });
    $("usb-info-out").textContent = usbInfoText;
  } catch (error) {
    noteAppError("USB info", error);
    usbInfoText = usbFailureMessage(error);
    $("usb-info-out").textContent = usbInfoText;
  }
}

function refreshCameraConsole(): void {
  const text = cameraConsole.text().trim();
  $("cam-console-out").textContent = text || (cameraConsole.label ? `${cameraConsole.label} is open.` : "Console is closed.");
}

function currentCameraReport(): CameraReportData {
  return {
    createdAt: new Date().toISOString(),
    host: cameraHostLabel(),
    usbText: usbInfoText,
    consoleLog: cameraConsole.text(),
    bootText: cameraBootText,
    replText: cameraReplText,
    frameNotes: cameraFrameNotes,
    frames: cameraReportFrames,
    files: cameraReportFiles,
    timings: cameraReportTimings,
    notes: [
      "Read-only report. Camera files were not written.",
      "Install and restore stay in the camera installer, after a backup.",
    ],
    setupTrace: formatCameraTrace(),
  };
}

async function shareCameraReport(): Promise<void> {
  $("cam-report-status").textContent = "Collecting a read-only camera report…";
  await releaseCameraUsb();
  await readUsbInfo(true);
  await refreshRealCameraUsb();
  const preferMock = cameraPrefersMock();
  try {
    const running = preferMock ? null : await withCameraTimeout("Camera report probe", 20000, probeCameraBeforeSetup());
    if (running) {
      cameraReplText = runningCameraStatus(running.version, !cameraNeedsUpdate(running.version || 0));
      cameraReportFiles = [];
      cameraReportTimings = cameraReportTimings.filter((item) => item.name !== "REPL probe");
      cameraReportTimings.push({ name: "REPL probe", ms: 0 });
    } else {
      const probe = await withCameraTimeout("Camera report REPL", 20000, probeCameraRepl(preferMock));
      cameraReplText = probe.text;
      cameraReportFiles = probe.files;
      cameraReportTimings = cameraReportTimings.filter((item) => item.name !== "REPL probe");
      cameraReportTimings.push({ name: "REPL probe", ms: probe.ms });
    }
  } catch (error) {
    cameraReplText = error instanceof Error ? error.message : "REPL probe failed.";
  }
  try {
    const frames = await withCameraTimeout("Camera report frames", 12000, captureCameraFrames(preferMock, 2));
    cameraReportFrames = frames.frames;
    cameraFrameNotes = frames.notes;
    cameraReportTimings = cameraReportTimings.filter((item) => item.name !== "Test frames");
    cameraReportTimings.push({ name: "Test frames", ms: frames.ms });
  } catch (error) {
    cameraFrameNotes = [error instanceof Error ? error.message : "Test frames failed."];
  }
  const report = currentCameraReport();
  cameraReportText = formatCameraReport(report);
  $("cam-report-out").textContent = cameraReportText;
  const zip = cameraReportZip(report);
  const file = new File([zip], "huenit-camera-report.zip", { type: "application/zip" });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: "HUENIT camera report" });
    else if (navigator.share) await navigator.share({ title: "HUENIT camera report", text: cameraReportText });
    else {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(zip);
      link.download = "huenit-camera-report.zip";
      link.click();
      URL.revokeObjectURL(link.href);
    }
    $("cam-report-status").textContent = "Camera report shared. It did not write camera files.";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      $("cam-report-status").textContent = "Share cancelled. The report is still on this page.";
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(zip);
    link.download = "huenit-camera-report.zip";
    link.click();
    URL.revokeObjectURL(link.href);
    $("cam-report-status").textContent = "Share sheet was not available. The report zip was downloaded.";
  }
}

$("usb-info-refresh")?.addEventListener("click", () => {
  void readUsbInfo(true).catch((error: unknown) => {
    noteAppError("USB info", error);
    $("usb-info-out").textContent = usbFailureMessage(error);
  });
});
$("usb-info-copy")?.addEventListener("click", () => {
  void navigator.clipboard?.writeText(usbInfoText).then(() => {
    $("usb-info-out").textContent = `${usbInfoText}\n\nCopied.`;
  }).catch(() => {
    $("usb-info-out").textContent = `${usbInfoText}\n\nCopy failed. Select the text instead.`;
  });
});
$("cam-console-open")?.addEventListener("click", () => {
  void (async () => {
    await releaseCameraUsb();
    const baud = Number($<HTMLSelectElement>("cam-console-baud").value) || 115200;
    const started = Date.now();
    await refreshRealCameraUsb();
    const label = await cameraConsole.open(baud, cameraPrefersMock());
    cameraReportTimings = cameraReportTimings.filter((item) => item.name !== "Console open");
    cameraReportTimings.push({ name: "Console open", ms: Date.now() - started });
    $("cam-report-status").textContent = `${label} console open at ${baud}.`;
    if (cameraConsoleTimer) window.clearInterval(cameraConsoleTimer);
    cameraConsoleTimer = window.setInterval(refreshCameraConsole, 250);
    refreshCameraConsole();
  })().catch((error: unknown) => {
    noteAppError("Camera console", error);
    $("cam-report-status").textContent = usbFailureMessage(error);
  });
});
$("cam-console-send")?.addEventListener("click", () => {
  void (async () => {
    const line = $<HTMLInputElement>("cam-console-line").value;
    await cameraConsole.sendLine(line);
    await new Promise((resolve) => window.setTimeout(resolve, 350));
    refreshCameraConsole();
  })().catch((error: unknown) => {
    $("cam-report-status").textContent = error instanceof Error ? error.message : "Could not send that line.";
  });
});
$("cam-boot-capture")?.addEventListener("click", () => {
  void (async () => {
    if (!cameraConsole.label) {
      await releaseCameraUsb();
      await refreshRealCameraUsb();
      await cameraConsole.open(Number($<HTMLSelectElement>("cam-console-baud").value) || 115200, cameraPrefersMock());
    }
    const started = Date.now();
    cameraBootText = await cameraConsole.captureBoot(cameraPrefersMock() ? 200 : 2800);
    cameraReportTimings = cameraReportTimings.filter((item) => item.name !== "Boot capture");
    cameraReportTimings.push({ name: "Boot capture", ms: Date.now() - started });
    refreshCameraConsole();
    $("cam-report-status").textContent = "Boot output captured after the DTR/RTS reset. No camera files were written.";
  })().catch((error: unknown) => {
    $("cam-report-status").textContent = error instanceof Error ? error.message : "Boot capture failed.";
  });
});
$("camera-heap-read")?.addEventListener("click", () => {
  void showCameraHeapLog();
});
$("cam-repl-probe")?.addEventListener("click", () => {
  void (async () => {
    $("cam-report-status").textContent = "Reading the camera REPL…";
    await releaseCameraUsb();
    await refreshRealCameraUsb();
    const preferMock = cameraPrefersMock();
    const running = preferMock ? null : await probeCameraBeforeSetup();
    if (running) {
      cameraReplText = runningCameraStatus(running.version, !cameraNeedsUpdate(running.version || 0));
      cameraReportFiles = [];
      $("cam-report-out").textContent = cameraReplText;
      $("cam-report-status").textContent = cameraReplText;
      return;
    }
    const probe = await probeCameraRepl(preferMock);
    cameraReplText = probe.text;
    cameraReportFiles = probe.files;
    cameraReportTimings = cameraReportTimings.filter((item) => item.name !== "REPL probe");
    cameraReportTimings.push({ name: "REPL probe", ms: probe.ms });
    $("cam-report-out").textContent = probe.text;
    $("cam-report-status").textContent = "REPL probe finished. Camera files were read, not written.";
  })().catch((error: unknown) => {
    $("cam-report-status").textContent = error instanceof Error ? error.message : "REPL probe failed.";
  });
});
$("cam-frame-test")?.addEventListener("click", () => {
  void (async () => {
    $("cam-report-status").textContent = "Capturing test frames from the HUENIT camera…";
    await releaseCameraUsb();
    await refreshRealCameraUsb();
    const frames = await captureCameraFrames(cameraPrefersMock(), 2);
    cameraReportFrames = frames.frames;
    cameraFrameNotes = frames.notes;
    cameraReportTimings = cameraReportTimings.filter((item) => item.name !== "Test frames");
    cameraReportTimings.push({ name: "Test frames", ms: frames.ms });
    $("cam-report-out").textContent = frames.notes.join("\n");
    $("cam-report-status").textContent = frames.frames.length ? "Test frames captured." : "No test frame arrived.";
  })().catch((error: unknown) => {
    $("cam-report-status").textContent = error instanceof Error ? error.message : "Test frames failed.";
  });
});
$("cam-report-share")?.addEventListener("click", () => {
  void shareCameraReport().catch((error: unknown) => {
    noteAppError("Camera report", error);
    $("cam-report-status").textContent = usbFailureMessage(error);
  });
});

function guardCameraScreen(): void {
  window.addEventListener("error", (event) => {
    noteAppError("Screen", event.error || event.message);
  });
  window.addEventListener("unhandledrejection", (event) => {
    noteAppError("Screen", event.reason);
  });
}
guardCameraScreen();

$("move-capture").addEventListener("click", () => {
  void (async () => {
    if (!session.isOpen) {
      $("camera-status").textContent = "Connect the arm before moving to the capture pose.";
      return;
    }
    const pose = { x: num("cap-x"), y: num("cap-y"), z: num("cap-z") };
    await sendLines(["G90", `G0 X${pose.x} Y${pose.y} Z${pose.z} F2400`, "M400", CMD_QUERY_POSE]);
    const actual = await readCapturePose();
    $("camera-status").textContent = `At capture pose ${formatPose(actual)}. Snap next. Pixel mapping is valid only for this pose.`;
  })();
});

async function showJpeg(frame: Uint8Array): Promise<void> {
  const copy = new Uint8Array(frame.byteLength);
  copy.set(frame);
  const blob = new Blob([copy], { type: "image/jpeg" });
  const bitmap = await createImageBitmap(blob);
  viewPhoto.width = bitmap.width;
  viewPhoto.height = bitmap.height;
  viewPhotoCtx.drawImage(bitmap, 0, 0);
  view.width = bitmap.width;
  view.height = bitmap.height;
  viewCtx.drawImage(bitmap, 0, 0);
  viewImage = viewPhotoCtx.getImageData(0, 0, viewPhoto.width, viewPhoto.height);
  detectedShape = null;
  rectifiedCache = null;
  mapLayerKey = "";
  photoLayerKey = "";
  bitmap.close();
  showLineupPreview(viewImage);
  drawView();
}

function showCameraNext(reason: string): void {
  $("camera-next").classList.remove("hidden");
  $("camera-next-reason").textContent = reason;
}

function hideCameraNext(): void {
  $("camera-next").classList.add("hidden");
}

async function waitForPong(state: ReturnType<typeof emptyAssembly>, timeoutMs: number): Promise<void> {
  const started = Date.now();
  while (!state.pong && Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
}

async function snapArmCamera(): Promise<Uint8Array> {
  if (!session.isOpen) {
    throw new Error("Leave the camera on the arm. Connect the phone to the arm with USB or Bluetooth.");
  }
  const state = emptyAssembly();
  const stop = session.onLine((line) => ingestCameraLine(state, line));
  try {
    let ack = false;
    let timedOut = false;
    let lines: string[] = [];
    let pingError = "";
    try {
      const result = await session.command(CAMERA_PING_COMMAND, INTERACTIVE_TIMEOUT_MS);
      ack = result.ok;
      lines = result.lines;
    } catch (error) {
      timedOut = error instanceof CommandError && /Timed out/i.test(error.message);
      lines = error instanceof CommandError ? error.lines : [];
      pingError = error instanceof Error ? error.message : "Camera ping failed";
      if (!timedOut) {
        const diagnosis = classifyCameraPing({ timedOut, ack, lines, pong: state.pong, error: pingError });
        throw new Error(diagnosis.message);
      }
    }
    await waitForPong(state, 1500);
    if (!state.pong) {
      logBle("camera: script silent, sending CAMSTART on the arm relay");
      try {
        await session.command(CAMERA_START_COMMAND, INTERACTIVE_TIMEOUT_MS);
      } catch (error) {
        logBle(`camera: CAMSTART ${error instanceof Error ? error.message : "no reply"}`);
      }
      await waitForPong(state, 8000);
      if (!state.pong) {
        try {
          await session.command(CAMERA_PING_COMMAND, INTERACTIVE_TIMEOUT_MS);
        } catch {
          // The diagnosis below reports the missing reply.
        }
        await waitForPong(state, 1500);
      }
    }
    const diagnosis = classifyCameraPing({ timedOut, ack, lines, pong: state.pong, error: pingError || undefined });
    if (diagnosis.kind !== "pong") {
      if (diagnosis.kind === "no-ack") {
        showBusyBanner(diagnosis.message);
      }
      throw new Error(diagnosis.message);
    }
    stop();
    return receiveArmCameraImage({
      send: async (line) => {
        await session.command(line, 8000);
      },
      onLine: (listener) => session.onLine(listener),
    }, {
      onProgress: (percent) => {
        $("camera-status").textContent = `Camera picture ${percent}%`;
      },
    });
  } finally {
    stop();
  }
}

$("snap-arm").addEventListener("click", () => {
  void (async () => {
    logBle("snap: Line up asked for a camera picture");
    if (cameraPrefersMock() && lastLink === "mock") {
      await readCapturePose();
      showRgba(renderPhotoMat());
      $("camera-status").textContent = "Mock camera photo. The workpiece is found on this picture.";
      $("lineup").click();
      return;
    }
    if (!session.isOpen) {
      noteCameraFailure("Snap camera", "Leave the camera on the arm. Connect the phone to the arm with USB or Bluetooth.");
      return;
    }
    const usbOnly = usbOnlyNote();
    if (usbOnly) {
      noteCameraFailure("Snap camera", usbOnly);
      return;
    }
    if (!capturePose) {
      noteCameraFailure("Snap camera", "Move to the capture pose before snapping.");
      return;
    }
    $("camera-status").textContent = "Asking the camera for a picture…";
    hideCameraNext();
    try {
      await readCapturePose();
      const snap = await snapArmCamera();
      await showJpeg(snap);
      $("camera-status").textContent = "Frame received through the arm link. Finding the workpiece.";
      logBle(`snap: received ${snap.length} bytes`);
      $("lineup").click();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Camera snapshot failed.";
      noteCameraFailure("Snap camera", `${message} ${CAMERA_START_SCRIPT} ${CAMERA_RESET_STANDBY}`);
    }
  })();
});

async function startPhoneCamera(): Promise<void> {
  throw new Error("Use the HUENIT camera. This app does not use the phone camera.");
}

$("webcam").addEventListener("click", () => {
  void startPhoneCamera().catch((error: unknown) => {
    $("camera-status").textContent = error instanceof Error ? error.message : "Camera permission failed";
  });
});

$("use-phone-camera").addEventListener("click", () => {
  void startPhoneCamera().catch((error: unknown) => {
    $("camera-status").textContent = error instanceof Error ? error.message : "Camera permission failed";
  });
});

$("cam-serial").addEventListener("click", () => {
  void (async () => {
    try {
      const serialCamera = new CameraSerialLink();
      cameraLink = serialCamera;
      await serialCamera.connect(num("cam-baud"));
      $("camera-status").textContent = "Advanced camera serial is open. Waiting for a JPEG frame.";
      const started = Date.now();
      const timer = window.setInterval(() => {
        const frame = cameraLink?.latestFrame();
        if (frame) {
          window.clearInterval(timer);
          void showJpeg(frame);
          $("camera-status").textContent = "Frame received from the camera’s own USB port.";
        } else if (Date.now() - started > 4000) {
          window.clearInterval(timer);
          $("camera-status").textContent = "No JPEG frame arrived on the camera serial port.";
        }
      }, 200);
    } catch (error) {
      $("camera-status").textContent = error instanceof Error ? error.message : "Could not open the camera serial port";
    }
  })();
});


function refreshCameraPortStatus(): void {
  $("camera-port-status").textContent = cameraInstallStatusText();
}

let cameraWorkPart: { done: number; total: number } | null = null;
let setupProgressPeak = 0;
const cameraWorkSteps: SetupStep[] = [
  { id: "connect", label: "Connect", state: "wait" },
  { id: "work", label: "Camera work", state: "wait" },
  { id: "done", label: "Done", state: "wait" },
];

function paintProgressBar(fillId: string, labelId: string, bar: Element | null, progress: { percent: number; label: string }): void {
  const fill = document.getElementById(fillId);
  const label = document.getElementById(labelId);
  if (fill) fill.style.width = `${progress.percent}%`;
  if (label) label.textContent = progress.label;
  bar?.setAttribute("aria-valuenow", String(progress.percent));
}

function paintSetupProgress(): void {
  const steps = cameraWorkBusy && !plugBusy ? cameraWorkSteps : plugSteps.length ? plugSteps : cameraWorkSteps;
  const raw = setupProgress(steps, cameraWorkPart);
  setupProgressPeak = holdSetupProgress(setupProgressPeak, raw.percent);
  const progress = { ...raw, percent: setupProgressPeak, label: formatSetupProgress(setupProgressPeak, raw.step, raw.total) };
  paintProgressBar("plug-progress-fill", "plug-progress-label", $("plug-progress"), progress);
  paintProgressBar("install-progress-fill", "install-progress-label", $("install-progress"), progress);
  paintProgressBar("setup-chip-fill", "setup-chip-label", $("setup-chip").querySelector(".setup-bar"), progress);
  const showChip = cameraWorkBusy || plugBusy || !$("plug-sheet").classList.contains("hidden") && plugSteps.length > 0;
  $("setup-chip").classList.toggle("hidden", !showChip && !cameraWorkBusy && !plugBusy);
  if (cameraWorkBusy || plugBusy) $("setup-chip").classList.remove("hidden");
}

async function showCameraHeapLog(): Promise<void> {
  const out = document.getElementById("camera-heap-log");
  if (!out) return;
  if (lastLink === "mock" && !realCameraUsb) {
    out.textContent = "Mock camera. No real heap log. A real camera writes gc and sys heap numbers to rd_crash.txt at launch.";
    return;
  }
  out.textContent = "Reading the camera heap log…";
  try {
    const line = await readCameraCrashLog();
    out.textContent = line || "The camera did not return a heap log.";
    if (line) noteSetupDetail(line);
  } catch (error) {
    out.textContent = error instanceof Error ? error.message : "Could not read the camera heap log.";
  }
}

const setupDetailLines: string[] = [];
let lastDiagCameraVersion = "";

function noteSetupDetail(text: string): void {
  const log = $("setup-detail-log");
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) return;
  setupDetailLines.push(line);
  if (setupDetailLines.length > 120) setupDetailLines.shift();
  const previous = log.textContent === "No setup details yet." ? "" : `${log.textContent}\n`;
  log.textContent = `${previous}${line}`.split("\n").slice(-40).join("\n");
}

function renderDiagReports(reports: DiagReport[], selected = reports[reports.length - 1] || null): void {
  const list = document.getElementById("diag-report-list");
  const out = document.getElementById("diag-report-out");
  const detail = document.getElementById("diag-report-detail");
  if (!list || !out || !detail) return;
  list.replaceChildren();
  for (const report of reports) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rd-tile";
    const line = friendlyDiagLine(compactDiagSummary(report), advancedIsOn());
    button.textContent = line;
    button.addEventListener("click", () => {
      void copyDiagEntry(line);
      renderDiagReports(reports, report);
    });
    list.append(button);
  }
  out.textContent = selected ? friendlyDiagLine(compactDiagSummary(selected), advancedIsOn()) : "No report yet.";
  detail.textContent = selected?.detail || "No detail yet.";
}

async function rememberDiagRun(result: string, failingStep: string): Promise<void> {
  const report: DiagReport = {
    id: `report-${Date.now()}`,
    time: new Date().toISOString(),
    appVersion: APK_RELEASE_TAG,
    cameraVersion: lastDiagCameraVersion || "unknown",
    result,
    failingStep,
    keyBytes: setupDetailLines.slice(-3).join(" | ") || "no bytes",
    detail: setupDetailLines.join("\n") || "No setup details.",
  };
  const reports = rotateDiagReports(loadDiagReports(), report);
  saveDiagReports(reports);
  renderDiagReports(reports, report);
  try {
    await savePublicDiagReport(diagReportFileName(report), JSON.stringify(report));
    const names = (await listPublicDiagReports()).filter((name) => name.endsWith(".txt")).sort();
    for (const name of names.slice(0, Math.max(0, names.length - 7))) await deletePublicDiagReport(name);
  } catch {
    // The in-app list still has the report if public storage is unavailable.
  }
}

async function refreshDiagReports(): Promise<void> {
  let reports = loadDiagReports();
  if (!reports.length) {
    const names = (await listPublicDiagReports()).filter((name) => name.endsWith(".txt")).sort();
    for (const name of names.slice(-7)) {
      try {
        const parsed = JSON.parse(await readPublicDiagReport(name)) as DiagReport;
        if (parsed?.id) reports = rotateDiagReports(reports, parsed);
      } catch {
        // Skip a report file that is not readable.
      }
    }
    if (reports.length) saveDiagReports(reports);
  }
  renderDiagReports(reports);
}

function setInstallStatus(text: string): void {
  noteSetupDetail(text);
  cameraWorkPart = parsePartProgress(text);
  $("camera-install-status").textContent = shownStatus(text);
  $("install-status").textContent = shownStatus(text);
  paintSetupProgress();
  if (cameraInstallConnected()) refreshCameraPortStatus();
}

function beginCameraWork(update = false): void {
  cameraWorkBusy = true;
  if (update) showCameraUpdateWarning(true);
  const connect = cameraWorkSteps[0];
  const work = cameraWorkSteps[1];
  const done = cameraWorkSteps[2];
  if (connect) connect.state = "done";
  if (work) work.state = "active";
  if (done) done.state = "wait";
  syncWakeLock();
  paintSetupProgress();
  $("install-progress").scrollIntoView({ block: "nearest", inline: "nearest" });
}

function endCameraWork(ok: boolean): void {
  cameraWorkBusy = false;
  showCameraUpdateWarning(false);
  cameraWorkPart = null;
  const work = cameraWorkSteps[1];
  const done = cameraWorkSteps[2];
  if (work) work.state = ok ? "done" : "fail";
  if (done) done.state = ok ? "done" : "wait";
  syncWakeLock();
  paintSetupProgress();
}

function runInstall(): void {
  if (cameraWorkBusy || plugBusy) return;
  beginCameraWork();
  void refreshRealCameraUsb().then(async () => {
    if (!cameraPrefersMock()) {
      const running = await probeCameraBeforeSetup();
      if (running && running.version && !cameraNeedsUpdate(running.version)) {
        setInstallStatus(runningCameraStatus(running.version, true));
        return { version: running.version, backup: "" };
      }
      if (running) await leaveRunningCameraScript(running.baud);
    }
    showCameraUpdateWarning(true);
    return installCameraBridge(setInstallStatus, cameraPrefersMock());
  }).then((result) => {
    $("camera-version").textContent = `Installed version ${result.version}`;
    refreshCameraPortStatus();
    if (!cameraInstallConnected()) $("camera-port-status").textContent = cameraPrefersMock() ? "Mock camera. No real camera is connected." : "Camera install finished.";
    endCameraWork(true);
  }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Camera bridge install failed";
    setInstallStatus(message);
    if (!cameraBackupReady()) {
      endCameraWork(false);
      return;
    }
    void (async () => {
      if (await cameraBootStillStarts(setInstallStatus, cameraPrefersMock())) {
        setInstallStatus(`Install failed. ${message} The camera boot.py was left unchanged.`);
        endCameraWork(false);
        return;
      }
      setInstallStatus("Install failed. Restoring the camera backup.");
      try {
        await restoreCameraBridge(setInstallStatus, cameraPrefersMock());
      } catch (restoreError) {
        setInstallStatus(restoreError instanceof Error ? restoreError.message : "Camera restore failed");
      }
      endCameraWork(false);
    })();
  });
}

function runRestore(): void {
  showCameraUpdateWarning(true);
  void refreshRealCameraUsb().then(async () => {
    if (!cameraPrefersMock()) {
      const running = await probeCameraBeforeSetup();
      if (running) await leaveRunningCameraScript(running.baud);
    }
    return restoreCameraBridge(setInstallStatus, cameraPrefersMock());
  }).then(() => {
    $("camera-version").textContent = "Original camera software restored.";
    showCameraUpdateWarning(false);
  }).catch((error: unknown) => {
    setInstallStatus(error instanceof Error ? error.message : "Camera restore failed");
    showCameraUpdateWarning(false);
  });
}

$("install-bridge").addEventListener("click", () => runInstall());
$("install-bridge-card").addEventListener("click", () => openTool("camera"));
$("restore-bridge").addEventListener("click", () => runRestore());
$("restore-bridge-advanced").addEventListener("click", () => runRestore());
$("camera-open-tools").addEventListener("click", () => openTool("camera"));
$("camera-open-diag").addEventListener("click", () => openTool("camera"));
$("camera-mock").classList.add("hidden");
if (!cameraInstallSupported()) $("camera-phone-note").classList.remove("hidden");
$("camera-connect").addEventListener("click", () => {
  void (async () => {
    await refreshRealCameraUsb();
    const mock = cameraPrefersMock();
    cameraInstallMock = mock;
    if (!mock && !cameraInstallSupported() && !realCameraUsb) {
      $("camera-phone-note").classList.remove("hidden");
      setInstallStatus("Use the Android app or a PC. This browser cannot open the camera USB connection.");
      return;
    }
    $("camera-port-status").textContent = mock
      ? "No real camera is connected. Using the mock camera."
      : "Opening the real HUENIT camera.";
    try {
      if (!mock) {
        const running = await probeCameraBeforeSetup();
        if (running) {
          setInstallStatus(runningCameraStatus(running.version, !cameraNeedsUpdate(running.version || 0)));
          refreshCameraPortStatus();
          paintCameraSource();
          return;
        }
      }
      await connectCameraInstall(setInstallStatus, mock, !mock);
      refreshCameraPortStatus();
      paintCameraSource();
    } catch (error) {
      refreshCameraPortStatus();
      const message = error instanceof Error ? error.message : "Could not connect the camera";
      setInstallStatus(message);
      logBle(`! Camera connect: ${message}`);
    }
  })();
});
$("camera-backup").addEventListener("click", () => {
  if (cameraWorkBusy || plugBusy) return;
  beginCameraWork();
  void refreshRealCameraUsb().then(async () => {
    if (!cameraPrefersMock()) {
      const running = await probeCameraBeforeSetup();
      if (running) await leaveRunningCameraScript(running.baud);
    }
    return backupCameraMain(setInstallStatus, cameraPrefersMock());
  }).then(() => {
    refreshCameraPortStatus();
    endCameraWork(true);
  }).catch((error: unknown) => {
    refreshCameraPortStatus();
    setInstallStatus(error instanceof Error ? error.message : "Backup failed");
    endCameraWork(false);
  });
});
$("camera-check").addEventListener("click", () => {
  if (cameraWorkBusy || plugBusy) return;
  beginCameraWork();
  void refreshRealCameraUsb().then(async () => {
    if (!cameraPrefersMock()) {
      const running = await probeCameraBeforeSetup();
      if (running?.version) {
        setInstallStatus(runningCameraStatus(running.version, !cameraNeedsUpdate(running.version)));
        return running.version;
      }
    }
    return checkCameraBridgeVersion(setInstallStatus, cameraPrefersMock());
  }).then((version) => {
    $("camera-version").textContent = `Bridge version ${version}`;
    endCameraWork(true);
  }).catch((error: unknown) => {
    setInstallStatus(error instanceof Error ? error.message : "Could not check the bridge version");
    endCameraWork(false);
  });
});
$("camera-zip").addEventListener("click", () => {
  void downloadBridgeZip().catch((error: unknown) => {
    setInstallStatus(error instanceof Error ? error.message : "Could not download the bridge files");
  });
});
$("test-connection").addEventListener("click", () => void testConnection());
$("test-connection-main").addEventListener("click", () => void testConnection());
$("test-connection-diag").addEventListener("click", () => void testConnection());

$("detect").addEventListener("click", () => {
  if (!viewImage) {
    $("cal-status").textContent = "Snap or load a view first.";
    return;
  }
  const mat = detectMat(viewImage);
  const piece = mat ? detectWorkpieceOnMat(viewImage, mat) : null;
  const found = piece
    ? { points: piece.outlinePx, area: piece.outlinePx.length }
    : detectWorkpieceBorder(viewImage.data, viewImage.width, viewImage.height);
  if (!found) {
    $("cal-status").textContent = "No workpiece border found.";
    return;
  }
  borderPixels = found.points;
  $("cal-status").textContent = `Border found, ${found.points.length} points.`;
  drawView();
});

function mappedShape(shape: ShapeDetection): ShapeDetection | null {
  if (!homography) return null;
  return mapShape(shape, (point) => applyHomography(homography!, point));
}

$("lineup").addEventListener("click", () => {
  if (!viewImage) {
    $("shape-status").textContent = "Snap a camera view first.";
    return;
  }
  const found = detectWorkpieceShape(viewImage);
  if (!found) {
    $("shape-status").textContent = "No workpiece shape found.";
    return;
  }
  detectedShape = found;
  borderPixels = found.outline;
  const armShape = mappedShape(found);
  if (!armShape) {
    $("shape-status").textContent = `${found.kind} detected at ${(found.confidence * 100).toFixed(0)}% confidence. Calibrate this capture pose before mapping to the arm.`;
    drawView();
    return;
  }
  const size = designSize();
  const fitted = fitDesignToShape(
    armShape,
    size.width,
    size.height,
    num("margin"),
    $<HTMLSelectElement>("center-mode").value as CenterMode,
  );
  if (!fitted) {
    $("shape-status").textContent = "The design does not fit inside that workpiece with the current margin.";
    drawView();
    return;
  }
  writePlacement({
    ...fitted,
    rotationDeg: snapRotation(fitted.rotationDeg, $<HTMLInputElement>("snap-rot").checked),
  });
  $("shape-status").textContent = `${found.kind} · ${(found.confidence * 100).toFixed(0)}% · ${armShape.width.toFixed(1)}×${armShape.height.toFixed(1)} mm. Accept or tweak, then frame.`;
});

$("accept-lineup").addEventListener("click", () => {
  const blocked = placementOutside();
  if (blocked) {
    $("shape-status").textContent = blocked;
    $("envelope-status").textContent = blocked;
    return;
  }
  $("shape-status").textContent = "Lineup accepted. Frame the job before burning.";
});

$("nudge-left").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, centerX: place.centerX - 1 });
});
$("nudge-right").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, centerX: place.centerX + 1 });
});
$("nudge-up").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, centerY: place.centerY + 1 });
});
$("nudge-down").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, centerY: place.centerY - 1 });
});
$("scale-up").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, widthMm: place.widthMm + 1, heightMm: place.heightMm + 1 });
});
$("scale-down").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({
    ...place,
    widthMm: Math.max(1, place.widthMm - 1),
    heightMm: Math.max(1, place.heightMm - 1),
  });
});
  const nudgeRotation = (delta: number) => {
    const place = placementFromInputs();
    writePlacement({ ...place, rotationDeg: place.rotationDeg + delta });
  };
  $("preview-rot-left").addEventListener("click", () => nudgeRotation(-5));
  $("preview-rot-right").addEventListener("click", () => nudgeRotation(5));
  $("rot-left").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, rotationDeg: place.rotationDeg - 5 });
});
$("rot-right").addEventListener("click", () => {
  const place = placementFromInputs();
  writePlacement({ ...place, rotationDeg: place.rotationDeg + 5 });
});

$("save-corner").addEventListener("click", () => {
  taughtCorners.push({ x: currentPose.x, y: currentPose.y });
  $("corner-status").textContent = `${taughtCorners.length} corner${taughtCorners.length === 1 ? "" : "s"} saved.`;
});

$("fit-corners").addEventListener("click", () => {
  const size = designSize();
  const fitted = fitDesignToCorners(taughtCorners, size.width, size.height, num("margin"));
  if (!fitted) {
    $("corner-status").textContent = "Save four corners first.";
    return;
  }
  writePlacement(fitted);
  rememberPlacementDefault(true);
  $("corner-status").textContent = "Design fitted to the taught corners.";
});

$("cal-start").addEventListener("click", () => {
  calibration = [];
  homography = null;
  $("cal-status").textContent = "Tap a point on the view, enter its arm X/Y, then save. Repeat for four points.";
  drawView();
});

$("cal-save-point").addEventListener("click", () => {
  if (!pendingPixel) {
    $("cal-status").textContent = "Tap a point on the view first.";
    return;
  }
  calibration.push({ pixel: pendingPixel, arm: { x: num("cal-x"), y: num("cal-y") } });
  $("cal-status").textContent = `${calibration.length} calibration point${calibration.length === 1 ? "" : "s"} saved.`;
  if (calibration.length >= 4) {
    homography = fitHomography(calibration);
    $("cal-status").textContent = homography
      ? "Calibration ready for this capture pose."
      : "Those four points do not define a map. Try again.";
  }
  drawView();
});

$("autofit").addEventListener("click", () => {
  if (!homography || borderPixels.length < 3) {
    $("cal-status").textContent = "Detect a border and finish calibration first.";
    return;
  }
  const armBorder = mapPolygon(homography, borderPixels);
  const size = designSize();
  const fitted = fitPlacementInside(armBorder, size.width, size.height, num("margin"));
  if (!fitted) return;
  writePlacement({
    ...fitted,
    rotationDeg: snapRotation(fitted.rotationDeg, $<HTMLInputElement>("snap-rot").checked),
  });
});

function applyPreset(preset: MaterialPreset): void {
  selectedPresetId = preset.id;
  $<HTMLInputElement>("power").value = String(preset.powerPercent);
  $<HTMLInputElement>("feed").value = String(preset.speedMmMin);
  $<HTMLInputElement>("passes").value = String(preset.passes);
  $<HTMLInputElement>("interval").value = String(preset.lineIntervalMm);
  $<HTMLInputElement>("laser-power").value = String(preset.powerPercent);
  $<HTMLInputElement>("thickness").value = String(preset.thicknessMm ?? 3);
  $<HTMLInputElement>("work-z").value = String(preset.focusZ ?? 0);
  $<HTMLInputElement>("z-step").value = String(preset.zStepMm ?? 0);
  $<HTMLSelectElement>("height-unit").value = "mm";
  $<HTMLInputElement>("work-height").value = String(preset.workpieceHeightMm ?? preset.thicknessMm ?? 3);
  $<HTMLInputElement>("focus-distance").value = String(preset.focusDistanceMm ?? 0);
  $<HTMLInputElement>("pointer-threshold").value = String(preset.laserThresholdS ?? 1);
  $<HTMLInputElement>("pointer-s").value = String(preset.pointerS ?? preset.laserThresholdS ?? 1);
  $("preset-note").textContent = `${preset.builtin ? "Starting point. " : "Saved preset. "}${preset.notes}${preset.safety ? ` ${preset.safety}` : ""}`;
  renderMaterialCards();
  syncSliderLabels();
  scene?.setEnvelopeZ(num("work-z") || 0);
  updateFocusNote();
}

function updateFocusNote(): void {
  const plan = focusForThickness(num("work-z"), num("thickness") || 3, num("thickness") || 3);
  $("focus-note").textContent = plan.note;
}

function renderPresetSelect(): void {
  const select = $<HTMLSelectElement>("preset");
  select.replaceChildren();
  for (const preset of [...BUILTIN_PRESETS, ...customPresets]) {
    const option = document.createElement("option");
    option.value = preset.id;
    option.textContent = preset.builtin ? `${preset.name} · starting point` : preset.name;
    select.append(option);
  }
  select.value = selectedPresetId;
  renderMaterialCards();
}

function renderMaterialCards(): void {
  const host = document.getElementById("material-cards");
  if (!host) return;
  host.replaceChildren();
  for (const raw of [...BUILTIN_PRESETS, ...customPresets]) {
    const preset = clampPreset(raw);
    const card = document.createElement("button");
    card.type = "button";
    card.className = "material-card rd-tile tool-card";
    card.classList.toggle("active", preset.id === selectedPresetId);
    card.innerHTML = `<span class="material-swatch" style="background:${preset.swatch || "#c8b48a"}"></span><strong>${preset.name}</strong><span class="note">${preset.goodFor || preset.notes}</span><span class="tool-chip">${preset.powerPercent}%</span>`;
    card.addEventListener("click", () => {
      $<HTMLSelectElement>("preset").value = preset.id;
      applyPreset(preset);
    });
    host.append(card);
  }
}

$("preset").addEventListener("change", () => {
  const preset = findPreset($<HTMLSelectElement>("preset").value, customPresets);
  if (preset) applyPreset(preset);
});

$("thickness").addEventListener("change", () => {
  const preset = findPreset(selectedPresetId, customPresets);
  const plan = focusForThickness(preset?.focusZ ?? num("work-z"), preset?.thicknessMm ?? 3, num("thickness"));
  $<HTMLInputElement>("work-z").value = plan.focusZ.toFixed(2);
  $("focus-note").textContent = plan.note;
});

$("focus-go").addEventListener("click", () => {
  if (!session.isOpen) return;
  void sendLines(["G90", `G0 Z${num("work-z")} F1200`, "M400", CMD_QUERY_POSE]);
});

$("focus-save").addEventListener("click", () => {
  $<HTMLInputElement>("work-z").value = currentPose.z.toFixed(2);
  updateFocusNote();
  $("preset-save").click();
  rememberFocusResult({
    focusZ: num("work-z"),
    powerPercent: num("power"),
    speedMmMin: num("feed"),
    label: "Saved focus Z",
  });
});

function currentPresetDraft(name: string, id: string): MaterialPreset {
  return clampPreset({
    id,
    name,
    builtin: false,
    powerPercent: num("power"),
    speedMmMin: num("feed"),
    passes: num("passes"),
    lineIntervalMm: num("interval"),
    thicknessMm: num("thickness"),
    focusZ: num("work-z"),
    zStepMm: num("z-step"),
    workpieceHeightMm: heightToMm(num("work-height"), $<HTMLSelectElement>("height-unit").value === "in" ? "in" : "mm"),
    focusDistanceMm: num("focus-distance"),
    laserThresholdS: num("pointer-threshold"),
    pointerS: num("pointer-s"),
    notes: "Saved on this device.",
  });
}

$("preset-save").addEventListener("click", () => {
  void (async () => {
    const name = $<HTMLInputElement>("preset-name").value.trim() || "My material";
    const existing = customPresets.find((item) => item.id === selectedPresetId && !item.builtin);
    const preset = currentPresetDraft(name, existing?.id ?? newPresetId());
    await saveCustomPreset(preset);
    customPresets = await listCustomPresets();
    selectedPresetId = preset.id;
    renderPresetSelect();
    applyPreset(preset);
  })();
});

async function exportPresets(statusId: "preset-note" | "work-status"): Promise<void> {
  const presets = await listCustomPresets();
  if (!presets.length) {
    $(statusId).textContent = "Save a material preset before exporting.";
    return;
  }
  const blob = new Blob([presetsFile(presets)], { type: "application/json" });
  const how = await shareOrSaveFile(blob, "robotdriver-presets.robotdriver", "application/json", "RobotDriver presets");
  $(statusId).textContent = how === "shared" ? "Presets shared." : "Presets saved.";
}

async function importPresets(file: File, statusId: "preset-note" | "work-status"): Promise<void> {
  const presets = parsePresetsFile(await file.text());
  if (!presets?.length) throw new Error("That presets file could not be opened.");
  for (const preset of presets) await saveCustomPreset(preset);
  customPresets = await listCustomPresets();
  renderPresetSelect();
  $(statusId).textContent = `Imported ${presets.length} preset${presets.length === 1 ? "" : "s"}.`;
}

function rememberFocusResult(partial: {
  presetId?: string;
  presetName?: string;
  square?: number;
  label?: string;
  variable?: string;
  focusZ: number;
  powerPercent: number;
  speedMmMin: number;
}): void {
  const current = findPreset(selectedPresetId, customPresets);
  saveFocusResult({
    id: `focus-${Date.now()}`,
    savedAt: Date.now(),
    presetId: partial.presetId ?? selectedPresetId,
    presetName: partial.presetName ?? current?.name ?? "Material",
    square: partial.square,
    label: partial.label,
    variable: partial.variable,
    focusZ: partial.focusZ,
    powerPercent: partial.powerPercent,
    speedMmMin: partial.speedMmMin,
  });
}

async function exportFocusResults(statusId: "focus-status" | "work-status"): Promise<void> {
  const results = readFocusResults();
  if (!results.length) {
    $(statusId).textContent = "Save a focus result before exporting.";
    return;
  }
  const blob = new Blob([focusResultsFile(results)], { type: "application/json" });
  const how = await shareOrSaveFile(blob, "robotdriver-focus.robotdriver", "application/json", "RobotDriver focus results");
  $(statusId).textContent = how === "shared" ? "Focus results shared." : "Focus results saved.";
}

function importFocusResults(fileText: string, statusId: "focus-status" | "work-status"): void {
  const results = parseFocusResultsFile(fileText);
  if (!results?.length) throw new Error("That focus results file could not be opened.");
  replaceFocusResults(results);
  const latest = results[0]!;
  $<HTMLInputElement>("work-z").value = latest.focusZ.toFixed(2);
  $<HTMLInputElement>("power").value = String(latest.powerPercent);
  $<HTMLInputElement>("feed").value = String(latest.speedMmMin);
  $(statusId).textContent = `Imported ${results.length} focus result${results.length === 1 ? "" : "s"}. Latest focus Z is ${latest.focusZ.toFixed(2)} mm.`;
}

$("preset-export")?.addEventListener("click", () => {
  void exportPresets("preset-note").catch((error: unknown) => {
    $("preset-note").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});
$("preset-import")?.addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  void importPresets(file, "preset-note").catch((error: unknown) => {
    $("preset-note").textContent = error instanceof Error ? error.message : "Import failed.";
  });
});
$("focus-export")?.addEventListener("click", () => {
  void exportFocusResults("focus-status").catch((error: unknown) => {
    $("focus-status").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});
$("focus-import")?.addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  void file.text().then((text) => importFocusResults(text, "focus-status")).catch((error: unknown) => {
    $("focus-status").textContent = error instanceof Error ? error.message : "Import failed.";
  });
});

async function importSavedWork(file: File): Promise<void> {
  if (file.name.endsWith(".zip") || file.type === "application/zip") {
    const samples = await teachImportZip(await file.arrayBuffer());
    for (const sample of samples) await saveTeachSample(sample);
    await refreshTeachBrowser();
    $("work-status").textContent = `Imported ${samples.length} dataset frame${samples.length === 1 ? "" : "s"}.`;
    return;
  }
  const text = await file.text();
  const kind = savedWorkKind(text);
  if (kind === "project") {
    const project = parseProjectFile(text);
    if (!project) throw new Error("That project file could not be opened.");
    saveLibraryProject(project);
    refreshProjectList();
    layoutDoc = { objects: project.objects, selectedId: project.objects[0]?.id ?? null };
    const flat = flattenCanvas(layoutDoc);
    syncingLayout = true;
    setDesignLines(flat.lines, flat.width, flat.height, project.name);
    syncingLayout = false;
    layoutDoc = { objects: project.objects, selectedId: project.objects[0]?.id ?? null };
    syncLayoutPreview();
    $("work-status").textContent = `Imported project ${project.name}.`;
    return;
  }
  if (kind === "presets") {
    await importPresets(file, "work-status");
    return;
  }
  if (kind === "focus") {
    importFocusResults(text, "work-status");
    return;
  }
  if (kind === "model") {
    await importTeachModel(file, "work-status");
    return;
  }
  throw new Error("That file is not a RobotDriver project, presets, focus results, dataset, or model.");
}

$("work-export-project")?.addEventListener("click", () => {
  void exportCurrentProject("work-status").catch((error: unknown) => {
    $("work-status").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});
$("work-export-presets")?.addEventListener("click", () => {
  void exportPresets("work-status").catch((error: unknown) => {
    $("work-status").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});
$("work-export-focus")?.addEventListener("click", () => {
  void exportFocusResults("work-status").catch((error: unknown) => {
    $("work-status").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});
$("work-export-dataset")?.addEventListener("click", () => {
  void exportTeachDataset("work-status").catch((error: unknown) => {
    $("work-status").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});
$("work-export-model")?.addEventListener("click", () => {
  void exportTeachModel("work-status").catch((error: unknown) => {
    $("work-status").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});
const IMPORT_ACCEPT: Record<string, string> = {
  image: ".png,.jpg,.jpeg,image/png,image/jpeg",
  vector: ".svg,.dxf,image/svg+xml",
  gcode: ".gcode,.nc,.txt,text/plain",
  project: ".robotdriver,.robotdriver-model,.json,.zip,application/json,application/zip",
};

function importKind(file: File): "image" | "vector" | "gcode" | "project" | "" {
  const name = file.name.toLowerCase();
  if (/\.(png|jpe?g)$/.test(name) || file.type.startsWith("image/") && !name.endsWith(".svg")) return "image";
  if (/\.(svg|dxf)$/.test(name)) return "vector";
  if (/\.(gcode|nc|txt)$/.test(name)) return "gcode";
  if (/\.(robotdriver|robotdriver-model|json|zip)$/.test(name)) return "project";
  return "";
}

function showImportPreview(file: File, detail: string): void {
  const box = $("import-preview");
  const image = $<HTMLImageElement>("import-preview-image");
  box.classList.remove("hidden");
  $("import-preview-name").textContent = file.name;
  $("import-preview-detail").textContent = detail;
  if (file.type.startsWith("image/") || /\.(png|jpe?g|svg)$/i.test(file.name)) {
    image.hidden = false;
    image.src = URL.createObjectURL(file);
    image.alt = file.name;
  } else {
    image.hidden = true;
    image.removeAttribute("src");
  }
}

async function importChosenFile(file: File): Promise<void> {
  const kind = importKind(file);
  if (!kind) throw new Error("That file type is not accepted. Use PNG, JPG, SVG, DXF, G-code, or a saved project.");
  if (kind === "project") {
    await importSavedWork(file);
    showImportPreview(file, $("work-status").textContent || "Saved project imported.");
    return;
  }
  await readFile(file);
  const meta = $("file-meta").textContent || "File loaded.";
  showImportPreview(file, meta);
}

$("import-card")?.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-import]");
  if (!button?.dataset.import) return;
  const input = $<HTMLInputElement>("work-import");
  input.accept = IMPORT_ACCEPT[button.dataset.import] || input.accept;
  input.click();
});
$("work-import")?.addEventListener("change", (event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  void importChosenFile(file).catch((error: unknown) => {
    $("work-status").textContent = error instanceof Error ? error.message : "Import failed.";
    showImportPreview(file, $("work-status").textContent || "Import failed.");
  });
});
$("import-drop")?.addEventListener("dragover", (event) => {
  event.preventDefault();
  $("import-drop").classList.add("drag");
});
$("import-drop")?.addEventListener("dragleave", () => $("import-drop").classList.remove("drag"));
$("import-drop")?.addEventListener("drop", (event) => {
  event.preventDefault();
  $("import-drop").classList.remove("drag");
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  void importChosenFile(file).catch((error: unknown) => {
    $("work-status").textContent = error instanceof Error ? error.message : "Import failed.";
    showImportPreview(file, $("work-status").textContent || "Import failed.");
  });
});

$("preset-delete").addEventListener("click", () => {
  void (async () => {
    const preset = customPresets.find((item) => item.id === selectedPresetId);
    if (!preset) {
      $("preset-note").textContent = "Built-in starting points stay in the list. Save a copy to edit and delete your own.";
      return;
    }
    await deleteCustomPreset(preset.id);
    customPresets = await listCustomPresets();
    selectedPresetId = "softwood";
    renderPresetSelect();
    const softwood = findPreset("softwood", customPresets);
    if (softwood) applyPreset(softwood);
  })();
});

$("dialect").addEventListener("change", () => {
  setLaserDialect(currentDialect(), currentScale());
});
$("scale").addEventListener("change", () => {
  setLaserDialect(currentDialect(), currentScale());
});

function refreshEnvelope(points: readonly Pose[]): void {
  scene?.setEnvelopeZ(num("work-z") || 0);
  const hit = firstUnreachable(points);
  if (hit) {
    envelopeBlock = envelopeMessage(hit);
    $("envelope-status").textContent = envelopeBlock;
    return;
  }
  envelopeBlock = "";
  $("envelope-status").textContent = points.length
    ? "This path stays inside the reachable sector."
    : "Jobs outside the reachable sector are blocked.";
}

function placementOutside(): string {
  const z = num("work-z") || 0;
  const corners = placementCorners(placementFromInputs()).map((corner) => ({ x: corner.x, y: corner.y, z }));
  const hit = firstUnreachable(corners);
  return hit ? envelopeMessage(hit) : "";
}

function generateDesign(): void {
  if (focusStripJob && focusPlan) {
    setLaserDialect(currentDialect(), currentScale());
    const place = placementFromInputs();
    loadGcode(
      focusStripGcode(focusPlan, place, {
        scale: currentScale(),
        travelFeed: 3000,
        burnLabels: $<HTMLInputElement>("focus-labels").checked,
      }),
      "focus-strip.gcode",
    );
    return;
  }
  if (powerLadderJob) {
    setLaserDialect(currentDialect(), currentScale());
    const place = placementFromInputs();
    loadGcode(
      powerLadderGcode(place, {
        scale: currentScale(),
        travelFeed: 3000,
        z: num("work-z") || 0,
        speedMmMin: POWER_LADDER_SPEED_MM_MIN,
      }),
      "power-ladder.gcode",
    );
    return;
  }
  setLaserDialect(currentDialect(), currentScale());
  const blocked = placementOutside();
  if (blocked) {
    $("envelope-status").textContent = blocked;
    $("file-meta").textContent = blocked;
    return;
  }
  const place = placementFromInputs();
  const power = num("power") / 100;
  const feed = num("feed");
  const passes = num("passes");
  const z = num("work-z");
  const zStepMm = num("z-step");
  if (layoutDoc.objects.length > 1 || layoutDoc.objects.some((object) => object.mode !== "line")) {
    const kerf = num("kerf") || 0;
    const jobDoc = cloneDoc(layoutDoc);
    if (kerf) {
      for (const object of jobDoc.objects) object.lines = offsetClosedPolylines(object.lines, kerf);
    }
    loadGcode(
      canvasToGcode(jobDoc, place, {
        scale: currentScale(),
        travelFeed: 3000,
        z,
        zStepMm,
      }),
      sourceName.endsWith(" placed") ? sourceName : `${sourceName} placed`,
    );
    return;
  }
  if (designLines) {
    loadGcode(
      polylinesToGcode(offsetClosedPolylines(designLines.lines, num("kerf") || 0), place, {
        power,
        scale: currentScale(),
        feed,
        travelFeed: 3000,
        z,
        designWidth: designLines.width,
        designHeight: designLines.height,
        passes,
        zStepMm,
      }),
      sourceName.endsWith(" placed") ? sourceName : `${sourceName} placed`,
    );
    return;
  }
  if (designImage) {
    const mode = $<HTMLSelectElement>("raster-mode").value;
    if (mode === "outline" || mode === "sketch") {
      const traced = tracePhotoLines();
      if (traced.length) {
        loadGcode(
          polylinesToGcode(traced, place, {
            power,
            scale: currentScale(),
            feed,
            travelFeed: 3000,
            z,
            designWidth: designImage.width,
            designHeight: designImage.height,
            passes,
            zStepMm,
          }),
          sourceName.endsWith(" outline") ? sourceName : `${sourceName} outline`,
        );
        return;
      }
    }
    loadGcode(
      rasterToGcode(designImage.data, designImage.width, designImage.height, {
        placement: place,
        power,
        scale: currentScale(),
        feed,
        travelFeed: 3000,
        z,
        threshold: photoThreshold(),
        contrast: photoContrast(),
        gamma: num("photo-gamma") || 1,
        sharpen: num("photo-sharpen") || 0,
        overscanMm: num("overscan") || 0,
        mode: mode === "outline" || mode === "sketch" ? "threshold" : (mode as "threshold" | "dither" | "grayscale"),
        lineIntervalMm: num("interval"),
        scanAngleDeg: num("scan-angle") || 0,
        bidirectional: $<HTMLInputElement>("scan-bidir")?.checked !== false,
        passes,
        zStepMm,
      }),
      sourceName.endsWith(" placed") ? sourceName : `${sourceName} placed`,
    );
    return;
  }
  $("file-meta").textContent = "Load a photo, PNG, JPG, SVG, job file, text, shape, or QR design first.";
}

$("generate").addEventListener("click", () => generateDesign());
$("text-arc")?.addEventListener("change", () => applyTextDesign());
$("text-arc-radius")?.addEventListener("input", () => {
  $("text-arc-out").textContent = `${num("text-arc-radius")} mm`;
  if ($<HTMLInputElement>("text-arc").checked) applyTextDesign();
});
$("array-apply")?.addEventListener("click", () => {
  if (!designLines) {
    $("project-status").textContent = "Open a drawing, text, or shape before making an array.";
    return;
  }
  const grid = arrayPolylines(designLines.lines, num("array-cols") || 1, num("array-rows") || 1, num("array-gap") || 0);
  setDesignLines(grid.lines, grid.width, grid.height, `${sourceName} array`);
  $("project-status").textContent = "Array ready.";
});
$("project-save")?.addEventListener("click", () => {
  if (!designLines) {
    $("project-status").textContent = "Save works for drawings, text, and shapes. Reload a photo from the gallery.";
    return;
  }
  saveProject({
    name: sourceName,
    savedAt: Date.now(),
    sourceKind,
    sourceName,
    sourceText,
    lines: designLines.lines,
    width: designLines.width,
    height: designLines.height,
  });
  const id = `project-${Date.now()}`;
  saveLibraryProject({ id, name: sourceName || "Project", savedAt: Date.now(), objects: cloneDoc(layoutDoc).objects });
  refreshProjectList();
  $("project-status").textContent = "Project saved on this device.";
});
$("project-open")?.addEventListener("click", () => {
  const picked = ($("project-list") as HTMLSelectElement | null)?.value;
  const library = picked ? loadLibraryProject(picked) : null;
  if (library?.objects.length) {
    layoutDoc = { objects: library.objects, selectedId: library.objects[0]?.id ?? null };
    const flat = flattenCanvas(layoutDoc);
    syncingLayout = true;
    setDesignLines(flat.lines, flat.width, flat.height, library.name);
    syncingLayout = false;
    layoutDoc = { objects: library.objects, selectedId: library.objects[0]?.id ?? null };
    syncLayoutPreview();
    $("project-status").textContent = `Opened ${library.name}.`;
    return;
  }
  const project = loadProject();
  if (!project?.lines?.length) {
    $("project-status").textContent = "No saved project on this device.";
    return;
  }
  setDesignLines(project.lines, project.width, project.height, project.sourceName || project.name);
  $("project-status").textContent = `Opened ${project.name}.`;
});
$("project-duplicate")?.addEventListener("click", () => {
  const picked = ($("project-list") as HTMLSelectElement | null)?.value;
  const copy = picked ? duplicateLibraryProject(picked) : null;
  refreshProjectList();
  $("project-status").textContent = copy ? `Duplicated ${copy.name}.` : "Save a project before duplicating it.";
});
$("project-file")?.addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  void file.text().then((text) => {
    const project = parseProjectFile(text);
    if (!project) {
      $("project-status").textContent = "That project file could not be opened.";
      return;
    }
    saveLibraryProject(project);
    refreshProjectList();
    layoutDoc = { objects: project.objects, selectedId: project.objects[0]?.id ?? null };
    const flat = flattenCanvas(layoutDoc);
    syncingLayout = true;
    setDesignLines(flat.lines, flat.width, flat.height, project.name);
    syncingLayout = false;
    layoutDoc = { objects: project.objects, selectedId: project.objects[0]?.id ?? null };
    syncLayoutPreview();
    $("project-status").textContent = `Opened ${project.name}.`;
  });
});
async function exportCurrentProject(statusId: "project-status" | "work-status"): Promise<void> {
  if (!layoutDoc.objects.length) {
    $(statusId).textContent = "Save the project before exporting it.";
    return;
  }
  const project = { id: `share-${Date.now()}`, name: sourceName || "Project", savedAt: Date.now(), objects: cloneDoc(layoutDoc).objects };
  const how = await shareOrSaveFile(projectBlob(project), projectDownloadName(project.name), "application/json", "RobotDriver project");
  $(statusId).textContent = how === "shared" ? "Project file shared." : "Project file saved.";
}

$("project-share")?.addEventListener("click", () => {
  void exportCurrentProject("project-status").catch((error: unknown) => {
    $("project-status").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});

function commitLayout(): void {
  layoutHistory.push(layoutDoc);
}

function applyLayoutChange(): void {
  if (!layoutDoc.objects.length) {
    syncLayoutPreview();
    return;
  }
  const imageOnly = layoutDoc.objects.length === 1 && layoutDoc.objects[0]?.mode === "image" && !!designImage;
  if (!imageOnly) {
    syncingLayout = true;
    const flat = flattenCanvas(layoutDoc);
    designLines = flat;
    designImage = null;
    syncingLayout = false;
  }
  syncPlacementFromLayout();
  syncLayoutPreview();
  refreshDesignPreview();
}

$("canvas-add")?.addEventListener("click", () => {
  addingAnother = true;
  $("canvas-status").textContent = "Choose the next drawing, text, or shape.";
});
$("canvas-undo")?.addEventListener("click", () => {
  const previous = layoutHistory.undo(layoutDoc);
  if (!previous) {
    $("canvas-status").textContent = "Nothing to undo.";
    return;
  }
  layoutDoc = previous;
  applyLayoutChange();
});
$("canvas-redo")?.addEventListener("click", () => {
  const next = layoutHistory.redo(layoutDoc);
  if (!next) {
    $("canvas-status").textContent = "Nothing to redo.";
    return;
  }
  layoutDoc = next;
  applyLayoutChange();
});
$("canvas-delete")?.addEventListener("click", () => {
  if (!layoutDoc.selectedId) {
    $("canvas-status").textContent = "Tap an object, then delete it.";
    return;
  }
  commitLayout();
  layoutDoc.objects = layoutDoc.objects.filter((object) => object.id !== layoutDoc.selectedId);
  layoutDoc.selectedId = layoutDoc.objects[0]?.id ?? null;
  applyLayoutChange();
});
for (const button of document.querySelectorAll<HTMLButtonElement>("#canvas-align [data-align]")) {
  button.addEventListener("click", () => {
    commitLayout();
    alignCanvas(layoutDoc, button.dataset.align as "left" | "center" | "right" | "top" | "middle" | "bottom");
    applyLayoutChange();
  });
}
$("canvas-spread-x")?.addEventListener("click", () => {
  commitLayout();
  distributeCanvas(layoutDoc, "x");
  applyLayoutChange();
});
$("canvas-spread-y")?.addEventListener("click", () => {
  commitLayout();
  distributeCanvas(layoutDoc, "y");
  applyLayoutChange();
});
for (const button of document.querySelectorAll<HTMLButtonElement>("#layer-mode-seg button")) {
  button.addEventListener("click", () => {
    const selected = layoutDoc.objects.find((object) => object.id === layoutDoc.selectedId);
    if (!selected) return;
    commitLayout();
    selected.mode = (button.dataset.mode as LayerMode) || "line";
    applyLayoutChange();
  });
}
for (const id of ["layer-power", "layer-speed", "layer-passes", "layer-interval", "layer-angle", "layer-overscan", "layer-bidir"]) {
  $(id)?.addEventListener("change", () => {
    const selected = layoutDoc.objects.find((object) => object.id === layoutDoc.selectedId);
    if (!selected) return;
    commitLayout();
    selected.powerPercent = num("layer-power") || selected.powerPercent;
    selected.speedMmMin = num("layer-speed") || selected.speedMmMin;
    selected.passes = num("layer-passes") || selected.passes;
    selected.fillIntervalMm = num("layer-interval") || selected.fillIntervalMm;
    selected.fillAngleDeg = num("layer-angle") || 0;
    selected.overscanMm = num("layer-overscan") || 0;
    selected.bidirectional = $<HTMLInputElement>("layer-bidir").checked;
    applyLayoutChange();
  });
}
if (document.getElementById("layout-canvas")) {
  layoutPanel = bindCanvasPanel($<HTMLCanvasElement>("layout-canvas"), () => layoutDoc, {
    onChange: () => applyLayoutChange(),
    onCommit: () => commitLayout(),
    view: () => ({
      pose: layoutPose(),
      z: num("work-z") || 0,
      image: designImage,
    }),
  });
}
let nudgeStepMm = 1;
for (const button of document.querySelectorAll<HTMLButtonElement>("#nudge-step button")) {
  button.addEventListener("click", () => {
    nudgeStepMm = Number(button.dataset.step) || 1;
    for (const item of document.querySelectorAll<HTMLButtonElement>("#nudge-step button")) {
      item.classList.toggle("active", item === button);
    }
  });
}
for (const button of document.querySelectorAll<HTMLButtonElement>(".nudge-pad [data-nudge]")) {
  button.addEventListener("click", () => {
    const selected = layoutDoc.objects.find((object) => object.id === layoutDoc.selectedId);
    if (!selected) {
      $("canvas-status").textContent = "Tap an object, then nudge it.";
      return;
    }
    commitLayout();
    if (button.dataset.nudge === "left") selected.x -= nudgeStepMm;
    if (button.dataset.nudge === "right") selected.x += nudgeStepMm;
    if (button.dataset.nudge === "up") selected.y += nudgeStepMm;
    if (button.dataset.nudge === "down") selected.y -= nudgeStepMm;
    applyLayoutChange();
  });
}
$("canvas-center")?.addEventListener("click", () => {
  const selected = layoutDoc.objects.find((object) => object.id === layoutDoc.selectedId);
  if (!selected) {
    $("canvas-status").textContent = "Tap an object, then center it.";
    return;
  }
  commitLayout();
  const box = objectBounds(selected);
  selected.x += MAT_WIDTH_MM / 2 - (box.minX + box.maxX) / 2;
  selected.y += MAT_HEIGHT_MM / 2 - (box.minY + box.maxY) / 2;
  applyLayoutChange();
});
refreshProjectList();

$("focus-prepare").addEventListener("click", () => prepareFocusStrip());
$("focus-test-link").addEventListener("click", () => openTool("focus"));
$("snow-focus").addEventListener("click", () => openTool("focus"));
$("tools-snowflake").addEventListener("click", () => {
  openTool("snowflake");
});

function openDesignHome(): void {
  showTab("place", "design");
  $("design-card").classList.remove("hidden");
  $("preview-card").classList.add("hidden");
}

function toolTourSteps(id: string): Array<{ id: string; target: string; title: string; body: string; prepare?: () => void }> {
  return tourStepsFrom(toolTourDefs(id));
}

function tourStepsFrom(defs: ToolTourDef[]): Array<{ id: string; target: string; title: string; body: string; prepare?: () => void }> {
  return defs.map((step) => ({
    id: step.id,
    target: step.target,
    title: step.title,
    body: step.body,
    prepare: () => openTool(step.page, false),
  }));
}

let toolTourTimer = 0;

function cancelToolTour(): void {
  window.clearTimeout(toolTourTimer);
  toolTourTimer = 0;
}

function maybeToolTour(id: string, force = false): void {
  if (tutorial?.mainTourActive()) return;
  if (!force && !tourSeen()) return;
  if (!force && toolTourSeen(id)) return;
  const steps = toolTourSteps(id);
  if (!steps.length) return;
  cancelToolTour();
  toolTourTimer = window.setTimeout(() => {
    toolTourTimer = 0;
    if (tutorial?.mainTourActive()) return;
    if (!force) markToolTourSeen(id);
    tutorial?.startMiniTour(steps);
  }, 240);
}

function openTool(id: string, tour = true): void {
  rememberTool(id);
  if (id === "design") {
    openDesignHome();
    syncLayoutPreview();
    layoutPanel?.draw();
  } else if (id === "photo") {
    openDesignHome();
    $("photo-gallery")?.focus();
  } else if (id === "text") {
    openDesignHome();
    openDesignEditor("text");
    syncDesignEditors();
    refreshDesignPreview();
  } else if (id === "snowflake") {
    openDesignHome();
    openDesignEditor("snowflake");
    syncDesignEditors();
    refreshDesignPreview();
  } else if (id === "array") {
    openDesignHome();
    const tools = document.getElementById("design-tools") as HTMLDetailsElement | null;
    if (tools) tools.open = true;
  } else if (id === "live") {
    showTab("place", "preview");
    $("design-card").classList.add("hidden");
    $("preview-card").classList.remove("hidden");
    document.getElementById("live-camera-panel")?.scrollIntoView({ block: "center" });
  } else if (id === "report" || id === "diagnostics") {
    showRoot("diagnostics");
    if (id === "report") document.getElementById("cam-report-share")?.scrollIntoView({ block: "center" });
  } else if (id === "coin") {
    coinSceneActive = true;
    showToolsPage("coin");
  } else if (id === "burn") {
    showTab("run", "burn");
  } else if (id === "assistant") {
    openSetupAssistant();
  } else if (id === "sim-burn" || id === "make3d" || id === "teach" || id === "focus" || id === "materials" || id === "camera" || id === "setup" || id === "mat" || id === "lineup" || id === "placement" || id === "grid" || id === "jobs" || id === "path" || id === "commands" || id === "stop") {
    showToolsPage(id);
    if (id === "teach") void refreshRealCameraUsb().then(() => paintTeachCameraSource());
  }
  if (tour) maybeToolTour(id);
}

mountSimTools({
  design: () => ({
    commands,
    layoutDoc,
    designImage,
    designLines,
    gcodePreview,
    power: num("power") || 70,
    speed: num("feed") || 1800,
    scale: currentScale(),
    start: currentPose,
  }),
  burnForReal: () => showTab("run", "burn"),
});
renderToolsHome();
$("tools-index").addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLElement>("[data-tool-open], [data-project]");
  if (!button) return;
  if (button.dataset.project) {
    const project = GUIDED_PROJECTS.find((item) => item.id === button.dataset.project);
    if (!project) return;
    rememberTool(project.tools[0]!);
    for (const tool of project.tools) markToolTourSeen(tool);
    cancelToolTour();
    tutorial?.startMiniTour(tourStepsFrom(guidedTourDefs(project.tools)));
    return;
  }
  if (button.dataset.toolOpen) openTool(button.dataset.toolOpen);
});
$("tools-tour-replay")?.addEventListener("click", () => {
  tutorial?.startMiniTour([
    { id: "tools-1", target: "#tools-hero", title: "Try this next", body: "**This card suggests a tool** you have not opened yet.", prepare: () => showToolsPage("") },
    { id: "tools-2", target: "#tools-sections", title: "Pick a card", body: "**Each card says what the tool does** and about how long it takes.", prepare: () => showToolsPage("") },
    { id: "tools-3", target: "#import-card", title: "Import a file", body: "**Choose Image, SVG, G-code, or a saved project.** The preview shows what was opened.", prepare: () => showToolsPage("") },
  ]);
});
function paintAiProject(): void {
  const project = activeAiProject;
  const capture = document.getElementById("ai-capture");
  if (!project) {
    $("ai-status").textContent = "Choose a project, then run it on the camera.";
    capture?.classList.add("hidden");
    return;
  }
  paintCoinPanel(project.feature === "coin");
  if (project.feature === "teach") {
    const label = project.labels[aiTeachLabel] || project.labels[0] || "object";
    const have = aiTeachCounts.get(label) ?? 0;
    $("ai-status").textContent = `${project.title}: show ${label.replace(/_/g, " ")} and save ${project.examplesPerLabel} examples. ${have} of ${project.examplesPerLabel}.`;
    capture?.classList.remove("hidden");
  } else {
    $("ai-status").textContent = `${project.title}. ${project.blurb}`;
    capture?.classList.add("hidden");
  }
  renderAiHome(project.id);
}

function openPowerLadder(): void {
  const preset = findPreset("softwood", customPresets);
  if (preset) applyPreset(preset);
  $<HTMLInputElement>("feed").value = String(POWER_LADDER_SPEED_MM_MIN);
  syncSliderLabels();
  const size = powerLadderSize();
  powerLadderJob = true;
  setDesignLines(powerLadderPreviewLines(), size.widthMm, size.heightMm, "power-ladder");
  writePlacement({
    ...placementFromInputs(),
    widthMm: size.widthMm,
    heightMm: size.heightMm,
  });
  generateDesign();
  showTab("place", "design");
  $("design-card").classList.remove("hidden");
  $("preview-card").classList.add("hidden");
  $("file-meta").textContent = `Power test ladder. ${powerLadderLegend()}`;
  prefillSimBurn("wood", 100, POWER_LADDER_SPEED_MM_MIN, true);
}

function openLaserProject(project: LaserProject): void {
  const preset = findPreset(project.presetId, customPresets);
  if (preset) applyPreset(preset);
  if (project.design.kind === "ladder") {
    openPowerLadder();
    return;
  } else if (project.design.kind === "text") {
    $<HTMLInputElement>("design-text").value = project.design.text;
    openDesignEditor("text");
  } else if (project.design.kind === "shape") {
    setQuickShape(project.design.shape, project.design.sizeMm);
    openDesignEditor("shape");
  } else {
    openDesignEditor("snowflake");
  }
  showTab("place", "design");
  $("design-card").classList.remove("hidden");
  $("preview-card").classList.add("hidden");
  prefillSimBurn(project.simMaterial, preset?.powerPercent ?? 70, preset?.speedMmMin ?? 1800);
}

function openAiProject(project: AiProject): void {
  activeAiProject = project;
  aiTeachCounts = new Map();
  aiTeachLabel = 0;
  $("ai-result").textContent = "";
  if (project.feature === "shape") {
    setQuickShape(project.id === "ai-workpiece" ? "rect" : "circle", 40);
    openDesignEditor("shape");
  }
  showRoot("ai");
  paintAiProject();
}

async function ensureCameraLink(allowMock = false): Promise<void> {
  if (!realHardwareOpen() && !(allowMock && mockHardwareOpen())) {
    offerConnectPopup("Connect the arm first. AI Models uses the real camera through the arm.");
    throw new Error("Connect the arm first. AI Models uses the real camera through the arm.");
  }
  await session.command(CAMERA_START_COMMAND, 4000);
}

let lastCoinTally: CoinTally | null = null;

function paintCoinPanel(show: boolean): void {
  const panel = document.getElementById("ai-coin-panel");
  panel?.classList.toggle("hidden", !show);
  document.getElementById("ai-hero")?.classList.toggle("coin-open", show);
  if (!show) return;
  const select = document.getElementById("ai-coin-teach-kind") as HTMLSelectElement | null;
  if (!select) return;
  const currency = currencyForLanguage(currentLang());
  select.innerHTML = coinsForCurrency(currency).map((kind) => `<option value="${kind.id}">${kind.label}</option>`).join("");
}

async function runCoinSorter(): Promise<void> {
  await ensureCameraLink(true);
  const currency = currencyForLanguage(currentLang());
  let homography = null;
  try {
    const findLines: string[] = [];
    const stopFind = session.onLine((line) => findLines.push(line));
    try {
      const reply = await session.command(CAMERA_FIND_COMMAND, 8000);
      findLines.push(...reply.lines);
    } finally {
      stopFind();
    }
    const found = findLines.map(parseCamFound).find((item) => item);
    homography = found ? matFromCamFind(found)?.homography ?? null : null;
  } catch {
    homography = null;
  }
  const lines: string[] = [];
  const stop = session.onLine((line) => { lines.push(line); });
  try {
    const reply = await session.command(cameraCoinCommand(currency), 8000);
    lines.push(...reply.lines);
    const started = Date.now();
    while (Date.now() - started < 1800) {
      if (parseCamCoins(lines).length || lines.some((line) => /\bCAMERR\b/i.test(line))) break;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  } finally {
    stop();
  }
  const error = lines.find((line) => /\bCAMERR\b/i.test(line));
  if (error) throw new Error("The camera could not finish the coin check.");
  const coins = parseCamCoins(lines);
  const header = lines.map(parseCamCoinHeader).find((item) => item);
  if (header && !homography) {
    for (const coin of coins) {
      if (!(coin.diameterMm > 0) && header.mmPerPx > 0) coin.diameterMm = coin.diameterPx * header.mmPerPx;
    }
  }
  const tally = sortCoins(coins, currency, homography);
  lastCoinTally = tally;
  paintCoinPanel(true);
  const canvas = document.getElementById("ai-coin-map") as HTMLCanvasElement | null;
  if (canvas) drawCoinMap(canvas, tally);
  const text = coinTallyText(tally, currentLang());
  $("ai-coin-tally").textContent = text;
  $("ai-result").textContent = text;
  document.getElementById("ai-coin-panel")?.scrollIntoView({ block: "nearest" });
}

async function askCameraAi(command: string): Promise<string[]> {
  await ensureCameraLink();
  const lines: string[] = [];
  const stop = session.onLine((line) => { lines.push(line); });
  try {
    const reply = await session.command(command, 8000);
    lines.push(...reply.lines);
    const started = Date.now();
    while (Date.now() - started < 1600) {
      if (lines.some((line) => parseCameraAiLine(line) || /\bCAMACK class\b/i.test(line) || /\bCAMERR\b/i.test(line))) break;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  } finally {
    stop();
  }
  const error = lines.find((line) => /\bCAMERR\b/i.test(line));
  if (error) throw new Error("The camera could not finish that check.");
  return lines;
}

async function runAiProject(): Promise<void> {
  const project = activeAiProject;
  if (!project) throw new Error("Choose an AI project first.");
  $("ai-result").textContent = "Asking the camera…";
  if (project.feature === "shape") {
    await ensureCameraLink();
    const shape = await askCameraShape();
    $("ai-result").textContent = `Shape ${Math.round(shape.confidence * 100)}%.`;
    return;
  }
  if (project.feature === "color") {
    const lines = await askCameraAi(cameraColorCommand(project.color || ""));
    const hit = lines.map(parseCameraAiLine).find((item) => item?.kind === "color");
    $("ai-result").textContent = hit ? friendlyAiResult(hit) : "The camera did not return a color.";
    return;
  }
  if (project.feature === "coin") {
    await runCoinSorter();
    return;
  }
  if (project.feature === "face") {
    const lines = await askCameraAi(CAMERA_FACE_COMMAND);
    const hit = lines.map(parseCameraAiLine).find((item) => item?.kind === "face");
    $("ai-result").textContent = hit ? friendlyAiResult(hit) : "The camera did not return a face result.";
    return;
  }
  const lines = await askCameraAi(CAMERA_CLASS_RUN);
  const hit = lines.map(parseCameraAiLine).find((item) => item?.kind === "class");
  $("ai-result").textContent = hit ? friendlyAiResult(hit) : "The camera did not return a class.";
}

async function captureAiExample(): Promise<void> {
  const project = activeAiProject;
  if (!project || project.feature !== "teach") return;
  const label = project.labels[aiTeachLabel] || project.labels[0] || "object";
  const saved = project.labels.reduce((sum, item) => sum + (aiTeachCounts.get(item) ?? 0), 0);
  if (!saved) await askCameraAi(CAMERA_CLASS_CLEAR);
  await askCameraAi(cameraClassAddCommand(label));
  const next = Math.min(project.examplesPerLabel, (aiTeachCounts.get(label) ?? 0) + 1);
  aiTeachCounts.set(label, next);
  if (next >= project.examplesPerLabel && aiTeachLabel < project.labels.length - 1) aiTeachLabel += 1;
  paintAiProject();
  $("ai-result").textContent = `Saved ${label.replace(/_/g, " ")}.`;
}

$("learn-index")?.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLElement>("[data-tool-open], [data-project], [data-learn-tour], [data-learn-project]");
  if (!button) return;
  if (button.dataset.learnProject) {
    const laser = laserProject(button.dataset.learnProject);
    if (laser) {
      openLaserProject(laser);
      return;
    }
    const ai = aiProject(button.dataset.learnProject);
    if (ai) openAiProject(ai);
    return;
  }
  if (button.dataset.learnTour) {
    openTool(button.dataset.learnTour, true);
    return;
  }
  if (button.dataset.project) {
    const project = GUIDED_PROJECTS.find((item) => item.id === button.dataset.project);
    if (!project) return;
    rememberTool(project.tools[0]!);
    for (const tool of project.tools) markToolTourSeen(tool);
    cancelToolTour();
    tutorial?.startMiniTour(tourStepsFrom(guidedTourDefs(project.tools)));
    return;
  }
  if (button.dataset.toolOpen) {
    navRoot = "learn";
    openTool(button.dataset.toolOpen);
  }
});
$("learn-tour-replay")?.addEventListener("click", () => {
  tutorial?.startMiniTour([
    { id: "learn-1", target: "#replay-mock-tutorial", title: "Practice first", body: "**Replay the mock tutorial** to walk through a pretend job.", prepare: () => showRoot("learn") },
    { id: "learn-2", target: "#learn-laser-projects", title: "Laser projects", body: "**Laser projects fill a 2.5 W preset** and open the design on Laser.", prepare: () => showRoot("learn") },
    { id: "learn-3", target: "#learn-ai-projects", title: "AI Models projects", body: "**AI projects run shape, color, face, or teach on the camera.**", prepare: () => showRoot("learn") },
  ]);
});
$("open-diagnostics")?.addEventListener("click", () => showRoot("diagnostics"));
$("laser-projects-link")?.addEventListener("click", () => {
  showRoot("learn");
  document.getElementById("learn-laser-heading")?.scrollIntoView({ block: "start" });
});
$("ai-projects-link")?.addEventListener("click", () => {
  showRoot("learn");
  document.getElementById("learn-ai-heading")?.scrollIntoView({ block: "start" });
});
$("ai-project-grid")?.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLElement>("[data-ai-project]");
  const project = button?.dataset.aiProject ? aiProject(button.dataset.aiProject) : undefined;
  if (project) openAiProject(project);
});
$("ai-run")?.addEventListener("click", () => {
  void runAiProject().catch((error: unknown) => {
    $("ai-result").textContent = error instanceof Error ? error.message : "The camera check stopped.";
  });
});
$("ai-coin-point")?.addEventListener("click", () => {
  void (async () => {
    if (!lastCoinTally?.coins.length) throw new Error("Run Coin sorter first.");
    if (!jogHardwareReady()) {
      offerConnectPopup("Connect the arm first. Point to each needs the arm.");
      throw new Error("Connect the arm first. Point to each needs the arm.");
    }
    const poseZ = 30;
    const pose = layoutPose();
    const placed = lastCoinTally.coins.map((coin) => coin.matMm ? { ...coin, matMm: matMmToArm(pose, coin.matMm) } : coin);
    await sendLines(coinPointMoves(placed, poseZ));
    $("ai-result").textContent = "Pointed to each coin with the laser off.";
  })().catch((error: unknown) => {
    $("ai-result").textContent = error instanceof Error ? error.message : "Point to each stopped.";
  });
});
$("ai-coin-teach")?.addEventListener("click", () => {
  void (async () => {
    const select = document.getElementById("ai-coin-teach-kind") as HTMLSelectElement | null;
    const label = select?.value || "coin";
    await ensureCameraLink(true);
    await session.command(cameraCoinTeachCommand(label), 6000);
    $("ai-result").textContent = `Saved a ${label.replace(/-/g, " ")} example. Teach can refine the next count.`;
  })().catch((error: unknown) => {
    $("ai-result").textContent = error instanceof Error ? error.message : "Could not save that coin example.";
  });
});
$("ai-capture")?.addEventListener("click", () => {
  void captureAiExample().catch((error: unknown) => {
    $("ai-result").textContent = error instanceof Error ? error.message : "Could not save that example.";
  });
});
document.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLElement>("[data-tool-tour]");
  if (button?.dataset.toolTour) maybeToolTour(button.dataset.toolTour, true);
});

function jpegBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function resizeJpeg(jpeg: ArrayBuffer, width: number, height: number): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(new Blob([jpeg], { type: "image/jpeg" }));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not resize a calibration image.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((next) => next ? resolve(next) : reject(new Error("Could not encode a calibration image.")), "image/jpeg", 0.86);
  });
  return new Uint8Array(await blob.arrayBuffer());
}

async function currentHuenitJpeg(): Promise<{ bytes: Uint8Array; width: number; height: number; source: TeachSample["source"] }> {
  if (lastLink === "mock") {
    const photo = coinSceneActive ? currentCoinScene() : renderPhotoMat();
    return { bytes: encodeJpeg(photo, 78), width: photo.width, height: photo.height, source: "mock" };
  }
  const frame = cameraLink?.latestFrame();
  if (frame) {
    const bitmap = await createImageBitmap(new Blob([frame as BlobPart], { type: "image/jpeg" }));
    const size = { bytes: frame, width: bitmap.width, height: bitmap.height, source: "huenit-usb" as const };
    bitmap.close();
    return size;
  }
  if (bridgeEnabled() && session.isOpen) {
    const snap = await snapArmCamera();
    const bitmap = await createImageBitmap(new Blob([snap as BlobPart], { type: "image/jpeg" }));
    const size = { bytes: snap, width: bitmap.width, height: bitmap.height, source: "bridge" as const };
    bitmap.close();
    return size;
  }
  throw new Error("Start the HUENIT camera first.");
}

function teachCameraChoice() {
  return chooseTeachCamera({
    huenitUsb: realCameraUsb,
    huenitBridge: session.isOpen && lastLink !== "mock" && bridgeEnabled(),
    mock: session.isOpen && lastLink === "mock",
  });
}

function paintTeachCameraSource(): void {
  const choice = teachCameraChoice();
  const node = document.getElementById("teach-camera-source");
  if (node) node.textContent = `Camera: ${choice.label}`;
  for (const button of document.querySelectorAll<HTMLElement>(".teach-huenit-only")) {
    button.classList.toggle("hidden", !choice.huenitOnly);
  }
}

async function currentTeachJpeg(): Promise<{ bytes: Uint8Array; width: number; height: number; source: TeachSample["source"] }> {
  await refreshRealCameraUsb();
  paintTeachCameraSource();
  if (teachCameraChoice().kind === "huenit") return currentHuenitJpeg();
  throw new Error("Start the HUENIT camera first. Teach does not use the phone camera.");
}

function drawTeachCanvas(): void {
  const canvas = document.getElementById("teach-canvas") as HTMLCanvasElement | null;
  if (!canvas || !teachJpeg) return;
  void createImageBitmap(new Blob([teachJpeg as BlobPart], { type: "image/jpeg" })).then((bitmap) => {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    ctx.strokeStyle = "#e2c56a";
    ctx.lineWidth = 2;
    for (const box of teachBoxes) {
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      ctx.fillStyle = "#e2c56a";
      ctx.fillText(box.className, box.x + 4, box.y + 14);
    }
    document.getElementById("teach-empty")?.classList.add("hidden");
  });
}

async function refreshTeachBrowser(): Promise<void> {
  const root = document.getElementById("teach-browser");
  if (!root) return;
  const samples = await listTeachSamples();
  const selected = new Set(
    [...root.querySelectorAll<HTMLInputElement>("input[data-teach-pick]:checked")].map((input) => input.dataset.teachPick || "").filter(Boolean),
  );
  if (!samples.length) {
    root.innerHTML = `<p class="empty-state" id="teach-browser-empty">No captures yet. Start the camera and capture photos.</p>`;
    return;
  }
  root.replaceChildren();
  for (const sample of samples) {
    const button = document.createElement("button");
    button.type = "button";
    const image = document.createElement("img");
    image.alt = "";
    image.src = URL.createObjectURL(new Blob([sample.jpeg], { type: "image/jpeg" }));
    const label = document.createElement("span");
    label.textContent = sampleLabel(sample) || "Unlabeled";
    const pick = document.createElement("input");
    pick.type = "checkbox";
    pick.dataset.teachPick = sample.id;
    pick.checked = selected.has(sample.id);
    pick.setAttribute("aria-label", `Select capture ${sampleLabel(sample) || "unlabeled"}`);
    button.append(image, label);
    button.addEventListener("click", () => {
      teachJpeg = new Uint8Array(sample.jpeg);
      teachBoxes = sample.boxes.map((box) => ({ ...box }));
      teachSize = { width: sample.width, height: sample.height };
      drawTeachCanvas();
      pick.checked = !pick.checked;
      const input = document.getElementById("teach-label-input") as HTMLInputElement | null;
      if (input && sampleLabel(sample)) input.value = sampleLabel(sample);
    });
    root.append(pick);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => {
      void deleteTeachSample(sample.id).then(() => refreshTeachBrowser());
    });
    root.append(button, remove);
  }
  const labels = [...new Set(samples.map((sample) => sampleLabel(sample)).filter(Boolean))];
  const list = document.getElementById("teach-label-list");
  if (list) list.innerHTML = labels.map((name) => `<option value="${name.replace(/"/g, "")}"></option>`).join("");
}

function teachPoint(event: PointerEvent): { x: number; y: number } {
  const canvas = $<HTMLCanvasElement>("teach-canvas");
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}

let teachProjectId = "";
let teachProjectLabel = 0;
const teachProjectCounts = new Map<string, number>();
let teachBuiltin: "color" | "face" | "" = "";

function paintTeachProjects(): void {
  const host = document.getElementById("teach-projects");
  if (!host || host.childElementCount) return;
  for (const project of TEACH_PROJECTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rd-tile tool-card";
    button.dataset.project = project.id;
    button.innerHTML = `${toolIcon("teach")}<strong>${project.title}</strong><span class="note">${project.blurb}</span>${durationChip(durationLabel(project.builtin ? 3 : 8))}`;
    button.addEventListener("click", () => openTeachProject(project));
    host.append(button);
  }
}

function openTeachProject(project: TeachProject): void {
  teachProjectId = project.id;
  teachProjectLabel = 0;
  teachProjectCounts.clear();
  $("teach-project-guide").classList.remove("hidden");
  $("teach-project-lead").innerHTML = `<strong>${project.title}.</strong> <em>${project.blurb}</em>`;
  $("teach-project-steps").innerHTML = project.steps.map((step) => `<li>${step}</li>`).join("");
  $("teach-builtin").classList.toggle("hidden", !project.builtin);
  refreshTeachProjectProgress();
  $("teach-status").textContent = `${project.title}: capture ${project.examplesPerLabel} pictures of ${project.labels[0]}.`;
}

function refreshTeachProjectProgress(): void {
  const project = teachProject(teachProjectId);
  if (!project) return;
  const done = project.labels.reduce((sum, label) => sum + (teachProjectCounts.get(label) ?? 0), 0);
  const need = project.labels.length * project.examplesPerLabel;
  $("teach-project-progress").textContent = `${done} of ${need} examples. Now showing ${project.labels[teachProjectLabel]}.`;
  ($("teach-project-bar") as HTMLElement).style.width = `${Math.round((done / need) * 100)}%`;
}

async function frameImageData(bytes: Uint8Array): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const bitmap = await createImageBitmap(new Blob([jpegBuffer(bytes)], { type: "image/jpeg" }));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read the camera picture.");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { data: image.data, width: image.width, height: image.height };
}

paintTeachProjects();

$("teach-project-capture")?.addEventListener("click", () => {
  void (async () => {
    const project = teachProject(teachProjectId);
    if (!project) throw new Error("Choose a project first.");
    const frame = await currentTeachJpeg();
    const copy = new Uint8Array(frame.bytes.byteLength);
    copy.set(frame.bytes);
    await saveTeachSample({
      id: `${Date.now()}`,
      createdAt: Date.now(),
      width: frame.width,
      height: frame.height,
      jpeg: copy.buffer,
      pose: { x: currentPose.x, y: currentPose.y, z: currentPose.z },
      wristDeg: liveWristDeg,
      lighting: $<HTMLInputElement>("teach-lighting").value || "room",
      source: frame.source,
      boxes: [{ className: project.labels[teachProjectLabel] || project.labels[0] || "object", x: 0, y: 0, w: frame.width, h: frame.height }],
    });
    const label = project.labels[teachProjectLabel] || project.labels[0] || "object";
    const count = Math.min(project.examplesPerLabel, (teachProjectCounts.get(label) ?? 0) + 1);
    teachProjectCounts.set(label, count);
    if (count >= project.examplesPerLabel && teachProjectLabel < project.labels.length - 1) teachProjectLabel += 1;
    teachJpeg = frame.bytes;
    teachSize = { width: frame.width, height: frame.height };
    teachBoxes = [];
    drawTeachCanvas();
    await refreshTeachBrowser();
    refreshTeachProjectProgress();
    $("teach-status").textContent = `Captured ${label}.`;
  })().catch((error: unknown) => {
    $("teach-status").textContent = error instanceof Error ? error.message : "Could not capture from the camera.";
  });
});

$("teach-builtin")?.addEventListener("click", () => {
  const project = teachProject(teachProjectId);
  teachBuiltin = project?.builtin ?? "";
  $("teach-status").textContent = teachBuiltin === "face" ? "Face detection is on." : "Color tracking is on.";
  void runTeachBuiltin();
});

async function runTeachBuiltin(): Promise<void> {
  if (!teachBuiltin) return;
  try {
    const frame = await currentTeachJpeg();
    const image = await frameImageData(frame.bytes);
    const hit = teachBuiltin === "face" ? detectFace(image.data, image.width, image.height) : trackColor(image.data, image.width, image.height);
    teachJpeg = frame.bytes;
    teachBoxes = hit ? [{ className: `${hit.label} ${(hit.confidence * 100).toFixed(0)}%`, x: hit.x, y: hit.y, w: hit.w, h: hit.h }] : [];
    drawTeachCanvas();
    $("teach-train-status").textContent = hit
      ? `${hit.label} ${(hit.confidence * 100).toFixed(0)}%`
      : teachBuiltin === "face" ? "No face in this picture." : "No strong color in this picture.";
  } catch (error) {
    $("teach-status").textContent = error instanceof Error ? error.message : "Detector stopped.";
    teachBuiltin = "";
    return;
  }
  if (teachBuiltin) window.setTimeout(() => { void runTeachBuiltin(); }, 700);
}

$("teach-send-camera")?.addEventListener("click", () => {
  void (async () => {
    const saved = await loadTeachModelRecord();
    if (!saved) throw new Error("Train and save a model first.");
    if (!cameraBackupReady()) throw new Error("Save a camera backup in the camera installer first.");
    await connectCameraInstall(setInstallStatus, lastLink === "mock");
    await writeCameraModelFile(JSON.stringify({ classes: saved.classes, accuracy: saved.accuracy, trainedAt: saved.trainedAt }), setInstallStatus, lastLink === "mock");
    $("teach-status").textContent = "Model saved on the camera.";
  })().catch((error: unknown) => {
    $("teach-status").textContent = error instanceof Error ? error.message : "Could not send the model.";
  });
});

$("teach-live")?.addEventListener("click", () => {
  void (async () => {
    await refreshRealCameraUsb();
    paintTeachCameraSource();
    if (teachCameraChoice().kind === "huenit") {
      await ensureLiveSource();
      liveRunning = true;
      await pumpLiveView();
    }
    const frame = await currentTeachJpeg();
    teachJpeg = frame.bytes;
    teachSize = { width: frame.width, height: frame.height };
    teachBoxes = [];
    drawTeachCanvas();
    $("teach-status").textContent = `${teachCameraChoice().label} frame ready. Drag a box to label it.`;
  })().catch((error: unknown) => {
    $("teach-status").textContent = error instanceof Error ? error.message : "Could not start the camera.";
  });
});
$("teach-capture")?.addEventListener("click", () => {
  void currentTeachJpeg().then(async (frame) => {
    const copy = new Uint8Array(frame.bytes.byteLength);
    copy.set(frame.bytes);
    await saveTeachSample({
      id: `${Date.now()}`,
      createdAt: Date.now(),
      width: frame.width,
      height: frame.height,
      jpeg: copy.buffer,
      boxes: [],
      pose: { x: currentPose.x, y: currentPose.y, z: currentPose.z },
      wristDeg: liveWristDeg,
      lighting: $<HTMLInputElement>("teach-lighting").value || "room",
      source: frame.source,
    });
    teachJpeg = frame.bytes;
    teachSize = { width: frame.width, height: frame.height };
    teachBoxes = [];
    drawTeachCanvas();
    await refreshTeachBrowser();
    $("teach-status").textContent = "Photo captured. Label it after you finish shooting.";
  }).catch((error: unknown) => {
    $("teach-status").textContent = error instanceof Error ? error.message : "Capture failed.";
  });
});
$("teach-sweep")?.addEventListener("click", () => {
  void (async () => {
    if (!realHardwareOpen()) {
      showCaution("Connect the arm first. Teach uses the real camera through the arm.", "caution");
      offerConnectPopup("Connect the arm first. Teach uses the real camera through the arm.");
      throw new Error("Connect the arm first. Teach uses the real camera through the arm.");
    }
    const poses = teachSweepPoses(matFit?.pose ?? null, num("cap-z") || 60);
    if (!poses.length) throw new Error("No reachable sweep pose over the mat.");
    let saved = 0;
    for (const pose of poses) {
      $("teach-status").textContent = `Sweep ${saved + 1} of ${poses.length}.`;
      await sendLines(["G90", `G0 X${pose.x.toFixed(2)} Y${pose.y.toFixed(2)} Z${pose.z.toFixed(2)} F2400`, "M400"]);
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      const frame = await currentHuenitJpeg();
      const copy = new Uint8Array(frame.bytes.byteLength);
      copy.set(frame.bytes);
      await saveTeachSample({
        id: `${Date.now()}-${saved}`,
        createdAt: Date.now(),
        width: frame.width,
        height: frame.height,
        jpeg: copy.buffer,
        boxes: [],
        pose,
        wristDeg: liveWristDeg,
        lighting: $<HTMLInputElement>("teach-lighting").value || "room",
        source: frame.source,
      });
      saved += 1;
    }
    await refreshTeachBrowser();
    $("teach-status").textContent = `Saved ${saved} sweep frames. Open one and drag boxes to label it.`;
  })().catch((error: unknown) => {
    $("teach-status").textContent = error instanceof Error ? error.message : "Sweep failed.";
  });
});
for (const button of document.querySelectorAll<HTMLButtonElement>("#teach-class-seg button")) {
  button.addEventListener("click", () => {
    teachClass = button.dataset.class || "workpiece";
    for (const item of document.querySelectorAll<HTMLButtonElement>("#teach-class-seg button")) item.classList.toggle("active", item === button);
  });
}
$("teach-canvas")?.addEventListener("pointerdown", (event) => {
  teachDraft = teachPoint(event);
  $<HTMLCanvasElement>("teach-canvas").setPointerCapture(event.pointerId);
});
$("teach-canvas")?.addEventListener("pointerup", (event) => {
  if (!teachDraft) return;
  const end = teachPoint(event);
  const custom = $<HTMLInputElement>("teach-custom-class").value.trim();
  const className = teachClass === "custom" ? (custom || "custom") : teachClass;
  const box = {
    className,
    x: Math.min(teachDraft.x, end.x),
    y: Math.min(teachDraft.y, end.y),
    w: Math.abs(end.x - teachDraft.x),
    h: Math.abs(end.y - teachDraft.y),
  };
  teachDraft = null;
  if (box.w < 4 || box.h < 4) return;
  teachBoxes.push(box);
  drawTeachCanvas();
});
$("teach-label-apply")?.addEventListener("click", () => {
  void (async () => {
    const ids = [...document.querySelectorAll<HTMLInputElement>("#teach-browser input[data-teach-pick]:checked")].map((input) => input.dataset.teachPick || "").filter(Boolean);
    if (!ids.length) throw new Error("Select one or more captures first.");
    const label = $<HTMLInputElement>("teach-label-input").value;
    const changed = await labelTeachSamples(ids, label);
    await refreshTeachBrowser();
    $("teach-status").textContent = `Labeled ${changed} capture${changed === 1 ? "" : "s"} as ${label.trim()}.`;
  })().catch((error: unknown) => {
    $("teach-status").textContent = error instanceof Error ? error.message : "Could not save the label.";
  });
});
async function exportTeachDataset(statusId: "teach-status" | "work-status"): Promise<void> {
  const samples = await listTeachSamples();
  if (!samples.length) {
    $(statusId).textContent = "Label a HUENIT camera frame before exporting the dataset.";
    return;
  }
  const zip = teachExportZip(samples, "both");
  const how = await shareOrSaveFile(zip, "huenit-teach-dataset.zip", "application/zip", "RobotDriver dataset");
  $(statusId).textContent = how === "shared"
    ? "Dataset zip shared with YOLO, Pascal VOC, and a manifest."
    : "Dataset zip saved with YOLO, Pascal VOC, and a manifest.";
}

$("teach-export")?.addEventListener("click", () => {
  void exportTeachDataset("teach-status").catch((error: unknown) => {
    $("teach-status").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});
$("teach-import")?.addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  void file.arrayBuffer().then(async (buffer) => {
    const samples = await teachImportZip(buffer);
    for (const sample of samples) await saveTeachSample(sample);
    await refreshTeachBrowser();
    $("teach-status").textContent = `Imported ${samples.length} labeled frame${samples.length === 1 ? "" : "s"}.`;
  }).catch((error: unknown) => {
    $("teach-status").textContent = error instanceof Error ? error.message : "Dataset import failed.";
  });
});
$("teach-train")?.addEventListener("click", () => {
  void (async () => {
    const samples = await listTeachSamples();
    const model = await import("./lib/teach-model");
    $("teach-train-status").textContent = "Training…";
    const result = await model.trainTeachModel(samples, (progress) => {
      $("teach-train-status").textContent = `Epoch ${progress.epoch} of ${progress.epochs}. Accuracy ${(progress.accuracy * 100).toFixed(0)}%.`;
    });
    const name = ($<HTMLInputElement>("teach-model-name").value || "Model").trim();
    const trainedAt = Date.now();
    const record = { id: `model-${trainedAt}`, name, classes: result.classes, weights: result.weights, accuracy: result.accuracy, trainedAt };
    await saveTeachModelRecord(record);
    await saveTeachModelRecord({ ...record, id: "latest" });
    await refreshTeachModels();
    $("teach-train-status").textContent = `Trained ${name}. Accuracy ${(result.accuracy * 100).toFixed(0)}%.`;
  })().catch((error: unknown) => {
    $("teach-train-status").textContent = error instanceof Error ? error.message : "Training failed.";
  });
});
$("teach-test-live")?.addEventListener("click", () => {
  teachLiveTest = !teachLiveTest;
  $("teach-status").textContent = teachLiveTest ? "Live test is on. Predictions draw on the Teach frame." : "Live test is off.";
  if (teachLiveTest) void runTeachLiveTest();
});
async function runTeachLiveTest(): Promise<void> {
  if (!teachLiveTest) return;
  try {
    const frame = await currentTeachJpeg();
    const model = await import("./lib/teach-model");
    if (!model.taughtModelReady()) {
      const saved = await loadTeachModelRecord();
      if (saved) await model.restoreTeachModel(saved.classes, saved.weights);
    }
    const guesses = await model.detectWithTeachModel(jpegBuffer(frame.bytes), frame.width, frame.height);
    teachJpeg = frame.bytes;
    teachBoxes = guesses.map((guess) => guess.box);
    drawTeachCanvas();
    $("teach-train-status").textContent = guesses.length
      ? guesses.map((guess) => `${guess.className} ${(guess.confidence * 100).toFixed(0)}%`).join(" · ")
      : "No confident prediction on this frame.";
  } catch (error) {
    $("teach-status").textContent = error instanceof Error ? error.message : "Live test failed.";
  }
  if (teachLiveTest) window.setTimeout(() => { void runTeachLiveTest(); }, 900);
}
$("teach-kmodel")?.addEventListener("click", () => {
  void (async () => {
    const saved = await loadTeachModelRecord();
    if (!saved) throw new Error("Train a model before exporting the K210 package.");
    const samples = (await listTeachSamples()).slice(0, 8);
    const model = await import("./lib/teach-model");
    const calibration224: Uint8Array[] = [];
    const calibration320: Uint8Array[] = [];
    for (const sample of samples) {
      calibration224.push(await resizeJpeg(sample.jpeg, 224, 224));
      calibration320.push(await resizeJpeg(sample.jpeg, 320, 240));
    }
    const zip = model.kmodelPackage({
      classes: saved.classes,
      weights: saved.weights,
      calibration224,
      calibration320,
      readme: "Convert with the notes in RobotDriver. Teach does not write to the camera. Use the camera installer and a backup before any camera write.",
    });
    const how = await shareOrSaveFile(zip, "huenit-k210-package.zip", "application/zip", "HUENIT K210 package");
    $("teach-status").textContent = how === "shared"
      ? "K210 conversion package shared. It was not written to the camera."
      : "K210 conversion package saved. It was not written to the camera.";
  })().catch((error: unknown) => {
    $("teach-status").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});
async function exportTeachModel(statusId: "teach-status" | "work-status"): Promise<void> {
  const saved = await loadTeachModelRecord();
  if (!saved) {
    $(statusId).textContent = "Train a model before exporting it.";
    return;
  }
  const blob = new Blob([teachModelFile(saved)], { type: "application/json" });
  const how = await shareOrSaveFile(blob, "huenit-teach-model.robotdriver-model", "application/json", "RobotDriver trained model");
  $(statusId).textContent = how === "shared" ? "Trained model shared." : "Trained model saved.";
}
async function importTeachModel(file: File, statusId: "teach-status" | "work-status"): Promise<void> {
  const record = parseTeachModelFile(await file.text());
  if (!record) throw new Error("That trained model file could not be opened.");
  const model = await import("./lib/teach-model");
  await model.restoreTeachModel(record.classes, record.weights);
  await saveTeachModelRecord({ id: "latest", ...record });
  $("teach-train-status").textContent = `Imported model. Accuracy ${(record.accuracy * 100).toFixed(0)}%.`;
  $(statusId).textContent = "Trained model imported. Teach did not write to the camera.";
}
$("teach-model-export")?.addEventListener("click", () => {
  void exportTeachModel("teach-status").catch((error: unknown) => {
    $("teach-status").textContent = shareCanceled(error) ? "Share canceled." : error instanceof Error ? error.message : "Export failed.";
  });
});
$("teach-model-import")?.addEventListener("change", (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  void importTeachModel(file, "teach-status").catch((error: unknown) => {
    $("teach-status").textContent = error instanceof Error ? error.message : "Model import failed.";
  });
});

function currentCoinScene(): RgbaImage {
  const kind = $<HTMLSelectElement>("coin-kind").value;
  const diameter = coinDiameterMm(kind, Number($<HTMLInputElement>("coin-custom").value));
  const spacing = Number($<HTMLInputElement>("coin-spacing").value);
  return renderCoinScene({
    diameterMm: diameter,
    coins: spacing > 5 ? 2 : 1,
    spacingMm: spacing > 5 ? spacing : 48,
    mmPerPx: 0.28,
  });
}

async function rgbaFromJpegBytes(bytes: Uint8Array): Promise<RgbaImage> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: "image/jpeg" }));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read the HUENIT camera frame.");
  ctx.drawImage(bitmap, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { width: image.width, height: image.height, data: image.data };
}

function drawCoinCanvas(image: RgbaImage, measurement: CoinMeasurement | null): void {
  const canvas = $<HTMLCanvasElement>("coin-canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const pixels = ctx.createImageData(image.width, image.height);
  pixels.data.set(image.data);
  ctx.putImageData(pixels, 0, 0);
  if (!measurement) return;
  ctx.lineWidth = 3;
  for (const coin of measurement.coins) {
    const outline = ellipseOutline(coin.ellipse);
    ctx.strokeStyle = "#e2c56a";
    ctx.beginPath();
    ctx.moveTo(outline[0]!.x, outline[0]!.y);
    for (const point of outline.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.stroke();
  }
  if (measurement.workpiece) {
    ctx.strokeStyle = "#7dd3fc";
    ctx.beginPath();
    const outline = measurement.workpiece.outlinePx;
    ctx.moveTo(outline[0]!.x, outline[0]!.y);
    for (const point of outline.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.stroke();
  }
}

async function readCoinFrame(): Promise<RgbaImage> {
  coinSceneActive = true;
  if (lastLink === "mock") return currentCoinScene();
  if (session.isOpen) return rgbaFromJpegBytes(await snapArmCamera());
  throw new Error("Leave the camera on the arm and connect the phone to the arm, or use Quick re-locate. Coin sizing does not use the phone camera.");
}

$("coin-detect")?.addEventListener("click", () => {
  void (async () => {
    $("coin-status").textContent = "Looking for coins on the HUENIT camera…";
    const image = await readCoinFrame();
    const diameter = coinDiameterMm($<HTMLSelectElement>("coin-kind").value, Number($<HTMLInputElement>("coin-custom").value));
    const spacing = Number($<HTMLInputElement>("coin-spacing").value);
    const measured = measureWithCoins(image, diameter, spacing > 5 ? spacing : undefined);
    coinFrameImage = image;
    coinMeasurement = measured;
    drawCoinCanvas(image, measured);
    $("coin-status").textContent = measured
      ? measured.message
      : "No coin found. Place a known coin near the workpiece and try again.";
  })().catch((error: unknown) => {
    $("coin-status").textContent = error instanceof Error ? error.message : "Coin detection failed.";
  });
});

$("coin-apply")?.addEventListener("click", () => {
  if (!coinMeasurement?.workpiece || !coinFrameImage) {
    $("coin-status").textContent = "Detect the coin before measuring the workpiece.";
    return;
  }
  const piece = coinMeasurement.workpiece;
  const arm = coinPixelToArm(piece.centerPx, coinFrameImage, currentPose, coinMeasurement.scale, coinMeasurement.baselineDeg);
  const design = designLines ? designSize() : null;
  const fit = design
    ? Math.min(1, (piece.widthMm * 0.82) / Math.max(1, design.width), (piece.heightMm * 0.82) / Math.max(1, design.height))
    : 1;
  writePlacement({
    centerX: arm.x,
    centerY: arm.y,
    widthMm: design ? design.width * fit : piece.widthMm * 0.82,
    heightMm: design ? design.height * fit : piece.heightMm * 0.82,
    rotationDeg: piece.angleDeg + (coinMeasurement.baselineDeg ?? 0),
  });
  $("coin-status").textContent = `${coinMeasurement.message} Design placed on the measured workpiece.`;
});

$("coin-fallback")?.addEventListener("click", () => {
  if (!session.isOpen) {
    $("coin-status").textContent = "Connect the arm before Quick re-locate.";
    return;
  }
  startQuickRelocate();
  $("coin-status").textContent = "Quick re-locate: jog the pointer to two touch points, then save each one.";
});

$("teach-coin-examples")?.addEventListener("click", () => {
  void (async () => {
    const specs = [
      { id: "usd-quarter", coins: 1 as const, tilt: 0 },
      { id: "usd-penny", coins: 1 as const, tilt: 18 },
      { id: "eur-2", coins: 2 as const, tilt: 8 },
      { id: "cad-1", coins: 1 as const, tilt: 12 },
    ];
    $("teach-status").textContent = "Drawing coin starter frames…";
    let saved = 0;
    for (const spec of specs) {
      const diameter = coinDiameterMm(spec.id, 25);
      const image = renderCoinScene({ diameterMm: diameter, coins: spec.coins, tiltDeg: spec.tilt, spacingMm: 48 });
      const found = measureWithCoins(image, diameter);
      const boxes = (found?.coins ?? []).map((coin) => ({
        className: "coin",
        x: coin.ellipse.cx - coin.ellipse.majorPx / 2,
        y: coin.ellipse.cy - coin.ellipse.minorPx / 2,
        w: coin.ellipse.majorPx,
        h: coin.ellipse.minorPx,
      }));
      if (!boxes.length) continue;
      const jpeg = encodeJpeg(image, 78);
      const copy = new Uint8Array(jpeg.byteLength);
      copy.set(jpeg);
      await saveTeachSample({
        id: `coin-${spec.id}-${Date.now()}-${saved}`,
        createdAt: Date.now(),
        width: image.width,
        height: image.height,
        jpeg: copy.buffer,
        boxes,
        pose: { x: currentPose.x, y: currentPose.y, z: currentPose.z },
        wristDeg: 0,
        lighting: "starter",
        source: "mock",
      });
      saved += 1;
    }
    await refreshTeachBrowser();
    $("teach-status").textContent = `Loaded ${saved} coin starter frames. Capture real HUENIT frames before training for the arm.`;
  })().catch((error: unknown) => {
    $("teach-status").textContent = error instanceof Error ? error.message : "Could not load coin examples.";
  });
});
$("teach-suggest")?.addEventListener("click", () => {
  void (async () => {
    if (!$<HTMLInputElement>("teach-assist").checked) {
      $("teach-assist-status").textContent = "Turn on the taught model assist first. Existing detection stays available.";
      return;
    }
    const frame = await currentHuenitJpeg();
    const model = await import("./lib/teach-model");
    if (!model.taughtModelReady()) {
      const saved = await loadTeachModelRecord();
      if (!saved) throw new Error("Train a model in Teach first.");
      await model.restoreTeachModel(saved.classes, saved.weights);
    }
    const guesses = await model.detectWithTeachModel(jpegBuffer(frame.bytes), frame.width, frame.height);
    const piece = guesses.find((guess) => guess.className === "workpiece") ?? guesses[0];
    if (!piece) throw new Error("The taught model did not find a workpiece. Use the existing detection as well.");
    if (!cameraModel) throw new Error("Locate the mat once so the camera mapping can place the suggestion.");
    const center = cameraPixelToArm({ x: piece.box.x + piece.box.w / 2, y: piece.box.y + piece.box.h / 2 }, cameraModel, livePose());
    if (!center) throw new Error("Move the arm to the camera view before using the suggestion.");
    writePlacement({ ...livePlacement(), centerX: center.x, centerY: center.y });
    $("teach-assist-status").textContent = `Suggested ${piece.className} at ${center.x.toFixed(1)}, ${center.y.toFixed(1)} mm. Check it, then confirm.`;
  })().catch((error: unknown) => {
    $("teach-assist-status").textContent = error instanceof Error ? error.message : "Suggestion failed.";
  });
});
async function refreshTeachModels(): Promise<void> {
  const list = document.getElementById("teach-model-list");
  if (!list) return;
  const models = await listTeachModels();
  if (!models.length) {
    list.innerHTML = `<p class="empty-state">No saved models yet.</p>`;
    return;
  }
  list.innerHTML = models.map((model) => `<div class="row"><span>${model.name || "Model"} · ${(model.accuracy * 100).toFixed(0)}%</span><button type="button" data-teach-load="${model.id}">Load</button><button type="button" data-teach-rename="${model.id}">Rename</button><button type="button" data-teach-delete="${model.id}">Delete</button></div>`).join("");
}

document.getElementById("teach-model-list")?.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLElement>("button");
  if (!button) return;
  void (async () => {
    if (button.dataset.teachLoad) {
      const record = await loadTeachModelById(button.dataset.teachLoad);
      if (!record) throw new Error("That model is not saved on this phone.");
      const model = await import("./lib/teach-model");
      await model.restoreTeachModel(record.classes, record.weights);
      await saveTeachModelRecord({ ...record, id: "latest" });
      $("teach-train-status").textContent = `Loaded ${record.name || "model"}. Accuracy ${(record.accuracy * 100).toFixed(0)}%.`;
    } else if (button.dataset.teachRename) {
      const name = $<HTMLInputElement>("teach-model-name").value.trim();
      if (!name) throw new Error("Type a model name first.");
      await renameTeachModel(button.dataset.teachRename, name);
      await refreshTeachModels();
    } else if (button.dataset.teachDelete) {
      await deleteTeachModel(button.dataset.teachDelete);
      await refreshTeachModels();
    }
  })().catch((error: unknown) => {
    $("teach-status").textContent = error instanceof Error ? error.message : "Model change failed.";
  });
});
void refreshTeachBrowser().catch(() => undefined);
void refreshTeachModels().catch(() => undefined);
void refreshRealCameraUsb().then(() => paintTeachCameraSource()).catch(() => paintTeachCameraSource());
void loadTeachModelRecord().then(async (saved) => {
  if (!saved) return;
  const model = await import("./lib/teach-model");
  await model.restoreTeachModel(saved.classes, saved.weights);
  $("teach-train-status").textContent = `Loaded saved model. Accuracy ${(saved.accuracy * 100).toFixed(0)}%.`;
}).catch(() => undefined);
for (const button of document.querySelectorAll<HTMLButtonElement>("#focus-var-seg button")) {
  button.addEventListener("click", () => {
    focusVariable = button.dataset.value === "power" || button.dataset.value === "speed" ? button.dataset.value : "z";
    for (const item of document.querySelectorAll<HTMLButtonElement>("#focus-var-seg button")) {
      item.classList.toggle("active", item.dataset.value === focusVariable);
    }
    if (focusVariable === "z") {
      $<HTMLInputElement>("focus-step").value = "1";
      $<HTMLInputElement>("focus-start").value = "-2";
    } else if (focusVariable === "power") {
      $<HTMLInputElement>("focus-step").value = "4";
      $<HTMLInputElement>("focus-start").value = "-8";
    } else {
      $<HTMLInputElement>("focus-step").value = "80";
      $<HTMLInputElement>("focus-start").value = "-160";
    }
  });
}
async function nudgeFocusZ(delta: number): Promise<void> {
  if (!session.isOpen) return;
  await sendLines(["G91", `G0 Z${delta} F600`, "G90", "M400", CMD_QUERY_POSE]);
  if (session.repliesExpected) {
    const pose = await session.command(CMD_QUERY_POSE, 4000);
    if (pose.pose) currentPose = pose.pose;
  } else {
    currentPose = { ...currentPose, z: currentPose.z + delta };
  }
  focusHandZ = currentPose.z;
  $("focus-pause-note").textContent = `Z ${focusHandZ.toFixed(2)} mm. Nudge again or Continue.`;
}
$("focus-z-up").addEventListener("click", () => void nudgeFocusZ(0.2));
$("focus-z-down").addEventListener("click", () => void nudgeFocusZ(-0.2));
$("focus-continue").addEventListener("click", () => {
  focusPauseWait?.();
  focusPauseWait = null;
});

$("grid-generate").addEventListener("click", () => {
  setLaserDialect(currentDialect(), currentScale());
  const place = placementFromInputs();
  const options = {
    placement: place,
    powerMin: num("grid-p0"),
    powerMax: num("grid-p1"),
    powerSteps: num("grid-pc"),
    speedMin: num("grid-s0"),
    speedMax: num("grid-s1"),
    speedSteps: num("grid-sc"),
    cellMm: num("grid-cell"),
    gapMm: 3,
    passes: num("passes"),
    lineIntervalMm: num("interval"),
    z: num("work-z"),
    travelFeed: 3000,
    scale: currentScale(),
    zStepMm: num("z-step"),
  };
  const size = testGridSizeMm(options);
  writePlacement({ ...place, widthMm: size.width, heightMm: size.height });
  const blocked = placementOutside();
  if (blocked) {
    $("envelope-status").textContent = blocked;
    return;
  }
  sourceKind = "gcode";
  loadGcode(testGridGcode({ ...options, placement: placementFromInputs() }), "laser-test-grid.gcode");
  showTab("preview");
  setPreviewView("top");
});

$("frame").addEventListener("click", () => {
  void (async () => {
    if (!session.isOpen) {
      showCaution("Connect the arm, or start Mock on Laser, before tracing the outline.", "caution");
      offerConnectPopup("Connect the arm, or start Mock on Laser.");
      return;
    }
    const minimal = $<HTMLInputElement>("frame-power").checked;
    if (minimal) {
      const ok = await confirmAction("Frame with the laser at minimal power? Wear eye protection.");
      if (!ok) return;
    }
    const corners = placementCorners(placementFromInputs()).map((corner) => applySkew(corner, skew));
    const outside = firstUnreachable(corners.map((corner) => ({ x: corner.x, y: corner.y, z: num("work-z") })));
    if (outside) {
      $("envelope-status").textContent = envelopeMessage(outside);
      $("progress-text").textContent = envelopeMessage(outside);
      return;
    }
    const pointerS = pointerReady() ? num("pointer-s") : 0;
    if (pointerS) {
      const blocked = corners.map((corner) => pointerBlockReason({ pose: { x: corner.x, y: corner.y, z: num("work-z") }, mat: matFit?.pose ?? null, scrapConfirmed })).find(Boolean);
      if (blocked) {
        $("progress-text").textContent = blocked;
        return;
      }
      if (!(await confirmPointer())) return;
    }
    const text = frameGcode(corners, {
      z: num("work-z"),
      feed: 1800,
      minimalPower: minimal && !pointerS,
      power: 0.02,
      scale: currentScale(),
      pointerS,
    });
    const parsed = parseGcode(text);
    motionBusy = true;
    updateStopButton();
    try {
      await runGuardedStream(splitLongLaserMoves(parsed.commands), { waitForMotion: true }, "frame");
    } finally {
      motionBusy = false;
      await laserOff("frame");
      updateStopButton();
    }
  })();
});

function refreshReferenceStatus(): void {
  if (!reference) {
    $("reference-status").textContent = skew
      ? "No reference saved. Skew correction is on."
      : "No reference saved.";
    return;
  }
  $("reference-status").textContent = `Reference X${reference.x.toFixed(2)} Y${reference.y.toFixed(2)} Z${reference.z.toFixed(2)}${
    skew ? " · skew correction saved" : ""
  }.`;
}

$("save-reference").addEventListener("click", () => {
  reference = { x: currentPose.x, y: currentPose.y, z: currentPose.z };
  saveJson(calKey("reference"), reference);
  refreshReferenceStatus();
});

$("goto-reference").addEventListener("click", () => {
  if (!session.isOpen || !reference) return;
  void sendLines(["G90", `G0 X${reference.x} Y${reference.y} Z${reference.z} F2400`, "M400", CMD_QUERY_POSE]);
});

$("save-skew").addEventListener("click", () => {
  const measured = {
    x: Number.isFinite(num("skew-mx")) && $<HTMLInputElement>("skew-mx").value !== "" ? num("skew-mx") : currentPose.x,
    y: Number.isFinite(num("skew-my")) && $<HTMLInputElement>("skew-my").value !== "" ? num("skew-my") : currentPose.y,
  };
  const expected = { x: num("skew-ex"), y: num("skew-ey") };
  skew = { measured, expected };
  saveJson(calKey("skew"), skew);
  refreshReferenceStatus();
});

$("save-skew-b").addEventListener("click", () => {
  if (!skew) {
    $("reference-status").textContent = "Save the first skew mark first.";
    return;
  }
  skew = {
    ...skew,
    measuredB: { x: currentPose.x, y: currentPose.y },
    expectedB: { x: num("skew-ex"), y: num("skew-ey") },
  };
  saveJson(calKey("skew"), skew);
  refreshReferenceStatus();
});

$("run-checks").addEventListener("click", () => {
  void (async () => {
    const lines: string[] = [];
    const add = (text: string) => {
      lines.push(text);
      $("check-out").textContent = lines.join("\n");
    };
    await motion.whenIdle();
    add(`Serial: ${serialSupported() ? "available" : "not in this browser"}`);
    add(`Bluetooth: ${bluetoothSupported() ? "available" : "not in this browser"}`);
    add("G28: blocked in the app, including the console");
    add(`Laser dialect: ${currentDialect()}`);
    if (!session.isOpen) {
      add("Connect the arm to query pose, module, and camera.");
      return;
    }
    const usbOnly = usbOnlyNote();
    if (usbOnly) {
      add(usbOnly);
      add("Pose reads use M1008 A3. M1008 A5 is the official home move and is never sent by checks.");
      return;
    }
    try {
      const pose = await session.command(CMD_QUERY_POSE, 5000);
      add(`Pose: ${pose.lines.join(" | ")}`);
    } catch (error) {
      add(`Pose query failed: ${error instanceof Error ? error.message : "error"}`);
    }
    try {
      const module = await session.command(CMD_QUERY_MODULE, 5000);
      add(`Module: ${module.lines.join(" | ")}`);
    } catch (error) {
      add(`Module query failed: ${error instanceof Error ? error.message : "error"}`);
    }
    try {
      const state = emptyAssembly();
      const stop = session.onLine((line) => ingestCameraLine(state, line));
      await session.command(CAMERA_PING_COMMAND, 8000);
      stop();
      if (state.pong) {
        add(`Camera update answered: ${state.pong}`);
      } else {
        const started = await relaunchCameraThroughArm();
        add(started ? `Camera update answered: ${started.line}` : "The camera did not answer. Register the mat, or turn on the camera update under Advanced.");
      }
    } catch (error) {
      add(`Camera ping failed: ${error instanceof Error ? error.message : "error"}`);
    }
    try {
      await session.command("G28", 2000);
      add("G28 was sent. This should never happen.");
    } catch (error) {
      add(`G28 blocked: ${error instanceof Error ? error.message : "blocked"}`);
    }
  })();
});

async function renderJobs(): Promise<void> {
  const list = $("job-list");
  list.replaceChildren();
  const jobs = await listJobs();
  if (jobs.length === 0) {
    list.textContent = "No saved jobs yet.";
    return;
  }
  for (const job of jobs) {
    const row = document.createElement("article");
    row.className = "job";
    const img = document.createElement("img");
    img.alt = "";
    if (job.thumbnail) img.src = job.thumbnail;
    const body = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = job.name;
    const meta = document.createElement("p");
    meta.className = "note";
    meta.textContent = new Date(job.updatedAt).toLocaleString();
    const actions = document.createElement("div");
    actions.className = "row";
    const rerun = document.createElement("button");
    rerun.type = "button";
    rerun.textContent = "Load";
    rerun.addEventListener("click", () => {
      sourceKind = job.sourceKind;
      sourceName = job.sourceName;
      sourceText = job.sourceText;
      if (job.placement) writePlacement(job.placement);
      $<HTMLInputElement>("power").value = String(Math.round(job.laserPower * 100));
      $<HTMLInputElement>("feed").value = String(job.feed);
      if (job.passes) $<HTMLInputElement>("passes").value = String(job.passes);
      if (job.lineIntervalMm) $<HTMLInputElement>("interval").value = String(job.lineIntervalMm);
      designImage = null;
      designLines = null;
      loadGcode(job.finalGcode, job.name);
      showTab("run");
    });
    const rename = document.createElement("button");
    rename.type = "button";
    rename.textContent = "Rename";
    rename.addEventListener("click", () => {
      const name = prompt("Job name", job.name);
      if (!name) return;
      void saveJob({ ...job, name, updatedAt: Date.now() }).then(renderJobs);
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => void deleteJob(job.id).then(renderJobs));
    actions.append(rerun, rename, remove);
    body.append(title, meta, actions);
    row.append(img, body);
    list.append(row);
  }
}

$("save-job").addEventListener("click", () => {
  void (async () => {
    if (!gcodeText) {
      $("job-list").textContent = "Prepare or load a job before saving.";
      return;
    }
    const thumb = document.createElement("canvas");
    thumb.width = 160;
    thumb.height = 120;
    thumb.getContext("2d")!.drawImage(view, 0, 0, 160, 120);
    const now = Date.now();
    await saveJob({
      id: newJobId(),
      name: sourceName,
      createdAt: now,
      updatedAt: now,
      thumbnail: thumb.toDataURL("image/jpeg", 0.7),
      sourceKind,
      sourceName,
      sourceText,
      finalGcode: gcodeText,
      placement: placementFromInputs(),
      laserPower: num("power") / 100,
      laserScale: currentScale(),
      feed: num("feed"),
      passes: num("passes"),
      lineIntervalMm: num("interval"),
      materialPresetId: selectedPresetId,
    });
    await renderJobs();
  })();
});

for (const id of ["place-x", "place-y", "place-w", "place-h", "place-r", "snap-rot"]) {
  $(id).addEventListener("change", () => {
    writePlacement(placementFromInputs());
  });
}

void listCustomPresets().then((rows) => {
  customPresets = rows;
  renderPresetSelect();
  const preset = findPreset(selectedPresetId, customPresets);
  if (preset) applyPreset(preset);
}).catch(() => {
  renderPresetSelect();
  const preset = findPreset(selectedPresetId, customPresets);
  if (preset) applyPreset(preset);
});

$("preset-note").textContent = CLEAR_ACRYLIC_NOTE;
setLaserDialect("huenit", "s1000");
refreshReferenceStatus();
function poseHomography(pose: MatPose): Homography {
  const rad = (pose.angleDeg * Math.PI) / 180;
  const c = Math.cos(rad) * pose.scale;
  const s = Math.sin(rad) * pose.scale;
  return { h: [c, -s, pose.origin.x, s, c, pose.origin.y, 0, 0, 1] };
}

function showRgba(image: RgbaImage): void {
  view.width = image.width;
  view.height = image.height;
  const pixels = new ImageData(image.width, image.height);
  pixels.data.set(image.data);
  viewCtx.putImageData(pixels, 0, 0);
  viewImage = viewCtx.getImageData(0, 0, view.width, view.height);
  rectifiedCache = null;
  mapLayerKey = "";
  photoLayerKey = "";
  showLineupPreview(viewImage);
}

function flowStatus(text: string): void {
  $("flow-status").textContent = text;
  $("auto-status").textContent = text;
}

function pointerReady(): boolean {
  return Number(localStorage.getItem(calKey("pointer-s")) || 0) >= 1;
}

async function confirmPointer(): Promise<boolean> {
  if (pointerConfirmed) return true;
  const ok = await confirmAction("Pointer mode uses the laser at a very low level. Wear goggles and keep the beam on the mat. Continue?");
  if (ok) pointerConfirmed = true;
  return ok;
}

function setPreviewChrome(visible: boolean): void {
  for (const id of ["preview-stage", "preview-actions", "place-controls", "map-readout", "work-measure", "reach-readout"]) {
    $(id).classList.toggle("hidden", !visible);
  }
  document.querySelector(".preview-toggle")?.classList.toggle("hidden", !visible);
}

function needUser(text: string, panel: "reg" | "pointer" | ""): void {
  showCaution(text, "caution");
  $("need-user").classList.remove("hidden");
  $("need-user-text").textContent = text;
  $("reg-panel").classList.toggle("hidden", panel !== "reg");
  $("pointer-panel").classList.toggle("hidden", panel !== "pointer");
  setPreviewChrome(false);
  $("flow-status").classList.add("hidden");
  flowStatus(text);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function clearNeedUser(): void {
  $("need-user").classList.add("hidden");
  $("reg-panel").classList.add("hidden");
  $("pointer-panel").classList.add("hidden");
  $("flow-status").classList.remove("hidden");
  setPreviewChrome(true);
}

function drawDiagram(): void {
  const svg = $("mat-diagram");
  const corners = [
    { x: 28, y: 142, label: "0,0" },
    { x: 192, y: 142, label: "8,0" },
    { x: 192, y: 28, label: "8,6" },
    { x: 28, y: 28, label: "0,6" },
  ];
  svg.innerHTML = `<rect x="28" y="28" width="164" height="114" fill="none" stroke="#e8f6ee" stroke-width="3"/>`;
  corners.forEach((corner, index) => {
    const active = index === regIndex;
    const labelY = corner.y > 90 ? corner.y - 12 : corner.y + 18;
    svg.innerHTML += `<circle cx="${corner.x}" cy="${corner.y}" r="${active ? 9 : 5}" fill="${active ? "#ff7a33" : "#e8f6ee"}"/><text x="${corner.x + 10}" y="${labelY}" fill="#e8f6ee" font-size="11">${corner.label}</text>`;
  });
}

async function readPoseA3(): Promise<Pose> {
  const blocked = usbOnlyNote();
  if (blocked) throw new Error(blocked);
  const result = await session.command(CMD_QUERY_POSE_ALT, INTERACTIVE_TIMEOUT_MS);
  const pose = result.pose ?? parsePose(result.lines.join("\n"));
  if (!pose) throw new Error("M1008 A3 did not return a pose.");
  currentPose = pose;
  lastConfirmedPose = { ...pose };
  poseEstimated = false;
  renderPose();
  return pose;
}

function applySurfaceZ(center: Point2): void {
  const height = heightToMm(num("work-height") || 0, $<HTMLSelectElement>("height-unit").value === "in" ? "in" : "mm");
  const focus = num("focus-distance") || 0;
  let surface = num("work-z") || 0;
  if (matPlane) surface = planeZ(matPlane, center);
  const stored = Number(localStorage.getItem(calKey("surface-z")));
  if (!matPlane && Number.isFinite(stored)) surface = stored;
  const work = workZFromSurface(surface, height, focus);
  $<HTMLInputElement>("work-z").value = work.toFixed(2);
  if (matPlane) $("surface-note").textContent = surfaceNote(matPlane, surface, height, focus, work);
}

function fitDetectedWorkpiece(): boolean {
  if (!workpieceOnMat || !matFit) return false;
  const outline = workpieceOnMat.outlineMatMm.map((point) => matMmToArm(matFit!.pose, point));
  workpieceArmOutline = outline;
  const mapped = matDetection
    ? mapShape(workpieceOnMat.shape, (point) => {
        const mat = applyHomography(matDetection!.homography, point);
        return mat ? matMmToArm(matFit!.pose, mat) : null;
      })
    : mapShape(workpieceOnMat.shape, (point) => matMmToArm(matFit!.pose, point));
  if (!mapped) return false;
  const oriented = preferManual ? orientManualShape(mapped, matFit.pose.angleDeg) : mapped;
  detectedShape = workpieceOnMat.shape;
  const size = designSize();
  const margin = Math.max(3, num("margin") || 3);
  const fitted = fitDesignToShape(oriented, size.width, size.height, margin, "centroid");
  const trueSizeJob = focusStripJob || powerLadderJob || snowFill;
  if (trueSizeJob) {
    const scale = fitted && size.width > 0 ? fitted.widthMm / size.width : 0;
    if (fitted && scale >= 0.98) {
      writePlacement({ ...fitted, widthMm: size.width, heightMm: size.height });
      rememberPlacementDefault(true);
      applySurfaceZ({ x: fitted.centerX, y: fitted.centerY });
      $("work-measure").textContent = workpieceOnMat.label;
      return true;
    }
    workpieceArmOutline = [];
    const center = matMmToArm(matFit.pose, { x: MAT_WIDTH_MM / 2, y: MAT_HEIGHT_MM / 2 });
    writePlacement({
      centerX: center.x,
      centerY: center.y,
      widthMm: size.width,
      heightMm: size.height,
      rotationDeg: 0,
    });
    rememberPlacementDefault(true);
    applySurfaceZ(center);
    $("work-measure").textContent = focusStripJob
      ? "Focus strip kept at 1 inch squares on the mat."
      : powerLadderJob
        ? "Power test ladder kept at 1 inch lines on the mat."
        : "Sheet fill kept at full size on the mat.";
    return true;
  }
  if (!fitted) {
    needUser("The design does not fit on this workpiece with the safety margin. Use a larger piece or a smaller design.", "");
    return false;
  }
  writePlacement(fitted);
  rememberPlacementDefault(true);
  applySurfaceZ({ x: fitted.centerX, y: fitted.centerY });
  $("work-measure").textContent = workpieceOnMat.label;
  return true;
}

function cameraModelKey(): string {
  return activeScope() === "mock" ? "huenit-mock-camera-model" : "huenit-camera-model";
}

function registrationCurrent(): boolean {
  return !!matFit && jobRegistrationCurrent({
    sessionToken,
    jobToken,
    registeredSession: registrationSession,
    registeredJob: registrationJob,
  });
}

function invalidateMatRegistration(note: string): void {
  registrationSession = "";
  registrationJob = "";
  placementConfirmed = false;
  frameTraced = false;
  staleConfirmed = false;
  showLocateNote(note);
}

function startNextJob(): void {
  jobToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  registrationJob = "";
  placementConfirmed = false;
}

function showLocateNote(text: string): void {
  locateNote = text;
  const note = document.getElementById("mat-locate-note");
  if (note) note.textContent = text;
}

function imageFromRgba(image: RgbaImage): ImageData {
  const pixels = new ImageData(image.width, image.height);
  pixels.data.set(image.data);
  return pixels;
}

function rememberCameraModel(cornersPx: Point2[], pose: MatPose, capture: CapturePose): void {
  const model = cameraModelFromCorners(cornersPx, pose, capture);
  if (!model) return;
  cameraModel = model;
  saveJson(cameraModelKey(), model);
}

function seedMockCameraModel(): void {
  if (lastLink !== "mock" || !mockPicture || cameraModel) return;
  const found = detectOnPhoto(imageFromRgba(renderPhotoMat()));
  if (!found.mat?.orientationCertain) return;
  rememberCameraModel(found.mat.cornersPx, defaultSampleMatPose().pose, { ...currentPose, wristDeg: 0 });
}

function beginSession(): void {
  sessionToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  jobToken = `${sessionToken}-job`;
  registrationSession = "";
  registrationJob = "";
  frameTraced = false;
  staleConfirmed = false;
  locateCount = 0;
  placementConfirmed = false;
  capturePose = null;
  showLocateNote("");
  cameraModel = normalizeCameraModel(loadJson<CameraModel>(cameraModelKey()));
  seedMockCameraModel();
}

function acceptLocatedFit(fit: MatFit): boolean {
  const previous = matFit;
  let next = fit;
  let moved = false;
  let note = "Mat re-located";
  if (previous) {
    const change = poseChange(previous.pose, fit.pose);
    moved = matMoved(change);
    if (!moved) next = previous;
    else note = "Mat moved, re-located";
  }
  matFit = next;
  scene?.setMatPose(next.pose.origin.x, next.pose.origin.y, next.pose.angleDeg);
  matPlane = fitMatPlane(next.pose.points) ?? matPlane;
  saveJson(calKey("mat-fit"), next);
  registrationSession = sessionToken;
  registrationJob = jobToken;
  locateCount += 1;
  frameTraced = false;
  staleConfirmed = false;
  if (moved) placementConfirmed = false;
  showLocateNote(note);
  $("reg-status").textContent = `${note}. ${next.message} ${matReachWarning(next.pose)}`;
  if (session.repliesExpected) {
    void session.command(cameraRegLine(next.pose), 4000).catch(() => {
      logLine("! Camera did not store the mat registration. Camera-run jobs need that pose on the camera.");
    });
  }
  return moved;
}

async function readLocatePose(): Promise<Pose> {
  if (session.repliesExpected) {
    try {
      return await readPoseA3();
    } catch {
      /* Fall back to the tracked pose when a read fails. */
    }
  }
  return { ...currentPose };
}

async function readCapturePose(): Promise<CapturePose> {
  const pose = await readLocatePose();
  let wristDeg = 0;
  if (session.repliesExpected) {
    try {
      const joints = await session.command(CMD_QUERY_JOINTS, INTERACTIVE_TIMEOUT_MS);
      wristDeg = parseWristDeg(joints.lines.join("\n")) ?? 0;
    } catch {
      wristDeg = 0;
    }
  }
  const captured = { x: pose.x, y: pose.y, z: pose.z, wristDeg };
  capturePose = { x: pose.x, y: pose.y, z: pose.z };
  currentPose = { x: pose.x, y: pose.y, z: pose.z };
  liveWristDeg = wristDeg;
  return captured;
}

async function captureForLocate(): Promise<boolean> {
  const path = chooseCameraPath({
    mock: lastLink === "mock",
    mockPicture,
    bridgeEnabled: bridgeEnabled(),
    bridgeHeard: !!lastHeartbeat && Date.now() - lastHeartbeat <= CAMERA_HEARTBEAT_STALE_MS,
    stockFrame: false,
  });
  if (path === "register") return false;
  if (path === "mock-stock") {
    await readCapturePose();
    showRgba(renderPhotoMat());
    $("camera-status").textContent = "Mock camera photo. Locating the mat on this picture.";
    return true;
  }
  if (!session.isOpen) return false;
  if (path === "stock-frame") {
    const frame = cameraLink?.latestFrame();
    if (!frame) return false;
    await readCapturePose();
    await showJpeg(frame);
    $("camera-status").textContent = "Picture received from the stock camera. Locating the mat.";
    return true;
  }
  if (path !== "bridge") return false;
  try {
    const pose = { x: num("cap-x"), y: num("cap-y"), z: num("cap-z") };
    if (matFit) {
      const center = matMmToArm(matFit.pose, { x: 101.6, y: 76.2 });
      pose.x = center.x;
      pose.y = center.y;
    }
    await sendLines(["G90", `G0 X${pose.x.toFixed(2)} Y${pose.y.toFixed(2)} Z${pose.z.toFixed(2)} F2400`, "M400", CMD_QUERY_POSE]);
    await readCapturePose();
    const frame = await snapArmCamera();
    await showJpeg(frame);
    return true;
  } catch (error) {
    logLine(`! Mat re-locate picture failed: ${error instanceof Error ? error.message : "error"}`);
    return false;
  }
}

async function autoRelocateMat(): Promise<boolean> {
  if (locateBusy) return registrationCurrent();
  if (!cameraModel) seedMockCameraModel();
  if (!cameraModel) return false;
  locateBusy = true;
  try {
    if (!(await captureForLocate()) || !viewImage) return false;
    let pose = await readCapturePose();
    if (!captureZUsable(cameraModel.captureZ, pose.z)) {
      if (!session.isOpen) return false;
      try {
        const travelZ = Math.max(pose.z, cameraModel.captureZ, 30);
        await sendLines([
          "G90",
          `G1 Z${travelZ.toFixed(2)} F1200`,
          `G1 X${cameraModel.captureX.toFixed(2)} Y${cameraModel.captureY.toFixed(2)} F2400`,
          `G1 Z${cameraModel.captureZ.toFixed(2)} F1200`,
          "M400",
          CMD_QUERY_POSE,
        ]);
        if (!(await captureForLocate()) || !viewImage) return false;
        pose = await readCapturePose();
      } catch {
        return false;
      }
      if (!captureZUsable(cameraModel.captureZ, pose.z)) return false;
    }
    const found = detectOnPhoto(viewImage);
    if (!found.mat || !found.mat.orientationCertain || found.mat.cornersPx.length < 4) return false;
    const fit = relocateFromCorners(found.mat.cornersPx, cameraModel, pose);
    if (!fit) return false;
    acceptLocatedFit(fit);
    matDetection = found.mat;
    rememberCameraModel(found.mat.cornersPx, matFit!.pose, pose);
    return true;
  } finally {
    locateBusy = false;
  }
}

async function learnCameraModel(): Promise<void> {
  if (!registrationCurrent() || !matFit) return;
  if (!(await captureForLocate()) || !viewImage) return;
  const found = detectOnPhoto(viewImage);
  if (!found.mat?.orientationCertain) return;
  rememberCameraModel(found.mat.cornersPx, matFit.pose, await readCapturePose());
}

function startQuickRelocate(): void {
  registering = true;
  locateMode = "quick";
  regPoints = [];
  regIndex = 0;
  $<HTMLSelectElement>("step").value = "10";
  const regStep = document.getElementById("reg-step") as HTMLSelectElement | null;
  if (regStep) regStep.value = "10";
  $("reg-done").classList.add("hidden");
  $("reg-skip").classList.add("hidden");
  $("reg-estimate").classList.toggle("hidden", !poseEstimated && session.repliesExpected);
  showRegistration();
}

function finishQuickRelocate(): void {
  const fit = fitTwoCornerPose(regPoints);
  if (!fit?.ok) {
    needUser(fit?.message || "Save the bottom-left and bottom-right ruler corners first.", "reg");
    return;
  }
  if (regPoints.length >= 3) {
    const residual = thirdCornerResidual(fit, regPoints[2]!);
    $("reg-residuals").textContent = `${fit.message} Third corner residual ${residual.toFixed(2)} mm.`;
    if (residual > 2.5) {
      needUser(`Third corner residual ${residual.toFixed(2)} mm. Check the pointer and the position estimate, or redo the corners.`, "reg");
      return;
    }
  }
  const moved = acceptLocatedFit(fit);
  registering = false;
  locateMode = "full";
  $("reg-done").classList.add("hidden");
  $("reg-skip").classList.remove("hidden");
  clearNeedUser();
  if (preferManual) applyManualPlacement();
  else void runPlacement();
}

async function locateMatForSession(): Promise<boolean> {
  if (registrationCurrent()) return true;
  flowStatus("Locating the mat…");
  if (await autoRelocateMat()) return true;
  startQuickRelocate();
  return false;
}

async function traceFrameOnly(): Promise<boolean> {
  const corners = placementCorners(placementFromInputs());
  const pointerS = Number(localStorage.getItem(calKey("pointer-s")) || 0);
  const blocked = corners.map((corner) => pointerBlockReason({ pose: { x: corner.x, y: corner.y, z: num("work-z") }, mat: matFit?.pose ?? null, scrapConfirmed })).find(Boolean);
  if (blocked) {
    $("progress-text").textContent = blocked;
    return false;
  }
  if (!(await confirmPointer())) return false;
  await withMotion(() => restoreBurnMotion());
  const text = frameGcode(corners, { z: num("work-z"), feed: 1800, minimalPower: false, power: 0, scale: currentScale(), pointerS });
  $("progress-text").textContent = "Pointer frame…";
  motionBusy = true;
  updateStopButton();
  try {
    await runGuardedStream(splitLongLaserMoves(parseGcode(text).commands), { waitForMotion: true }, "frame");
  } finally {
    motionBusy = false;
    await laserOff("pointer frame");
    updateStopButton();
  }
  return streamer.currentStatus !== "stopped" && !loadInterrupt(sessionStorage);
}

async function prepareBurnRegistration(): Promise<boolean> {
  if (await autoRelocateMat()) {
    const cameraRun = cameraRunSelected() && (lastLink === "ble" || lastLink === "mock");
    if (!placementConfirmed && !cameraRun) {
      if (workpieceOnMat && matFit) fitDetectedWorkpiece();
      $("progress-text").textContent = locateNote === "Mat moved, re-located"
        ? "Mat moved, re-located. Confirm the placement again before burning."
        : "Confirm the placement again before burning.";
      showTab("place", "preview");
      return false;
    }
    return true;
  }
  if (registrationCurrent()) {
    const cameraRun = cameraRunSelected() && (lastLink === "ble" || lastLink === "mock");
    return placementConfirmed || cameraRun;
  }
  if (matFit && burnRegistrationAllowed({ registeredThisSession: false, frameTraced, staleConfirmed })) return true;
  if (matFit && placementConfirmed && !frameTraced && registering) {
    $("progress-text").textContent = "Locate the mat before burning. Tracing the frame so an earlier registration can be confirmed if needed.";
    const traced = await traceFrameOnly();
    if (traced) {
      frameTraced = true;
      $("progress-text").textContent = "Frame traced. Confirm to burn with the earlier registration, or finish locating the mat.";
    }
    return false;
  }
  if (matFit && frameTraced && !staleConfirmed) {
    const ok = await confirmAction("This mat registration is from an earlier session. The frame was traced. Burn with that earlier registration?");
    if (!ok) return false;
    staleConfirmed = true;
    return burnRegistrationAllowed({ registeredThisSession: false, frameTraced, staleConfirmed });
  }
  if (!registering) startQuickRelocate();
  $("progress-text").textContent = "Locate the mat before burning.";
  showTab("place", "preview");
  return false;
}

async function captureMatView(): Promise<boolean> {
  const path = chooseCameraPath({
    mock: lastLink === "mock",
    mockPicture,
    bridgeEnabled: bridgeEnabled(),
    bridgeHeard: !!lastHeartbeat && Date.now() - lastHeartbeat <= CAMERA_HEARTBEAT_STALE_MS,
    stockFrame: false,
  });
  if (path === "mock-stock") {
    await readCapturePose();
    showRgba(renderPhotoMat());
    $("camera-status").textContent = "Mock camera photo. The workpiece is found on this picture.";
    return true;
  }
  if (!session.isOpen) {
    needUser("Connect the arm, or start Mock on Laser, first.", "");
    offerConnectPopup("Connect the arm, or start Mock on Laser.");
    return false;
  }
  if (path === "stock-frame") {
    const frame = cameraLink?.latestFrame();
    if (frame) {
      await readCapturePose();
      await showJpeg(frame);
      $("camera-status").textContent = "Picture received from the stock camera. Finding the workpiece.";
      return true;
    }
  }
  if (path !== "bridge") {
    const message = registrationCurrent()
      ? "No camera picture. Line the piece up with the printed grid, then place it at the matching spot on the mat map."
      : `${STOCK_CAMERA_UNAVAILABLE} Line the piece up with the printed grid.`;
    showCameraNext(message);
    needUser(message, "");
    placementConfirmed = false;
    openManualPlacement(false);
    return false;
  }
  try {
    const pose = { x: num("cap-x"), y: num("cap-y"), z: num("cap-z") };
    if (matFit) {
      const center = matMmToArm(matFit.pose, { x: 101.6, y: 76.2 });
      pose.x = center.x;
      pose.y = center.y;
    }
    await sendLines(["G90", `G0 X${pose.x.toFixed(2)} Y${pose.y.toFixed(2)} Z${pose.z.toFixed(2)} F2400`, "M400", CMD_QUERY_POSE]);
    await readCapturePose();
    const frame = await snapArmCamera();
    await showJpeg(frame);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not take the picture.";
    showCameraNext(message);
    needUser(`${message} Place the piece on the mat map.`, "");
    placementConfirmed = false;
    openManualPlacement(false);
    return false;
  }
}

function currentShapeTemplate() {
  const size = designSize();
  return designShapeTemplate(designLines?.lines ?? null, size.width, size.height);
}

async function askCameraShape(): Promise<CamShapeResult> {
  if (!session.isOpen) throw new Error("Connect the arm over USB or Bluetooth.");
  if (!session.repliesExpected) throw new Error("Shape results need replies. Use USB, or Bluetooth when the arm answers.");
  const template = currentShapeTemplate();
  for (const line of templateCommandLines(template)) await session.command(line, 4000);
  let found: CamShapeResult | null = null;
  let cameraError = "";
  const stop = session.onLine((line) => {
    const parsed = parseCamShape(line);
    if (parsed) found = parsed;
    if (/\bCAMERR\b/i.test(line)) cameraError = line.trim();
  });
  try {
    const reply = await session.command(CAMERA_SHAPE_COMMAND, 12000);
    for (const line of reply.lines) {
      const parsed = parseCamShape(line);
      if (parsed) found = parsed;
    }
    const started = Date.now();
    while (!found && !cameraError && Date.now() - started < 4000) {
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  } finally {
    stop();
  }
  if (!found) throw new Error(cameraError || "The camera did not return a shape result.");
  return found;
}

function paintShapeConfidence(result: CamShapeResult): void {
  shapeConfidence = result.confidence;
  const target = document.getElementById("place-confidence");
  if (target) {
    target.textContent = `Auto-position confidence ${(result.confidence * 100).toFixed(0)}%. ${result.mode === "design" ? "The design outline matched." : "The workpiece outline was used."} Nudge or rotate before tracing.`;
  }
}

async function applyCamShape(result: CamShapeResult): Promise<boolean> {
  if (result.confidence < 0.45 || result.cornersPx.length < 4) return false;
  const pose = await readCapturePose();
  if (!matFit && lastLink === "mock") matFit = defaultSampleMatPose();
  if (matFit && !cameraModel) rememberCameraModel(result.cornersPx, matFit.pose, pose);
  if (!cameraModel) seedMockCameraModel();
  if (!cameraModel) return false;
  const fit = relocateFromCorners(result.cornersPx, cameraModel, pose);
  if (fit) acceptLocatedFit(fit);
  if (!matFit) return false;
  const center = cameraPixelToArm(result.centerPx, cameraModel, pose);
  const edge = cameraPixelToArm({ x: result.centerPx.x + Math.max(4, result.widthPx / 2), y: result.centerPx.y }, cameraModel, pose);
  const other = cameraPixelToArm({ x: result.centerPx.x, y: result.centerPx.y + Math.max(4, result.heightPx / 2) }, cameraModel, pose);
  if (!center || !edge || !other) return false;
  const widthMm = Math.max(8, Math.hypot(edge.x - center.x, edge.y - center.y) * 2);
  const heightMm = Math.max(8, Math.hypot(other.x - center.x, other.y - center.y) * 2);
  const outline = [
    { x: center.x - widthMm / 2, y: center.y - heightMm / 2 },
    { x: center.x + widthMm / 2, y: center.y - heightMm / 2 },
    { x: center.x + widthMm / 2, y: center.y + heightMm / 2 },
    { x: center.x - widthMm / 2, y: center.y + heightMm / 2 },
  ];
  workpieceArmOutline = outline;
  const shape: ShapeDetection = {
    kind: result.mode === "design" ? currentShapeTemplate().kind : "rectangle",
    confidence: result.confidence,
    outline,
    vertices: outline,
    centroid: center,
    incenter: center,
    width: widthMm,
    height: heightMm,
    radius: null,
    angleDeg: result.angleDeg,
    area: widthMm * heightMm,
  };
  const size = designSize();
  const fitted = fitDesignToShape(shape, size.width, size.height, Math.max(3, num("margin") || 3), "centroid");
  if (!fitted) return false;
  detectedShape = shape;
  const pixelToMat = fitHomography([
    { pixel: result.cornersPx[0]!, arm: { x: 0, y: 0 } },
    { pixel: result.cornersPx[1]!, arm: { x: MAT_WIDTH_MM, y: 0 } },
    { pixel: result.cornersPx[2]!, arm: { x: MAT_WIDTH_MM, y: MAT_HEIGHT_MM } },
    { pixel: result.cornersPx[3]!, arm: { x: 0, y: MAT_HEIGHT_MM } },
  ]);
  if (pixelToMat) {
    matDetection = {
      confidence: result.confidence,
      orientationCertain: true,
      cornersPx: result.cornersPx,
      homography: pixelToMat,
      gridLinesPx: [],
      angleLinesPx: [],
      houghFamilies: 2,
      message: `Camera found the mat, confidence ${(result.confidence * 100).toFixed(0)}%.`,
    };
    $("mat-status").textContent = matDetection.message;
  }
  const centerMat = armToMatMm(matFit.pose, center);
  workpieceOnMat = {
    shape,
    outlinePx: result.cornersPx,
    outlineMatMm: outline.map((point) => armToMatMm(matFit!.pose, point)),
    centerMatMm: centerMat,
    widthMm,
    heightMm,
    angleDeg: result.angleDeg,
    confidence: result.confidence,
    label: `${(widthMm / MAT_INCH_MM).toFixed(1)} x ${(heightMm / MAT_INCH_MM).toFixed(1)} in, confidence ${(result.confidence * 100).toFixed(0)}%`,
  };
  $("work-measure").textContent = workpieceOnMat.label;
  document.getElementById("no-camera-picture")?.classList.add("hidden");
  rectifiedCache = null;
  mapLayerKey = "";
  if (lastLink === "mock" && !viewImage) showRgba(renderPhotoMat());
  const trueSizeJob = focusStripJob || powerLadderJob || snowFill;
  if (trueSizeJob) {
    const scale = size.width > 0 ? fitted.widthMm / size.width : 0;
    if (scale < 0.98) workpieceArmOutline = [];
    writePlacement({ ...fitted, widthMm: size.width, heightMm: size.height });
    if (powerLadderJob) $("work-measure").textContent = "Power test ladder kept at 1 inch lines on the mat.";
    else if (focusStripJob) $("work-measure").textContent = "Focus strip kept at 1 inch squares on the mat.";
    else $("work-measure").textContent = "Sheet fill kept at full size on the mat.";
  } else {
    writePlacement(fitted);
  }
  rememberPlacementDefault(true);
  applySurfaceZ(center);
  paintShapeConfidence(result);
  previewView = "map";
  generateDesign();
  drawView();
  flowStatus(`Review the auto-position. Confidence ${(result.confidence * 100).toFixed(0)}%. Fine-tune, then trace.`);
  return true;
}

async function autoPositionShape(): Promise<boolean> {
  if (!designImage && !designLines && !gcodeText) return false;
  flowStatus("Auto-position is reading the design shape…");
  try {
    if (lastLink === "mock") {
      seedMockCameraModel();
      if (!matFit) matFit = defaultSampleMatPose();
      const template = currentShapeTemplate();
      const unit = template.points.map((point) => ({
        x: Math.round((point.x / Math.max(template.widthMm, template.heightMm, 1)) * 1000),
        y: Math.round((point.y / Math.max(template.widthMm, template.heightMm, 1)) * 1000),
      }));
      const result = mockCamShapeResult(unit);
      if (!result) return false;
      return applyCamShape(result);
    }
    const heard = !!lastHeartbeat && Date.now() - lastHeartbeat <= CAMERA_HEARTBEAT_STALE_MS;
    if (!heard && !bridgeEnabled()) return false;
    const pose = { x: num("cap-x"), y: num("cap-y"), z: num("cap-z") };
    if (matFit) {
      const center = matMmToArm(matFit.pose, { x: 101.6, y: 76.2 });
      pose.x = center.x;
      pose.y = center.y;
    }
    await sendLines(["G90", `G0 X${pose.x.toFixed(2)} Y${pose.y.toFixed(2)} Z${pose.z.toFixed(2)} F2400`, "M400", CMD_QUERY_POSE]);
    const result = await askCameraShape();
    return applyCamShape(result);
  } catch (error) {
    logLine(`! Shape auto-position failed: ${error instanceof Error ? error.message : "error"}`);
    return false;
  }
}

async function runPlacement(): Promise<void> {
  if (registering) {
    showRegistration();
    return;
  }
  clearNeedUser();
  if (!session.isOpen) {
    needUser("Connect the arm, or start Mock on Laser, first.", "");
    offerConnectPopup("Connect the arm, or start Mock on Laser.");
    return;
  }
  if (await autoPositionShape()) return;
  if (!(await locateMatForSession())) return;
  if (!designImage && !designLines && !gcodeText) {
    flowStatus("Choose a photo or design first.");
    return;
  }
  if (cameraRunSelected() && lastLink === "ble" && !session.repliesExpected) {
    if (!registrationCurrent()) {
      startQuickRelocate();
      return;
    }
    if (!designLines) {
      flowStatus("Camera-run job needs a path design: text, shape, QR, or outline. A photo raster still uses USB.");
      return;
    }
    placementConfirmed = false;
    flowStatus("Camera-run job is selected. The camera will find the workpiece and fit the design. This page cannot show that preview while Bluetooth sends no replies. Confirm to upload the design.");
    $("confirm-place").removeAttribute("disabled");
    return;
  }
  if (!registrationCurrent() || !matFit) {
    startQuickRelocate();
    return;
  }
  flowStatus("Taking the picture…");
  if (!(await captureMatView())) return;
  if (!viewImage) return;
  const found = detectOnPhoto(viewImage);
  matDetection = found.mat;
  rectifiedCache = null;
  mapLayerKey = "";
  photoLayerKey = "";
  if (!matDetection || !matDetection.orientationCertain || matDetection.confidence < 0.55) {
    previewView = "photo";
    needUser(matDetection?.message || "The mat was not clear. Uncover the ruler corners and the 30/45/60° lines, then recapture. Or place the piece without the camera.", "");
    placementConfirmed = false;
    openManualPlacement(false);
    drawView();
    return;
  }
  workpieceOnMat = found.piece;
  if (!workpieceOnMat || workpieceOnMat.confidence < 0.45) {
    previewView = "map";
    needUser("The workpiece was not clear against the green mat. Move it fully onto the mat and recapture, or line it up with the printed grid.", "");
    placementConfirmed = false;
    openManualPlacement(false);
    drawView();
    return;
  }
  previewView = "map";
  preferManual = false;
  manualApplied = false;
  manualStop = null;
  homography = composeHomography(poseHomography(matFit.pose), matDetection.homography);
  rememberCameraModel(matDetection.cornersPx, matFit.pose, await readCapturePose());
  $("mat-status").textContent = matDetection.message;
  const reach = matReachWarning(matFit.pose, num("work-z") || 0);
  if (reach) $("reg-status").textContent = reach;
  if (heightCal && bareDotPixel && pointerReady()) {
    const measured = await measureDotHeight();
    if (measured != null && measured > 0.2) {
      $<HTMLSelectElement>("height-unit").value = "mm";
      $<HTMLInputElement>("work-height").value = measured.toFixed(1);
    }
  }
  if (!fitDetectedWorkpiece()) {
    drawView();
    return;
  }
  generateDesign();
  drawView();
  flowStatus("Drag with one finger. Pinch to turn and resize. Confirm when it looks right.");
}

let placementConfirmed = false;
let pointerRampS = 0;

async function pulsePointerLevel(level: number): Promise<void> {
  const pose = currentPose;
  const blocked = pointerBlockReason({ pose, mat: matFit?.pose ?? null, scrapConfirmed: true });
  if (blocked) throw new Error(blocked);
  if (!(await confirmPointer())) throw new Error("Pointer cancelled.");
  pointerPulseActive = true;
  activeKind = "pointer";
  updateStopButton();
  try {
    await session.command(LASER_ARM_COMMAND, 4000);
    if (loadInterrupt(sessionStorage)) throw new Error("Pointer interrupted.");
    if (level > 0) await session.command(pointerCommand(level), 4000);
    if (loadInterrupt(sessionStorage)) throw new Error("Pointer interrupted.");
    laser = { on: level > 0, power: level / 1000, rawS: level, mode: level > 0 ? "constant" : "off", inlinePower: 0 };
    setLaserState(level > 0 ? "Pointer on" : "Laser off");
    watchdog.setLaser(level > 0);
    watchdog.kick();
    await new Promise((resolve) => setTimeout(resolve, 35));
    await laserOff("pointer pulse");
  } finally {
    pointerPulseActive = false;
    if (activeKind === "pointer") activeKind = null;
    updateStopButton();
  }
}

async function measureDotHeight(): Promise<number | null> {
  if (!heightCal || !bareDotPixel || !viewImage) return null;
  const dot = detectLaserDot(viewImage);
  if (!dot) return null;
  return workpieceHeightFromDot(heightCal, bareDotPixel, dot.pixel);
}

function showRegistration(): void {
  showTab("place", "preview");
  $("design-card").classList.add("hidden");
  $("preview-card").classList.remove("hidden");
  drawDiagram();
  const corner = RULER_CORNERS[regIndex];
  const label = corner ? corner.label : "0,0";
  if (locateMode === "quick") {
    const estimate = poseEstimated || !session.repliesExpected ? " Bluetooth position is estimated, and accuracy depends on that estimate." : "";
    needUser(`Quick re-locate: jog the pointer onto ruler corner ${label}, then save.${estimate}`, "reg");
    $("corner-guide").textContent = regIndex < 2 ? `Corner ${label} is next.` : `Optional check corner ${label}.`;
    return;
  }
  needUser(`Jog the tip onto outer ruler corner ${label}, then save. Use a large step to travel, then a small step to land on the corner.`, "reg");
  $("corner-guide").textContent = `Corner ${label} is next.`;
}

function startRegistration(): void {
  if (usbOnlyNote()) {
    startQuickRelocate();
    return;
  }
  registering = true;
  locateMode = "full";
  $("reg-done").classList.add("hidden");
  $("reg-skip").classList.remove("hidden");
  $("reg-estimate").classList.add("hidden");
  regPoints = [];
  regIndex = 0;
  $<HTMLSelectElement>("step").value = "10";
  const regStep = document.getElementById("reg-step") as HTMLSelectElement | null;
  if (regStep) regStep.value = "10";
  showRegistration();
}

async function saveCorner(): Promise<void> {
  if (!session.isOpen) return;
  const corner = RULER_CORNERS[regIndex];
  if (!corner) return;
  const pose = locateMode === "quick" ? await readLocatePose() : await readPoseA3();
  regPoints = regPoints.filter((point) => !(point.inchX === corner.inchX && point.inchY === corner.inchY));
  regPoints.push({ inchX: corner.inchX, inchY: corner.inchY, arm: { x: pose.x, y: pose.y }, z: pose.z });
  if (locateMode === "quick") {
    if (regPoints.length < 2) {
      regIndex = 1;
      showRegistration();
      return;
    }
    const quick = fitTwoCornerPose(regPoints);
    $("reg-residuals").textContent = quick?.message || "Could not solve those two corners.";
    $("reg-done").classList.remove("hidden");
    if (regPoints.length < 3) {
      regIndex = 2;
      needUser("Optional: jog to the top-right ruler corner (8,6) and save to check the residual, or use these two corners.", "reg");
      $("corner-guide").textContent = "Optional check corner 8,6.";
      drawDiagram();
      return;
    }
    const residual = quick ? thirdCornerResidual(quick, regPoints[2]!) : 0;
    $("reg-residuals").textContent = `${quick?.message ?? ""} Third corner residual ${residual.toFixed(2)} mm.`;
    needUser(`Third corner residual ${residual.toFixed(2)} mm. Use these corners if the residual looks right.`, "reg");
    return;
  }
  regIndex += 1;
  const fit = fitMatPose(regPoints);
  if (fit) {
    $("reg-residuals").textContent = fit.residuals.map((item) => `(${item.inchX},${item.inchY}) ${item.skipped ? "skipped" : `${item.errorMm.toFixed(2)} mm`}${item.flagged ? " redo" : ""}`).join(" · ");
  }
  if (regIndex >= RULER_CORNERS.length || (regPoints.filter((point) => !point.skipped).length >= 3 && regIndex >= 3 && regPoints.some((point) => point.skipped))) {
    if (!fit || !fit.ok) {
      registering = true;
      needUser(fit?.message || "A corner touch looks wrong. Redo the flagged corner.", "reg");
      return;
    }
    acceptLocatedFit(fit);
    registering = false;
    $("reg-status").textContent = `${fit.message} ${matPlane?.message ?? ""} ${matReachWarning(fit.pose)}`;
    clearNeedUser();
    void learnCameraModel();
    if (preferManual) applyManualPlacement();
    else void runPlacement();
    return;
  }
  drawDiagram();
  const next = RULER_CORNERS[regIndex]!;
  const predicted = predictPose(regPoints);
  if (predicted) {
    const arm = matMmToArm(predicted, { x: next.inchX * 25.4, y: next.inchY * 25.4 });
    if (!poseReachable({ x: arm.x, y: arm.y, z: pose.z })) {
      $("corner-guide").textContent = `Corner ${next.label} looks outside the reachable sector. Skip it if the arm cannot touch it.`;
    } else {
      await sendLines(["G90", `G0 X${arm.x.toFixed(2)} Y${arm.y.toFixed(2)} Z${pose.z.toFixed(2)} F1800`, "M400"]);
      if (pointerReady()) {
        try { await pulsePointerLevel(Number(localStorage.getItem(calKey("pointer-s")))); } catch { /* pointer stays optional during the first registration */ }
      }
    }
  }
  registering = true;
  needUser(`Next corner ${next.label}. Nudge onto the exact outer ruler corner, then save.`, "reg");
  $("corner-guide").textContent = `Corner ${next.label} is next.`;
}

async function runCameraJob(): Promise<void> {
  if (!designLines && designImage && photoIsVector()) {
    const lines = tracePhotoLines();
    if (lines.length) designLines = { lines, width: designImage.width, height: designImage.height };
  }
  if (!designLines) {
    $("progress-text").textContent = "Camera-run needs a line design. Use Sketch, Line drawing, text, a shape, or a QR code.";
    return;
  }
  const relocated = await autoRelocateMat();
  if (!relocated && !registrationCurrent()) {
    $("progress-text").textContent = "Locate the mat on the camera before the camera job.";
    if (!registering) startQuickRelocate();
    return;
  }
  if (!relocated && cameraModel) {
    $("progress-text").textContent = "Could not re-locate the mat on the camera before this job.";
    return;
  }
  if (!matFit || (!registrationCurrent() && !burnRegistrationAllowed({ registeredThisSession: false, frameTraced, staleConfirmed }))) {
    $("progress-text").textContent = "Locate the mat before the camera job.";
    return;
  }
  const pointerS = Number(localStorage.getItem(calKey("pointer-s")) || 5);
  const lines = [
    cameraRegLine(matFit.pose),
    ...cameraJobUploadLines(
      { width: designLines.width, height: designLines.height, lines: designLines.lines },
      {
        powerS: Math.round((num("power") || 70) * 10),
        feed: num("feed") || 1800,
        z: num("work-z") || 0,
        marginMm: Math.max(3, num("margin") || 3),
        pointerS: Math.max(1, Math.min(5, pointerS || 5)),
      },
    ),
  ];
  $("progress-text").textContent = "Uploading the design to the camera…";
  clearInterrupt(sessionStorage);
  cameraJobRunning = true;
  motionBusy = true;
  activeKind = "camera";
  streamSent = 0;
  streamTotal = lines.length;
  updateStopButton();
  try {
    await withMotion(async (token) => {
      for (const line of lines) {
        if (!cameraJobRunning) break;
        assertMotionAlive(token);
        await session.command(line, 4000);
        streamSent += 1;
      }
    });
    if (cameraJobRunning) {
      $("progress-text").textContent = session.repliesExpected
        ? "Camera job uploaded. The camera finds the workpiece, traces the frame, then burns. Stop turns the laser off on the arm."
        : "Sent to camera, watch the frame trace. This phone cannot confirm camera progress. Stop still turns the laser off and stops the arm.";
      startNextJob();
    }
  } catch (error) {
    $("progress-text").textContent = error instanceof Error ? error.message : "Camera job upload failed";
  } finally {
    motionBusy = cameraJobRunning;
    if (!cameraJobRunning && activeKind === "camera") activeKind = null;
    updateStopButton();
  }
}

async function confirmBurnSafety(): Promise<boolean> {
  if (sessionBurnConfirmed) return true;
  const sheet = $("burn-safety");
  const hide = $<HTMLInputElement>("burn-safety-hide");
  hide.checked = false;
  sheet.classList.remove("hidden");
  $("sheet-backdrop").classList.remove("hidden");
  const accepted = await new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      sheet.classList.add("hidden");
      $("sheet-backdrop").classList.add("hidden");
      resolve(ok);
    };
    $("burn-safety-go").onclick = () => finish(true);
    $("burn-safety-cancel").onclick = () => finish(false);
  });
  if (accepted && hide.checked) sessionBurnConfirmed = true;
  return accepted;
}

async function runBurn(): Promise<void> {
  if (cameraRunSelected() && (lastLink === "ble" || lastLink === "mock")) {
    if (!session.isOpen) {
      $("progress-text").textContent = "Connect the arm, or start Mock on Laser.";
      showCaution("Connect the arm, or start Mock on Laser.", "caution");
      offerConnectPopup("Connect the arm, or start Mock on Laser.");
      return;
    }
    if (lastLink === "ble" && !placementConfirmed) {
      $("progress-text").textContent = "Confirm the camera-run job before burning.";
      return;
    }
    if (!pointerReady()) {
      $("progress-text").textContent = "Calibrate the pointer before a camera-run job.";
      showTab("place", "preview");
      needUser("One-time pointer calibration on the reference mat. Pulse from zero, stop at the first clearly visible dot. A strip of masking tape or paper on the mat corner is safer than bare PVC.", "pointer");
      return;
    }
    if (!(await prepareBurnRegistration())) return;
    if (!(await confirmBurnSafety())) return;
    await withMotion(() => restoreBurnMotion());
    await runCameraJob();
    await applyJogMotion();
    return;
  }
  if (!placementConfirmed) {
    $("progress-text").textContent = "Confirm the placement preview before burning.";
    showTab("place", "preview");
    $("design-card").classList.add("hidden");
    $("preview-card").classList.remove("hidden");
    return;
  }
  if (!pointerReady()) {
    pointerRampS = 0;
    delete $("pointer-pulse").dataset.zero;
    showTab("place", "preview");
    $("design-card").classList.add("hidden");
    $("preview-card").classList.remove("hidden");
    needUser("One-time pointer calibration on the reference mat. Pulse from zero, stop at the first clearly visible dot. A strip of masking tape or paper on the mat corner is safer than bare PVC.", "pointer");
    $("pointer-status").textContent = "Next pulse is off, so the laser stays dark.";
    return;
  }
  generateDesign();
  if (!(await prepareBurnRegistration())) return;
  if (!(await confirmBurnSafety())) return;
  await frameThenBurn();
}

function renderFocusLegend(plan: FocusStripPlan): void {
  $("focus-legend").textContent = plan.squares.length
    ? plan.squares.map((square) => `${square.index}: ${square.label}`).join(" · ")
    : "No square fits the sheet and the reach at this Z.";
  const host = $("focus-picks");
  host.replaceChildren();
  for (const square of plan.squares) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${square.index} · ${square.label}`;
    button.addEventListener("click", () => void saveFocusPick(square.index));
    host.append(button);
  }
}

async function saveFocusPick(index: number): Promise<void> {
  const square = focusPlan?.squares.find((item) => item.index === index);
  if (!square) return;
  const savedZ = focusBurnedZ.get(square.index) ?? square.z;
  if (focusPlan?.variable === "z" || focusBurnedZ.has(square.index)) $<HTMLInputElement>("work-z").value = savedZ.toFixed(2);
  if (focusPlan?.variable === "power") $<HTMLInputElement>("power").value = String(square.powerPercent);
  if (focusPlan?.variable === "speed") $<HTMLInputElement>("feed").value = String(square.speedMmMin);
  const current = findPreset(selectedPresetId, customPresets);
  const custom = customPresets.find((item) => item.id === selectedPresetId && !item.builtin);
  const id = custom?.id ?? (current?.builtin ? `tuned-${current.id}` : newPresetId());
  const name = custom?.name || current?.name || "Tuned material";
  const preset = currentPresetDraft(name, id);
  preset.notes = `Saved from the focus test, square ${square.index} (${square.label}).`;
  await saveCustomPreset(preset);
  customPresets = await listCustomPresets();
  selectedPresetId = preset.id;
  renderPresetSelect();
  applyPreset(preset);
  rememberFocusResult({
    presetId: preset.id,
    presetName: preset.name,
    square: square.index,
    label: square.label,
    variable: focusPlan?.variable,
    focusZ: savedZ,
    powerPercent: square.powerPercent,
    speedMmMin: square.speedMmMin,
  });
  $("focus-status").textContent = `Saved square ${square.index} on ${preset.name}.`;
}

function prepareFocusStrip(): void {
  const stepDefault = focusVariable === "z" ? 1 : focusVariable === "power" ? 4 : 80;
  const plan = planFocusStrip({
    variable: focusVariable,
    count: num("focus-count") || 6,
    step: num("focus-step") || stepDefault,
    startOffset: Number.isFinite(num("focus-start")) ? num("focus-start") : -2,
    focusZ: num("work-z") || 0,
    powerPercent: num("power") || 22,
    speedMmMin: num("feed") || 780,
    gapMm: num("focus-gap") || 4,
    burnLabels: $<HTMLInputElement>("focus-labels").checked,
    toArm: matFit
      ? (point) => matMmToArm(matFit!.pose, {
        x: (MAT_WIDTH_MM - Math.min(planWidthGuess(), MAT_WIDTH_MM)) / 2 + point.x,
        y: 8 + point.y,
      })
      : undefined,
  });
  focusPlan = plan;
  focusStripJob = true;
  snowFill = false;
  paperCutJob = true;
  focusBurnedZ.clear();
  focusHandZ = currentPose.z;
  const lines = focusStripLines(plan, $<HTMLInputElement>("focus-labels").checked);
  setDesignLines(lines, plan.widthMm, plan.heightMm, "focus-strip");
  writePlacement({ ...placementFromInputs(), widthMm: plan.widthMm, heightMm: plan.heightMm });
  generateDesign();
  renderFocusLegend(plan);
  $("focus-status").textContent = `${plan.squares.length} squares fit. ${plan.skipped ? `${plan.skipped} left out of reach or off the sheet. ` : ""}Confirm the placement, then Burn. The frame traces first. Stay with the arm.`;
  document.getElementById("paper-safety")?.classList.remove("hidden");
}

const FOCUS_SHEET_Y = 4;

function planWidthGuess(): number {
  return Math.min(8.5 * 25.4, MAT_WIDTH_MM);
}

async function runFocusPause(): Promise<void> {
  if (!focusPlan) return;
  focusPauseCancelled = false;
  const place = placementFromInputs();
  for (const square of focusPlan.squares) {
    $("focus-pause-bar").classList.remove("hidden");
    $("focus-pause-note").textContent = `Square ${square.index} of ${focusPlan.squares.length}. Nudge Z if you want, then Continue.`;
    showToolsPage("focus");
    await new Promise<void>((resolve) => {
      focusPauseWait = resolve;
    });
    $("focus-pause-bar").classList.add("hidden");
    if (focusPauseCancelled || streamer.currentStatus === "stopped") {
      await laserOff("focus pause stop");
      $("focus-status").textContent = "Stopped. Laser off.";
      return;
    }
    if (session.repliesExpected) {
      const pose = await session.command(CMD_QUERY_POSE, 4000);
      if (pose.pose) currentPose = pose.pose;
    }
    const z = currentPose.z;
    focusBurnedZ.set(square.index, z);
    const text = [
      "G21",
      "G90",
      "M1601 S-1",
      "M1601 S0",
      focusSquareGcode({ ...square, z }, place, focusPlan, {
        scale: currentScale(),
        travelFeed: 3000,
        burnLabels: $<HTMLInputElement>("focus-labels").checked,
      }),
      "M1601 S0",
      "M1601 S-2",
    ].join("\n");
    motionBusy = true;
    updateStopButton();
    try {
      await runGuardedStream(splitLongLaserMoves(parseGcode(text).commands, PAPER_LASER_MOVE_MM), { waitForMotion: true }, "burn");
    } finally {
      motionBusy = false;
      await laserOff("focus square");
      updateStopButton();
    }
    if (focusPauseCancelled || String(streamer.currentStatus) === "stopped") return;
  }
  $("focus-status").textContent = "Strip finished. Tap the best square to save it on this material.";
}

function wireSimpleFlow(): void {
  drawDiagram();
  $("to-preview").addEventListener("click", () => {
    showTab("place", "preview");
    $("design-card").classList.add("hidden");
    $("preview-card").classList.remove("hidden");
    placementBaselineReady = false;
    rememberPlacementDefault(true);
    drawView();
    if (registering) {
      showRegistration();
      return;
    }
    resumePreview();
  });
  $("show-map").addEventListener("click", () => setPreviewViewMode("map"));
  $("show-photo").addEventListener("click", () => {
    if (!viewImage) {
      flowStatus("No camera photo yet. Recapture, or stay on the mat map.");
      return;
    }
    setPreviewViewMode("photo");
  });
  wirePlacementControls();
  $("no-camera").addEventListener("click", () => {
    placementConfirmed = false;
    void (async () => {
      if (!(await locateMatForSession())) return;
      openManualPlacement(true);
      flowStatus("Line the piece up with the printed grid, check the size, then confirm.");
    })();
  });
  $("camera-next-manual").addEventListener("click", () => {
    placementConfirmed = false;
    void (async () => {
      if (!(await locateMatForSession())) return;
      openManualPlacement(true);
      flowStatus("Line the piece up with the printed grid, check the size, then confirm.");
    })();
  });
  $("manual-show").addEventListener("click", () => applyManualPlacement());
  $("manual-reuse").addEventListener("click", () => {
    const saved = loadManualPiece(localStorage);
    if (!saved) {
      showManualError("No saved workpiece on this device yet.");
      return;
    }
    fillManualForm(saved);
    applyManualPlacement();
  });
  $("manual-kind-seg").addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-kind]");
    if (!button?.dataset.kind) return;
    setManualKind(button.dataset.kind);
  });
  $("manual-unit-seg").addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-unit]");
    if (!button?.dataset.unit) return;
    setManualUnit(unitOf(button.dataset.unit));
  });
  for (const id of ["manual-w", "manual-h", "manual-x", "manual-y"]) {
    $(id).addEventListener("input", () => noteManualEdited());
  }
  restoreManualMemory();
  syncManualControls();
  $("recapture").addEventListener("click", () => {
    placementConfirmed = false;
    preferManual = false;
    manualApplied = false;
    $("manual-panel").classList.add("hidden");
    void runPlacement();
  });
  $("auto-position")?.addEventListener("click", () => {
    placementConfirmed = false;
    void runPlacement();
  });
  $("re-detect")?.addEventListener("click", () => {
    placementConfirmed = false;
    void runPlacement();
  });
  $("confirm-place").addEventListener("click", () => {
    if (cameraRunSelected() && lastLink === "ble" && !session.repliesExpected) {
      if (!registrationCurrent()) {
        flowStatus("Locate the mat before confirming the camera-run job.");
        startQuickRelocate();
        return;
      }
      placementConfirmed = true;
      flowStatus("Camera-run job confirmed. Burn uploads the design. The camera finds the workpiece, traces the pointer frame, then engraves.");
      showTab("run", "burn");
      return;
    }
    if (preferManual) {
      const parsed = parseManualDraft(readManualDraft());
      if (!parsed.ok) {
        showManualError(parsed.error || "Fix the workpiece size or grid position.");
        flowStatus(parsed.error || "Fix the workpiece size or grid position.");
        return;
      }
      if (!manualApplied) {
        flowStatus("Show the workpiece on the mat map again, then confirm.");
        return;
      }
    }
    if (!workpieceOnMat) {
      flowStatus("Wait for the placement preview, or recapture.");
      return;
    }
    if (!registrationCurrent() || !matFit) {
      flowStatus("Locate the mat before confirming the placement.");
      void locateMatForSession();
      return;
    }
    placementConfirmed = true;
    flowStatus("Placement confirmed. Burn traces the pointer frame, then engraves.");
    showTab("run", "burn");
  });
  $("auto-start").addEventListener("click", () => void runPlacement());
  $("auto-confirm").addEventListener("click", () => $("confirm-place").click());
  $("sample-mat").addEventListener("click", () => {
    showTab("place", "preview");
    $("design-card").classList.add("hidden");
    $("preview-card").classList.remove("hidden");
    void runPlacement();
  });
  $("mat-unmoved").addEventListener("click", () => {
    void (async () => {
      if (await autoRelocateMat()) {
        $("reg-status").textContent = locateNote || "Mat re-located";
        return;
      }
      startQuickRelocate();
    })();
  });
  $("reg-done").addEventListener("click", () => finishQuickRelocate());
  $("reg-start").addEventListener("click", () => startRegistration());
  $("reg-save").addEventListener("click", () => void saveCorner().catch((error: unknown) => {
    needUser(error instanceof Error ? error.message : "Could not save that corner.", "reg");
  }));
  $("reg-skip").addEventListener("click", () => {
    const corner = RULER_CORNERS[regIndex];
    if (!corner) return;
    regPoints.push({ inchX: corner.inchX, inchY: corner.inchY, arm: { x: 0, y: 0 }, skipped: true });
    regIndex += 1;
    drawDiagram();
    needUser("Corner skipped. Continue with the next reachable corner.", "reg");
  });
  $("reg-redo").addEventListener("click", () => startRegistration());
  const nudge = (dx: number, dy: number) => {
    if (!session.isOpen) return;
    void withMotion(async (token) => {
      const next = { x: currentPose.x + dx, y: currentPose.y + dy, z: currentPose.z };
      if (!poseReachable(next)) {
        $("reg-status").textContent = "That nudge would leave the reachable sector.";
        return;
      }
      await sendLinesNow(["G90", `G1 X${next.x.toFixed(3)} Y${next.y.toFixed(3)} Z${next.z.toFixed(3)} F${commandedFeed(12)}`, "M400", CMD_QUERY_POSE_ALT], undefined, token);
      currentPose = next;
      renderPose();
    }).catch((error: unknown) => {
      if (error instanceof MotionDiscarded) return;
      $("reg-status").textContent = error instanceof Error ? error.message : "Nudge failed";
    });
  };
  $("nudge-x-").addEventListener("click", () => nudge(-0.5, 0));
  $("nudge-x+").addEventListener("click", () => nudge(0.5, 0));
  $("nudge-y-").addEventListener("click", () => nudge(0, -0.5));
  $("nudge-y+").addEventListener("click", () => nudge(0, 0.5));
  $("show-center").addEventListener("click", () => {
    void (async () => {
      if (!matFit || !workpieceOnMat) return;
      const arm = matMmToArm(matFit.pose, workpieceOnMat.centerMatMm);
      await sendLines(["G90", `G0 X${arm.x.toFixed(2)} Y${arm.y.toFixed(2)} F1800`, "M400"]);
      if (pointerReady()) await pulsePointerLevel(Number(localStorage.getItem(calKey("pointer-s"))));
    })();
  });
  $("pointer-cal").addEventListener("click", () => {
    pointerRampS = 0;
    delete $("pointer-pulse").dataset.zero;
    showTab("place", "preview");
    $("design-card").classList.add("hidden");
    $("preview-card").classList.remove("hidden");
    needUser("Pulse from zero on tape or paper at the mat corner. Stop at the first clearly visible dot.", "pointer");
  });
  $("pointer-pulse").addEventListener("click", () => {
    void (async () => {
      if (pointerRampS >= 5) {
        $("pointer-status").textContent = "Stopped at the S5 ceiling. The dot never became clearly visible.";
        return;
      }
      if ($("pointer-pulse").dataset.zero !== "1") {
        pointerRampS = 0;
        $("pointer-status").textContent = "The off pulse is done. Pulse the lowest pointer level next.";
        $("pointer-pulse").dataset.zero = "1";
        return;
      }
      pointerRampS += 1;
      try {
        await pulsePointerLevel(pointerRampS);
        $("pointer-status").textContent = `Pulsed level ${pointerRampS}. If the dot is clearly visible, stop. Otherwise pulse the next level.`;
      } catch (error) {
        $("pointer-status").textContent = error instanceof Error ? error.message : "Pointer pulse failed.";
      }
    })();
  });
  $("pointer-visible").addEventListener("click", () => {
    if (pointerRampS < 1) {
      $("pointer-status").textContent = "Pulse at least the lowest pointer level before marking the dot visible.";
      return;
    }
    localStorage.setItem(calKey("pointer-s"), String(pointerRampS));
    localStorage.setItem(calKey("pointer-threshold"), String(pointerRampS));
    $<HTMLInputElement>("pointer-s").value = String(pointerRampS);
    $<HTMLInputElement>("pointer-threshold").value = String(pointerRampS);
    $("pointer-status").textContent = `Pointer saved at level ${pointerRampS} for every job.`;
    pointerRampS = 0;
    clearNeedUser();
    updateStopButton();
  });
  $("pointer-save").addEventListener("click", () => {
    const level = Math.max(1, Math.min(5, num("pointer-s") || 1));
    localStorage.setItem(calKey("pointer-s"), String(level));
    $("pointer-status").textContent = `Pointer S${level} saved.`;
  });
  $("pointer-off").addEventListener("click", () => void laserOff("pointer"));
  $("apply-surface-z").addEventListener("click", () => applySurfaceZ({ x: placement.centerX, y: placement.centerY }));
  $("paper-down").addEventListener("click", () => {
    if (!session.isOpen) return;
    const next = paperStepZ(currentPose.z, 0.1);
    void sendLines(session.repliesExpected ? ["G90", `G0 Z${next.toFixed(2)} F80`, "M400", CMD_QUERY_POSE_ALT] : ["G90", `G0 Z${next.toFixed(2)} F80`, "M400"]);
  });
  $("paper-save").addEventListener("click", () => {
    localStorage.setItem(calKey("surface-z"), String(currentPose.z));
    $("touch-status").textContent = `Paper surface Z ${currentPose.z.toFixed(2)} saved.`;
  });
  $("touch-run").addEventListener("click", () => {
    void (async () => {
      if (!$<HTMLInputElement>("touch-enable").checked) {
        $("touch-status").textContent = "Turn on experimental touch-off first. Use a spring probe, never the laser lens.";
        return;
      }
      if (!session.isOpen) return;
      const usbOnly = usbOnlyNote();
      if (usbOnly) {
        $("touch-status").textContent = usbOnly;
        return;
      }
      const ok = await confirmAction("Experimental touch-off. Confirm a spring-loaded probe is fitted, not the laser lens. The arm will lower slowly and stop at contact.");
      if (!ok) return;
      const start = currentPose.z;
      let commanded = start;
      const limits = { ...DEFAULT_TOUCH_LIMITS, expectedSurfaceZ: Number(localStorage.getItem(calKey("surface-z")) || start - 2) };
      try {
        await session.command("M906", 4000).catch(() => undefined);
        for (let step = 0; step < 80; step++) {
          commanded -= limits.stepMm;
          await sendLines(["G90", `G0 Z${commanded.toFixed(2)} F${limits.feed}`, "M400"]);
          const pose = await readPoseA3();
          let stall = false;
          if (stallguardReady) {
            const report = await session.command("M122", 4000).catch(() => null);
            stall = report ? stallIndicated(report.lines) : false;
          }
          const decision = judgeTouchSample({ commandedZ: commanded, actualZ: pose.z, stall }, limits, start);
          if (decision.kind === "continue") continue;
          if (decision.kind === "contact") {
            await sendLines(["G90", `G0 Z${(decision.surfaceZ + limits.backoffMm).toFixed(2)} F120`, "M400"]);
            localStorage.setItem(calKey("surface-z"), String(decision.surfaceZ));
            $("touch-status").textContent = `Contact at Z ${decision.surfaceZ.toFixed(2)}. ${decision.reason}`;
            return;
          }
          $("touch-status").textContent = decision.reason;
          return;
        }
      } finally {
        await session.command("M1008 A1", 4000).catch(() => undefined);
        await laserOff("touch-off");
      }
    })();
  });
  $("check-m122").addEventListener("click", () => void runDriverCheck("M122"));
  $("check-m914").addEventListener("click", () => void runDriverCheck("M914"));
  $("dot-cal-1").addEventListener("click", () => void saveDotSample(1));
  $("dot-cal-2").addEventListener("click", () => void saveDotSample(2));
  $("dot-measure").addEventListener("click", () => {
    void measureDotHeight().then((height) => {
      $("dot-status").textContent = height == null ? "No dot height. Using the manual workpiece height." : `Dot height ${height.toFixed(2)} mm.`;
    });
  });
  const handle = $("rotate-handle");
  let rotating = false;
  handle.addEventListener("pointerdown", (event) => {
    rotating = true;
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove", (event) => {
    if (!rotating) return;
    const place = placementFromInputs();
    writePlacement({ ...place, rotationDeg: place.rotationDeg + event.movementX * 0.4 });
  });
  handle.addEventListener("pointerup", () => {
    rotating = false;
  });
  $("run").addEventListener("click", (event) => {
    if (($("run") as HTMLButtonElement).dataset.framed) return;
    event.stopImmediatePropagation();
    void runBurn();
  }, true);
}

function readManualDraft(): ManualDraft {
  return {
    kind: $<HTMLSelectElement>("manual-kind").value,
    unit: $<HTMLSelectElement>("manual-unit").value,
    width: $<HTMLInputElement>("manual-w").value,
    height: $<HTMLInputElement>("manual-h").value,
    stopX: $<HTMLInputElement>("manual-x").value,
    stopY: $<HTMLInputElement>("manual-y").value,
  };
}

function showManualError(message: string | null): void {
  const node = $("manual-error");
  node.textContent = message || "";
  node.classList.toggle("hidden", !message);
}

function syncConfirmEnabled(): void {
  const blocked = preferManual && (!manualApplied || !parseManualDraft(readManualDraft()).ok);
  $<HTMLButtonElement>("confirm-place").disabled = blocked;
}

function orientNote(kind: string): string {
  if (kind === "triangle") return "Triangle: base along a grid line, apex pointing up, left end of the base on the grid point.";
  if (kind === "rectangle") return "Rectangle: lower-left corner on the grid point, sides along the grid.";
  if (kind === "circle") return "Circle: the bounding square sits on the grid point. Width is the diameter.";
  if (kind === "oval") return "Oval: the bounding box sits on the grid point, sides along the grid.";
  return "Square: lower-left corner on the grid point, sides along the grid.";
}

function syncManualControls(): void {
  const kind = $<HTMLSelectElement>("manual-kind").value;
  const unit = unitOf($<HTMLSelectElement>("manual-unit").value);
  const unitWord = unit === "mm" ? "mm" : "inches";
  $("manual-w-label").textContent = `Width ${unitWord}`;
  $("manual-h-label").textContent = `Height ${unitWord}`;
  $("manual-h-wrap").classList.toggle("hidden", !isManualKind(kind) || !needsHeight(kind));
  $("manual-orient").textContent = orientNote(kind);
  for (const button of $("manual-kind-seg").querySelectorAll("button")) {
    button.classList.toggle("active", button.dataset.kind === kind);
  }
  for (const button of $("manual-unit-seg").querySelectorAll("button")) {
    button.classList.toggle("active", button.dataset.unit === unit);
  }
  $("manual-reuse").classList.toggle("hidden", !loadManualPiece(localStorage));
  syncConfirmEnabled();
}

function fillManualForm(piece: ManualPiece): void {
  $<HTMLSelectElement>("manual-kind").value = piece.kind;
  $<HTMLSelectElement>("manual-unit").value = piece.unit;
  const unit = piece.unit;
  $<HTMLInputElement>("manual-w").value = unit === "mm" ? piece.widthMm.toFixed(1) : piece.widthIn.toFixed(2);
  $<HTMLInputElement>("manual-h").value = unit === "mm" ? piece.heightMm.toFixed(1) : piece.heightIn.toFixed(2);
  $<HTMLInputElement>("manual-x").value = piece.stopX.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  $<HTMLInputElement>("manual-y").value = piece.stopY.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  localStorage.setItem(MANUAL_UNIT_KEY, unit);
  syncManualControls();
}

function restoreManualMemory(): void {
  const savedUnit = localStorage.getItem(MANUAL_UNIT_KEY);
  if (savedUnit === "mm" || savedUnit === "in") $<HTMLSelectElement>("manual-unit").value = savedUnit;
  const saved = loadManualPiece(localStorage);
  if (saved) fillManualForm(saved);
  else syncManualControls();
}

function setManualKind(kind: string): void {
  const previous = $<HTMLSelectElement>("manual-kind").value;
  $<HTMLSelectElement>("manual-kind").value = kind;
  if ((previous === "square" || previous === "circle") && isManualKind(kind) && needsHeight(kind)) {
    $<HTMLInputElement>("manual-h").value = $<HTMLInputElement>("manual-w").value;
  }
  syncManualControls();
  noteManualEdited();
}

function setManualUnit(next: ManualUnit): void {
  const previous = unitOf($<HTMLSelectElement>("manual-unit").value);
  if (previous === next) return;
  const width = $<HTMLInputElement>("manual-w");
  const height = $<HTMLInputElement>("manual-h");
  width.value = convertDisplayedSize(width.value, previous, next);
  height.value = convertDisplayedSize(height.value, previous, next);
  $<HTMLSelectElement>("manual-unit").value = next;
  localStorage.setItem(MANUAL_UNIT_KEY, next);
  const saved = loadManualPiece(localStorage);
  if (saved) saveManualPiece(localStorage, { ...saved, unit: next });
  syncManualControls();
  const parsed = parseManualDraft(readManualDraft());
  showManualError(parsed.ok ? null : parsed.error || "Fix the workpiece size or grid position.");
}

function noteManualEdited(): void {
  manualApplied = false;
  placementConfirmed = false;
  const parsed = parseManualDraft(readManualDraft());
  showManualError(parsed.ok ? null : parsed.error || "Fix the workpiece size or grid position.");
  syncConfirmEnabled();
  if (preferManual) flowStatus("The workpiece changed. Show it on the mat map again, then confirm.");
}

function moveManualStop(stopX: number, stopY: number, apply: boolean): void {
  const parsed = parseManualDraft(readManualDraft());
  if (!parsed.ok) {
    showManualError(parsed.error || "Fix the workpiece size or grid position.");
    syncConfirmEnabled();
    return;
  }
  const next = clampStop(parsed.piece!, stopX, stopY);
  $<HTMLInputElement>("manual-x").value = String(next.stopX);
  $<HTMLInputElement>("manual-y").value = String(next.stopY);
  noteManualEdited();
  if (apply) applyManualPlacement();
  else {
    const moved = parseManualDraft(readManualDraft());
    if (moved.ok && moved.piece && workpieceOnMat) {
      const outline = manualOutline(moved.piece);
      workpieceOnMat = {
        ...workpieceOnMat,
        shape: shapeFromManual(moved.piece, outline),
        outlineMatMm: outline,
        centerMatMm: outlineCenter(outline),
        label: manualLabel(moved.piece),
      };
    }
    manualStop = { x: next.stopX, y: next.stopY };
    drawView();
  }
}

function resumePreview(): void {
  if (!preferManual) {
    void runPlacement();
    return;
  }
  openManualPlacement(false);
  if (!manualApplied) {
    placementConfirmed = false;
    syncConfirmEnabled();
    flowStatus("Show the workpiece on the mat map again, then confirm.");
    return;
  }
  if (!placementConfirmed) applyManualPlacement();
  else drawView();
}

function openManualPlacement(reuseSaved: boolean): void {
  preferManual = true;
  previewView = "map";
  $("manual-panel").classList.remove("hidden");
  hideCameraNext();
  if (!rectifiedCache) rectifiedCache = blankMatMap();
  syncManualControls();
  drawView();
  if (reuseSaved && loadManualPiece(localStorage) && (designImage || designLines || commands.length) && session.isOpen) {
    applyManualPlacement();
  }
}

function applyManualPlacement(): void {
  if (!designImage && !designLines && !commands.length) {
    flowStatus("Choose a photo or design first.");
    return;
  }
  if (!session.isOpen) {
    needUser("Connect the arm, or start Mock on Laser, first.", "");
    offerConnectPopup("Connect the arm, or start Mock on Laser.");
    return;
  }
  if (!registrationCurrent() || !matFit) {
    preferManual = true;
    void locateMatForSession();
    return;
  }
  const parsed = parseManualDraft(readManualDraft());
  if (!parsed.ok || !parsed.piece) {
    manualApplied = false;
    placementConfirmed = false;
    showManualError(parsed.error || "Fix the workpiece size or grid position.");
    syncConfirmEnabled();
    flowStatus(parsed.error || "Fix the workpiece size or grid position.");
    return;
  }
  const piece = parsed.piece;
  const outline = manualOutline(piece);
  workpieceOnMat = {
    shape: shapeFromManual(piece, outline),
    outlinePx: [],
    outlineMatMm: outline,
    centerMatMm: outlineCenter(outline),
    widthMm: piece.widthMm,
    heightMm: piece.heightMm,
    angleDeg: piece.kind === "triangle" ? 90 : 0,
    confidence: 1,
    label: manualLabel(piece),
  };
  matDetection = null;
  rectifiedCache = blankMatMap();
  manualStop = { x: piece.stopX, y: piece.stopY };
  preferManual = true;
  previewView = "map";
  homography = poseHomography(matFit.pose);
  placementConfirmed = false;
  if (!fitDetectedWorkpiece()) {
    manualApplied = false;
    syncConfirmEnabled();
    drawView();
    return;
  }
  generateDesign();
  clearNeedUser();
  saveManualPiece(localStorage, piece);
  localStorage.setItem(MANUAL_UNIT_KEY, piece.unit);
  manualApplied = true;
  showManualError(null);
  $("manual-panel").classList.remove("hidden");
  syncManualControls();
  drawView();
  flowStatus("Tap or drag the map to match the grid. Confirm when the placement looks right.");
}

async function frameThenBurn(): Promise<void> {
  const corners = placementCorners(placementFromInputs());
  const pointerS = Number(localStorage.getItem(calKey("pointer-s")) || 0);
  const blocked = corners.map((corner) => pointerBlockReason({ pose: { x: corner.x, y: corner.y, z: num("work-z") }, mat: matFit?.pose ?? null, scrapConfirmed })).find(Boolean);
  if (blocked) {
    $("progress-text").textContent = blocked;
    return;
  }
  if (!(await confirmPointer())) return;
  await withMotion(() => restoreBurnMotion());
  const text = frameGcode(corners, { z: num("work-z"), feed: 1800, minimalPower: false, power: 0, scale: currentScale(), pointerS });
  $("progress-text").textContent = "Pointer frame…";
  motionBusy = true;
  updateStopButton();
  try {
    await runGuardedStream(splitLongLaserMoves(parseGcode(text).commands), { waitForMotion: true }, "frame");
  } finally {
    motionBusy = false;
    await laserOff("pointer frame");
    updateStopButton();
  }
  if (streamer.currentStatus === "stopped" || loadInterrupt(sessionStorage)) return;
  if (focusStripJob && $<HTMLInputElement>("focus-pause").checked) {
    await runFocusPause();
    return;
  }
  ($("run") as HTMLButtonElement).dataset.framed = "1";
  $("run").click();
  delete ($("run") as HTMLButtonElement).dataset.framed;
}

async function runDriverCheck(command: "M122" | "M914"): Promise<void> {
  if (!session.isOpen) {
    $("driver-verdict").textContent = "Connect the arm first.";
    return;
  }
  const usbOnly = usbOnlyNote();
  if (usbOnly) {
    $("driver-verdict").textContent = usbOnly;
    return;
  }
  try {
    const result = await session.command(command, 5000);
    const judged = command === "M122" ? judgeM122(result.lines) : judgeM914(result.lines);
    if (command === "M914" && judged.verdict === "supported") stallguardReady = true;
    $("check-out").textContent = `${command}\n${judged.raw}`;
    $("driver-verdict").textContent = `${judged.verdict}: ${judged.detail}`;
  } catch (error) {
    const lines = error instanceof CommandError ? error.lines : [];
    const judged = command === "M122" ? judgeM122(lines, true) : judgeM914(lines, true);
    $("check-out").textContent = `${command}\n${judged.raw}`;
    $("driver-verdict").textContent = `${judged.verdict}: ${judged.detail}`;
  }
}

async function saveDotSample(which: 1 | 2): Promise<void> {
  if (!viewImage) {
    $("dot-status").textContent = "Take the mat picture first.";
    return;
  }
  const dot = detectLaserDot(viewImage);
  if (!dot) {
    $("dot-status").textContent = "No pointer dot found in this picture.";
    return;
  }
  const z = currentPose.z;
  if (which === 1) {
    heightCal = { z1: z, pixel1: dot.pixel, z2: z, pixel2: dot.pixel, capture: { ...currentPose } };
    bareDotPixel = dot.pixel;
    saveJson(calKey("dot-bare"), bareDotPixel);
  } else if (heightCal) {
    heightCal = { ...heightCal, z2: z, pixel2: dot.pixel };
    saveJson(calKey("dot-cal"), heightCal);
  }
  $("dot-status").textContent = `Saved dot sample ${which} at Z ${z.toFixed(2)}.`;
}

function wireWhy(): void {
  for (const details of document.querySelectorAll<HTMLDetailsElement>("details.why")) {
    const summary = details.querySelector("summary");
    const body = details.querySelector<HTMLElement>(".why-body");
    if (!summary || !body || details.dataset.wired) continue;
    details.dataset.wired = "1";
    summary.addEventListener("click", (event) => {
      event.preventDefault();
      if (details.open) {
        body.style.gridTemplateRows = "0fr";
        window.setTimeout(() => {
          details.open = false;
          body.style.gridTemplateRows = "";
        }, 280);
        return;
      }
      details.open = true;
      body.style.gridTemplateRows = "0fr";
      requestAnimationFrame(() => {
        body.style.gridTemplateRows = "1fr";
      });
    });
  }
}

function wireHelp(): void {
  wireWhy();
  const sheet = $("help-sheet");
  const text = $("help-sheet-text");
  document.body.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.closest("button, .filebtn, .flow button")) haptic();
    const help = target.closest<HTMLElement>("[data-help]");
    if (!help) return;
    event.preventDefault();
    fillRichText(text, help.dataset.help || "");
    $("more-sheet").classList.add("hidden");
    sheet.classList.remove("hidden");
    $("sheet-backdrop").classList.remove("hidden");
    $("help-sheet-close").focus();
  });
  $("help-sheet-close").addEventListener("click", () => closeSheets());
  $("sheet-backdrop").addEventListener("click", () => {
    closeSheets();
    if (!document.getElementById("connect-sheet")?.classList.contains("hidden")) closeConnectPopup();
  });
  $("connect-next").addEventListener("click", () => {
    showTab("place", "design");
    $("design-card").classList.remove("hidden");
    $("preview-card").classList.add("hidden");
    syncDesignEditors();
    refreshDesignPreview();
  });
  $("reg-step").addEventListener("change", () => {
    $<HTMLSelectElement>("step").value = $<HTMLSelectElement>("reg-step").value;
  });
  $("step").addEventListener("change", () => {
    const regStep = document.getElementById("reg-step") as HTMLSelectElement | null;
    if (regStep) regStep.value = $<HTMLSelectElement>("step").value;
  });
  $("use-bridge").addEventListener("change", () => {
    syncCameraRunDefault();
    if (!bridgeEnabled()) paintCameraBridgeStatus("Camera ready. No update needed.");
  });
}

let setupScanStream: MediaStream | null = null;
let setupScanTimer = 0;
let setupChunkTimer = 0;
let setupCodes: string[] = [];
let setupCodeIndex = 0;
let pendingSetup: SetupPayload | null = null;
const setupChunks = new SetupChunkBag();

function stopSetupScan(): void {
  window.clearTimeout(setupScanTimer);
  setupScanTimer = 0;
  setupScanStream?.getTracks().forEach((track) => track.stop());
  setupScanStream = null;
  const video = document.getElementById("setup-scan-video") as HTMLVideoElement | null;
  if (video) {
    video.srcObject = null;
    video.hidden = true;
  }
}

function stopSetupCycle(): void {
  window.clearInterval(setupChunkTimer);
  setupChunkTimer = 0;
}

function showSetupCode(index: number): void {
  if (!setupCodes.length) return;
  setupCodeIndex = (index + setupCodes.length) % setupCodes.length;
  const code = setupCodes[setupCodeIndex]!;
  drawSetupQr($<HTMLCanvasElement>("setup-qr"), code);
  $<HTMLTextAreaElement>("setup-code").value = code;
  const many = setupCodes.length > 1;
  $("setup-chunk-nav").classList.toggle("hidden", !many);
  $("setup-qr-status").textContent = many
    ? `Code ${setupCodeIndex + 1} of ${setupCodes.length}. Keep scanning until every code is read.`
    : "Scan this code with the other device.";
}

async function refreshSetupSend(): Promise<void> {
  const scope = activeScope();
  $("setup-scope").textContent = scope === "mock"
    ? "Mock arm setup. This stays separate from the real arm."
    : "Real arm setup. Use this on the computer and the phone.";
  try {
    const payload = await buildSetupPayload(localStorage, {
      scope,
      includePresets: $<HTMLInputElement>("setup-include-presets").checked,
      includeJobs: $<HTMLInputElement>("setup-include-jobs").checked,
      presets: customPresets,
      jobs: $<HTMLInputElement>("setup-include-jobs").checked ? await listJobs() : [],
    });
    const wire = await encodeSetupWire(payload);
    setupCodes = setupShareCodes(location.origin, wire, payload.checksum);
    showSetupCode(0);
    stopSetupCycle();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (setupCodes.length > 1 && !reduce) {
      setupChunkTimer = window.setInterval(() => showSetupCode(setupCodeIndex + 1), 1800);
    }
    $("setup-status").textContent = calibrationSummary(payload);
  } catch (error) {
    $("setup-status").textContent = error instanceof Error ? error.message : "Could not prepare the setup code.";
  }
}

function openSetupSheet(mode: "send" | "receive" = "send"): void {
  $("more-sheet").classList.add("hidden");
  $("help-sheet").classList.add("hidden");
  $("setup-sheet").classList.remove("hidden");
  $("sheet-backdrop").classList.remove("hidden");
  setSetupMode(mode);
  if (mode === "send") void refreshSetupSend();
}

function setSetupMode(mode: "send" | "receive"): void {
  const send = mode === "send";
  if (!send) {
    $("setup-scope").textContent = "Scan the other device, or import a file. The arm will not move.";
  }
  $("setup-send").classList.toggle("hidden", !send);
  $("setup-receive").classList.toggle("hidden", send);
  $("setup-mode-send").setAttribute("aria-pressed", String(send));
  $("setup-mode-receive").setAttribute("aria-pressed", String(!send));
  $("setup-mode-send").classList.toggle("active", send);
  $("setup-mode-receive").classList.toggle("active", !send);
  if (!send) stopSetupCycle();
}

async function considerSetupText(text: string): Promise<void> {
  const progress = setupChunks.add(text);
  if (progress.error) {
    $("setup-status").textContent = progress.error;
    return;
  }
  if (!progress.done || !progress.wire) {
    $("setup-status").textContent = `Read ${progress.received} of ${progress.total} codes. Scan the next one.`;
    return;
  }
  const decoded = await decodeSetupWire(progress.wire.startsWith("RD1") || progress.wire.startsWith("{") ? progress.wire : wireFromScan(progress.wire));
  if (!decoded.ok) {
    pendingSetup = null;
    $("setup-import").classList.add("hidden");
    $("setup-import-summary").textContent = "";
    $("setup-status").textContent = decoded.error;
    return;
  }
  pendingSetup = decoded.payload;
  $("setup-import-summary").textContent = calibrationSummary(decoded.payload);
  $("setup-import").classList.remove("hidden");
  $("setup-status").textContent = "Check the summary, then import. The arm will not move.";
  stopSetupScan();
}

async function importPendingSetup(): Promise<void> {
  if (!pendingSetup) return;
  const payload = pendingSetup;
  try {
    await applySetupPayload(payload, {
      store: localStorage,
      savePreset: (preset) => saveCustomPreset(preset),
      saveJob: (job) => saveJob(job),
    });
  } catch (error) {
    $("setup-status").textContent = error instanceof Error ? error.message : "Import failed. Saved settings were left unchanged.";
    return;
  }
  pendingSetup = null;
  $("setup-import").classList.add("hidden");
  if (payload.scope === activeScope()) reloadCalibration();
  if (payload.presets?.length) {
    customPresets = await listCustomPresets();
    renderPresetSelect();
  }
  const where = payload.scope === activeScope()
    ? "Setup imported. Trace the frame before the next burn."
    : payload.scope === "mock"
      ? "Mock setup saved. It is used the next time the mock arm is connected."
      : "Real arm setup saved. It is used when the real arm is connected.";
  $("setup-status").textContent = where;
  flowStatus(where);
  if (location.hash.startsWith("#rd=")) history.replaceState(null, "", location.pathname + location.search);
}

function wireSetupTransfer(): void {
  for (const id of ["setup-open-connect", "setup-open-tools", "setup-open-more"]) {
    $(id).addEventListener("click", () => openSetupSheet("send"));
  }
  $("setup-close").addEventListener("click", () => closeSheets());
  $("setup-mode-send").addEventListener("click", () => {
    setSetupMode("send");
    void refreshSetupSend();
  });
  $("setup-mode-receive").addEventListener("click", () => setSetupMode("receive"));
  $("setup-include-presets").addEventListener("change", () => void refreshSetupSend());
  $("setup-include-jobs").addEventListener("change", () => void refreshSetupSend());
  $("setup-chunk-prev").addEventListener("click", () => {
    stopSetupCycle();
    showSetupCode(setupCodeIndex - 1);
  });
  $("setup-chunk-next").addEventListener("click", () => {
    stopSetupCycle();
    showSetupCode(setupCodeIndex + 1);
  });
  $("setup-download").addEventListener("click", () => {
    void (async () => {
      const payload = await buildSetupPayload(localStorage, {
        scope: activeScope(),
        includePresets: $<HTMLInputElement>("setup-include-presets").checked,
        includeJobs: $<HTMLInputElement>("setup-include-jobs").checked,
        presets: customPresets,
        jobs: $<HTMLInputElement>("setup-include-jobs").checked ? await listJobs() : [],
      });
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = SETUP_FILE_NAME;
      link.click();
      URL.revokeObjectURL(link.href);
      $("setup-status").textContent = "Setup file downloaded. It stays on this device until you move the file.";
    })();
  });
  $("setup-share").addEventListener("click", () => {
    void (async () => {
      const payload = await buildSetupPayload(localStorage, {
        scope: activeScope(),
        includePresets: $<HTMLInputElement>("setup-include-presets").checked,
        includeJobs: $<HTMLInputElement>("setup-include-jobs").checked,
        presets: customPresets,
        jobs: $<HTMLInputElement>("setup-include-jobs").checked ? await listJobs() : [],
      });
      const file = new File([JSON.stringify(payload)], SETUP_FILE_NAME, { type: "application/json" });
      try {
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: "RobotDriver setup" });
        else if (navigator.share) await navigator.share({ title: "RobotDriver setup", text: $<HTMLTextAreaElement>("setup-code").value });
        else {
          $("setup-download").click();
          return;
        }
        $("setup-status").textContent = "Setup shared from this device.";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        $("setup-status").textContent = "Share is not available here. Download the file instead.";
      }
    })();
  });
  $("setup-copy").addEventListener("click", () => {
    void navigator.clipboard.writeText($<HTMLTextAreaElement>("setup-code").value).then(
      () => { $("setup-status").textContent = "Setup code copied."; },
      () => { $("setup-status").textContent = "Copy failed. Select the code and copy it."; },
    );
  });
  $("setup-paste-go").addEventListener("click", () => {
    void considerSetupText($<HTMLTextAreaElement>("setup-paste").value);
  });
  $("setup-file").addEventListener("change", () => {
    const file = $<HTMLInputElement>("setup-file").files?.[0];
    if (!file) return;
    void file.text().then((text) => considerSetupText(text)).catch(() => {
      $("setup-status").textContent = "Could not read that file. Saved settings were left unchanged.";
    });
  });
  $("setup-import").addEventListener("click", () => void importPendingSetup());
  $("setup-scan-stop").addEventListener("click", () => stopSetupScan());
  $("setup-scan").addEventListener("click", () => {
    stopSetupScan();
    $("setup-status").textContent = "This app does not use the phone camera. Import the file or paste the code.";
  });
  const openHashSetup = () => {
    if (!location.hash.startsWith("#rd=")) return;
    openSetupSheet("receive");
    void considerSetupText(location.hash);
  };
  window.addEventListener("hashchange", openHashSetup);
  openHashSetup();
}

document.documentElement.classList.toggle("gpu-low", sceneQuality() === "low");
applyAdvanced(readAdvanced());
wirePress();
refreshHomeMode();
paintAppVersion();
wireChrome();
wireAdvanced();
wireLandscapeToggle();
wireSimpleFlow();
wireHelp();
wireSetupTransfer();
reloadCalibration();
updateStopButton();
updateAppState();
refreshBleDiagnostics();
renderNav();
renderPose();
session.onLine((line) => {
  if (!isCameraHeartbeat(line)) return;
  lastHeartbeat = Date.now();
  if (bridgeEnabled()) paintCameraBridgeStatus("Camera bridge running");
});
window.setInterval(() => {
  if (!session.isOpen) return;
  if (!bridgeEnabled()) {
    paintCameraBridgeStatus("Camera ready. No update needed.");
    return;
  }
  if (lastHeartbeat && Date.now() - lastHeartbeat <= CAMERA_HEARTBEAT_STALE_MS) return;
  paintCameraBridgeStatus(`Camera bridge not running. ${CAMERA_START_SCRIPT}`);
}, 1000);
void ensureFilledFonts().catch(() => undefined);

function operationActive(): boolean {
  const status = streamer.currentStatus;
  return motionBusy || laser.on || cameraJobRunning || jogHoldActive || heldJog.size > 0 || pointerPulseActive
    || status === "running" || status === "paused" || status === "stopping";
}

function jobActive(): boolean {
  return operationActive() || registering || pointerRampS > 0;
}

function updateBusy(): boolean {
  return jobActive() || !$("interrupt-sheet").classList.contains("hidden");
}

function syncWakeLock(): void {
  const busy = jobActive() || plugBusy || cameraWorkBusy;
  void wakeLock.setWanted(busy && document.visibilityState === "visible").then(() => {
    document.documentElement.dataset.wakeLock = wakeLock.holding ? "on" : "off";
  });
  void setNativeKeepScreenOn(busy);
  updateGate = noteBusy(updateGate, updateBusy());
  if (shouldActivateUpdate(updateGate)) applyPendingUpdate();
  if (!updateBusy() && reloadWhenIdle) location.reload();
}

function applyPendingUpdate(): void {
  const worker = pendingWorker;
  pendingWorker = null;
  updateGate = { ...updateGate, waiting: false };
  reloadWhenIdle = true;
  worker?.postMessage("SKIP_WAITING");
}

function rememberStream(commands: GcodeCommand[]): void {
  streamedCommands = commands;
  saveInterruptCommands(sessionStorage, commands.map((item) => item.command));
}

function restoreStreamedCommands(): void {
  if (streamedCommands.length) return;
  const saved = loadInterruptCommands(sessionStorage);
  if (saved.length) streamedCommands = parseGcode(saved.join("\n")).commands;
}

async function runGuardedStream(
  commands: GcodeCommand[],
  options: { waitForMotion?: boolean },
  kind: InterruptKind,
): Promise<void> {
  rememberStream(commands);
  streamAbsolute = true;
  activeKind = kind;
  streamSent = 0;
  streamTotal = commands.length;
  clearInterrupt(sessionStorage);
  rememberStream(commands);
  syncWakeLock();
  try {
    await withMotion(() => streamer.run(commands, options));
  } finally {
    if (activeKind === kind) activeKind = null;
    syncWakeLock();
  }
}

function showInterruptSheet(record: InterruptRecord): void {
  restoreStreamedCommands();
  $("interrupt-summary").textContent = interruptSummary(record);
  const canResume = (record.kind === "burn" || record.kind === "frame") && streamedCommands.length > 0 && safeResumePlan(streamedCommands, record.sent) != null;
  $("interrupt-resume").classList.toggle("hidden", !canResume);
  $("interrupt-restart").classList.toggle("hidden", record.kind !== "burn" && record.kind !== "frame");
  $("interrupt-frame").classList.toggle("hidden", record.kind !== "burn" && record.kind !== "frame");
  $("interrupt-sheet").classList.remove("hidden");
  $("sheet-backdrop").classList.remove("hidden");
  interruptDismissed = false;
  syncWakeLock();
}

function currentInterruptKind(): InterruptKind {
  return activeKind ?? (cameraJobRunning ? "camera" : jogHoldActive || heldJog.size > 0 ? "jog" : pointerPulseActive || pointerRampS > 0 ? "pointer" : registering ? "calibration" : "burn");
}

function interruptRecord(reason: InterruptReason): InterruptRecord {
  return {
    kind: currentInterruptKind(),
    reason,
    sent: streamSent,
    total: streamTotal,
    percent: streamTotal ? Math.round((streamSent / streamTotal) * 100) : 0,
    pose: { x: currentPose.x, y: currentPose.y, z: currentPose.z },
    laserOffSent: false,
    stopSent: false,
    at: Date.now(),
  };
}

function shouldInterrupt(): boolean {
  return operationActive() || pointerRampS > 0 || (registering && (motionBusy || laser.on || jogHoldActive));
}

async function interruptActive(reason: InterruptReason): Promise<void> {
  if (interruptBusy) return;
  if (!shouldInterrupt()) {
    if (jobActive() && session.isOpen) {
      try {
        await session.command("M1601 S0", 1500);
      } catch {
        logLine("! Laser off was not acknowledged while the page was hidden");
      }
    }
    void wakeLock.setWanted(false);
    return;
  }
  interruptBusy = true;
  interruptDismissed = false;
  const record = interruptRecord(reason);
  saveInterrupt(sessionStorage, record);
  if (streamedCommands.length) saveInterruptCommands(sessionStorage, streamedCommands.map((item) => item.command));
  heldJog.clear();
  jogReleaseRequested = true;
  window.clearTimeout(jogHoldTimer);
  streamer.stop();
  cameraJobRunning = false;
  pointerPulseActive = false;
  session.abortWait("Interrupted");
  watchdog.stop();
  if (session.isOpen) {
    try {
      for (const command of cameraJobStopLines()) await session.command(command, 2000);
      record.laserOffSent = true;
      record.stopSent = true;
      if (session.repliesExpected) {
        const pose = await session.command(CMD_QUERY_POSE, 2000);
        if (pose.pose) {
          currentPose = pose.pose;
          record.pose = { x: pose.pose.x, y: pose.pose.y, z: pose.pose.z };
        }
      }
    } catch {
      logLine("! Interrupt stop was not acknowledged");
    }
  }
  saveInterrupt(sessionStorage, record);
  laser = emptyLaser();
  setLaserState(session.isOpen ? "Laser off" : "Laser unknown");
  motionBusy = false;
  interruptBusy = false;
  updateStopButton();
  $("progress-text").textContent = record.laserOffSent
    ? "Job interrupted. Laser commanded off."
    : "Job interrupted. Check that the laser is off.";
  if (document.visibilityState === "visible") showInterruptSheet(record);
}

function wireJobGuard(): void {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      void interruptActive("hidden");
      return;
    }
    void wakeLock.reacquireIfWanted().then(() => {
      document.documentElement.dataset.wakeLock = wakeLock.holding ? "on" : "off";
    });
    const record = loadInterrupt(sessionStorage);
    if (record && !interruptDismissed) showInterruptSheet(record);
  });
  document.addEventListener("freeze", () => {
    void interruptActive("freeze");
  });
  const leave = (reason: InterruptReason) => {
    if (!shouldInterrupt() && !jobActive()) return;
    if (shouldInterrupt()) saveInterrupt(sessionStorage, interruptRecord(reason));
    void interruptActive(reason);
  };
  window.addEventListener("pagehide", () => leave("pagehide"));
  window.addEventListener("beforeunload", () => leave("reload"));
  $("interrupt-close").addEventListener("click", () => {
    interruptDismissed = true;
    $("interrupt-sheet").classList.add("hidden");
    $("sheet-backdrop").classList.add("hidden");
    syncWakeLock();
  });
  $("interrupt-frame").addEventListener("click", () => {
    void (async () => {
      const ok = await confirmAction("Re-frame traces the outline with the low-power pointer. Wear goggles. Continue?");
      if (!ok) return;
      clearInterrupt(sessionStorage);
      $("interrupt-sheet").classList.add("hidden");
      $("sheet-backdrop").classList.add("hidden");
      $("frame").click();
    })();
  });
  $("interrupt-restart").addEventListener("click", () => {
    void (async () => {
      const ok = await confirmAction("Restart from the start? The arm will move and the laser may turn on. Wear goggles. Continue?");
      if (!ok) return;
      clearInterrupt(sessionStorage);
      $("interrupt-sheet").classList.add("hidden");
      $("sheet-backdrop").classList.add("hidden");
      $("run").click();
    })();
  });
  $("interrupt-resume").addEventListener("click", () => {
    void (async () => {
      restoreStreamedCommands();
      const record = loadInterrupt(sessionStorage);
      const plan = record ? safeResumePlan(streamedCommands, record.sent) : null;
      if (!plan || !session.isOpen) {
        $("interrupt-summary").textContent = "Connect the arm, then resume. Nothing has moved.";
        return;
      }
      const ok = await confirmAction("Resume from the last safe point with the laser off? Wear goggles. Continue?");
      if (!ok) return;
      clearInterrupt(sessionStorage);
      $("interrupt-sheet").classList.add("hidden");
      $("sheet-backdrop").classList.add("hidden");
      motionBusy = true;
      updateStopButton();
      try {
        await withMotion(async (token) => {
          assertMotionAlive(token);
          await session.command("M1601 S0", 3000);
          const raiseZ = Math.max(currentPose.z, plan.z, 5) + 5;
          const raise = `G1 Z${raiseZ.toFixed(2)} F90`;
          const resume = `G0 X${plan.x.toFixed(2)} Y${plan.y.toFixed(2)} F1800`;
          const lower = `G1 Z${plan.z.toFixed(2)} F90`;
          guardMotionLine("G90", true);
          guardMotionLine(raise, true);
          guardMotionLine(resume, true);
          guardMotionLine(lower, true);
          await session.command("G90", 3000);
          await session.command(raise, 8000);
          await session.command(resume, 8000);
          await session.command(lower, 8000);
          noteMotionLine(lower, true);
        });
        await runGuardedStream(streamedCommands.slice(plan.startIndex), { waitForMotion: true }, record?.kind === "frame" ? "frame" : "burn");
      } catch (error) {
        $("progress-text").textContent = error instanceof Error ? error.message : "Resume failed";
      } finally {
        motionBusy = false;
        await laserOff("resume end");
        updateStopButton();
      }
    })();
  });
  const saved = loadInterrupt(sessionStorage);
  if (saved) showInterruptSheet(saved);
}

function tutorialCopy(): { steps: ConstructorParameters<typeof Tutorial>[0]; tips: ConstructorParameters<typeof Tutorial>[1] } {
  return {
    steps: [
      { id: "status", target: "#link-chip", title: t("tour.statusTitle"), body: t("tour.statusBody"), prepare: () => showLaserHome() },
      { id: "connect", target: "#mode-pill", title: t("tour.connectTitle"), body: t("tour.connectBody"), prepare: () => showLaserHome() },
      { id: "laser", target: "[data-root='laser']", title: "Laser", body: "**Laser holds Design, Preview, and Burn.** Open a Laser project from Learn when you want the settings filled in.", prepare: () => showLaserHome() },
      { id: "jog", target: "[data-root='jog']", title: t("tour.jogTitle"), body: t("tour.jogBody"), prepare: () => showRoot("jog") },
      { id: "design", target: "#design-card", title: t("tour.designTitle"), body: t("tour.designBody"), prepare: () => { showTab("place", "design"); $("design-card").classList.remove("hidden"); $("preview-card").classList.add("hidden"); } },
      { id: "preview", target: "#place-guide", title: t("tour.previewTitle"), body: t("tour.previewBody"), prepare: () => { showTab("place", "preview"); $("design-card").classList.add("hidden"); $("preview-card").classList.remove("hidden"); } },
      { id: "confirm", target: "#confirm-place", title: t("tour.confirmTitle"), body: t("tour.confirmBody"), prepare: () => { showTab("place", "preview"); $("design-card").classList.add("hidden"); $("preview-card").classList.remove("hidden"); } },
      { id: "frame", target: "#place-frame", title: t("tour.frameTitle"), body: t("tour.frameBody"), prepare: () => { showTab("place", "preview"); $("design-card").classList.add("hidden"); $("preview-card").classList.remove("hidden"); } },
      { id: "burn", target: "#run", title: t("tour.burnTitle"), body: t("tour.burnBody"), prepare: () => showTab("run", "burn") },
      { id: "ai", target: "[data-root='ai']", title: "AI Models", body: "**AI Models runs shape, color, face, and teach on the HUENIT camera.**", prepare: () => showRoot("ai") },
      { id: "learn", target: "#learn-laser-projects", title: "Learn", body: "**Learn groups Laser projects and AI Models projects.** Each one opens with its settings filled in.", prepare: () => showRoot("learn") },
      { id: "diagnostics", target: "#open-diagnostics", title: t("tour.diagTitle"), body: t("tour.diagBody"), prepare: () => showRoot("help") },
      { id: "help", target: "[data-root='help']", title: t("tour.helpTitle"), body: t("tour.helpBody"), prepare: () => showRoot("help") },
    ],
    tips: {
      connect: { id: "connect", title: t("tour.connectTitle"), body: t("tour.connectBody"), target: "#mode-pill" },
      design: { id: "design", title: t("tour.designTitle"), body: t("tour.designBody"), target: "#design-card" },
      preview: { id: "preview", title: t("tour.previewTitle"), body: t("tour.previewBody"), target: "#place-guide" },
      arm: { id: "arm", title: t("tour.jogTitle"), body: t("tour.jogBody"), target: ".jog-pad" },
      run: { id: "run", title: t("tour.burnTitle"), body: t("tour.burnBody"), target: "#run" },
      diagnostics: { id: "diagnostics", title: t("tour.diagTitle"), body: t("tour.diagBody"), target: "#open-diagnostics" },
      help: { id: "help", title: t("tour.helpTitle"), body: t("tour.helpBody"), target: "#help-card" },
      tools: { id: "tools", title: "Tools", body: "Materials, camera, and setup live here.", target: "#tools-index, #tab-tools .card:not(.hidden)" },
    },
  };
}

function mockTutorialSteps(): ConstructorParameters<typeof Tutorial>[0] {
  return [
    { id: "mock-mode", target: "#mode-pill", title: "Practice in Mock", body: "**Mock stays on this phone.** The real HUENIT does not move. *Tap Live when you want the machine.*", prepare: () => { showLaserHome(); startMockMode(); } },
    { id: "mock-jog", target: "#mode-pill", title: "Jog in Mock", body: "**Mock can jog the simulated arm.** AI Models still waits for the real camera through the arm.", prepare: () => showRoot("jog") },
    { id: "mock-design", target: "#design-card", title: "Choose a design", body: "**Pick Hello, a shape, or a photo.** This is what you will place.", prepare: () => { showTab("place", "design"); $("design-card").classList.remove("hidden"); $("preview-card").classList.add("hidden"); } },
    { id: "mock-camera", target: "#place-guide", title: "Place it on the mat", body: "**Leave the camera on the arm.** Connect the phone to the arm with USB or Bluetooth, then Auto-position. *Review the confidence, then fine-tune.*", prepare: () => { showTab("place", "preview"); $("design-card").classList.add("hidden"); $("preview-card").classList.remove("hidden"); } },
    { id: "mock-burn", target: "#burn-sim, #run", title: "Watch the burn", body: "**The arm picture follows the job.** Mock simulates the move.", prepare: () => showTab("run", "burn") },
    { id: "mock-sim", target: "#sim-burn-stage", title: "Try Sim Burn", body: "**Watch the design burn on this phone.** Change power and speed to see a darker or lighter mark. *No laser and no arm.*", prepare: () => { openTool("sim-burn", false); openSimBurn(true); } },
    { id: "mock-make3d", target: "#make3d-stage", title: "Make 3D", body: "**Turn the same design into a printable STL.** Raised, engraved, lithophane, cookie cutter, stamp, or keychain.", prepare: () => { openTool("make3d", false); } },
  ];
}

function startMockTutorial(): void {
  tutorial?.startMiniTour(mockTutorialSteps(), () => finishMockTutorialOnHome());
}

function finishMockTutorialOnHome(): void {
  cancelToolTour();
  showLaserHome();
  const toTop = () => window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  toTop();
  window.setTimeout(toTop, 80);
  window.setTimeout(toTop, 320);
}

function afterIntroSlides(): void {
  finishTutorialOnHome();
  const beginConnect = () => { void beginHardwareConnect(); };
  if (!disclaimerAccepted()) showDisclaimer(beginConnect);
  else beginConnect();
}

function finishTutorialOnHome(): void {
  cancelToolTour();
  markTipSeen("connect");
  showLaserHome();
  const settle = () => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    const card = document.querySelector<HTMLElement>("#home-hero");
    const mode = document.getElementById("mode-pill");
    const cardBox = card?.getBoundingClientRect();
    const modeBox = mode?.getBoundingClientRect();
    const cardInView = !!cardBox && cardBox.top < window.innerHeight - 80 && cardBox.bottom > 80;
    const modeInView = !!modeBox && modeBox.top >= 0 && modeBox.bottom <= window.innerHeight - 64;
    if (card && (!cardInView || !modeInView)) {
      card.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
    }
  };
  settle();
  window.setTimeout(settle, 80);
  window.setTimeout(settle, 320);
  window.setTimeout(settle, 720);
}

function wireTutorial(): void {
  loadLang();
  applyI18n();
  const copy = tutorialCopy();
  tutorial = new Tutorial(copy.steps, copy.tips, () => afterIntroSlides());
  $("show-tutorial").addEventListener("click", () => {
    cancelToolTour();
    tutorial?.startTour();
  });
  $("replay-mock-tutorial")?.addEventListener("click", () => {
    cancelToolTour();
    startMockMode();
    startMockTutorial();
  });
  $("review-disclaimer")?.addEventListener("click", () => showDisclaimer());
  $("reset-tutorial").addEventListener("click", () => {
    cancelToolTour();
    resetTutorialState();
    tutorial?.startTour();
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>("#lang-seg button")) {
    button.addEventListener("click", () => {
      const lang = (button.dataset.lang || "en") as Lang;
      setLang(lang);
      const next = tutorialCopy();
      tutorial?.setCopy(next.steps, next.tips);
      updatePill();
      refreshBlePermissionUi();
      for (const item of document.querySelectorAll<HTMLButtonElement>("#lang-seg button")) {
        item.classList.toggle("active", item.dataset.lang === lang);
      }
    });
  }
  if (!tourSeen()) window.setTimeout(() => tutorial?.startTour(), 400);
  else window.setTimeout(() => afterIntroSlides(), 400);
}

function wireBrand(): void {
  const splash = document.getElementById("splash");
  const hideSplash = () => {
    splash?.classList.add("gone");
    window.setTimeout(() => splash?.remove(), 320);
    try { sessionStorage.setItem("rd-booted", "1"); } catch { /* Session storage can be blocked. */ }
    if (nativeLinkActive()) void markNativeUiReady();
  };
  const skip = document.documentElement.dataset.splash === "skip" || nativeLinkActive();
  if (skip || window.matchMedia("(prefers-reduced-motion: reduce)").matches) hideSplash();
  else window.setTimeout(hideSplash, 700);
  for (const button of document.querySelectorAll<HTMLButtonElement>("#sample-gallery [data-sample]")) {
    button.addEventListener("click", () => {
      const sample = button.dataset.sample;
      if (sample === "hello") {
        openDesignEditor("text");
        $<HTMLInputElement>("design-text").value = "Hello";
        applyTextDesign();
        return;
      }
      if (sample === "square") {
        openDesignEditor("shape");
        return;
      }
      if (sample === "star") {
        void fetch("/samples/star.svg")
          .then((response) => response.text())
          .then((text) => readFile(new File([text], "star.svg", { type: "image/svg+xml" })));
        return;
      }
      if (sample === "ladder") openPowerLadder();
    });
  }
}
let plugSteps: SetupStep[] = [];
let plugMock = false;
let plugWait: ((ok: boolean) => void) | null = null;
const plugSeen = new Set<string>();

function plugStatus(text: string): void {
  noteSetupDetail(text);
  cameraWorkPart = parsePartProgress(text);
  $("plug-status").textContent = shownStatus(text);
  logBle(`setup: ${text}`);
  paintSetupProgress();
}

function paintPlugSteps(): void {
  $("plug-steps").innerHTML = renderSetupSteps(plugSteps);
  paintSetupProgress();
}

function setPlugStep(id: string, state: SetupStep["state"]): void {
  plugSteps = markStep(plugSteps, id, state);
  paintPlugSteps();
}

function showPlugButton(id: string, show: boolean): void {
  $(id).classList.toggle("hidden", !show);
}

function openSetupAssistant(message = "Plug in the camera or the arm."): void {
  $("plug-sheet").classList.remove("hidden");
  $("plug-summary").classList.add("hidden");
  $("plug-frame").classList.add("hidden");
  $("plug-backup-details").classList.add("hidden");
  $("plug-button-help").classList.add("hidden");
  for (const id of ["plug-allow", "plug-install", "plug-retry", "plug-restore", "plug-selftest", "plug-export", "plug-ble", "plug-mat", "plug-coin"]) showPlugButton(id, false);
  $("plug-button-help").classList.add("hidden");
  if (!plugBusy) plugStatus(message);
}

function closeSetupAssistant(): void {
  // Leaving the sheet does not stop a camera install or check that is already running.
  if (!plugBusy) {
    plugWait?.(false);
    plugWait = null;
  }
  $("plug-sheet").classList.add("hidden");
  paintSetupProgress();
}

function waitForPlugTap(buttonId: string): Promise<boolean> {
  showPlugButton(buttonId, true);
  return new Promise((resolve) => {
    plugWait = resolve;
  });
}

function offerCalibrationIfBothReady(): void {
  if (!session.isOpen || !cameraInstallConnected()) return;
  plugStatus("The camera is on the phone USB. Mat calibration needs the camera mounted on the real arm, not on the phone.");
  showPlugButton("plug-mat", true);
  showPlugButton("plug-coin", true);
  logBle("setup: both camera and arm are connected");
}

function showCameraButtonHelp(show: boolean): void {
  $("plug-button-help").classList.toggle("hidden", !show);
  showPlugButton("plug-retry", show);
  showPlugButton("plug-restore", show);
}

function showCameraUpdateWarning(show: boolean): void {
  $("camera-update-banner").classList.toggle("hidden", !show);
  $("plug-update-warning").classList.toggle("hidden", !show);
}

async function openCameraWaitPort(baud: number): Promise<{ port: import("./lib/bytes").BytePort; close: () => Promise<void> }> {
  const opened = await openCameraDiagPort(baud, false);
  return { port: opened.port, close: () => opened.port.close() };
}

let cameraStockHomeSeen = false;
let cameraWatchDepth = 0;

function cameraWatchStatus(text: string): void {
  plugStatus(text);
}

async function probeCameraBeforeSetup(): Promise<{ version: number | null; baud: number; line: string } | null> {
  cameraStockHomeSeen = false;
  const hit = await probeRunningCameraScript({
    open: openCameraWaitPort,
    onTick: (_text, remainingMs) => {
      if (cameraWatchDepth === 0) cameraWatchStatus(`Checking the camera, ${Math.ceil(remainingMs / 1000)} s`);
    },
    onLog: (text) => {
      noteSetupDetail(text);
      logBle(`setup: ${text}`);
      if (stockHomeHeard(text) || cameraReplEcho(text)) cameraStockHomeSeen = true;
    },
  });
  if (!hit) return null;
  logBle(`setup: running camera script ${hit.line} at ${hit.baud}`);
  return hit;
}

async function peekStockHome(): Promise<boolean> {
  const opened = await openCameraWaitPort(115200);
  let pending = "";
  try {
    await opened.port.start((chunk) => {
      pending += new TextDecoder().decode(chunk);
    }, () => undefined);
    const until = Date.now() + 800;
    while (Date.now() < until) {
      if (stockHomeHeard(pending) || cameraScriptHeardSafe(pending)) return stockHomeHeard(pending);
      await new Promise((resolve) => window.setTimeout(resolve, 40));
    }
  } finally {
    await opened.close();
  }
  noteSetupDetail(`Home watch 115200 baud: ${pending.replace(/\s+/g, " ").trim() || "no bytes"}`);
  return stockHomeHeard(pending) || cameraReplEcho(pending);
}

function cameraScriptHeardSafe(text: string): boolean {
  return /\b(RDCAM READY|CAMPONG|CAMREADY|CAMALIVE)\b/i.test(text);
}

async function continueCameraSetupWatch(): Promise<"picture" | "update" | "install" | "wait"> {
  if (cameraWatchDepth > 0) return "wait";
  cameraWatchDepth += 1;
  const started = Date.now();
  const timeoutMs = 90_000;
  try {
  while (Date.now() - started < timeoutMs) {
    const left = timeoutMs - (Date.now() - started);
    cameraWatchStatus(`Checking the camera, ${Math.ceil(left / 1000)} s`);
    cameraWorkPart = { done: Math.round(((timeoutMs - left) / timeoutMs) * 10), total: 10 };
    paintSetupProgress();
    const hit = await probeCameraBeforeSetup();
    const stock = hit ? false : await peekStockHome();
    const action = nextCameraSetupAction({
      scriptVersion: hit?.version ?? null,
      stockHome: stock,
      currentVersion: CAMERA_BRIDGE_VERSION,
    });
    if (action !== "wait") return action;
  }
  cameraWatchStatus("Camera setup stopped. The script did not start.");
  return "wait";
  } finally {
    cameraWatchDepth = Math.max(0, cameraWatchDepth - 1);
  }
}

async function leaveRunningCameraScript(baud: number): Promise<void> {
  await exitRunningCameraScript({ open: openCameraWaitPort, baud });
  logBle(`setup: CAMREPL at ${baud}`);
}

async function waitForScriptOrRelaunch(onStatus: (text: string) => void): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 30_000) {
    try {
      const ping = await pingCameraUsbScript(1200);
      if (ping.running) {
        logBle(`setup: camera script answered ${ping.line}`);
        return;
      }
    } catch (error) {
      logBle(`setup: script ping after reset: ${error instanceof Error ? error.message : "no reply"}`);
    }
  }
  logBle("setup: script was not up after HUENIT load and the delayed main.py start");
  if (await peekStockHome()) {
    throw new Error("HUENIT home is still on screen. Use the manual launch.");
  }
  onStatus("Script did not start after reset. Use the manual launch.");
  throw new Error("The camera script did not start after reset.");
}

let manualLaunchCancel = false;
let manualLaunchRetry = false;

let cameraLaunchAttempted = false;

function hideCameraSetupResult(): void {
  $("plug-result").classList.add("hidden");
  $("plug-result-finish").classList.add("hidden");
}

function showCameraSetupResult(launchedWithoutReply: boolean, reason = ""): void {
  showCameraButtonHelp(false);
  $("plug-result").classList.remove("hidden");
  $("plug-result-heard").textContent = `Last heard: ${cameraTraceLastHeard()}`;
  const installFailed = /Install update failed|boot write failed|ENOENT|phone backup|Command:/i.test(reason);
  const technicalTry = installFailed
    ? `${reason} Retry or Share report.`
    : launchedWithoutReply
      ? "The camera script was started, but no reply arrived. Retry, share the report, or finish anyway."
      : "No script reply arrived. Keep the camera on the phone USB, then Retry or Share report.";
  $("plug-result-try").textContent = installFailed || advancedIsOn()
    ? technicalTry
    : "That step did not finish. Retry, or share the report.";
  $("plug-result-finish").classList.toggle("hidden", !launchedWithoutReply);
  plugStatus(installFailed
    ? reason
    : launchedWithoutReply ? "Camera script started, but it did not answer." : "Camera setup stopped. No script reply arrived.");
}

async function runManualCameraFallback(): Promise<boolean> {
  showCameraButtonHelp(true);
  $("plug-manual-prompt").textContent = CAMERA_MANUAL_PROMPT;
  showPlugButton("plug-manual-retry", true);
  showPlugButton("plug-manual-cancel", true);
  manualLaunchRetry = false;
  noteCameraTrace("launch", "launch path: manual button hold");
  try {
    const heard = await waitForManualCameraLaunch({
      open: (baud) => openCameraWaitPort(baud),
      timeoutMs: 30_000,
      onTick: (text) => plugStatus(text),
      onLog: (text) => {
        noteSetupDetail(text);
        noteCameraTrace("note", text);
        logBle(`setup: ${text}`);
      },
      cancelled: () => manualLaunchCancel || manualLaunchRetry,
    });
    cameraLaunchAttempted = true;
    noteCameraTrace("launch", `manual launch heard ${heard.line}`);
    logBle(`setup: manual launch heard ${heard.line}`);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "No script reply.";
    noteCameraTrace("error", `manual launch ${message}`);
    logBle(`setup: manual launch ${message}`);
    return false;
  }
}

function paintAppVersion(): void {
  const label = `App ${APK_RELEASE_TAG}`;
  const diag = document.getElementById("diag-app-version");
  const setup = document.getElementById("plug-app-version");
  const about = document.getElementById("about-version");
  if (diag) diag.textContent = label;
  if (setup) setup.textContent = label;
  if (about) about.textContent = `Version ${APK_RELEASE_TAG}`;
}

function setHomeCameraReply(text: string): void {
  const node = document.getElementById("home-camera-reply");
  if (node) node.textContent = text;
  const plain = document.getElementById("home-camera-plain");
  if (plain) plain.textContent = friendlyUserStatus(text) || "Camera has not been checked yet.";
}

let cameraReplyCheck = 0;

async function checkCameraReplyInBackground(): Promise<void> {
  const token = ++cameraReplyCheck;
  setHomeCameraReply("Camera reply: checking…");
  noteCameraTrace("note", "background reply check started");
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline && token === cameraReplyCheck) {
    try {
      if (session.isOpen) {
        const hit = await pingCameraThroughArm();
        if (hit) {
          setHomeCameraReply(`Camera reply: ${hit.line}`);
          noteCameraTrace("note", `background reply ${hit.line}`);
          return;
        }
      } else {
        const ping = await withCameraTimeout("background USB reply", 4000, pingCameraUsbScript(1200));
        if (ping.running) {
          setHomeCameraReply(`Camera reply: ${ping.line}`);
          noteCameraTrace("note", `background reply ${ping.line}`);
          return;
        }
      }
    } catch (error) {
      noteCameraTrace("note", error instanceof Error ? error.message : "background reply check missed");
    }
    await new Promise((resolve) => window.setTimeout(resolve, 400));
  }
  if (token === cameraReplyCheck) {
    setHomeCameraReply("Camera reply: none yet. Launch was sent.");
    noteCameraTrace("note", "background reply check ended with no reply");
  }
}

async function captureSetupBootOutput(mock: boolean): Promise<void> {
  const heard: string[] = [];
  if (session.isOpen) {
    const stop = session.onLine((line) => heard.push(line));
    try {
      await new Promise((resolve) => window.setTimeout(resolve, mock ? 40 : 1800));
    } finally {
      stop();
    }
  }
  try {
    const usb = await captureCameraBootOutput(mock, mock ? 40 : 2200);
    if (usb) heard.push(usb);
  } catch (error) {
    heard.push(error instanceof Error ? error.message : "Camera USB boot output was not captured.");
  }
  try {
    const crash = await readCameraCrashLog(mock ? 200 : 1500);
    if (crash) heard.push(crash);
  } catch {
    // The crash log is extra. Boot text is the setup report's main camera record.
  }
  const boot = heard.map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).join(" | ");
  noteSetupDetail(`Camera boot output: ${boot || "no boot bytes"}`);
  noteCameraTrace("launch", `boot output ${boot || "none"}`);
}

async function finishCameraFrame(mock: boolean): Promise<void> {
  showCameraButtonHelp(false);
  showCameraUpdateWarning(false);
  await captureSetupBootOutput(mock);
  plugStatus("Installed, launch sent.");
}

async function trySoftwareCameraLaunch(): Promise<boolean> {
  plugStatus("Starting RobotDriver. CanMV also starts it from boot.py on a normal boot.");
  noteCameraTrace("launch", "launch path: USB REPL exec of main.py");
  cameraLaunchAttempted = true;
  logBle("setup: software launch from the camera REPL");
  try {
    await connectCameraInstall(plugStatus, false, true);
    await relaunchCameraScript(plugStatus, false);
    const hit = await probeRunningCameraScript({
      open: openCameraWaitPort,
      timeoutMs: 12_000,
      sliceMs: 800,
      onLog: (text) => noteSetupDetail(text),
    });
    if (hit) {
      logBle(`setup: software launch heard ${hit.line}`);
      return true;
    }
  } catch (error) {
    logBle(`setup: software launch failed: ${error instanceof Error ? error.message : "no reply"}`);
  }
  return false;
}

function armCameraRelay() {
  return {
    command: (line: string, timeoutMs: number) => session.command(line, timeoutMs),
    onLine: (listener: (line: string) => void) => session.onLine(listener),
  };
}

async function pingCameraThroughArm(): Promise<{ version: number | null; line: string } | null> {
  const lines: string[] = [];
  const stop = session.onLine((line) => lines.push(line));
  try {
    const result = await session.command(CAMERA_PING_COMMAND, 4000);
    lines.push(...result.lines);
    const started = Date.now();
    while (Date.now() - started < 2500) {
      const hit = lines.map((line) => line.trim()).find((line) => /\b(CAMPONG|CAMREADY|CAMALIVE|RDCAM READY)\b/i.test(line));
      if (hit) {
        const version = hit.match(/\bv(\d+)\b/i)?.[1];
        return { version: version ? Number(version) : null, line: hit };
      }
      await new Promise((resolve) => window.setTimeout(resolve, 40));
    }
  } catch (error) {
    logBle(`setup: arm camera ping: ${error instanceof Error ? error.message : "no reply"}`);
  } finally {
    stop();
  }
  return null;
}

async function relaunchCameraThroughArm(): Promise<{ version: number | null; line: string } | null> {
  logBle("setup: camera script silent, sending CAMSTART on the arm relay");
  try {
    await session.command(CAMERA_START_COMMAND, 4000);
  } catch (error) {
    logBle(`setup: CAMSTART ${error instanceof Error ? error.message : "no reply"}`);
  }
  const started = Date.now();
  while (Date.now() - started < 14_000) {
    const hit = await pingCameraThroughArm();
    if (hit) return hit;
    await new Promise((resolve) => window.setTimeout(resolve, 400));
  }
  return null;
}

/** Camera stays on the arm. Phone stays on the arm. USB camera install is the fallback. */
async function runArmCameraSetup(): Promise<void> {
  setPlugStep("open", "active");
  plugStatus("Camera is on the arm. Checking the arm relay.");
  let ping = await pingCameraThroughArm();
  if (!ping) {
    plugStatus("Camera script is not running. Asking the arm to start it.");
    ping = await relaunchCameraThroughArm();
  }
  if (!ping) {
    noteCameraTrace("launch", "launch path: arm CAMSTART, no file read yet");
    throw new Error(`${ARM_CAMERA_INSTALL_BLOCKED} The camera did not answer, so the files could not be checked.`);
  }
  setPlugStep("open", "done");
  setPlugStep("repl", "done");
  setPlugStep("version", "active");
  if (ping.version) lastDiagCameraVersion = `v${ping.version}`;
  const relay = armCameraRelay();
  const canReadFiles = await cameraRelaySupportsFiles(relay);
  setPlugStep("version", "done");
  const bundledStamp = `${CAMERA_BRIDGE_VERSION}\n`;
  const bundledBridge = await (await fetch("/camera/bridge.py")).text();
  let filesMatch = false;
  if (canReadFiles) {
    filesMatch = await armCameraFilesMatch(relay, bundledStamp, bundledBridge);
  }
  if (ping.version && !cameraNeedsUpdate(ping.version) && filesMatch) {
    plugStatus(`Camera files read back as version ${ping.version}.`);
    return;
  }
  if (!canReadFiles) {
    throw new Error(`${ARM_CAMERA_INSTALL_BLOCKED} The running camera script answered, but it cannot write files from the arm UART.`);
  }
  if (!cameraBackupReady()) {
    throw new Error("Save the original camera backup on this phone before an arm update. Plug the camera into the phone once if that backup is missing.");
  }
  setPlugStep("backup", "done");
  setPlugStep("install", "active");
  showCameraUpdateWarning(true);
  const files = await cameraArmInstallPayload();
  await installCameraFilesThroughArm(relay, files, plugStatus);
  setPlugStep("install", "done");
  setPlugStep("verify", "active");
  const versionText = files.find((file) => file.name === "rd_version")?.text || bundledStamp;
  const bridgeText = files.find((file) => file.name === "bridge.py")?.text || bundledBridge;
  if (!(await armCameraFilesMatch(relay, versionText, bridgeText))) {
    throw new Error("The camera files did not read back as the new version.");
  }
  lastDiagCameraVersion = `v${CAMERA_BRIDGE_VERSION}`;
  cameraLaunchAttempted = true;
  noteCameraTrace("launch", "launch path: arm CAMFILE Z reset after file read-back");
  await relay.command("M118 P0 CAMFILE Z", 4000);
  const afterReset = await readArmCameraFilesAfterReset(relay, versionText, bridgeText);
  if (afterReset === "mismatch") {
    throw new Error("After reset the camera files did not read back as the new version.");
  }
  if (afterReset === "match") {
    noteCameraTrace("file", "arm files read back after reset");
  } else {
    noteCameraTrace("file", "arm file read-back after reset did not answer; synced write was checked before reset");
  }
  setPlugStep("verify", "done");
  plugStatus("Installed, launch sent.");
}

async function armCameraFilesMatch(
  relay: ReturnType<typeof armCameraRelay>,
  versionText: string,
  bridgeText: string,
): Promise<boolean> {
  const stamp = await queryCameraFileThroughArm(relay, "rd_version");
  const bridge = await queryCameraFileThroughArm(relay, "bridge.py");
  const stampMatch = cameraFileMatches(stamp, versionText);
  const bridgeMatch = cameraFileMatches(bridge, bridgeText);
  noteCameraTrace("file", `arm rd_version ${stamp.line} match ${stampMatch ? "yes" : "no"}; bridge.py ${bridge.line} match ${bridgeMatch ? "yes" : "no"}`);
  return stampMatch && bridgeMatch;
}

/** After the arm reset, read the files again if the camera script comes back. A missing reply does not undo a synced write. */
async function readArmCameraFilesAfterReset(
  relay: ReturnType<typeof armCameraRelay>,
  versionText: string,
  bridgeText: string,
): Promise<"match" | "mismatch" | "silent"> {
  const started = Date.now();
  while (Date.now() - started < 20_000) {
    try {
      const matched = await armCameraFilesMatch(relay, versionText, bridgeText);
      return matched ? "match" : "mismatch";
    } catch (error) {
      noteCameraTrace("file", error instanceof Error ? error.message : "arm read-back after reset missed");
    }
    await new Promise((resolve) => window.setTimeout(resolve, 500));
  }
  return "silent";
}

async function runCameraSetup(mock: boolean): Promise<void> {
  if (plugBusy) return;
  await refreshRealCameraUsb();
  if (mock && !mockCameraAllowed({ realUsbCamera: realCameraUsb, armLinkOpen: session.isOpen, armIsMock: lastLink === "mock" })) {
    mock = false;
  }
  if (!mock && realCameraUsb === false && !mockCameraAllowed({ realUsbCamera: false, armLinkOpen: session.isOpen, armIsMock: lastLink === "mock" }) && !realCameraUsb) {
    // Real setup stays on the real camera. A failed open is shown; it does not switch to mock.
  }
  plugBusy = true;
  plugMock = mock;
  cameraInstallMock = mock;
  cameraLaunchAttempted = false;
  resetCameraTrace();
  hideCameraSetupResult();
  noteCameraTrace("launch", mock ? "launch path: mock setup" : "launch path: camera setup");
  syncWakeLock();
  openSetupAssistant(mock ? "Mock camera setup." : "Setting up the camera.");
  paintCameraSource();
  plugSteps = cameraSetupSteps(true);
  setupProgressPeak = 0;
  paintPlugSteps();
  try {
    setPlugStep("open", "active");
    stopCameraPhoneHeartbeat();
    if (!mock && !realCameraUsb && session.isOpen && !usbCameraInstallRequested) {
      await runArmCameraSetup();
      await finishCameraFrame(false);
      setPlugStep("done", "done");
      plugStatus("Installed, launch sent.");
      startCameraPhoneHeartbeat();
      void checkCameraReplyInBackground();
      offerCalibrationIfBothReady();
      void rememberDiagRun("ready", "");
      return;
    }
    let running: { version: number | null; baud: number; line: string } | null = null;
    let replReady = mock || cameraInstallReplReady();
    let stockHome = false;
    if (!mock && usbCameraInstallRequested && !cameraInstallReplReady()) {
      plugStatus("The camera serial connection or REPL did not answer. The installer did not start.");
      setPlugStep("open", "fail");
      return;
    }
    if (!mock) {
      const first = await runCameraFirstStep({
        probe: async () => {
          if (stockHome || cameraStockHomeSeen) {
            stockHome = true;
            return null;
          }
          const hit = await probeCameraBeforeSetup();
          if (!hit && cameraStockHomeSeen) stockHome = true;
          return hit;
        },
        repl: async () => {
          try {
            await connectCameraInstall(plugStatus, false, true);
            return true;
          } catch (error) {
            noteSetupDetail(`REPL bytes: ${error instanceof Error ? error.message : "no reply"}`);
            return false;
          }
        },
        onLog: (line) => {
          noteSetupDetail(line);
          logBle(`setup: ${line}`);
        },
      });
      if (first.kind === "script") running = first.hit;
      if (running?.version) lastDiagCameraVersion = `v${running.version}`;
      if (first.kind === "repl") replReady = true;
      if (first.kind === "none") throw new Error(first.detail);
    }
    if (running) {
      plugStatus(runningCameraStatus(running.version, !cameraNeedsUpdate(running.version || 0)));
      await leaveRunningCameraScript(running.baud);
    }
    if (!replReady) await connectCameraInstall(plugStatus, mock, !mock);
    if (!mock && /Mock camera/i.test(cameraInstallStatusText())) {
      throw new Error("The real camera did not open. The mock camera was not used.");
    }
    setPlugStep("open", "done");
    const pingVersion: number | null = running?.version ?? null;
    setPlugStep("repl", "active");
    await connectCameraInstall(plugStatus, mock, !mock);
    setPlugStep("repl", "done");
    setPlugStep("version", "active");
    const inspected = await inspectInstalledCamera(plugStatus, mock);
    const fileVersion = inspected.version || null;
    if (fileVersion) lastDiagCameraVersion = `v${fileVersion}`;
    setPlugStep("version", "done");
    const plan = planCameraConnect({ pingVersion, fileVersion, filesCurrent: inspected.filesCurrent });
    const needsUpdate = plan === "install";
    plugSteps = cameraSetupSteps(needsUpdate).map((step) => (
      step.id === "open" || step.id === "repl" || step.id === "version" ? { ...step, state: "done" } : step
    ));
    paintPlugSteps();
    if (plan === "skip-install") {
      plugStatus("Camera files read back as current. Starting the script.");
      noteCameraTrace("launch", "launch path: USB main.py after file read-back");
      cameraLaunchAttempted = true;
      await startCameraSoftware(plugStatus, mock);
    } else if (plan === "start-only") {
      plugStatus("Camera files are current. Starting the script.");
      logBle("setup: files current, starting script without install");
      noteCameraTrace("launch", "launch path: USB main.py after file check");
      cameraLaunchAttempted = true;
      await startCameraSoftware(plugStatus, mock);
    } else {
      setPlugStep("backup", "active");
      showCameraUpdateWarning(true);
      await backupCameraMain(plugStatus, mock);
      const backed = cameraBackupCount();
      plugSteps = plugSteps.map((step) => (
        step.id === "backup" ? { ...step, label: cameraOriginalBackupSkipped() ? "Original backup: already saved (skipped)" : backed ? `Backed up ${backed} file${backed === 1 ? "" : "s"}` : step.label } : step
      ));
      $("plug-backup-paths").textContent = cameraBackupListing();
      $("plug-backup-details").classList.toggle("hidden", !backed);
      setPlugStep("backup", "done");
      showPlugButton("plug-export", true);
      try {
        const result = await retryCameraInstall(async (attempt) => {
          setPlugStep("install", "active");
          plugStatus(attempt > 1 ? `Installing camera update, retry ${attempt}.` : "Installing camera update.");
          logBle(`setup: install attempt ${attempt}`);
          if (attempt > 1) await connectCameraInstall(plugStatus, mock, !mock);
          const installedNow = await installCameraBridge(plugStatus, mock);
          setPlugStep("install", "done");
          setPlugStep("verify", "active");
          if (cameraNeedsUpdate(installedNow.version)) throw new Error("The camera did not report the new version.");
          const persisted = await confirmCameraFilesPersisted(plugStatus, mock);
          if (cameraNeedsUpdate(persisted)) throw new Error("The camera files did not stay written after reset.");
          lastDiagCameraVersion = `v${persisted}`;
          setPlugStep("verify", "done");
          return installedNow;
        }, 3);
        if (!result.version) throw new Error("The camera did not report the new version.");
      } catch (error) {
        setPlugStep("install", "fail");
        const reason = error instanceof Error ? error.message : "install failed";
        const report = cameraConnectFailure("Install update", reason);
        plugStatus(report);
        const rebootMiss = /did not answer "raw REPL"|soft reboot|KeyboardInterrupt/i.test(reason);
        if (!cameraInstallWroteFiles() && rebootMiss) {
          plugStatus(`${report} No camera file was written. The camera was left to return to the stock screen.`);
        } else if (cameraInstallWroteFiles()) {
          try {
            await restoreCameraBridge(plugStatus, mock);
            plugStatus(`${report} Stock camera software was restored so the screen does not stay white.`);
          } catch (restoreError) {
            const restoreReason = restoreError instanceof Error ? restoreError.message : "restore failed";
            plugStatus(`${report} Restore stopped. ${restoreReason}`);
          }
        } else {
          await connectCameraInstall(plugStatus, mock, !mock);
          if (await cameraBootStillStarts(plugStatus, mock)) {
            plugStatus(`${report} The camera boot.py was left unchanged.`);
          } else {
            try {
              await restoreCameraBridge(plugStatus, mock);
            } catch (restoreError) {
              const restoreReason = restoreError instanceof Error ? restoreError.message : "restore failed";
              plugStatus(`${report} Restore stopped. ${restoreReason}`);
            }
          }
        }
        throw new Error(report);
      }
      noteCameraTrace("launch", "launch path: USB main.py after install");
      cameraLaunchAttempted = true;
      await startCameraSoftware(plugStatus, mock);
    }
    await finishCameraFrame(mock);
    setPlugStep("done", "done");
    plugStatus("Installed, launch sent.");
    if (!mock) startCameraPhoneHeartbeat();
    if (!mock) void checkCameraReplyInBackground();
    offerCalibrationIfBothReady();
    void rememberDiagRun("ready", "");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Camera setup failed.";
    const active = plugSteps.find((step) => step.state === "active");
    if (active) setPlugStep(active.id, "fail");
    plugStatus(message);
    manualLaunchCancel = false;
    manualLaunchRetry = false;
    if (!mock && cameraLaunchAttempted) {
      await finishCameraFrame(false);
      setPlugStep("done", "done");
      plugStatus("Installed, launch sent.");
      void checkCameraReplyInBackground();
      offerCalibrationIfBothReady();
      void rememberDiagRun("ready", "");
      return;
    }
    if (!mock && /manual launch|did not start after reset|HUENIT home is still|did not answer|probe timeout|No banner/i.test(message)) {
      if (await trySoftwareCameraLaunch()) {
        await finishCameraFrame(false);
        setPlugStep("done", "done");
        plugStatus("Camera is ready.");
        showCameraButtonHelp(false);
        offerCalibrationIfBothReady();
        void rememberDiagRun("ready", "");
        return;
      }
      const manual = await runManualCameraFallback();
      if (manual) {
        await finishCameraFrame(false);
        setPlugStep("done", "done");
        plugStatus("Camera is ready.");
        showCameraButtonHelp(false);
        offerCalibrationIfBothReady();
        void rememberDiagRun("ready", "");
        return;
      }
      showCameraSetupResult(cameraLaunchAttempted, message);
    } else if (
      !mock
      && (plugSteps.some((step) => (step.id === "frame" || step.id === "open" || step.id === "repl" || step.id === "version") && step.state === "fail")
        || /test picture|10%|Standby|did not answer|banner or CAMPING/i.test(message))
    ) {
      const action = await continueCameraSetupWatch();
      if (action === "picture") {
        await finishCameraFrame(false);
        setPlugStep("done", "done");
        plugStatus("Camera is ready.");
        showCameraButtonHelp(false);
        offerCalibrationIfBothReady();
        void rememberDiagRun("ready", "");
        return;
      }
      if ((action === "install" || action === "update") && !/stock UI loop|script did not start|did not answer/i.test(message)) {
        plugStatus("Camera is ready to install. Continuing.");
        plugBusy = false;
        await runCameraSetup(false);
        return;
      }
      if (await trySoftwareCameraLaunch()) {
        await finishCameraFrame(false);
        setPlugStep("done", "done");
        plugStatus("Camera is ready.");
        showCameraButtonHelp(false);
        offerCalibrationIfBothReady();
        void rememberDiagRun("ready", "");
        return;
      }
      const manual = await runManualCameraFallback();
      if (manual) {
        await finishCameraFrame(false);
        setPlugStep("done", "done");
        plugStatus("Camera is ready.");
        showCameraButtonHelp(false);
        offerCalibrationIfBothReady();
        void rememberDiagRun("ready", "");
        return;
      }
      showCameraSetupResult(cameraLaunchAttempted, message);
    } else {
      showCameraSetupResult(cameraLaunchAttempted, message);
    }
    if (cameraBackupReady()) {
      showPlugButton("plug-restore", true);
    }
    logBle(`setup camera failed: ${message}`);
    try {
      await captureSetupBootOutput(mock);
    } catch {
      noteSetupDetail("Camera boot output: capture failed");
    }
    const failed = plugSteps.find((step) => step.state === "fail");
    void rememberDiagRun("failed", failed?.label || "Camera setup");
  } finally {
    plugBusy = false;
    showCameraUpdateWarning(false);
    syncWakeLock();
    paintSetupProgress();
  }
}

async function connectGrantedArm(): Promise<void> {
  if (session.isOpen && lastLink === "usb") return;
  if (!navigator.usb) throw new Error("USB on this phone needs the Android app or Chrome.");
  const devices = await navigator.usb.getDevices();
  const arm = devices.find((device) => device.vendorId === 0x0403 && device.productId === 0x6015 && usbRole(device) === "arm");
  if (!arm) throw new Error("The arm is plugged in, but USB permission is not granted yet.");
  const baud = Number(baudSelect.value) || 115200;
  await connectPort(new FtdiPort(arm, baud), `USB arm at ${baud} baud`, "usb");
}

async function runArmSetup(mock: boolean): Promise<void> {
  if (plugBusy) return;
  plugBusy = true;
  plugMock = mock;
  syncWakeLock();
  openSetupAssistant(mock ? "Mock arm setup." : "Setting up the arm.");
  plugSteps = armSetupSteps();
  paintPlugSteps();
  try {
    setPlugStep("open", "active");
    if (mock) await connectPort(new MockArmPort("stock", true), "Mock arm connected", "mock");
    else await connectGrantedArm();
    setPlugStep("open", "done");
    setPlugStep("firmware", "active");
    const firmware = await session.command("M115", INTERACTIVE_TIMEOUT_MS);
    const firmwareText = firmware.lines.join(" ").trim() || "ok";
    setPlugStep("firmware", "done");
    logBle(`setup: firmware ${firmwareText}`);
    setPlugStep("pose", "active");
    if (!(await syncPoseFromArm())) throw new Error("The arm did not confirm XYZ. Self-test stays blocked.");
    setPlugStep("pose", "done");
    const before = { ...currentPose };
    setPlugStep("selftest", "active");
    plugStatus("The arm will raise Z by 5 mm and return. X and Y stay where they are. Confirm to continue.");
    const confirmed = await waitForPlugTap("plug-selftest");
    showPlugButton("plug-selftest", false);
    if (!confirmed) throw new Error("Self-test cancelled. The arm did not move.");
    const commands = armSelfTestCommands(before);
    if (commands.some((line) => /G28|\b[XY]/i.test(line))) throw new Error("Self-test refused a move that was not Z only.");
    await sendLines(commands, undefined, false);
    const afterRead = await session.command(CMD_QUERY_MODULE, INTERACTIVE_TIMEOUT_MS);
    const after = afterRead.pose ?? currentPose;
    if (!selfTestStayedOnZ(before, after)) throw new Error("Self-test stopped because X or Y changed.");
    setPlugStep("selftest", "done");
    setPlugStep("reach", "active");
    const reach = reachCheckSummary(firmwareText);
    setPlugStep("reach", "done");
    setPlugStep("bluetooth", "active");
    const granted = await findGrantedHuenitDevice();
    if (granted?.name) {
      rememberBleDevice(granted.id, granted.name);
      logBle(`setup: saved Bluetooth name ${granted.name}`);
      setPlugStep("bluetooth", "done");
    } else if (rememberedBleDevice()) {
      setPlugStep("bluetooth", "done");
    } else {
      showPlugButton("plug-ble", true);
      plugStatus("Tap Save Bluetooth name so the next wireless connect is one tap.");
    }
    setPlugStep("defaults", "active");
    await sendLines([RECOMMENDED_SPEED_MULTIPLIER, RECOMMENDED_ACCEL], INTERACTIVE_TIMEOUT_MS, false);
    setPlugStep("defaults", "done");
    if (plugSteps.find((step) => step.id === "bluetooth")?.state !== "done") {
      plugSteps = plugSteps.map((step) => (
        step.id === "bluetooth" ? { ...step, state: "done", label: "Bluetooth name optional" } : step
      ));
    }
    setPlugStep("done", "done");
    const summary = $("plug-summary");
    summary.classList.remove("hidden");
    summary.textContent = `Arm ready. Firmware: ${firmwareText}. Position X${after.x.toFixed(1)} Y${after.y.toFixed(1)} Z${after.z.toFixed(1)}. ${reach} Defaults: ${RECOMMENDED_SPEED_MULTIPLIER}, ${RECOMMENDED_ACCEL}.`;
    plugStatus("Arm setup finished.");
    offerCalibrationIfBothReady();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Arm setup failed.";
    plugStatus(message);
    logBle(`setup arm failed: ${message}`);
  } finally {
    plugBusy = false;
    syncWakeLock();
    paintSetupProgress();
  }
}

async function handleUsbAttach(device: UsbIdentity & { id?: string; permitted?: boolean }): Promise<void> {
  const key = `${device.vendorId}:${device.productId}:${device.serialNumber || device.productName || device.id || ""}`;
  if (plugSeen.has(key) || plugBusy) return;
  plugSeen.add(key);
  logBle(`setup: USB attached ${usbRoleLabel(device)}`);
  if (device.permitted === false && device.id && nativeLinkActive()) {
    openSetupAssistant("Allow USB so setup can identify this device.");
    showPlugButton("plug-allow", true);
    const allowed = await waitForPlugTap("plug-allow");
    showPlugButton("plug-allow", false);
    if (!allowed) return;
    const permitted = await permitNativeUsb(device.id);
    device = { ...device, ...permitted, permitted: true };
  }
  if (usbRole(device) === "camera") {
    if (plugBusy) return;
    plugStatus("Camera USB is plugged in. Allow USB, then setup waits for the REPL before installing.");
    await beginUsbCameraInstall();
    return;
  }
  if (mockHardwareOpen() && !liveConnectRequested) {
    offerLiveSwitch();
    return;
  }
  await preferRealArm();
}

async function preferRealArm(): Promise<void> {
  if (session.isOpen && lastLink === "usb") return;
  if (session.isOpen && lastLink === "mock" && !liveConnectRequested) {
    offerLiveSwitch();
    return;
  }
  if (session.isOpen && lastLink === "mock") {
    $("disconnect").click();
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  try {
    await connectGrantedArm();
    logBle("setup: real arm selected");
  } catch (error) {
    logBle(`setup: real arm not opened: ${error instanceof Error ? error.message : "arm"}`);
    await runArmSetup(false);
  }
}

$("plug-close").addEventListener("click", () => closeSetupAssistant());
$("setup-chip").addEventListener("click", () => {
  if (plugBusy) openSetupAssistant($("plug-status").textContent || "Camera setup");
  else openTool("camera");
  paintSetupProgress();
});
$("plug-install").addEventListener("click", () => { plugWait?.(true); plugWait = null; });
$("plug-selftest").addEventListener("click", () => { plugWait?.(true); plugWait = null; });
$("plug-allow").addEventListener("click", () => { plugWait?.(true); plugWait = null; });
$("plug-export").addEventListener("click", () => {
  const backup = rememberedCameraBackup();
  if (!backup.trim()) {
    plugStatus("No camera backup is saved on this phone yet.");
    return;
  }
  downloadText("camera-main-backup.py", backup);
  plugStatus("Camera backup exported.");
});
$("plug-ble").addEventListener("click", () => {
  void (async () => {
    try {
      if (!navigator.bluetooth) throw new Error("Bluetooth is not available.");
      const device = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: "HUENIT" }] });
      rememberBleDevice(device.id, device.name || "HUENIT");
      showPlugButton("plug-ble", false);
      setPlugStep("bluetooth", "done");
      plugStatus(`Saved Bluetooth name ${device.name || "HUENIT"}.`);
    } catch (error) {
      plugStatus(error instanceof Error ? error.message : "Bluetooth name was not saved.");
    }
  })();
});
$("plug-mat").addEventListener("click", () => {
  closeSetupAssistant();
  openTool("mat");
});
$("plug-coin").addEventListener("click", () => {
  closeSetupAssistant();
  openTool("coin");
});
$("plug-manual-retry").addEventListener("click", () => {
  manualLaunchRetry = true;
});
$("plug-result-retry").addEventListener("click", () => {
  hideCameraSetupResult();
  void runCameraSetup(plugMock);
});
async function shareFullReport(): Promise<void> {
  const reports = loadDiagReports();
  const latest = reports[reports.length - 1];
  const text = fullTechnicalReport({
    setup: setupDetailLines.join("\n"),
    diag: latest ? formatDiagReport(latest) : "",
    bluetooth: bleDiagnosticLog(),
    camera: cameraReportText,
  });
  const file = new File([text], "RobotDriver-report.txt", { type: "text/plain" });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: "RobotDriver report", text });
      return;
    }
    if (navigator.share) {
      await navigator.share({ title: "RobotDriver report", text });
      return;
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
  }
  await navigator.clipboard?.writeText(text);
  showDiagCopiedToast();
}

$("plug-result-share").addEventListener("click", () => {
  void shareFullReport().catch((error: unknown) => {
    $("plug-status").textContent = shownStatus(error instanceof Error ? error.message : "The report could not be shared.");
  });
});
$("diag-share-report")?.addEventListener("click", () => {
  void shareFullReport().catch(() => undefined);
});
$("plug-result-finish").addEventListener("click", () => {
  hideCameraSetupResult();
  setPlugStep("done", "done");
  plugStatus("Camera setup finished without a script reply.");
  noteCameraTrace("note", "Finish anyway: script launch was attempted and no reply arrived.");
  void rememberDiagRun("ready", "Finished without a script reply");
});
$("plug-manual-cancel").addEventListener("click", () => {
  manualLaunchCancel = true;
  plugStatus("Camera setup cancelled.");
});
$("plug-retry").addEventListener("click", () => {
  void (async () => {
    if (plugBusy) return;
    plugBusy = true;
    showCameraButtonHelp(false);
    try {
      await finishCameraFrame(plugMock);
      if (!plugMock) startCameraPhoneHeartbeat();
      setPlugStep("done", "done");
      plugStatus("Camera is ready.");
      void rememberDiagRun("ready", "");
    } catch (error) {
      setPlugStep("frame", "fail");
      void rememberDiagRun("failed", "Take a test picture");
      showCameraButtonHelp(true);
      plugStatus(error instanceof Error ? error.message : "The test picture did not arrive.");
    } finally {
      plugBusy = false;
    }
  })();
});
$("plug-restore").addEventListener("click", () => {
  void (async () => {
    if (plugBusy) return;
    plugBusy = true;
    try {
      showCameraUpdateWarning(true);
      plugStatus("Restoring the original camera software…");
      await connectCameraInstall(plugStatus, plugMock, !plugMock);
      await restoreCameraBridge(plugStatus, plugMock);
      showCameraButtonHelp(false);
      plugStatus("Original camera software restored.");
    } catch (error) {
      plugStatus(error instanceof Error ? error.message : "Restore failed.");
    } finally {
      plugBusy = false;
      showCameraUpdateWarning(false);
    }
  })();
});
$("plug-mock-camera").classList.add("hidden");
$("plug-mock-camera").addEventListener("click", () => {
  void (async () => {
    await refreshRealCameraUsb();
    if (!mockCameraAllowed({ realUsbCamera: realCameraUsb, armLinkOpen: session.isOpen, armIsMock: lastLink === "mock" })) {
      plugStatus("A real camera or real arm is connected. The mock camera stays off.");
      logBle("! Setup refused mock camera because a real camera or arm is connected");
      return;
    }
    await runCameraSetup(true);
  })();
});
$("plug-mock-arm").addEventListener("click", () => { void runArmSetup(true); });

window.addEventListener("robotdriver-usb-attached", (event) => {
  const detail = (event as CustomEvent<UsbIdentity & { id?: string; permitted?: boolean }>).detail;
  if (detail) void handleUsbAttach(detail);
});

navigator.usb?.addEventListener?.("connect", (event) => {
  void handleUsbAttach(event.device);
});

void (async () => {
  try {
    await refreshRealCameraUsb();
    const native = nativeLinkActive() ? await listNativeUsb() : [];
    const granted = navigator.usb ? await navigator.usb.getDevices() : [];
    const rows = [...native, ...granted];
    const first = rows.find((row) => row.vendorId === 0x0403 && row.productId === 0x6015);
    if (first) await handleUsbAttach(first);
  } catch (error) {
    logBle(`setup: USB startup check failed: ${error instanceof Error ? error.message : "unknown"}`);
  }
})();

$("diag-email-report").addEventListener("click", () => {
  const address = ($("diag-email") as HTMLInputElement).value.trim();
  const date = new Date().toISOString().slice(0, 10);
  const reports = loadDiagReports();
  const latest = reports[reports.length - 1];
  const report = fullTechnicalReport({
    setup: setupDetailLines.join("\n"),
    diag: latest ? formatDiagReport(latest) : "",
    bluetooth: bleDiagnosticLog() || "No diagnostics lines yet.",
    camera: cameraReportText,
  });
  const file = new File([report], `RobotDriver-report-${date}.txt`, { type: "text/plain" });
  const subject = `RobotDriver report ${date}`;
  void (async () => {
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: subject, text: subject });
        $("diag-share-status").textContent = "Report shared. Choose mail if you want it emailed.";
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
    const body = encodeURIComponent(report.slice(0, 1800));
    location.href = `mailto:${encodeURIComponent(address)}?subject=${encodeURIComponent(subject)}&body=${body}`;
  })();
});

wireBrand();
wireTutorial();

wireJobGuard();
if ("serviceWorker" in navigator && !nativeLinkActive()) {
  void navigator.serviceWorker.register("/sw.js").then((registration) => {
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          pendingWorker = worker;
          updateGate = noteWaitingUpdate(updateGate);
          if (shouldActivateUpdate(updateGate)) applyPendingUpdate();
        }
      });
    });
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (updateBusy()) {
      reloadWhenIdle = true;
      return;
    }
    if (reloadWhenIdle || pendingWorker) {
      try { sessionStorage.setItem("rd-booted", "1"); } catch { /* Session storage can be blocked. */ }
      location.reload();
    }
  });
}
showLivePlaceholder(false);
