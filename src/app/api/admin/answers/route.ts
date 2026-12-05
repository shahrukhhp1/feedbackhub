import type { NextRequest } from "next/server";
import { handleAdminRequest } from "@/server/api/handler";
import { parseBody, parseQuery } from "@/server/api/request";
import { requireSession } from "@/server/auth/session";
import { listAnswersForAdmin } from "@/server/services/answers.service";
import { listAnswersQuerySchema, searchAnswersSchema } from "@/server/validation/admin";

export async function GET(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const session = await requireSession();
    const query = parseQuery(request, listAnswersQuerySchema);
    return listAnswersForAdmin(session.user.id, session.user.role, query);
  });
}

export async function POST(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const session = await requireSession();
    const filters = await parseBody(request, searchAnswersSchema);
    return listAnswersForAdmin(session.user.id, session.user.role, filters);
  });
}
