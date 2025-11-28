/* eslint-disable no-param-reassign, no-console */
import type tsNs from 'typescript';

type Ts = typeof tsNs;

let enableTsTimerPatch = false;
let enableTsWatchersPatch = false;
let programUpdateDelayMs = 0;
export const config = {
  get enableTsTimerPatch() {
    return enableTsTimerPatch;
  },
  set enableTsTimerPatch(v: boolean) {
    enableTsTimerPatch = v;
  },

  get programUpdateDelayMs() {
    return programUpdateDelayMs;
  },
  set programUpdateDelayMs(ms) {
    programUpdateDelayMs = ms;
  },

  get enableTsWatchersPatch() {
    return enableTsWatchersPatch;
  },
  set enableTsWatchersPatch(v: boolean) {
    enableTsWatchersPatch = v;
  }
};

// Patch ts.sys.{watchFile,watchDirectory} to track created watchers
const tsWatchers = new Set<tsNs.FileWatcher>();
let isTsWatchPatched = false;
export function patchTsWatch(ts: Ts) {
  if (isTsWatchPatched) return;
  isTsWatchPatched = true;

  track('watchFile');
  track('watchDirectory');

  function track(name: 'watchFile' | 'watchDirectory') {
    const orig = ts.sys[name];

    ts.sys[name] = (...args) => {
      if (!orig) throw new Error(`ts.sys.${name} is not implemented`);
      const watcher = (orig as any).apply(ts.sys, args);
      const { close } = watcher;

      tsWatchers.add(watcher);

      watcher.close = () => {
        tsWatchers.delete(watcher);
        return close.apply(watcher);
      };

      return watcher;
    };
  }
}
export function getTsWatcherCount() {
  return tsWatchers.size;
}

export function patchProgramUpdateTimer(
  host: { setTimeout?: tsNs.System['setTimeout']; rootFiles?: string[] },
  program: { updateRootFileNames?(rootFiles?: string[]): void }
) {
  const realSetTimeout = host.setTimeout?.bind(host);
  if (realSetTimeout) {
    host.setTimeout = function patchedSetTimeout(cb, ms, ...args) {
      if (
        cb.name === 'updateProgramWithWatchStatus' &&
        ms === 250 /* && args[0] === "timerToUpdateProgram"*/
      ) {
        console.log(`[diag:leak] updating timer from ${ms}ms to ${config.programUpdateDelayMs}ms`);
        ms = config.programUpdateDelayMs;
      }
      return realSetTimeout(cb, ms, ...args);
    };
  }

  // force typescript to schedule a program update so that the bug is repoducible
  program.updateRootFileNames?.(host.rootFiles?.slice());
}
