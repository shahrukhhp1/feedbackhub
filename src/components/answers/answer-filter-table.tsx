"use client";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Answer } from "@/lib/admin-types";
import { formatAnswerValue, truncateWords } from "@/lib/answer-display";
import { formatDate } from "@/lib/format";
import type { SearchAnswersInput } from "@/server/validation/admin";

const answerColumns = ["User", "Email", "Question", "App", "Type", "Answer", "Submitted"] as const;
export type AnswerColumn = (typeof answerColumns)[number];
export type AnswerCellFilter = {
  label: string;
  match: Partial<SearchAnswersInput>;
};

function getAnswerCells(item: Answer, appName: string): Record<AnswerColumn, AnswerCellFilter> {
  const minute = new Date(item.createdAt);
  minute.setUTCSeconds(0, 0);

  return {
    User: {
      label: item.userGuid || item.installationId,
      match: item.userGuid ? { userGuid: item.userGuid } : { installationId: item.installationId },
    },
    Email: { label: item.contactEmail ?? "No email", match: { contactEmail: item.contactEmail } },
    Question: { label: item.questionTextSnapshot, match: { questionText: item.questionTextSnapshot } },
    App: { label: appName, match: { appId: item.appId } },
    Type: { label: item.answerType.replace(/_/g, " "), match: { answerType: item.answerType } },
    Answer: {
      label: formatAnswerValue(item.answer),
      match: { answer: item.answer as SearchAnswersInput["answer"] },
    },
    Submitted: {
      label: formatDate(item.createdAt),
      match: { submittedMinute: minute.toISOString() },
    },
  };
}

export function AnswerFilterTable({
  items,
  appNames,
  onFilter,
  onDetails,
}: {
  items: Answer[];
  appNames: Record<string, string>;
  onFilter: (column: AnswerColumn, filter: AnswerCellFilter) => void;
  onDetails: (answer: Answer) => void;
}) {
  return (
    <div className="rounded-lg border border-gray-200">
      <Table>
        <TableHeader>
          <TableRow>
            {answerColumns.map((column) => <TableHead key={column}>{column}</TableHead>)}
            <TableHead className="sr-only">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const cells = getAnswerCells(item, appNames[item.appId] ?? item.appId);
            return (
              <TableRow key={item.id}>
                {answerColumns.map((column) => {
                  const cell = cells[column];
                  return (
                    <TableCell key={column}>
                      <button
                        type="button"
                        className="block max-w-48 truncate rounded-sm text-left text-sm underline decoration-gray-300 underline-offset-4 hover:decoration-current focus-visible:outline-2"
                        title={cell.label}
                        aria-label={`Filter by ${column.toLowerCase()}: ${cell.label}`}
                        onClick={() => onFilter(column, cell)}
                      >
                        {column === "Question" ? truncateWords(cell.label) : cell.label}
                      </button>
                    </TableCell>
                  );
                })}
                <TableCell>
                  <Button variant="ghost" size="sm" onClick={() => onDetails(item)}>
                    View details
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
