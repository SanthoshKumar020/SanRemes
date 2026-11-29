/** Puts the keyboard in the chat's message field, from an empty state or the bot panel. The field is the chat's
 * only textarea, so the lookup stays inside the chat when the caller is in it. */
export function focusComposer(from?: HTMLElement | null): boolean {
  const scope = from?.closest('[data-look="chat"]') ?? document.querySelector('[data-look="chat"]');
  const field = scope?.querySelector("textarea");
  if (!field) return false;
  field.focus();
  return true;
}
