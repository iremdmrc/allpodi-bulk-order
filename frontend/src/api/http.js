/**
 * Small shared fetch wrapper — no axios, no React Query. The API is a
 * handful of read-only GET endpoints; a thin wrapper is all this needs.
 *
 * Unwraps the backend's `{ success, data }` / `{ success: false, message }`
 * envelope and throws a plain Error with a safe, user-showable message on
 * failure, so callers never have to think about the envelope shape.
 */

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:4001/api/v1";

export class ApiRequestError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/**
 * Builds a request URL from a base, a path and optional query params.
 *
 * Works with an absolute base ("https://api.example.com/api/v1") and with a
 * relative one ("/api/v1"). `new URL(...)` is not used on purpose: it throws
 * "Invalid URL" for a relative base, which broke the products page on Vercel.
 */
export function buildApiUrl(base, path, params) {
  const query = new URLSearchParams();
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === "") continue;
      query.set(key, value);
    }
  }
  const qs = query.toString();
  return `${base}${path}${qs ? `?${qs}` : ""}`;
}

export async function apiGet(path, { params } = {}) {
  const url = buildApiUrl(API_BASE_URL, path, params);

  let response;
  try {
    response = await fetch(url);
  } catch {
    throw new ApiRequestError("Could not reach the server. Check your connection and try again.");
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new ApiRequestError("Unexpected response from the server.");
  }

  if (!response.ok || !body.success) {
    throw new ApiRequestError(body?.message || "Something went wrong. Please try again.", response.status);
  }

  return body.data;
}

async function unwrap(responsePromise) {
  let response;
  try {
    response = await responsePromise;
  } catch {
    throw new ApiRequestError("Could not reach the server. Check your connection and try again.");
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new ApiRequestError("Unexpected response from the server.");
  }

  if (!response.ok || !body.success) {
    throw new ApiRequestError(body?.message || "Something went wrong. Please try again.", response.status);
  }

  return body.data;
}

export async function apiPost(path, payload) {
  return unwrap(
    fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
}

/**
 * Calls an endpoint that uses the customer session cookie. `credentials:
 * "include"` sends and stores that cookie across the dev origins, the same
 * way the admin client does. Returns the unwrapped `data`.
 */
export async function apiSession(method, path, payload) {
  const init = { method, credentials: "include", headers: {} };
  if (payload !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(payload);
  }
  return unwrap(fetch(`${API_BASE_URL}${path}`, init));
}

/** `file` is a browser File/Blob — sent as multipart/form-data under field name "file". */
export async function apiUpload(path, file) {
  const formData = new FormData();
  formData.append("file", file);
  return unwrap(fetch(`${API_BASE_URL}${path}`, { method: "POST", body: formData }));
}
