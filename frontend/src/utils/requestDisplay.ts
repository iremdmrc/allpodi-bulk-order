/** Shared labels and formatters for customer request pages. */

export const STATUS_LABELS: Record<string, string> = {
  NEW: "Received",
  IN_PROGRESS: "Being prepared",
  PENDING_BIDS: "Awaiting bids",
  SENT_TO_PRODUCER: "Order placed",
  QUOTED: "Quoted",
  NEGOTIATING: "Under discussion",
  WON: "Confirmed",
  LOST: "Closed",
  CANCELLED: "Cancelled",
};

/**
 * The label the customer sees for a request. A request stays PENDING_BIDS
 * from creation until they choose, so the label depends on whether any producer
 * offers are in yet: none → "Awaiting bids", some → "Choose a producer".
 */
export function customerStatusLabel(status: string, bidCount: number): string {
  if (status === "PENDING_BIDS" && bidCount > 0) return "Choose a producer";
  return STATUS_LABELS[status] || status;
}

export function formatMoney(value: number | string | null | undefined, currency?: string | null): string {
  if (value == null) return "—";
  const prefix = currency === "USD" || currency === "INR" || !currency ? "$" : `${currency} `;
  return `${prefix}${Number(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(value: string | number | Date | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

/**
 * Only same-site paths may be used after sign-in (?next=). Anything else,
 * such as a protocol-relative "//host" or a full URL, is ignored.
 */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  return value;
}
