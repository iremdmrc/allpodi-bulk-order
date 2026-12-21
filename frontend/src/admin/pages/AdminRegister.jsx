import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAdminAuth } from "../context/useAdminAuth";
import { registerStaff } from "../api/auth";
import styles from "./AdminLogin.module.css";

/**
 * Creates an ADMIN account with the invite code. On success it signs the new
 * admin straight in, using the same login route as the sign-in page.
 */
export default function AdminRegister() {
  const { login } = useAdminAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    document.title = "Create admin account — Allpodi Admin";
  }, []);

  const onSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await registerStaff({ name, email, password, inviteCode });
      await login(email, password);
      navigate("/admin/rfqs", { replace: true });
    } catch (err) {
      setError(err.message || "Could not create the account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <form className={styles.card} onSubmit={onSubmit}>
        <p className={styles.brand}>Allpodi Admin</p>
        <h1 className={styles.title}>Create admin account</h1>

        <label className={styles.field}>
          <span>Name</span>
          <input
            type="text"
            required
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <label className={styles.field}>
          <span>Email</span>
          <input
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>

        <label className={styles.field}>
          <span>Password (at least 10 characters)</span>
          <input
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>

        <label className={styles.field}>
          <span>Invite code</span>
          <input
            type="password"
            required
            autoComplete="off"
            value={inviteCode}
            onChange={(event) => setInviteCode(event.target.value)}
          />
        </label>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <button type="submit" className={styles.submit} disabled={submitting}>
          {submitting ? "Creating account…" : "Create account"}
        </button>

        <p className={styles.altLink}>
          Already have an account? <Link to="/admin/login">Sign in</Link>
        </p>
      </form>
    </div>
  );
}
