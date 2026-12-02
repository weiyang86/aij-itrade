/** Three visual transitions, 2050 ms each. Never starts a server task. */
export const TRANSITION_MS = 2050;
export type MotionState = { paused: boolean; phase: number; playing: boolean };
type MotionClock = {
  set: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clear: (timer: ReturnType<typeof setTimeout>) => void;
  now?: () => number;
};
export function createMotionController(notify: (state: MotionState) => void, clock: MotionClock = {
  set: (callback: () => void, ms: number) => setTimeout(callback, ms),
  clear: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
  now: () => performance.now(),
}) {
  let state: MotionState = { paused: true, phase: 0, playing: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  let remaining = TRANSITION_MS, deadline = 0;
  const now = () => clock.now?.() ?? Date.now();
  const clear = () => { if (timer !== undefined) clock.clear(timer); timer = undefined; };
  const update = (next: MotionState) => { state = next; if (!disposed) notify(state); };
  const schedule = (ms: number) => { remaining = ms; deadline = now() + ms; timer = clock.set(step, ms); };
  const step = () => {
    clear();
    if (disposed || state.paused) return;
    if (state.phase >= 3) { update({ paused: true, phase: 0, playing: false }); return; }
    update({ paused: false, phase: state.phase + 1, playing: true });
    schedule(TRANSITION_MS);
  };
  return {
    getSnapshot: () => state,
    replay() { if (disposed) return; clear(); update({ paused: false, phase: 0, playing: true }); step(); },
    pause() {
      if (!state.paused && timer !== undefined) remaining = Math.max(0, deadline - now());
      clear(); update({ ...state, paused: true });
    },
    resume() {
      if (disposed) return;
      if (!state.playing) { this.replay(); return; }
      clear(); update({ ...state, paused: false }); schedule(remaining);
    },
    stop() { clear(); remaining = TRANSITION_MS; update({ paused: true, phase: 0, playing: false }); },
    dispose() { clear(); disposed = true; },
  };
}
