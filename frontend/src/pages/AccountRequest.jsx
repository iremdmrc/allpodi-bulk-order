import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getAccountRequest, selectAccountBid } from "../api/account";
import Seo from "../components/layout/Seo";
import BidsView from "./BidsView";
import styles from "./Account.module.css";

/**
 * One request on the signed-in account: the order, the producer bids, and the
 * mock checkout. Requests that belong to someone else show as not found.
 */
export default function AccountRequest() {
  const { reference } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ phase: "loading", request: null, error: null });

  useEffect(() => {
    let cancelled = false;
    getAccountRequest(reference)
      .then(({ request }) => {
        if (!cancelled) setState({ phase: "ready", request, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 401) {
          navigate(`/account?next=${encodeURIComponent(`/account/requests/${encodeURIComponent(reference)}`)}`, {
            replace: true,
          });
          return;
        }
        setState({ phase: "error", request: null, error: err.message });
      });
    return () => {
      cancelled = true;
    };
  }, [reference, navigate]);

  if (state.phase === "loading") {
    return (
      <main id="main" className={styles.page}>
        <div className={`container ${styles.inner}`}>
          <p className={styles.muted}>Loading your request…</p>
        </div>
      </main>
    );
  }

  if (state.phase === "error") {
    return (
      <main id="main" className={styles.page}>
        <Seo title="Request | Allpodi" description="Request details." noindex />
        <div className={`container ${styles.inner}`}>
          <h1 className={styles.title}>We couldn&rsquo;t open this request</h1>
          <p className={styles.error} role="alert">
            {state.error}
          </p>
          <p className={styles.toggle}>
            <Link to="/account">Back to my account</Link>
          </p>
        </div>
      </main>
    );
  }

  return (
    <>
      <Seo title={`Request ${reference} | Allpodi`} description="Compare producer bids for your request." noindex />
      <BidsView
        request={state.request}
        onUpdate={(request) => setState({ phase: "ready", request, error: null })}
        selectBid={(bidId) => selectAccountBid(reference, bidId).then(({ request }) => request)}
        reloadRequest={() => getAccountRequest(reference).then(({ request }) => request)}
        extra={
          <p className={styles.toggle}>
            <Link to="/account">← All my requests</Link>
          </p>
        }
      />
    </>
  );
}
