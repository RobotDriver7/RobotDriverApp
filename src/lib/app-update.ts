/** Hold a waiting service worker until the arm is idle, then activate it. */

export interface UpdateGate {
  busy: boolean;
  waiting: boolean;
}

export function shouldActivateUpdate(gate: UpdateGate): boolean {
  return gate.waiting && !gate.busy;
}

export function noteWaitingUpdate(gate: UpdateGate): UpdateGate {
  return { ...gate, waiting: true };
}

export function noteBusy(gate: UpdateGate, busy: boolean): UpdateGate {
  return { ...gate, busy };
}
