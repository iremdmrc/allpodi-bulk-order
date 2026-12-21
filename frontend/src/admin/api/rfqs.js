import { adminGet, adminPatch, adminPost, adminDelete } from "./adminClient";

export const listRfqs = (filters) => adminGet("/admin/rfqs", filters);
export const getRfq = (id) => adminGet(`/admin/rfqs/${id}`);
export const updateRfq = (id, payload) => adminPatch(`/admin/rfqs/${id}`, payload);
export const addNote = (id, body) => adminPost(`/admin/rfqs/${id}/notes`, { body });
export const addItem = (id, item) => adminPost(`/admin/rfqs/${id}/items`, item);

// Working requirement (Phase C)
export const addWorkingItem = (id, item) => adminPost(`/admin/rfqs/${id}/working-items`, item);
export const updateWorkingItem = (id, itemId, patch) =>
  adminPatch(`/admin/rfqs/${id}/working-items/${itemId}`, patch);
export const removeWorkingItem = (id, itemId) => adminDelete(`/admin/rfqs/${id}/working-items/${itemId}`);
export const reorderWorkingItems = (id, orderedIds) =>
  adminPost(`/admin/rfqs/${id}/working-items/reorder`, { orderedIds });

// Producer bids — the customer compares them on /bids/:token
export const createProducerBid = (id, bid) => adminPost(`/admin/rfqs/${id}/bids`, bid);
export const updateProducerBid = (id, bidId, patch) => adminPatch(`/admin/rfqs/${id}/bids/${bidId}`, patch);
export const deleteProducerBid = (id, bidId) => adminDelete(`/admin/rfqs/${id}/bids/${bidId}`);
/** Issues a new customer link. The raw token is returned once, in `bidsToken`. */
export const regenerateBidsLink = (id) => adminPost(`/admin/rfqs/${id}/bids-link`, {});
