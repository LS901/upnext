const ALLOWED = /^\/(library)?(\?type=(all|movie|show|game|book|other))?$/;

/**
 * A `returnTo` from a form is a place to land after an action, so it is only
 * ever one of the dashboard or library tabs; anything else is `null` (the
 * caller falls back to its normal redirect). Never an open redirect.
 */
export function safeReturnTo(value: string): string | null {
  return ALLOWED.test(value) ? value : null;
}
