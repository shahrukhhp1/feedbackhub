import type { NextRequest } from "next/server";
import { handleAdminRequest } from "@/server/api/handler";
import { parseBody, parseQuery } from "@/server/api/request";
import { requireSession } from "@/server/auth/session";
import { listInboxConversations, startInboxConversation } from "@/server/services/inbox.service";
import { inboxListQuerySchema, startInboxConversationSchema } from "@/server/validation/admin";

export async function GET(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const session = await requireSession();
    const query = parseQuery(request, inboxListQuerySchema);
    return listInboxConversations(session.user.id, session.user.role, query);
  });
}

export async function POST(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const session = await requireSession();
    const input = await parseBody(request, startInboxConversationSchema);
    return startInboxConversation(input, session.user.id, session.user.role);
  });
}
