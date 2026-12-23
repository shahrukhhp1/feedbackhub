import { SERVICE_ERROR_MESSAGE } from "@/lib/error-messages";
import type { ApiErrorResponse } from "@/shared/contracts/api";
import type {
  Answer,
  App,
  AppUsage,
  AppMember,
  AppMembersResponse,
  AuditLogEntry,
  ConversationDetailResponse,
  DashboardOverview,
  HealthStatus,
  InboxConversation,
  Installation,
  Message,
  Organization,
  OrganizationApp,
  OrganizationTeam,
  PaginatedResult,
  Question,
  TeamUser,
} from "@/lib/admin-types";
import type { PromotionDetailsInput } from "@/server/validation/promotions";
import type { SearchAnswersInput } from "@/server/validation/admin";
import type { Role, AppMemberRole, OrganizationMemberRole } from "@/shared/constants";

export class AdminApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public requestId?: string,
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

async function adminFetch<T>(path: string, options?: RequestInit, acceptedStatus?: number): Promise<T> {
  const res = await fetch(path, {
    ...options,
    headers: {
      ...(options?.body ? { "Content-Type": "application/json" } : {}),
      ...options?.headers,
    },
    credentials: "include",
  }).catch(() => {
    throw new AdminApiError("INTERNAL_ERROR", SERVICE_ERROR_MESSAGE);
  });

  if (!res.ok && res.status !== acceptedStatus) {
    const body = (await res.json().catch(() => null)) as ApiErrorResponse | null;
    throw new AdminApiError(
      body?.error?.code ?? "INTERNAL_ERROR",
      res.status >= 500 ? SERVICE_ERROR_MESSAGE : (body?.error?.message ?? SERVICE_ERROR_MESSAGE),
      body?.error?.requestId,
    );
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export const adminApi = {
  getOverview: () => adminFetch<DashboardOverview>("/api/admin/dashboard"),

  getMe: () => adminFetch<{ user: { mustChangePassword: boolean } }>("/api/admin/me"),

  listApps: (params?: { status?: string; cursor?: string; limit?: number; includeUsage?: boolean }) =>
    adminFetch<PaginatedResult<App> & { usage?: AppUsage }>(`/api/admin/apps${qs(params ?? {})}`),

  getApp: (id: string) => adminFetch<App>(`/api/admin/apps/${id}`),

  listAppCreationOrganizations: () =>
    adminFetch<{ items: Organization[] }>("/api/admin/apps/organizations"),

  listOrganizations: () => adminFetch<{ items: Organization[] }>("/api/admin/organizations"),

  createOrganization: (name: string) =>
    adminFetch<Organization>("/api/admin/organizations", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  createPromotionDraft: (organizationId: string, data: PromotionDetailsInput) =>
    adminFetch<{ id: string }>(`/api/admin/organizations/${organizationId}/promotions`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  editPromotion: (organizationId: string, promotionId: string, data: PromotionDetailsInput) =>
    adminFetch<{ id: string; isPublished: boolean }>(
      `/api/admin/organizations/${organizationId}/promotions/${promotionId}`,
      { method: "PATCH", body: JSON.stringify(data) },
    ),

  setPromotionPublication: (organizationId: string, promotionId: string, isPublished: boolean) =>
    adminFetch<{ id: string; isPublished: boolean }>(
      `/api/admin/organizations/${organizationId}/promotions/${promotionId}/publication`,
      { method: "PATCH", body: JSON.stringify({ isPublished }) },
    ),

  addOrganizationMember: (organizationId: string, email: string) =>
    adminFetch<{ userId: string }>(`/api/admin/organizations/${organizationId}/members`, {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  removeOrganizationMember: (organizationId: string, userId: string) =>
    adminFetch<{ userId: string }>(
      `/api/admin/organizations/${organizationId}/members/${encodeURIComponent(userId)}`,
      { method: "DELETE" },
    ),

  assignAppOrganization: (appId: string, organizationId: string | null) =>
    adminFetch<OrganizationApp>(`/api/admin/organizations/apps/${appId}`, {
      method: "PATCH",
      body: JSON.stringify({ organizationId }),
    }),

  createApp: (data: { name: string; slug: string; status?: string; organizationId?: string }) =>
    adminFetch<{ app: App; clientKey: string }>("/api/admin/apps", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateApp: (id: string, data: { name?: string; status?: string }) =>
    adminFetch<App>(`/api/admin/apps/${id}`, { method: "PATCH", body: JSON.stringify(data) }),

  rotateAppKey: (id: string) =>
    adminFetch<{ app: App; clientKey: string }>(`/api/admin/apps/${id}/rotate-key`, {
      method: "POST",
    }),

  listInstallations: (appId: string, params?: { includeRevoked?: boolean }) =>
    adminFetch<{ items: Installation[] }>(
      `/api/admin/apps/${appId}/installations${qs({ appId, includeRevoked: params?.includeRevoked })}`,
    ),

  listAppMembers: (appId: string) =>
    adminFetch<AppMembersResponse>(`/api/admin/apps/${appId}/members`),

  listMemberEmailSuggestions: (q: string, signal: AbortSignal) =>
    adminFetch<{ items: Array<{ email: string }> }>(`/api/admin/member-email-suggestions${qs({ q })}`, { signal }),

  addAppMember: (appId: string, data: { email: string; appRole: AppMemberRole }) =>
    adminFetch<AppMember>(`/api/admin/apps/${appId}/members`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateAppMember: (appId: string, userId: string, appRole: AppMemberRole) =>
    adminFetch<AppMember>(`/api/admin/apps/${appId}/members/${userId}`, {
      method: "PATCH",
      body: JSON.stringify({ appRole }),
    }),

  removeAppMember: (appId: string, userId: string) =>
    adminFetch<void>(`/api/admin/apps/${appId}/members/${userId}`, { method: "DELETE" }),

  revokeInstallation: (id: string) =>
    adminFetch<void>(`/api/admin/installations/${id}/revoke`, { method: "POST" }),

  listQuestions: (params?: {
    appId?: string;
    status?: string;
    cursor?: string;
    limit?: number;
  }) => adminFetch<PaginatedResult<Question>>(`/api/admin/questions${qs(params ?? {})}`),

  getQuestion: (id: string) => adminFetch<Question>(`/api/admin/questions/${id}`),

  createQuestion: (data: Record<string, unknown>) =>
    adminFetch<Question>("/api/admin/questions", { method: "POST", body: JSON.stringify(data) }),

  updateQuestion: (id: string, data: Record<string, unknown>) =>
    adminFetch<Question>(`/api/admin/questions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  activateQuestion: (id: string) =>
    adminFetch<Question>(`/api/admin/questions/${id}/activate`, { method: "POST" }),

  pauseQuestion: (id: string) =>
    adminFetch<Question>(`/api/admin/questions/${id}/pause`, { method: "POST" }),

  archiveQuestion: (id: string) =>
    adminFetch<Question>(`/api/admin/questions/${id}/archive`, { method: "POST" }),

  duplicateQuestion: (id: string) =>
    adminFetch<Question>(`/api/admin/questions/${id}/duplicate`, { method: "POST" }),

  listInbox: (params?: {
    appId?: string;
    status?: string;
    search?: string;
    cursor?: string;
    limit?: number;
  }) => adminFetch<PaginatedResult<InboxConversation>>(`/api/admin/inbox${qs(params ?? {})}`),

  startInboxConversation: (userGuid: string, appId?: string) =>
    adminFetch<{ conversationId: string } | { apps: Pick<App, "id" | "name">[] }>("/api/admin/inbox", {
      method: "POST",
      body: JSON.stringify({ userGuid, appId }),
    }),

  getConversation: (id: string) =>
    adminFetch<ConversationDetailResponse>(`/api/admin/inbox/${id}`),

  replyToConversation: (id: string, body: string) =>
    adminFetch<Message>(`/api/admin/inbox/${id}/reply`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),

  closeConversation: (id: string) =>
    adminFetch<void>(`/api/admin/inbox/${id}/close`, { method: "POST" }),

  reopenConversation: (id: string) =>
    adminFetch<void>(`/api/admin/inbox/${id}/reopen`, { method: "POST" }),

  listAnswers: (params?: {
    appId?: string;
    questionId?: string;
    from?: string;
    to?: string;
    cursor?: string;
    limit?: number;
  }) => adminFetch<PaginatedResult<Answer>>(`/api/admin/answers${qs(params ?? {})}`),

  searchAnswers: (filters: Partial<SearchAnswersInput>, signal: AbortSignal) =>
    adminFetch<PaginatedResult<Answer>>("/api/admin/answers", {
      method: "POST",
      body: JSON.stringify(filters),
      signal,
    }),

  exportAnswers: async (params: { appId: string; from: string; to: string }) => {
    const res = await fetch(`/api/admin/answers/export${qs(params)}`, {
      credentials: "include",
      headers: { Accept: "text/csv" },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as ApiErrorResponse | null;
      throw new AdminApiError(
        body?.error?.code ?? "INTERNAL_ERROR",
        res.status >= 500 ? SERVICE_ERROR_MESSAGE : (body?.error?.message ?? SERVICE_ERROR_MESSAGE),
        body?.error?.requestId,
      );
    }
    return res.blob();
  },

  listOrganizationTeams: () => adminFetch<{ items: OrganizationTeam[] }>("/api/admin/team/organizations"),

  inviteOrganizationTeamMember: (organizationId: string, email: string, role: OrganizationMemberRole) =>
    adminFetch<{ success: true }>("/api/admin/team/organizations", {
      method: "POST", body: JSON.stringify({ organizationId, email, role }),
    }),

  updateOrganizationTeamMember: (organizationId: string, userId: string,
    change: { role: OrganizationMemberRole } | { disabled: boolean }) =>
    adminFetch<{ success: true }>("/api/admin/team/organizations", {
      method: "PATCH", body: JSON.stringify({ organizationId, userId, ...change }),
    }),

  moveOrganizationTeamMember: (userId: string, from: string | null, to: string, role: OrganizationMemberRole) =>
    adminFetch<{ success: true }>("/api/admin/team/organizations", {
      method: "PUT", body: JSON.stringify({ userId, from, to, role }),
    }),

  acceptOrganizationInvitation: (token: string) =>
    adminFetch<{ success: true }>("/api/admin/team/invitations", {
      method: "POST", body: JSON.stringify({ token }),
    }),

  listTeam: () => adminFetch<{ items: TeamUser[] }>("/api/admin/team"),

  createTeamUser: (data: { name: string; email: string; role: Role }) =>
    adminFetch<{ user: TeamUser; temporaryPassword: string }>("/api/admin/team", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateTeamVip: (id: string, isVip: boolean) =>
    adminFetch<TeamUser>(`/api/admin/team/${id}/vip`, {
      method: "PATCH",
      body: JSON.stringify({ isVip }),
    }),

  updateTeamRole: (id: string, role: Role) =>
    adminFetch<TeamUser>(`/api/admin/team/${id}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),

  disableTeamUser: (id: string) =>
    adminFetch<TeamUser>(`/api/admin/team/${id}/disable`, { method: "POST" }),

  deleteTeamUser: (id: string) =>
    adminFetch<{ success: true }>(`/api/admin/team/${encodeURIComponent(id)}`, { method: "DELETE" }),

  enableTeamUser: (id: string) =>
    adminFetch<TeamUser>(`/api/admin/team/${id}/enable`, { method: "POST" }),

  updateTeamPassword: (id: string, password: string) =>
    adminFetch<{ success: true }>(`/api/admin/team/${id}/reset-password`, {
      method: "PATCH",
      body: JSON.stringify({ password }),
    }),

  resetTeamPassword: (id: string) =>
    adminFetch<{ temporaryPassword: string }>(`/api/admin/team/${id}/reset-password`, {
      method: "POST",
    }),

  revokeTeamSessions: (id: string) =>
    adminFetch<void>(`/api/admin/team/${id}/revoke-sessions`, { method: "POST" }),

  listAuditLogs: (params?: {
    actorUserId?: string;
    action?: string;
    entityType?: string;
    from?: string;
    to?: string;
    cursor?: string;
    limit?: number;
  }) => adminFetch<PaginatedResult<AuditLogEntry>>(`/api/admin/audit-logs${qs(params ?? {})}`),

  getHealthReady: () => adminFetch<HealthStatus>("/api/health/ready", undefined, 503),

  getHealthLive: () => adminFetch<HealthStatus>("/api/health/live"),

  completePasswordChange: () =>
    adminFetch<void>("/api/admin/me", { method: "PATCH", body: JSON.stringify({}) }),
};
