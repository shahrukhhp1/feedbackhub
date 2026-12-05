"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { AnswerDetailDialog } from "@/components/answers/answer-detail-dialog";
import {
  AnswerFilterTable,
  type AnswerCellFilter,
  type AnswerColumn,
} from "@/components/answers/answer-filter-table";
import { adminApi } from "@/lib/admin-api";
import type { Answer, App } from "@/lib/admin-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/page-states";

type CellFilters = Partial<Record<AnswerColumn, AnswerCellFilter>>;
type AnswerSearch = {
  cells: CellFilters;
  from?: string;
  to?: string;
  cursor?: string;
};
type SearchResult = {
  request: AnswerSearch;
  items: Answer[];
  nextCursor: string | null;
  error?: string;
};

export default function AnswersPage() {
  const [apps, setApps] = useState<App[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [request, setRequest] = useState<AnswerSearch>({ cells: {} });
  const [result, setResult] = useState<SearchResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState<Answer | null>(null);

  const appNames = Object.fromEntries(apps.map((app) => [app.id, app.name]));
  const appId = request.cells.App?.match.appId ?? "all";
  const activeFilters = Object.entries(request.cells) as [AnswerColumn, AnswerCellFilter][];
  const loading = result?.request !== request;
  const items = !loading || request.cursor ? result?.items ?? [] : [];
  const uniqueUserCount = new Set(items.map((item) => item.userGuid || item.installationId)).size;
  const error = loading ? undefined : result?.error;

  useEffect(() => {
    void adminApi.listApps().then((res) => setApps(res.items)).catch(() => {});
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const matches = Object.assign({}, ...Object.values(request.cells).map((cell) => cell.match));
    void adminApi.searchAnswers({
      ...matches,
      from: request.from,
      to: request.to,
      cursor: request.cursor,
    }, controller.signal).then((page) => {
      if (controller.signal.aborted) return;
      setResult((previous) => ({
        request,
        items: request.cursor ? [...(previous?.items ?? []), ...page.items] : page.items,
        nextCursor: page.nextCursor,
      }));
    }).catch((err) => {
      if (controller.signal.aborted) return;
      setResult((previous) => ({
        request,
        items: request.cursor ? previous?.items ?? [] : [],
        nextCursor: request.cursor ?? null,
        error: err instanceof Error ? err.message : "Failed to load answers",
      }));
    });
    return () => controller.abort();
  }, [request]);

  function applyCellFilter(column: AnswerColumn, filter: AnswerCellFilter) {
    setRequest((current) => ({
      ...current,
      cells: { ...current.cells, [column]: filter },
      cursor: undefined,
    }));
  }

  function removeCellFilter(column: AnswerColumn) {
    setRequest((current) => {
      const cells = { ...current.cells };
      delete cells[column];
      return { ...current, cells, cursor: undefined };
    });
  }

  async function handleExport() {
    setExportError(null);
    if (appId === "all" || !from || !to) {
      setExportError("Select an app and date range to export");
      return;
    }
    try {
      const blob = await adminApi.exportAnswers({
        appId,
        from: new Date(from).toISOString(),
        to: new Date(to).toISOString(),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `answers-${appId}-${from.slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Export failed");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="space-y-2">
          <Label htmlFor="answer-app">App</Label>
          <Select
            value={appId}
            onValueChange={(id) => {
              if (id === "all") removeCellFilter("App");
              else applyCellFilter("App", { label: appNames[id] ?? id, match: { appId: id } });
            }}
          >
            <SelectTrigger id="answer-app" className="w-44">
              <SelectValue placeholder="App" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All apps</SelectItem>
              {appId !== "all" && !appNames[appId] ? (
                <SelectItem value={appId}>{request.cells.App?.label}</SelectItem>
              ) : null}
              {apps.map((app) => (
                <SelectItem key={app.id} value={app.id}>{app.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="from">From</Label>
          <Input id="from" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="to">To</Label>
          <Input id="to" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <Button variant="outline" onClick={() => setRequest((current) => ({
          ...current,
          from: from ? new Date(from).toISOString() : undefined,
          to: to ? new Date(to).toISOString() : undefined,
          cursor: undefined,
        }))}>
          Apply filters
        </Button>
        <Button variant="outline" onClick={() => void handleExport()}>
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
      </div>

      {activeFilters.length > 0 || request.from || request.to ? (
        <div className="flex flex-wrap items-center gap-2" aria-label="Active answer filters" role="group">
          {activeFilters.map(([column, filter]) => (
            <Button
              key={column}
              size="sm"
              variant="outline"
              aria-label={`Remove ${column.toLowerCase()} filter`}
              title={filter.label}
              onClick={() => removeCellFilter(column)}
            >
              <span className="max-w-48 truncate">{column}: {filter.label}</span>
              <X className="h-4 w-4" />
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => {
            setFrom("");
            setTo("");
            setRequest({ cells: {} });
          }}>
            Clear filters
          </Button>
        </div>
      ) : null}

      {activeFilters.some(([column]) => column !== "App") ? (
        <p className="text-sm text-gray-600">CSV export uses the app and date range.</p>
      ) : null}
      {exportError ? <p role="alert" className="text-sm text-red-600">{exportError}</p> : null}
      {error && items.length > 0 ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}

      {loading && items.length === 0 ? (
        <LoadingState />
      ) : error && items.length === 0 ? (
        <ErrorState message={error} onRetry={() => setRequest({ ...request })} />
      ) : items.length === 0 ? (
        <EmptyState title="No matching answers" description="Answers that match the current filters will appear here." />
      ) : (
        <>
          <p className="text-sm text-gray-600" role="status">
            {items.length} answer{items.length === 1 ? "" : "s"} shown from {uniqueUserCount} user
            {uniqueUserCount === 1 ? "" : "s"}
          </p>
          <AnswerFilterTable
            items={items}
            appNames={appNames}
            onFilter={applyCellFilter}
            onDetails={setSelectedAnswer}
          />
          {result?.nextCursor ? (
            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={() => setRequest({ ...request, cursor: result.nextCursor ?? undefined })}
                disabled={loading}
              >
                Load more
              </Button>
            </div>
          ) : null}
        </>
      )}

      <AnswerDetailDialog
        answer={selectedAnswer}
        appName={selectedAnswer ? appNames[selectedAnswer.appId] : undefined}
        open={selectedAnswer !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedAnswer(null);
        }}
      />
    </div>
  );
}
