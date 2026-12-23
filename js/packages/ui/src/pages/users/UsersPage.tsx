import { FilterPanel } from "../../ui/FilterPanel";
import { UserRound } from "lucide-react";
import { userDoc, type UserRow } from "@wizeworks/lens-core/internal";
import { usePageModel } from "../../data/models";
import { fmtAgo, fmtCount, fmtMs, fmtPct } from "../../format";
import { decodeParam, navigate, userHref, useRoute } from "../../routes";
import { ExportButton } from "../../ui/ExportButton";
import { UserSearch } from "./UserSearch";
import { ModelState } from "../../ui/ModelState";
import { Empty, PageHeader, Panel } from "../../ui/Panel";
import { type Column } from "../../ui/Table";
import { GroupTaggedTable } from "../../ui/TaggedTable";
import { UserPage } from "./UserPage";

export const USER_COLUMNS: Column<UserRow>[] = [
  { key: "user", header: "User", cell: (u) => <span className="wl-cell-icon"><UserRound aria-hidden="true" />{u.name ?? u.user}{u.name && <span className="wl-muted wl-mono wl-user-id">{u.user}</span>}</span> },
  { key: "requests", header: "Requests", num: true, sort: true, cell: (u) => fmtCount(u.requests) },
  { key: "errors", header: "Failed", num: true, sort: true, cell: (u) => (u.errors ? <span className="wl-text-error">{fmtCount(u.errors)}</span> : "0") },
  { key: "rate", header: "Error Rate", num: true, sort: true, cell: (u) => (u.errorRate === null ? "–" : fmtPct(u.errorRate)) },
  { key: "avg", header: "Average", num: true, sort: true, cell: (u) => fmtMs(u.avgMs) },
  { key: "p95", header: "p95", num: true, cell: (u) => fmtMs(u.p95Ms) },
  { key: "last", header: "Last Seen", className: "wl-nowrap", sort: true, cell: (u) => fmtAgo(u.lastSeenMs) },
];

function AllUsers() {
  const { model: m, loading, error } = usePageModel("users");
  const q = useRoute().query.get("q") ?? "";
  return (
    <>
      <PageHeader title="Users" subtitle="Signed-in users (enduser.id): who uses the app most, and who runs into failures and slow requests." />
      <ModelState model={m} loading={loading} error={error} what="users" />
      {m && (
        <Panel title={`Users (${fmtCount(m.total)})`} flush action={<ExportButton page="users" disabled={m.total === 0} />}>
          <FilterPanel>
            <UserSearch value={q} />
          </FilterPanel>
          <GroupTaggedTable group="users" docOf={(u) => userDoc(u.user)} tagged="user" columns={USER_COLUMNS} rows={m.users} served={{ info: m.paging, noun: "users" }} rowKey={(u) => u.user} onRowClick={(u) => navigate(userHref(u.user))} empty={<Empty title={q ? "No user matches" : "No signed-in users in this range"}>Send the user's id as <code>enduser.id</code>, and a name as <code>user.full_name</code> if you like, to see them here.</Empty>} />
        </Panel>
      )}
    </>
  );
}

/** Every signed-in user, or one user's page at `#/users/<id>`. */
export function UsersPage() {
  const [id] = useRoute().params;
  return id ? <UserPage key={id} user={decodeParam(id)} /> : <AllUsers />;
}
