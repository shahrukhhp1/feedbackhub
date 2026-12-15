import { and, count, desc, eq, getTableColumns, ilike, inArray, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";
import { apps, conversations, installations, messages } from "@/server/db/schema";
import type { ConversationStatus } from "@/shared/constants";
import type { CursorPage, DbOrTransaction } from "./types";

export type Conversation = typeof conversations.$inferSelect;
export type NewConversation = typeof conversations.$inferInsert;

export type ListConversationsFilters = {
  appId?: string;
  appIds?: string[];
  status?: ConversationStatus;
  search?: string;
  cursor?: string;
  limit?: number;
};

function encodeConversationCursor(lastMessageAt: Date, id: string): string {
  return `${lastMessageAt.getTime()}:${id}`;
}

function decodeConversationCursor(cursor: string): { lastMessageAt: Date; id: string } {
  const separatorIndex = cursor.indexOf(":");
  const timestamp = cursor.slice(0, separatorIndex);
  const id = cursor.slice(separatorIndex + 1);
  return { lastMessageAt: new Date(Number(timestamp)), id };
}

type Db = DbOrTransaction;

export async function createConversation(
  data: NewConversation,
  db: Db = getDb(),
): Promise<Conversation> {
  const [conversation] = await db.insert(conversations).values(data).returning();
  return conversation;
}

export async function getConversation(id: string): Promise<Conversation | undefined> {
  const [conversation] = await getDb()
    .select()
    .from(conversations)
    .where(eq(conversations.id, id))
    .limit(1);
  return conversation;
}

export async function updateConversationStatus(
  id: string,
  status: ConversationStatus,
  lastMessageAt?: Date,
  db: Db = getDb(),
): Promise<Conversation | undefined> {
  const [conversation] = await db
    .update(conversations)
    .set({
      status,
      lastMessageAt: lastMessageAt ?? new Date(),
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, id))
    .returning();
  return conversation;
}

const generalFeedback = eq(conversations.sourceType, "general_feedback");
const notClosed = ne(conversations.status, "closed");
const conversationOrder = [desc(conversations.lastMessageAt), desc(conversations.id)] as const;
const awaitingReply = sql<boolean>`(${notClosed} AND COALESCE((
  SELECT ${messages.senderType} FROM ${messages}
  WHERE ${messages.conversationId} = ${conversations.id}
  ORDER BY ${messages.sequence} DESC LIMIT 1
) = 'mobile_user', false))`;

function beforeConversation(cursor?: string): SQL | undefined {
  if (!cursor) return undefined;
  const { lastMessageAt, id } = decodeConversationCursor(cursor);
  return or(
    lt(conversations.lastMessageAt, lastMessageAt),
    and(eq(conversations.lastMessageAt, lastMessageAt), lt(conversations.id, id)),
  );
}

function conversationPage<T extends Conversation>(rows: T[], limit: number): CursorPage<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items.at(-1);

  return {
    items,
    nextCursor:
      hasMore && last
        ? encodeConversationCursor(last.lastMessageAt, last.id)
        : null,
  };
}

export async function listConversations(filters: ListConversationsFilters) {
  const limit = filters.limit ?? 20;
  const rows = await getDb()
    .select({
      ...getTableColumns(conversations),
      appName: apps.name,
      userGuid: installations.userGuid,
      awaitingReply,
    })
    .from(conversations)
    .innerJoin(apps, eq(apps.id, conversations.appId))
    .innerJoin(installations, eq(installations.id, conversations.installationId))
    .where(and(
      generalFeedback,
      filters.appId ? eq(conversations.appId, filters.appId) : undefined,
      filters.appIds ? inArray(conversations.appId, filters.appIds) : undefined,
      filters.status ? eq(conversations.status, filters.status) : undefined,
      filters.search ? ilike(conversations.subject, `%${filters.search}%`) : undefined,
      beforeConversation(filters.cursor),
    ))
    .orderBy(...conversationOrder)
    .limit(limit + 1);
  return conversationPage(rows, limit);
}

export async function listConversationsForInstallation(
  installationId: string,
  cursor?: string,
  limit = 20,
): Promise<CursorPage<Conversation>> {
  const rows = await getDb()
    .select()
    .from(conversations)
    .where(and(generalFeedback, eq(conversations.installationId, installationId), beforeConversation(cursor)))
    .orderBy(...conversationOrder)
    .limit(limit + 1);
  return conversationPage(rows, limit);
}

export async function countAwaitingReplies(appIds: string[] | null): Promise<number> {
  if (appIds?.length === 0) return 0;
  const [result] = await getDb()
    .select({ total: count() })
    .from(conversations)
    .where(and(generalFeedback, appIds ? inArray(conversations.appId, appIds) : undefined, awaitingReply));
  return result.total;
}

export async function findOpenFeedbackConversation(installationId: string, db: Db) {
  const [conversation] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(generalFeedback, eq(conversations.installationId, installationId), notClosed))
    .orderBy(...conversationOrder)
    .limit(1)
    .for("update");
  return conversation;
}
