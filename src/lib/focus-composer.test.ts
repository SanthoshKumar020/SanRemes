// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { focusComposer } from "./focus-composer";

afterEach(() => {
  document.body.innerHTML = "";
});

it("puts the keyboard in the chat's message field", () => {
  document.body.innerHTML = '<main data-look="chat"><textarea></textarea></main>';
  const field = document.querySelector("textarea")!;
  expect(focusComposer()).toBe(true);
  expect(document.activeElement).toBe(field);
});

it("does nothing when there is no chat on screen", () => {
  expect(focusComposer()).toBe(false);
});
