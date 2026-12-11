import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminRequest } from "@/server/api/handler";
import { parseQuery } from "@/server/api/request";
import { requireSession } from "@/server/auth/session";
import { listMemberEmailSuggestions } from "@/server/repositories/users";

const querySchema = z.object({ q: z.string().trim().min(2).max(320) });

export async function GET(request: NextRequest) {
  const response = await handleAdminRequest(request, async () => {
    const { user } = await requireSession();
    const { q } = parseQuery(request, querySchema);
    return { items: await listMemberEmailSuggestions(q, user.id, user.role) };
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
