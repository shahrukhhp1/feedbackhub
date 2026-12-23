import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAccessibleAppIds, getUserAppRole } from "@/server/auth/app-access";
import { getSession } from "@/server/auth/session";
import { getSiteActivity } from "@/server/site-activity";
import { RefreshButton } from "./refresh-button";

const selectClass = "h-9 rounded-md border border-gray-200 bg-white px-2 text-sm";

function formatTime(ms: number) {
  return new Date(ms).toISOString().slice(11, 16);
}

function ActivityChart({
  title,
  rows,
  website = false,
}: {
  title: string;
  rows: ReturnType<typeof getSiteActivity>["rows"];
  website?: boolean;
}) {
  const max = Math.max(1, ...rows.map((row) => website ? Math.max(row.users, row.visitors) : row.calls));

  return (
    <section className="space-y-2 rounded-lg border bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="text-xs text-gray-500">Scale 0–{max} per minute</span>
      </div>
      {website && (
        <p className="text-xs text-gray-600">
          <span className="text-blue-700">■ Signed-in users</span>
          {" · "}
          <span className="text-teal-700">■ Visitors</span>
        </p>
      )}
      <div className="flex h-32 items-end gap-px border-b border-gray-200" aria-label={title}>
        {rows.map((row) => {
          const label = website
            ? `${formatTime(row.minute)} UTC, ${row.users} signed-in users, ${row.visitors} visitors`
            : `${formatTime(row.minute)} UTC, ${row.calls} calls`;
          return (
            <div key={row.minute} className="flex h-full min-w-0 flex-1 items-end" title={label} role="img" aria-label={label}>
              <span className="flex-1 bg-blue-600" style={{ height: `${100 * (website ? row.users : row.calls) / max}%` }} />
              {website && <span className="flex-1 bg-teal-600" style={{ height: `${100 * row.visitors / max}%` }} />}
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-xs text-gray-500">
        <span>{formatTime(rows[0].minute)} UTC</span>
        <span>Now</span>
      </div>
    </section>
  );
}

export default async function SiteActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session?.user || session.user.disabledAt || session.user.mustChangePassword) {
    notFound();
  }

  const { id, role } = session.user;
  const globalRole = role ?? "viewer";
  const appIds = await getAccessibleAppIds(id, globalRole);
  const query = await searchParams;
  const requestedAppId = typeof query.app === "string" ? query.app : undefined;
  if (requestedAppId && appIds && !appIds.includes(requestedAppId)) notFound();

  const errorAppIds = new Set<string>();
  if (appIds) {
    const selectedAppIds = requestedAppId ? [requestedAppId] : appIds;
    await Promise.all(selectedAppIds.map(async (appId) => {
      const appRole = await getUserAppRole(id, globalRole, appId);
      if (appRole === "admin" || appRole === "developer") errorAppIds.add(appId);
    }));
  }

  const isSuperadmin = appIds === null;
  const canSeeErrors = isSuperadmin || errorAppIds.size > 0;
  const filters = {
    appId: requestedAppId,
    endpoint: typeof query.endpoint === "string" ? query.endpoint : undefined,
    userGuid: typeof query.guid === "string" ? query.guid.trim() : undefined,
    errorSearch: typeof query.error === "string" ? query.error.slice(0, 160) : undefined,
    websiteUser: isSuperadmin && typeof query.websiteUser === "string" ? query.websiteUser.trim().slice(0, 128) : undefined,
    pageSearch: isSuperadmin && typeof query.page === "string" ? query.page.slice(0, 160) : undefined,
  };
  const { rows, apps, endpoints, active, errors, pageVisits } = getSiteActivity(
    filters,
    appIds ? { appIds: new Set(appIds), errorAppIds } : null,
  );

  return (
    <section className="space-y-5">
      <div className="flex justify-end">
        <RefreshButton />
      </div>
      <form className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          App
          <select name="app" className={selectClass} defaultValue={filters.appId ?? ""}>
            <option value="">All apps</option>
            {apps.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          API
          <select name="endpoint" className={selectClass} defaultValue={filters.endpoint ?? ""}>
            <option value="">All APIs</option>
            {endpoints.map((endpoint) => <option key={endpoint}>{endpoint}</option>)}
          </select>
        </label>
        {canSeeErrors && <label className="grid gap-1 text-sm">
          Error user GUID
          <input name="guid" className={selectClass} defaultValue={filters.userGuid} maxLength={128} />
        </label>}
        {canSeeErrors && <label className="grid gap-1 text-sm">
          Search errors
          <input type="search" name="error" className={selectClass} defaultValue={filters.errorSearch} maxLength={160} />
        </label>}
        {isSuperadmin && <>
          <label className="grid gap-1 text-sm">
            Website user or visitor ID
            <input name="websiteUser" className={selectClass} defaultValue={filters.websiteUser} maxLength={128} />
          </label>
          <label className="grid gap-1 text-sm">
            Page path
            <input type="search" name="page" className={selectClass} defaultValue={filters.pageSearch} maxLength={160} />
          </label>
        </>}
        <Button type="submit" variant="outline">Apply filters</Button>
      </form>
      <ActivityChart title="App API calls · last hour" rows={rows} />
      {isSuperadmin && <ActivityChart title="Website activity · last hour" rows={rows} website />}

      {isSuperadmin && <section className="space-y-2">
        <h2 className="text-sm font-semibold">Website pages · last hour</h2>
        {pageVisits.length === 0 ? <p className="text-sm text-gray-500">No matching page visits.</p> : (
          <>
            <p className="text-xs text-gray-500">Showing up to 100 matching visits, newest first.</p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time (UTC)</TableHead><TableHead>Visitor type</TableHead>
                  <TableHead>User or visitor ID</TableHead><TableHead>Page</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageVisits.map((visit) => (
                  <TableRow key={visit.key}>
                    <TableCell>{formatTime(visit.at)}</TableCell>
                    <TableCell>{visit.kind === "users" ? "Signed-in user" : "Anonymous visitor"}</TableCell>
                    <TableCell>{visit.id}</TableCell><TableCell>{visit.page}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </section>}

      {isSuperadmin && <section className="space-y-2">
        <h2 className="text-sm font-semibold">Active in the last 5 minutes</h2>
        {active.length === 0 ? <p className="text-sm text-gray-500">No active app users.</p> : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>App</TableHead><TableHead>User GUID</TableHead><TableHead>Last seen (UTC)</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {active.map((user) => (
                <TableRow key={`${user.appId}:${user.userGuid}`}>
                  <TableCell>{user.appName}</TableCell><TableCell>{user.userGuid}</TableCell><TableCell>{formatTime(user.lastSeen)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>}

      {canSeeErrors && <section className="space-y-2">
        <h2 className="text-sm font-semibold">API errors · last 24 hours</h2>
        {errors.length === 0 ? <p className="text-sm text-gray-500">No matching API errors.</p> : (
          <>
            <p className="text-xs text-gray-500">Showing up to 100 matching errors, newest first.</p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time (UTC)</TableHead><TableHead>User GUID</TableHead><TableHead>API</TableHead>
                  <TableHead>Error detail</TableHead><TableHead>Exception</TableHead><TableHead>Request ID</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {errors.map((error) => (
                  <TableRow key={error.id}>
                    <TableCell>{new Date(error.at).toISOString().slice(0, 16).replace("T", " ")}</TableCell>
                    <TableCell>{error.userGuid ?? "—"}</TableCell><TableCell>{error.endpoint}</TableCell>
                    <TableCell>{error.status} {error.code} {error.detail}</TableCell>
                    <TableCell>{error.exception ?? "—"}</TableCell>
                    <TableCell>{error.requestId}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </section>}
    </section>
  );
}
