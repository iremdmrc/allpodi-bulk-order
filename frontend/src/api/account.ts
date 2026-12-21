/**
 * Customer account API. Every call sends the session cookie (see apiSession).
 * Errors are ApiRequestError with a safe message; a 401 means "not signed in".
 */
import { apiSession } from "./http";

export interface AccountCustomer {
  id: string;
  email: string;
  name: string | null;
}

export interface AccountRequestSummary {
  reference: string;
  status: string;
  createdAt: string;
  [key: string]: unknown;
}

export interface AccountCredentials {
  email: string;
  password: string;
}

export function getAccount(): Promise<{ customer: AccountCustomer }> {
  return apiSession("GET", "/account/me");
}

export function registerAccount({ email, password, name }: AccountCredentials & { name?: string | null }): Promise<{ customer: AccountCustomer }> {
  return apiSession("POST", "/account/register", { email, password, name: name || null });
}

export function signInAccount({ email, password }: AccountCredentials): Promise<{ customer: AccountCustomer }> {
  return apiSession("POST", "/account/login", { email, password });
}

export function signOutAccount(): Promise<unknown> {
  return apiSession("POST", "/account/logout");
}

/** The signed-in customer's requests, newest first. */
export function listAccountRequests(): Promise<{ requests: AccountRequestSummary[] }> {
  return apiSession("GET", "/account/requests");
}

/** One request, only if it belongs to this account. */
export function getAccountRequest(reference: string): Promise<{ request: Record<string, unknown> }> {
  return apiSession("GET", `/account/requests/${encodeURIComponent(reference)}`);
}

/** Picks one bid and completes the mock checkout, for a request on this account. */
export function selectAccountBid(reference: string, bidId: string): Promise<{ request: Record<string, unknown> }> {
  return apiSession("POST", `/account/requests/${encodeURIComponent(reference)}/select`, { bidId });
}

/** Attaches a request, identified by its bids link token, to this account. */
export function claimRequest(bidsToken: string): Promise<{ request: Record<string, unknown> }> {
  return apiSession("POST", "/account/claim", { bidsToken });
}
