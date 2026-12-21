/**
 * Where to send a customer once they sign in, when the return path must not sit
 * in the URL. A bids link carries its possession token, so the sign-in link
 * uses /account with no `next`, and the return path is kept here instead. It
 * lives in sessionStorage: only this tab sees it, it is never sent to the server,
 * and it is cleared once the customer has been sent on.
 */
import { safeNextPath } from "./requestDisplay";

const KEY = "allpodi.afterSignIn";

export function rememberAfterSignIn(path: string): void {
  try {
    sessionStorage.setItem(KEY, path);
  } catch {
    // Storage can be blocked (private mode, disabled cookies). The customer then
    // lands on their account page after signing in.
  }
}

/** The stored path, or null. Only same-site paths are returned. Does not clear it. */
export function readAfterSignIn(): string | null {
  try {
    return safeNextPath(sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

/** Clears the stored path. Call it once the customer has been sent on. */
export function forgetAfterSignIn(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing stored, or storage blocked: nothing to clear.
  }
}
