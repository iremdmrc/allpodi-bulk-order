import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getBidsByToken, selectBidByToken } from "../api/bids";
import { claimRequest, getAccount } from "../api/account";
import { rememberAfterSignIn } from "../utils/afterSignIn";
import BidsView from "./BidsView";
import styles from "./CustomerBids.module.css";

/**
 * Same rules as the quote page (CustomerQuote): a bids link carries a
 * possession token in the URL, so the page must not be indexed, and it must
 * not leak that URL through the Referer header.
 */
function useNoIndex() {
  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);

    const referrer = document.createElement("meta");
    referrer.name = "referrer";
    referrer.content = "no-referrer";
    document.head.appendChild(referrer);

    document.title = "Compare producer bids | Allpodi";
    return () => {
      document.head.removeChild(robots);
      document.head.removeChild(referrer);
    };
  }, []);
}

/**
 * Lets a signed-in customer attach this request to their account, so it shows
 * up on any device. Possession of the link is the proof, so the server checks
 * the token itself.
 */
function SaveToAccount({ token }) {
  const [phase, setPhase] = useState("checking"); // checking | signedOut | ready | saving | saved | error
  const [savedReference, setSavedReference] = useState(null);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getAccount()
      .then(() => {
        if (!cancelled) setPhase("ready");
      })
      .catch(() => {
        if (!cancelled) setPhase("signedOut");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (phase === "checking") return null;

  if (phase === "signedOut") {
    // The token stays out of the URL: the return path is kept in session storage.
    return (
      <section className={styles.card} aria-labelledby="save-account-title">
        <h2 id="save-account-title" className={styles.cardTitle}>Keep this request in your account</h2>
        <p className={styles.muted}>
          Sign in or create an account to see this request on any device.{" "}
          <Link to="/account" onClick={() => rememberAfterSignIn(`/bids/${token}`)}>
            Sign in or create an account
          </Link>
        </p>
      </section>
    );
  }

  const save = async () => {
    setPhase("saving");
    setMessage(null);
    try {
      const { request } = await claimRequest(token);
      setSavedReference(request.reference);
      setPhase("saved");
    } catch (err) {
      setMessage(err.message || "Could not save this request. Please try again.");
      setPhase("error");
    }
  };

  return (
    <section className={styles.card} aria-labelledby="save-account-title">
      <h2 id="save-account-title" className={styles.cardTitle}>Keep this request in your account</h2>
      {phase === "saved" ? (
        <p className={styles.muted} role="status">
          Saved to your account.{" "}
          <Link to={`/account/requests/${encodeURIComponent(savedReference)}`}>View it in My account</Link>
        </p>
      ) : (
        <>
          {message ? (
            <p className={styles.errorBanner} role="alert">
              {message}
            </p>
          ) : null}
          <button
            type="button"
            className={styles.primaryButton}
            onClick={save}
            disabled={phase === "saving"}
          >
            {phase === "saving" ? "Saving…" : "Save this request to my account"}
          </button>
        </>
      )}
    </section>
  );
}

export default function CustomerBids() {
  useNoIndex();
  const { token } = useParams();

  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [errorMessage, setErrorMessage] = useState(null);
  const [request, setRequest] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getBidsByToken(token)
      .then(({ request: data }) => {
        if (cancelled) return;
        setRequest(data);
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(err.message);
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (status === "loading") {
    return (
      <main className={styles.page}>
        <div className={styles.center}>
          <p className={styles.errorCopy}>Loading your bids…</p>
        </div>
      </main>
    );
  }

  if (status === "error") {
    return (
      <main className={styles.page}>
        <div className={styles.center}>
          <h1 className={styles.errorTitle}>We couldn&rsquo;t open this page</h1>
          <p className={styles.errorCopy}>{errorMessage || "This link is not valid."}</p>
        </div>
      </main>
    );
  }

  return (
    <BidsView
      request={request}
      onUpdate={setRequest}
      selectBid={(bidId) => selectBidByToken(token, bidId).then(({ request: updated }) => updated)}
      reloadRequest={() => getBidsByToken(token).then(({ request: fresh }) => fresh)}
      extra={<SaveToAccount token={token} />}
    />
  );
}
