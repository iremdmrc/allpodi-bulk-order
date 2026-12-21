import styles from "./Logo.module.css";

/**
 * The allpodify logo, copied from allpodify.com at the project owner's
 * request (see public/images/brand/SOURCE.txt). `tone="dark"` puts it on
 * a white tile so it reads on dark surfaces such as the footer.
 */
export default function Logo({ tone = "light", size = 56 }) {
  return (
    <span className={`${styles.logo} ${tone === "dark" ? styles.onDark : ""}`}>
      <img
        src="/images/brand/allpodify-logo.png"
        alt="allpodify"
        style={{ height: `${size}px` }}
        className={styles.image}
        decoding="async"
      />
    </span>
  );
}
