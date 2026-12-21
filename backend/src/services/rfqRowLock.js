/**
 * Row lock on one RFQ, held until the surrounding transaction ends.
 *
 * Bid edits, bid removal, bid selection and quote acceptance each change the
 * RFQ's status or the state of its bids. They all take this lock first, then
 * read the status, so each one sees the result of the others instead of a
 * snapshot taken before a transaction started.
 *
 * Must be called inside a transaction (`tx`), since the lock is released when
 * that transaction commits or rolls back.
 *
 * Returns the RFQ as it is after the lock is granted, or null if it does not
 * exist. The read happens after the lock, so it sees any change committed by
 * the transaction that held the lock before.
 */
async function lockRfq(tx, rfqId) {
  await tx.$queryRaw`SELECT id FROM rfqs WHERE id = ${rfqId} FOR UPDATE`;
  return tx.rFQ.findUnique({ where: { id: rfqId } });
}

module.exports = { lockRfq };
