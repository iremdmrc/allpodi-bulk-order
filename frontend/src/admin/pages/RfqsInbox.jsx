import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as rfqsApi from "../api/rfqs";
import * as staffApi from "../api/staff";
import { useAdminAuth } from "../context/useAdminAuth";
import { useUrlFilters } from "../utils/useUrlFilters";
import PeriodSelect from "../components/PeriodSelect";
import StatusBadge from "../components/StatusBadge";
import styles from "../components/adminTable.module.css";
import { formatDate, formatDateTime } from "../utils/datetime";

const RFQ_STATUSES = [
  "NEW",
  "IN_PROGRESS",
  "PENDING_BIDS",
  "SENT_TO_PRODUCER",
  "QUOTED",
  "NEGOTIATING",
  "WON",
  "LOST",
  "CANCELLED",
];
const SOURCE_TYPES = [
  "HEADER_QUOTE",
  "PDP",
  "CUSTOMIZATION_STUDIO",
  "CORPORATE_GIFTING",
  "KIT_BUILDER",
  "SOLUTION",
  "CONTACT",
  "ABOUT",
  "OTHER",
];

function formatMoney(value) {
  if (value == null) return "—";
  return `$${Number(value).toLocaleString("en-US")}`;
}

export default function RfqsInbox() {
  const { staffUser } = useAdminAuth();
  const { value, patch } = useUrlFilters();
  const [rfqs, setRfqs] = useState([]);
  const [staff, setStaff] = useState([]);
  const [total, setTotal] = useState(0);
  const [loadStatus, setLoadStatus] = useState("loading");
  const limit = 20;

  // Filters live in the URL so dashboard deep-links + Back button work.
  const status = value("status");
  const source = value("source");
  const assignedTo = value("assignedTo");
  const search = value("search");
  const dateFrom = value("dateFrom");
  const dateTo = value("dateTo");
  const period = value("period", "30d");
  const page = Number(value("page", "1")) || 1;
  const setFilter = (updates) => patch({ ...updates, page: null });

  useEffect(() => {
    staffApi.listStaff().then(({ staff: list }) => setStaff(list)).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    rfqsApi
      .listRfqs({
        page,
        limit,
        status: status || undefined,
        source: source || undefined,
        assignedTo: assignedTo || undefined,
        search: search || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        period,
      })
      .then(({ rfqs: list, total: count }) => {
        if (cancelled) return;
        setRfqs(list);
        setTotal(count);
        setLoadStatus("ready");
      })
      .catch(() => !cancelled && setLoadStatus("error"));
    return () => {
      cancelled = true;
    };
  }, [page, status, source, assignedTo, search, dateFrom, dateTo, period]);

  const pages = Math.max(1, Math.ceil(total / limit));
  const dateFilterActive = Boolean(dateFrom || dateTo);

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>RFQs</h1>
        <span className={styles.pageMeta}>{total} total</span>
      </div>

      <div className={styles.filters}>
        <input
          type="search"
          placeholder="Search reference, name, phone, email, company…"
          value={search}
          onChange={(event) => setFilter({ search: event.target.value })}
        />
        <select value={status} onChange={(event) => setFilter({ status: event.target.value })}>
          <option value="">All statuses</option>
          {RFQ_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select value={source} onChange={(event) => setFilter({ source: event.target.value })}>
          <option value="">All sources</option>
          {SOURCE_TYPES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select value={assignedTo} onChange={(event) => setFilter({ assignedTo: event.target.value })}>
          <option value="">Anyone</option>
          <option value="unassigned">Unassigned</option>
          {staffUser ? <option value={staffUser.id}>Assigned to me</option> : null}
          {staff
            .filter((member) => member.id !== staffUser?.id)
            .map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
        </select>
        {dateFilterActive ? (
          <button type="button" className={styles.clearChip} onClick={() => setFilter({ dateFrom: null, dateTo: null })}>
            Created {dateFrom ? formatDate(dateFrom) : "…"} – {dateTo ? formatDate(dateTo) : "now"} ✕
          </button>
        ) : null}
        <PeriodSelect
          value={period}
          disabled={dateFilterActive}
          onChange={(p) => setFilter({ period: p === "30d" ? null : p })}
        />
      </div>

      <div className={styles.tableWrap}>
        {loadStatus === "loading" ? (
          <p className={styles.empty}>Loading…</p>
        ) : loadStatus === "error" ? (
          <p className={styles.empty}>Couldn&rsquo;t load RFQs.</p>
        ) : rfqs.length === 0 ? (
          <p className={styles.empty}>No RFQs match these filters.</p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Reference</th>
                <th>Customer</th>
                <th>Company</th>
                <th>Source</th>
                <th>Products</th>
                <th>Estimate</th>
                <th>Status</th>
                <th>Assigned To</th>
                <th>Created</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rfqs.map((rfq) => (
                <tr key={rfq.id}>
                  <td>
                    <Link className={styles.rowLink} to={`/admin/rfqs/${rfq.id}`}>
                      {rfq.reference}
                    </Link>
                  </td>
                  <td>
                    {rfq.contactName}
                    <br />
                    <span className={styles.muted}>{rfq.contactPhone}</span>
                  </td>
                  <td className={styles.muted}>{rfq.companyName || "—"}</td>
                  <td className={styles.muted}>{rfq.sourceType}</td>
                  <td>
                    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                      {rfq.thumbnailUrl ? (
                        <img
                          src={rfq.thumbnailUrl}
                          alt="Design"
                          width={40}
                          height={40}
                          style={{ objectFit: "contain", border: "1px solid #e5e7eb", borderRadius: 4, background: "#fff", flexShrink: 0 }}
                        />
                      ) : null}
                      <div>
                        {rfq.productSummary || `${rfq.itemCount ?? 0} item(s)`}
                        {rfq.totalQuantity ? <div className={styles.muted}>{rfq.totalQuantity} pieces</div> : null}
                        {rfq.sizeTotals?.length ? (
                          <div className={styles.muted}>
                            Sizes: {rfq.sizeTotals.map(({ size, count }) => `${size} × ${count}`).join(" · ")}
                          </div>
                        ) : null}
                        {rfq.printAreas?.length ? (
                          <div className={styles.muted}>Print areas: {rfq.printAreas.join(", ")}</div>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td>{formatMoney(rfq.estimatedTotal)}</td>
                  <td>
                    <StatusBadge status={rfq.status} />
                  </td>
                  <td className={styles.muted}>{rfq.assignedTo?.name || "Unassigned"}</td>
                  <td className={styles.muted}>{formatDateTime(rfq.createdAt)}</td>
                  <td>
                    <Link className={styles.actionLink} to={`/admin/rfqs/${rfq.id}`}>
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {pages > 1 ? (
        <div className={styles.pager}>
          <button type="button" disabled={page <= 1} onClick={() => patch({ page: page - 1 })}>
            Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button type="button" disabled={page >= pages} onClick={() => patch({ page: page + 1 })}>
            Next
          </button>
        </div>
      ) : null}
    </div>
  );
}
