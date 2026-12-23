const MINUTE_MS = 60_000;
const CHART_MINUTES = 60;
const ACTIVE_MS = 5 * MINUTE_MS;
const ERROR_MS = 24 * 60 * MINUTE_MS;
const MAX_ACTIVE = 13_000;
const MAX_ERRORS = 2_000;
const MAX_PAGE_VISITS = 2_000;
const MAX_COUNTERS_PER_MINUTE = 500;
const MAX_WEBSITE_IDS_PER_MINUTE = 500;

type WebsiteActivity = { users: Set<string>; visitors: Set<string> };
type Minute = WebsiteActivity & { calls: Map<string, { appId: string; endpoint: string; count: number }> };
type ActiveUser = { appId: string; userGuid: string; lastSeen: number };
type PageVisit = { kind: keyof WebsiteActivity; id: string; page: string; at: number };
type ActivityError = {
  at: number;
  requestId: string;
  endpoint: string;
  appId?: string;
  userGuid?: string;
  status: number;
  code?: string;
  detail: string;
  exception?: string;
};

function createActivity() {
  const minutes = new Map<number, Minute>();
  const active = new Map<string, ActiveUser>();
  const apps = new Map<string, { name: string; lastSeen: number }>();
  const errors = new Map<number, ActivityError>();
  const pageVisits = new Map<string, PageVisit>();
  let errorId = 0;

  function prune(now: number) {
    const oldestMinute = Math.floor(now / MINUTE_MS) - CHART_MINUTES + 1;
    for (const minute of minutes.keys()) {
      if (minute < oldestMinute) minutes.delete(minute);
    }
    for (const [key, user] of active) {
      if (user.lastSeen > now - ACTIVE_MS) break;
      active.delete(key);
    }
    for (const [appId, app] of apps) {
      if (app.lastSeen > now - CHART_MINUTES * MINUTE_MS) break;
      apps.delete(appId);
    }
    for (const [key, error] of errors) {
      if (error.at > now - ERROR_MS) break;
      errors.delete(key);
    }
    for (const [key, visit] of pageVisits) {
      if (visit.at > now - CHART_MINUTES * MINUTE_MS) break;
      pageVisits.delete(key);
    }
  }

  setInterval(() => prune(Date.now()), MINUTE_MS).unref();
  return { minutes, active, apps, errors, pageVisits, prune, nextErrorId: () => ++errorId };
}

const processState = globalThis as typeof globalThis & {
  siteActivityWithPages?: ReturnType<typeof createActivity>;
};

// The standalone Node server runs middleware and the dashboard in the same process.
const activity = (processState.siteActivityWithPages ??= createActivity());

export function isSiteActivityRequest(pathname: string, headers: Headers) {
  return (
    pathname !== "/site-activity" &&
    pathname !== "/site-activity/" &&
    !pathname.startsWith("/api/health/") &&
    !pathname.startsWith("/_next/") &&
    !/\.[^/]+$/.test(pathname) &&
    !headers.has("next-router-prefetch") &&
    headers.get("purpose") !== "prefetch" &&
    headers.get("sec-purpose") !== "prefetch"
  );
}

function getMinute(now: number) {
  const key = Math.floor(now / MINUTE_MS);
  let minute = activity.minutes.get(key);
  if (!minute) {
    activity.prune(now);
    minute = { users: new Set(), visitors: new Set(), calls: new Map() };
    activity.minutes.set(key, minute);
  }
  return minute;
}

export function recordSiteActivity(kind: keyof WebsiteActivity, id: string, page?: string) {
  const now = Date.now();
  const ids = getMinute(now)[kind];
  if (ids.size < MAX_WEBSITE_IDS_PER_MINUTE) ids.add(id);
  if (!page) return;

  const key = `${Math.floor(now / MINUTE_MS)}:${kind}:${id}:${page}`;
  activity.pageVisits.delete(key);
  if (activity.pageVisits.size >= MAX_PAGE_VISITS) {
    const oldest = activity.pageVisits.keys().next().value;
    if (oldest !== undefined) activity.pageVisits.delete(oldest);
  }
  activity.pageVisits.set(key, { kind, id, page, at: now });
}

export function recordAppActivity(appId: string, endpoint: string, userGuid: string, appName?: string) {
  const now = Date.now();
  const minute = getMinute(now);
  const counterKey = `${appId}:${endpoint}`;
  const counter = minute.calls.get(counterKey);
  if (counter) {
    counter.count++;
  } else if (minute.calls.size < MAX_COUNTERS_PER_MINUTE) {
    minute.calls.set(counterKey, { appId, endpoint, count: 1 });
  }

  if (appName && (activity.apps.has(appId) || activity.apps.size < CHART_MINUTES * MAX_COUNTERS_PER_MINUTE)) {
    activity.apps.delete(appId);
    activity.apps.set(appId, { name: appName, lastSeen: now });
  }

  const activeKey = `${appId}:${userGuid}`;
  activity.active.delete(activeKey);
  if (activity.active.size >= MAX_ACTIVE) {
    const oldest = activity.active.keys().next().value;
    if (oldest !== undefined) activity.active.delete(oldest);
  }
  activity.active.set(activeKey, { appId, userGuid, lastSeen: now });
}

export function recordSiteActivityError(error: Omit<ActivityError, "at">) {
  if (activity.errors.size >= MAX_ERRORS) {
    const oldest = activity.errors.keys().next().value;
    if (oldest !== undefined) activity.errors.delete(oldest);
  }
  activity.errors.set(activity.nextErrorId(), {
    ...error,
    at: Date.now(),
    requestId: error.requestId.slice(0, 128),
    endpoint: error.endpoint.slice(0, 160),
    detail: error.detail.slice(0, 240),
    exception: error.exception?.slice(0, 80),
  });
}

export function getSiteActivity(
  filters: { appId?: string; endpoint?: string; userGuid?: string; errorSearch?: string; websiteUser?: string; pageSearch?: string },
  access: { appIds: ReadonlySet<string>; errorAppIds: ReadonlySet<string> } | null,
) {
  const now = Date.now();
  activity.prune(now);
  const currentMinute = Math.floor(now / MINUTE_MS);
  const apps = new Map<string, string>();
  const endpoints = new Set<string>();
  const rows = Array.from({ length: CHART_MINUTES }, (_, index) => {
    const minute = currentMinute - CHART_MINUTES + 1 + index;
    const bucket = activity.minutes.get(minute);
    let calls = 0;
    for (const entry of bucket?.calls.values() ?? []) {
      if (access && !access.appIds.has(entry.appId)) continue;
      apps.set(entry.appId, activity.apps.get(entry.appId)?.name ?? entry.appId);
      endpoints.add(entry.endpoint);
      if ((!filters.appId || entry.appId === filters.appId) &&
          (!filters.endpoint || entry.endpoint === filters.endpoint)) {
        calls += entry.count;
      }
    }
    return {
      minute: minute * MINUTE_MS,
      calls,
      users: access ? 0 : bucket?.users.size ?? 0,
      visitors: access ? 0 : bucket?.visitors.size ?? 0,
    };
  });

  const active = access ? [] : [...activity.active.values()].reverse()
    .filter((user) => !filters.appId || user.appId === filters.appId)
    .slice(0, 100)
    .map((user) => ({ ...user, appName: activity.apps.get(user.appId)?.name ?? user.appId }));
  const errorSearch = filters.errorSearch?.trim().toLowerCase();
  const errors = [...activity.errors.entries()].reverse()
    .filter(([, error]) => !access || (error.appId !== undefined && access.errorAppIds.has(error.appId)))
    .filter(([, error]) => !filters.appId || error.appId === filters.appId)
    .filter(([, error]) => !filters.userGuid || error.userGuid === filters.userGuid)
    .filter(([, error]) => !errorSearch || [error.code, error.exception, error.detail]
      .some((value) => value?.toLowerCase().includes(errorSearch)))
    .slice(0, 100)
    .map(([id, error]) => ({ id, ...error }));

  const pageSearch = filters.pageSearch?.trim().toLowerCase();
  const pageVisits = access ? [] : [...activity.pageVisits.entries()].reverse()
    .filter(([, visit]) => !filters.websiteUser || visit.id === filters.websiteUser)
    .filter(([, visit]) => !pageSearch || visit.page.toLowerCase().includes(pageSearch))
    .slice(0, 100)
    .map(([key, visit]) => ({ key, ...visit }));

  return { rows, apps: [...apps], endpoints: [...endpoints].sort(), active, errors, pageVisits };
}
