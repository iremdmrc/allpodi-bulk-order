import { Link } from "react-router-dom";
import { announcementBar, businessConfig } from "../../data/siteConfig";
import { buildWhatsAppUrl } from "../../utils/whatsapp";
import { track } from "../../analytics/track";
import styles from "./AnnouncementBar.module.css";

const CONTACT_MESSAGE = "Hi Allpodi, I'd like to know more about bulk/custom orders.";
const whatsappUrl = buildWhatsAppUrl(businessConfig.whatsappNumber, CONTACT_MESSAGE);

export default function AnnouncementBar() {
  return (
    <div className={styles.bar}>
      <div className={`container ${styles.inner}`}>
        <span className={`${styles.item} ${styles.bulk}`}>{announcementBar.bulkLabel}</span>

        <span className={`${styles.divider} ${styles.dividerBulk}`} aria-hidden="true" />

        {businessConfig.phoneDisplay ? (
          <>
            <a
              className={`${styles.item} ${styles.contact}`}
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Call or WhatsApp Allpodi at ${businessConfig.phoneDisplay}`}
              onClick={() => track("WHATSAPP_CLICK", { metadata: { context: "announcement_bar" } })}
            >
              Call / WhatsApp: {businessConfig.phoneDisplay}
            </a>

            <span className={styles.divider} aria-hidden="true" />
          </>
        ) : null}

        <Link className={`${styles.item} ${styles.sample}`} to={announcementBar.sampleCta.to}>
          <span className={styles.sampleFull}>{announcementBar.sampleCta.label}</span>
          <span className={styles.sampleShort}>{announcementBar.sampleCta.labelShort}</span>
        </Link>
      </div>
    </div>
  );
}
