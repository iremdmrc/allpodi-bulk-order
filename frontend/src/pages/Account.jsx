import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getBidsByToken } from "../api/bids";
import { claimRequest, getAccount, listAccountRequests, registerAccount, signInAccount, signOutAccount } from "../api/account";
import Seo from "../components/layout/Seo";
import { forgetAfterSignIn, readAfterSignIn } from "../utils/afterSignIn";
import { forgetRequest, readMyRequests } from "../utils/myRequests";
import { customerStatusLabel, formatDate, safeNextPath } from "../utils/requestDisplay";
import styles from "./Account.module.css";

/**
 * My account. Signed out: sign in or create an account. Signed in: the
 * customer's requests, and any requests this browser sent before signing in,
 * which can be saved to the account.
 */
export default function Account() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));

  const [phase, setPhase] = useState("loading"); // loading | signedOut | signedIn
  const [customer, setCustomer] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getAccount()
      .then(({ customer: me }) => {
        if (cancelled) return;
        setCustomer(me);
        const target = next || readAfterSignIn();
        if (target) {
          forgetAfterSignIn();
          navigate(target, { replace: true });
        } else setPhase("signedIn");
      })
      .catch(() => {
        if (!cancelled) setPhase("signedOut");
      });
    return () => {
      cancelled = true;
    };
  }, [next, navigate]);

  const handleSignedIn = (me) => {
    setCustomer(me);
    const target = next || readAfterSignIn();
    if (target) {
      forgetAfterSignIn();
      navigate(target, { replace: true });
    } else setPhase("signedIn");
  };

  return (
    <main id="main" className={styles.page}>
      <Seo title="My account | Allpodi" description="Sign in to see your bulk order requests and compare producer bids." noindex />
      <div className={`container ${styles.inner}`}>
        <p className="eyebrow">Account</p>
        <h1 className={styles.title}>My account</h1>

        {phase === "loading" ? <p className={styles.muted}>Loading…</p> : null}
        {phase === "signedOut" ? <AuthForms onSignedIn={handleSignedIn} /> : null}
        {phase === "signedIn" && customer ? (
          <SignedIn customer={customer} onSignedOut={() => { setCustomer(null); setPhase("signedOut"); }} />
        ) : null}
      </div>
    </main>
  );
}

function AuthForms({ onSignedIn }) {
  const [mode, setMode] = useState("signin"); // signin | register
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const isRegister = mode === "register";

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const data = isRegister
        ? await registerAccount({ email, password, name })
        : await signInAccount({ email, password });
      onSignedIn(data.customer);
    } catch (err) {
      setError(err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className={styles.card} aria-labelledby="auth-title">
      <h2 id="auth-title" className={styles.sectionTitle}>
        {isRegister ? "Create an account" : "Sign in"}
      </h2>
      <p className={styles.muted}>
        {isRegister
          ? "See your requests and producer bids on any device."
          : "Sign in to see your requests and producer bids."}
      </p>

      <form className={styles.form} onSubmit={submit}>
        {isRegister ? (
          <div className={styles.field}>
            <label htmlFor="account-name">Name (optional)</label>
            <input id="account-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </div>
        ) : null}
        <div className={styles.field}>
          <label htmlFor="account-email">Email</label>
          <input
            id="account-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="account-password">Password</label>
          <input
            id="account-password"
            type="password"
            required
            minLength={isRegister ? 10 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isRegister ? "new-password" : "current-password"}
          />
          {isRegister ? <span className={styles.muted}>At least 10 characters.</span> : null}
        </div>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <button type="submit" className={styles.primary} disabled={submitting}>
          {submitting ? "Please wait…" : isRegister ? "Create account" : "Sign in"}
        </button>
      </form>

      <p className={styles.toggle}>
        {isRegister ? "Already have an account? " : "New here? "}
        <button
          type="button"
          className={styles.link}
          onClick={() => {
            setError(null);
            setMode(isRegister ? "signin" : "register");
          }}
        >
          {isRegister ? "Sign in" : "Create an account"}
        </button>
      </p>
    </section>
  );
}

function SignedIn({ customer, onSignedOut }) {
  const [list, setList] = useState({ loading: true, requests: [], error: null });
  const [saved, setSaved] = useState(() => readMyRequests());
  const [claiming, setClaiming] = useState(null);
  const [claimError, setClaimError] = useState(null);
  const [signOutError, setSignOutError] = useState(null);

  const load = useCallback(async () => {
    try {
      const { requests } = await listAccountRequests();
      setList({ loading: false, requests, error: null });
    } catch (err) {
      setList({ loading: false, requests: [], error: err.message || "Could not load your requests." });
    }
  }, []);

  // Load the account's requests once on mount. Setting state happens only after
  // the response arrives, never synchronously inside the effect.
  useEffect(() => {
    let cancelled = false;
    listAccountRequests()
      .then(({ requests }) => {
        if (!cancelled) setList({ loading: false, requests, error: null });
      })
      .catch((err) => {
        if (!cancelled) setList({ loading: false, requests: [], error: err.message || "Could not load your requests." });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Requests saved in this browser that the server no longer knows (deleted,
  // or the link is gone) are removed from the list, so the page does not offer them.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const gone = [];
      for (const entry of readMyRequests()) {
        try {
          await getBidsByToken(entry.bidsToken);
        } catch (err) {
          if (err.status === 404) gone.push(entry.bidsToken);
        }
      }
      if (cancelled || gone.length === 0) return;
      gone.forEach(forgetRequest);
      setSaved(readMyRequests());
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const inAccount = new Set(list.requests.map((request) => request.reference));
  const unclaimed = saved.filter((entry) => !inAccount.has(entry.reference));

  const claim = async (entry) => {
    setClaiming(entry.bidsToken);
    setClaimError(null);
    try {
      await claimRequest(entry.bidsToken);
      forgetRequest(entry.bidsToken);
      setSaved(readMyRequests());
      await load();
    } catch (err) {
      // A link the server no longer accepts is removed from this browser's list.
      if (err.status === 404) {
        forgetRequest(entry.bidsToken);
        setSaved(readMyRequests());
      }
      setClaimError(err.message || "Could not save this request. Please try again.");
    } finally {
      setClaiming(null);
    }
  };

  const signOut = async () => {
    setSignOutError(null);
    try {
      await signOutAccount();
      onSignedOut();
    } catch (err) {
      setSignOutError(err.message || "Could not sign out. Please try again.");
    }
  };

  return (
    <>
      <div className={styles.header}>
        <p className={styles.muted}>Signed in as {customer.email}</p>
        <button type="button" className={styles.link} onClick={signOut}>
          Sign out
        </button>
      </div>
      {signOutError ? (
        <p className={styles.error} role="alert">
          {signOutError}
        </p>
      ) : null}

      <AccountRequests list={list} />

      {claimError ? (
        <p className={styles.error} role="alert">
          {claimError}
        </p>
      ) : null}

      <SavedRequests entries={unclaimed} claiming={claiming} onClaim={claim} />
    </>
  );
}

/** The signed-in customer's requests from the server: loading, error, empty, or the list. */
function AccountRequests({ list }) {
  return (
    <section className={styles.section} aria-labelledby="account-requests-title">
      <h2 id="account-requests-title" className={styles.sectionTitle}>Your requests</h2>

      {list.loading ? <p className={styles.muted}>Loading your requests…</p> : null}
      {list.error ? (
        <p className={styles.error} role="alert">
          {list.error}
        </p>
      ) : null}

      {!list.loading && !list.error && list.requests.length === 0 ? (
        <div className={styles.empty}>
          <p>You have no requests yet.</p>
          <Link className={styles.action} to="/products">
            Browse products
          </Link>
        </div>
      ) : null}

      {list.requests.length > 0 ? (
        <ul className={styles.list}>
          {list.requests.map((request) => (
            <li key={request.reference} className={styles.row}>
              <div>
                <p className={styles.reference}>{request.reference}</p>
                <p className={styles.meta}>
                  Submitted {formatDate(request.createdAt)} · {request.itemCount} item
                  {request.itemCount === 1 ? "" : "s"} · {request.totalQuantity} pieces
                  {request.chosenProducer ? ` · Chosen: ${request.chosenProducer}` : ""}
                </p>
              </div>
              <p className={styles.status}>{customerStatusLabel(request.status, request.bidCount ?? 0)}</p>
              <Link className={styles.action} to={`/account/requests/${encodeURIComponent(request.reference)}`}>
                View
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Requests sent from this browser that are not in the account yet. */
function SavedRequests({ entries, claiming, onClaim }) {
  if (entries.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="saved-requests-title">
      <h2 id="saved-requests-title" className={styles.sectionTitle}>Saved in this browser</h2>
      <p className={styles.muted}>These requests were sent from this browser but are not in your account yet.</p>
      <ul className={styles.list}>
        {entries.map((entry) => (
          <li key={entry.bidsToken} className={styles.row}>
            <div>
              <p className={styles.reference}>{entry.reference}</p>
              <p className={styles.meta}>Submitted {formatDate(entry.savedAt)}</p>
            </div>
            <button
              type="button"
              className={styles.action}
              onClick={() => onClaim(entry)}
              disabled={claiming === entry.bidsToken}
            >
              {claiming === entry.bidsToken ? "Saving…" : "Save to my account"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
