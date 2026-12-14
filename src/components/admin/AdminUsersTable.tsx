"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { adminListUsers, type AdminUserSort, type AdminUserSummary } from "../../game/adminApi";
import { formatDateOnly, formatDateTimeFull, formatDuration } from "../adminFormat";

interface AdminUsersTableProps {
  client: SupabaseClient;
  onSelectUser: (userId: string) => void;
}

const SORT_OPTIONS: { value: AdminUserSort; label: string }[] = [
  { value: "created_desc", label: "Newest registered" },
  { value: "created_asc", label: "Oldest registered" },
  { value: "activity_desc", label: "Most recent activity" },
  { value: "sessions_desc", label: "Most sessions" },
  { value: "duration_desc", label: "Longest practice time" },
  { value: "last_signin_desc", label: "Most recent sign-in" },
];

const PAGE_SIZES = [25, 50] as const;

export function AdminUsersTable({ client, onSelectUser }: AdminUsersTableProps) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [provider, setProvider] = useState<string>("");
  const [sort, setSort] = useState<AdminUserSort>("created_desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  // any filter change resets to page 1 and marks the table as loading;
  // all of these run in event/timeout callbacks, never synchronously in an effect
  const applyFilters = (next: {
    search?: string;
    provider?: string;
    sort?: AdminUserSort;
    pageSize?: number;
  }) => {
    if (next.search !== undefined) setDebouncedSearch(next.search);
    if (next.provider !== undefined) setProvider(next.provider);
    if (next.sort !== undefined) setSort(next.sort);
    if (next.pageSize !== undefined) setPageSize(next.pageSize);
    setPage(1);
    setLoading(true);
    setError(null);
  };

  // debounce search input
  useEffect(() => {
    const id = window.setTimeout(() => {
      const next = search.trim();
      if (next !== debouncedSearch) applyFilters({ search: next });
    }, 300);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    const id = ++requestId.current;
    let alive = true;
    adminListUsers(client, {
      page,
      pageSize,
      search: debouncedSearch || undefined,
      provider: provider || null,
      sort,
    }).then((res) => {
      if (!alive || id !== requestId.current) return;
      if (res.error || !res.data) {
        setError(res.error ?? "Failed to load users.");
        setUsers([]);
        setTotal(0);
      } else {
        setUsers(res.data.users);
        setTotal(res.data.total);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [client, page, pageSize, debouncedSearch, provider, sort]);

  const goToPage = (next: number) => {
    setLoading(true);
    setError(null);
    setPage(next);
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <section className="admin-card admin-users" aria-label="Registered users">
      <div className="admin-filters">
        <label className="admin-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search email, name, or user ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search users"
          />
        </label>
        <select
          className="admin-select"
          value={provider}
          onChange={(e) => applyFilters({ provider: e.target.value })}
          aria-label="Filter by provider"
        >
          <option value="">All providers</option>
          <option value="google">Google</option>
          <option value="email">Email</option>
        </select>
        <select
          className="admin-select"
          value={sort}
          onChange={(e) => applyFilters({ sort: e.target.value as AdminUserSort })}
          aria-label="Sort users"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          className="admin-select admin-select--size"
          value={pageSize}
          onChange={(e) => applyFilters({ pageSize: Number(e.target.value) })}
          aria-label="Users per page"
        >
          {PAGE_SIZES.map((s) => (
            <option key={s} value={s}>
              {s} / page
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Email</th>
              <th>Provider</th>
              <th>Joined</th>
              <th>Last sign-in</th>
              <th>Last game</th>
              <th>Sessions</th>
              <th>Practice time</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={9} className="admin-muted">
                  Loading users…
                </td>
              </tr>
            )}
            {!loading && users.length === 0 && (
              <tr>
                <td colSpan={9} className="admin-muted">
                  {debouncedSearch || provider ? "No users match the filters." : "No users yet."}
                </td>
              </tr>
            )}
            {!loading &&
              users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <button type="button" className="admin-link" onClick={() => onSelectUser(u.id)}>
                      {u.display_name ?? "Unnamed user"}
                    </button>
                    <span className="admin-sub">{u.id.slice(0, 8)}…</span>
                  </td>
                  <td>
                    {u.email ?? "—"}
                    {u.email_confirmed_at && <span className="admin-sub">verified</span>}
                  </td>
                  <td>{u.provider ?? "—"}</td>
                  <td>{formatDateOnly(u.created_at)}</td>
                  <td>{u.last_sign_in_at ? formatDateTimeFull(u.last_sign_in_at) : "Never"}</td>
                  <td>{u.last_session_at ? formatDateTimeFull(u.last_session_at) : "—"}</td>
                  <td>{u.session_count}</td>
                  <td>{formatDuration(u.total_duration_ms)}</td>
                  <td>
                    {u.progress_synced ? (
                      <span className="admin-badge">Synced</span>
                    ) : (
                      <span className="admin-badge admin-badge--muted">Local only</span>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <div className="admin-pager">
        <span className="admin-muted">
          {total === 0
            ? "0 users"
            : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}`}
        </span>
        <div className="admin-pager__buttons">
          <button
            type="button"
            className="btn-secondary tactile"
            disabled={page <= 1 || loading}
            onClick={() => goToPage(Math.max(1, page - 1))}
            aria-label="Previous page"
          >
            <ChevronLeft size={16} aria-hidden="true" /> Prev
          </button>
          <span className="admin-muted">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn-secondary tactile"
            disabled={page >= totalPages || loading}
            onClick={() => goToPage(page + 1)}
            aria-label="Next page"
          >
            Next <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
