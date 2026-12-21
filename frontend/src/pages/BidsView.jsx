import { useMemo, useState } from "react";
import { customerStatusLabel, formatDate, formatMoney } from "../utils/requestDisplay";
import styles from "./CustomerBids.module.css";

function BidCard({ bid, currency, onChoose, disabled }) {
  return (
    <article className={styles.bidCard}>
      <header className={styles.bidHeader}>
        <h3 className={styles.bidLabel}>{bid.producerLabel}</h3>
        <span className={styles.bidPrice}>{formatMoney(bid.totalPrice, currency)}</span>
      </header>
      <dl className={styles.bidMeta}>
        <div>
          <dt>Lead time</dt>
          <dd>{bid.leadTimeDays} days</dd>
        </div>
      </dl>
      {bid.note ? <p className={styles.bidNote}>{bid.note}</p> : null}
      <button type="button" className={styles.primaryButton} onClick={() => onChoose(bid)} disabled={disabled}>
        Choose this bid
      </button>
    </article>
  );
}

function OrderSummary({ items, totalQuantity }) {
  return (
    <section className={styles.card} aria-labelledby="bids-summary-title">
      <h2 id="bids-summary-title" className={styles.cardTitle}>Your order</h2>
      <ul className={styles.itemList}>
        {items.map((item, index) => (
          <li key={`${item.name}-${index}`}>
            <span>{item.name}</span>
            {item.colorName ? <span className={styles.muted}> · {item.colorName}</span> : null}
            <span className={styles.itemQty}>{item.quantity != null ? `× ${item.quantity}` : ""}</span>
          </li>
        ))}
      </ul>
      <p className={styles.muted}>Total quantity: {totalQuantity}</p>
    </section>
  );
}

function ChosenBidSummary({ selected, checkout, currency }) {
  return (
    <section className={styles.successCard} role="status" aria-live="polite">
      <h2 className={styles.successTitle}>Order placed with the producer</h2>
      <p className={styles.successCopy}>
        You chose <strong>{selected.producerLabel}</strong>: {formatMoney(selected.totalPrice, currency)}, lead time{" "}
        {selected.leadTimeDays} days, placed on {formatDate(checkout.completedAt)}.
      </p>
      <p className={styles.successCopy}>
        Test checkout reference <strong>{checkout.paymentReference}</strong>. No payment was taken. Our team will confirm
        production and dispatch with you.
      </p>
    </section>
  );
}

/** The open bids, cheapest first, with the choose-and-confirm step for the test checkout. */
function CompareBids({ bids, currency, submitting, pendingBid, actionError, onChoose, onCancelChoice, onConfirm }) {
  return (
    <section className={styles.card} aria-labelledby="bids-compare-title">
      <h2 id="bids-compare-title" className={styles.cardTitle}>Compare producer bids</h2>
      <p className={styles.muted}>Prices are for the full quantity above. Choose one to continue.</p>

      {actionError ? (
        <p className={styles.errorBanner} role="alert">
          {actionError}
        </p>
      ) : null}

      <div className={styles.bidGrid}>
        {bids.map((bid) => (
          <BidCard
            key={bid.id}
            bid={bid}
            currency={currency}
            disabled={submitting || Boolean(pendingBid)}
            onChoose={onChoose}
          />
        ))}
      </div>

      {pendingBid ? (
        <div className={styles.confirmPanel} role="region" aria-label="Confirm your choice" aria-live="polite">
          <h3 className={styles.confirmTitle}>Confirm {pendingBid.producerLabel}</h3>
          <p className={styles.confirmCopy}>
            {formatMoney(pendingBid.totalPrice, currency)} · lead time {pendingBid.leadTimeDays} days. This is a{" "}
            <strong>test checkout</strong>. No payment is taken.
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.primaryButton} onClick={onConfirm} disabled={submitting}>
              {submitting ? "Placing order…" : "Complete test checkout"}
            </button>
            <button type="button" className={styles.secondaryButton} onClick={onCancelChoice} disabled={submitting}>
              Back
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** What the customer sees while no offers are in, or once the request has moved on. */
function WaitingNote({ rfqStatus }) {
  if (rfqStatus === "PENDING_BIDS") {
    return (
      <section className={styles.card}>
        <p className={styles.muted}>
          Producer offers for your order are on their way. They will appear here to compare as soon as they are in.
        </p>
      </section>
    );
  }
  const isClosed = rfqStatus === "LOST" || rfqStatus === "CANCELLED";
  return (
    <section className={styles.card}>
      <p className={styles.muted}>
        {isClosed
          ? "This request is closed. Contact us if you need help."
          : "Your request is with our team. Producer bids will appear here as soon as they are ready."}
      </p>
    </section>
  );
}

/**
 * The request summary, producer bids and mock checkout. Used by the bids link
 * page and by the signed-in account page, which differ only in how they load
 * and select (`selectBid`, `reloadRequest`).
 *
 * @param {object} props.request       the serialized request from the API
 * @param {(request: object) => void} props.onUpdate  called with the new request after a change
 * @param {(bidId: string) => Promise<object>} props.selectBid  resolves to the updated request
 * @param {() => Promise<object>} props.reloadRequest  resolves to the latest request
 * @param {React.ReactNode} [props.extra]  optional content shown above the order summary
 */
export default function BidsView({ request, onUpdate, selectBid, reloadRequest, extra = null }) {
  const [pendingBid, setPendingBid] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState(null);

  // Cheapest first, so the customer can compare at a glance.
  const bids = useMemo(
    () => [...(request.bids || [])].sort((a, b) => a.totalPrice - b.totalPrice),
    [request],
  );

  const confirmSelection = async () => {
    if (!pendingBid) return;
    setSubmitting(true);
    setActionError(null);
    try {
      onUpdate(await selectBid(pendingBid.id));
      setPendingBid(null);
    } catch (err) {
      setActionError(err.message || "Something went wrong. Please try again.");
      // The bids may have changed under us (already selected, or withdrawn). Reload the view.
      try {
        onUpdate(await reloadRequest());
      } catch {
        /* keep the last view; the error above is shown */
      }
      setPendingBid(null);
    } finally {
      setSubmitting(false);
    }
  };

  const { reference, currency, status: rfqStatus, items, totalQuantity, checkout } = request;
  const selected = checkout.completedAt ? bids.find((bid) => bid.status === "SELECTED") || bids[0] : null;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <span className={styles.brand}>Allpodi</span>
        <div className={styles.headerMeta}>
          <span className={styles.requestRef}>Reference {reference}</span>
          <span className={styles.statusPill}>{customerStatusLabel(rfqStatus, bids.length)}</span>
        </div>
      </header>

      <div className={styles.container}>
        {extra}

        <OrderSummary items={items} totalQuantity={totalQuantity} />

        {selected && checkout.completedAt ? (
          <ChosenBidSummary selected={selected} checkout={checkout} currency={currency} />
        ) : null}

        {!checkout.completedAt && rfqStatus === "PENDING_BIDS" && bids.length > 0 ? (
          <CompareBids
            bids={bids}
            currency={currency}
            submitting={submitting}
            pendingBid={pendingBid}
            actionError={actionError}
            onChoose={(chosen) => {
              setActionError(null);
              setPendingBid(chosen);
            }}
            onCancelChoice={() => setPendingBid(null)}
            onConfirm={confirmSelection}
          />
        ) : null}

        {!checkout.completedAt && (rfqStatus !== "PENDING_BIDS" || bids.length === 0) ? (
          <WaitingNote rfqStatus={rfqStatus} />
        ) : null}
      </div>
    </main>
  );
}
