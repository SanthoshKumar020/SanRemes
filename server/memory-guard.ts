import { freemem, totalmem } from "node:os";

/** A local model only gets a turn when the machine has memory to spare: the guard is what makes local
 * models safe on a 7.2 GB laptop. The request must also fit the model's context window; that check
 * lives with the caller, which knows the window. */
export interface MemoryHeadroom {
  freeBytes: number;
  totalBytes: number;
}

/** A 4B model needs room for its weights plus the KV cache: 1.5 GB free is the floor even on a big machine. */
export const LOCAL_MODEL_MIN_FREE_BYTES = 1_500_000_000;
/** And a fifth of the machine must still be free, so a turn never takes the last of it. */
export const LOCAL_MODEL_MIN_FREE_FRACTION = 0.2;

export function memoryHeadroom(): MemoryHeadroom {
  return { freeBytes: freemem(), totalBytes: totalmem() };
}

/** True when a local model may run now. A model size, when known, must fit in the free memory too. */
export function localModelAllowed(headroom: MemoryHeadroom, modelBytes?: number): boolean {
  if (!(headroom.totalBytes > 0) || !(headroom.freeBytes > 0)) return false;
  if (headroom.freeBytes < LOCAL_MODEL_MIN_FREE_BYTES) return false;
  if (headroom.freeBytes / headroom.totalBytes < LOCAL_MODEL_MIN_FREE_FRACTION) return false;
  if (modelBytes !== undefined && headroom.freeBytes < modelBytes) return false;
  return true;
}
