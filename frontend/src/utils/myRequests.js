/**
 * Requests this browser has submitted. Each one keeps its /bids/:token link,
 * so the customer can come back to compare producer bids. The list lives in
 * localStorage, so it is per browser: there are no customer accounts yet.
 */
const STORAGE_KEY = "allpodi.myRequests";
const MAX_SAVED = 50;

export function readMyRequests() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list)
      ? list.filter((entry) => entry && typeof entry.bidsToken === "string" && entry.bidsToken)
      : [];
  } catch {
    return [];
  }
}

function writeMyRequests(list) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SAVED)));
  } catch {
    // Storage can be full or disabled (private mode). The request itself
    // has already been submitted, so losing this list is not an error.
  }
}

/** Saves a submitted request. A repeated token replaces its earlier entry. */
export function rememberRequest({ reference, bidsToken, itemCount }) {
  if (!bidsToken) return;
  const others = readMyRequests().filter((entry) => entry.bidsToken !== bidsToken);
  writeMyRequests([
    { reference, bidsToken, itemCount: itemCount ?? null, savedAt: new Date().toISOString() },
    ...others,
  ]);
}

/** Removes one request from this browser's list, for example after its link stopped working. */
export function forgetRequest(bidsToken) {
  writeMyRequests(readMyRequests().filter((entry) => entry.bidsToken !== bidsToken));
}
