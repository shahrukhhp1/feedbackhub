import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSession } from "@/server/auth/session";
import { countOpenDatabaseConnections } from "@/server/db";
import { SystemHealth } from "./system-health";

const startedAt = new Date(Date.now() - process.uptime() * 1000).toISOString();

function formatMemory(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

export default async function SettingsPage() {
  const session = await getSession();
  const canViewRuntime = session?.user.role === "superadmin" && !session.user.disabledAt && !session.user.mustChangePassword;
  const connections = canViewRuntime ? await countOpenDatabaseConnections().catch(() => null) : null;
  const memory = canViewRuntime ? process.memoryUsage() : null;

  return (
    <div className="space-y-6">
      <SystemHealth />
      {memory && (
        <Card>
          <CardHeader>
            <CardTitle>Application runtime</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-gray-500">Process memory (RSS)</dt>
                <dd className="font-medium">{formatMemory(memory.rss)}</dd>
              </div>
              <div>
                <dt className="text-gray-500">JavaScript heap used</dt>
                <dd className="font-medium">{formatMemory(memory.heapUsed)} of {formatMemory(memory.heapTotal)}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Application started (UTC)</dt>
                <dd className="font-medium">
                  <time dateTime={startedAt}>{startedAt.slice(0, 19).replace("T", " ")}</time>
                </dd>
              </div>
              <div>
                <dt className="text-gray-500">Open database connections</dt>
                <dd className="font-medium">{connections ?? "Unavailable"}</dd>
                <dd className="text-xs text-gray-500">All sessions connected to this database.</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
