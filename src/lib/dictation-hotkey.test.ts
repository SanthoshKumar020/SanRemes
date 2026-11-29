import { describe, expect, it, vi } from "vitest";
import { dispatchDictationToggle, registerDictationTarget } from "./dictation-hotkey";

const target = (over: Partial<{ toggle: () => void; isFocused: () => boolean; isLive: () => boolean }> = {}) => ({
  toggle: vi.fn(),
  isFocused: () => false,
  isLive: () => true,
  ...over,
});

describe("dispatchDictationToggle", () => {
  it("does nothing with no composer open", () => {
    expect(dispatchDictationToggle()).toBe(false);
  });

  it("toggles the only live composer", () => {
    const only = target();
    const unregister = registerDictationTarget(only);
    expect(dispatchDictationToggle()).toBe(true);
    expect(only.toggle).toHaveBeenCalledOnce();
    unregister();
    expect(dispatchDictationToggle()).toBe(false);
  });

  it("prefers the focused composer over the most recently opened one", () => {
    const first = target({ isFocused: () => true });
    const second = target();
    const unregisters = [registerDictationTarget(first), registerDictationTarget(second)];
    expect(dispatchDictationToggle()).toBe(true);
    expect(first.toggle).toHaveBeenCalledOnce();
    expect(second.toggle).not.toHaveBeenCalled();
    unregisters.forEach((unregister) => unregister());
  });

  it("falls back to the most recently opened live composer, skipping one that went away", () => {
    const first = target();
    const dead = target({ isLive: () => false });
    const second = target();
    const unregisters = [registerDictationTarget(first), registerDictationTarget(dead), registerDictationTarget(second)];
    expect(dispatchDictationToggle()).toBe(true);
    expect(second.toggle).toHaveBeenCalledOnce();
    expect(first.toggle).not.toHaveBeenCalled();
    expect(dead.toggle).not.toHaveBeenCalled();
    unregisters.forEach((unregister) => unregister());
  });

  it("keeps dispatching after one composer unregisters", () => {
    const first = target();
    const second = target();
    const unregisterFirst = registerDictationTarget(first);
    registerDictationTarget(second);
    unregisterFirst();
    expect(dispatchDictationToggle()).toBe(true);
    expect(second.toggle).toHaveBeenCalledOnce();
  });
});
