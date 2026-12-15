"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { adminApi, AdminApiError } from "@/lib/admin-api";
import type { Question } from "@/lib/admin-types";
import { formatDate } from "@/lib/format";
import type { UpdateQuestionInput } from "@/server/validation/admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ErrorState, LoadingState } from "@/components/shared/page-states";

function toLocalDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function QuestionDetailPage() {
  const params = useParams<{ id: string }>();
  const [question, setQuestion] = useState<Question | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [choices, setChoices] = useState("");
  const [required, setRequired] = useState(false);
  const [allowMultipleAnswers, setAllowMultipleAnswers] = useState(false);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [canManageApp, setCanManageApp] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);

  useEffect(() => {
    void load();
  }, [params.id]);

  async function load() {
    setLoading(true);
    setError(null);
    setSuccess(null);
    setCanManageApp(false);
    try {
      const data = await adminApi.getQuestion(params.id);
      resetForm(data);
      const app = await adminApi.getApp(data.appId);
      setCanManageApp(app.access?.canManageApp ?? false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load question");
    } finally {
      setLoading(false);
    }
  }

  function resetForm(data: Question) {
    setQuestion(data);
    setTitle(data.title);
    setDescription(data.description ?? "");
    setChoices(data.options?.choices.join("\n") ?? "");
    setRequired(data.required);
    setAllowMultipleAnswers(data.allowMultipleAnswers);
    setStartsAt(toLocalDateTime(data.startsAt));
    setEndsAt(toLocalDateTime(data.endsAt));
  }

  async function handleSave() {
    if (!question || !canManageApp || saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const body: UpdateQuestionInput = {
        title,
        description: description || null,
      };
      if (required !== question.required) body.required = required;
      if (allowMultipleAnswers !== question.allowMultipleAnswers) {
        body.allowMultipleAnswers = allowMultipleAnswers;
      }
      if (startsAt !== toLocalDateTime(question.startsAt)) {
        body.startsAt = startsAt ? new Date(startsAt).toISOString() : null;
      }
      if (endsAt !== toLocalDateTime(question.endsAt)) {
        body.endsAt = endsAt ? new Date(endsAt).toISOString() : null;
      }
      const originalChoices = question.options?.choices ?? [];
      if (choices !== originalChoices.join("\n")) {
        const nextChoices = choices.split("\n").map((choice) => choice.trim()).filter(Boolean);
        if (JSON.stringify(nextChoices) !== JSON.stringify(originalChoices)) {
          body.options = { choices: nextChoices };
        }
      }

      const updated = await adminApi.updateQuestion(params.id, body);
      resetForm(updated);
      setSuccess("Question saved.");
    } catch (err) {
      if (err instanceof AdminApiError && err.code === "CONFLICT") {
        setError(`${err.message}. Revert changes to choices and answer settings to save other edits, or duplicate the question to change its meaning.`);
      } else {
        setError(err instanceof Error ? err.message : "Failed to save");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAction(action: "activate" | "pause" | "archive" | "duplicate") {
    if (!canManageApp || saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      let updated: Question;
      if (action === "activate") updated = await adminApi.activateQuestion(params.id);
      else if (action === "pause") updated = await adminApi.pauseQuestion(params.id);
      else if (action === "archive") {
        updated = await adminApi.archiveQuestion(params.id);
        setConfirmArchive(false);
      } else {
        const dup = await adminApi.duplicateQuestion(params.id);
        window.location.href = `/questions/${dup.id}`;
        return;
      }
      setQuestion(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingState rows={5} />;
  if (error && !question) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!question) return null;
  const needsChoices =
    question.answerType === "single_choice" || question.answerType === "multiple_choice";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-gray-900">{question.title}</h2>
          <Badge variant="secondary">{question.status}</Badge>
        </div>
        <Button variant="ghost" asChild>
          <Link href="/questions">Back</Link>
        </Button>
      </div>

      <div className="rounded-lg border border-gray-200 p-4 text-sm text-gray-600">
        <p>
          <span className="font-medium text-gray-900">Type:</span>{" "}
          {question.answerType.replace(/_/g, " ")}
        </p>
        <p className="mt-1">
          <span className="font-medium text-gray-900">Updated:</span> {formatDate(question.updatedAt)}
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSave();
        }}
        className="space-y-4 rounded-lg border border-gray-200 p-6"
      >
        <fieldset disabled={!canManageApp || saving} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
            />
          </div>

          {needsChoices ? (
            <div className="space-y-2">
              <Label htmlFor="choices">Choices (one per line)</Label>
              <Textarea
                id="choices"
                value={choices}
                onChange={(e) => setChoices(e.target.value)}
                rows={4}
              />
            </div>
          ) : null}
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={required}
              onChange={(e) => setRequired(e.target.checked)}
              className="rounded border-gray-300"
            />
            Required
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={allowMultipleAnswers}
              onChange={(e) => setAllowMultipleAnswers(e.target.checked)}
              className="rounded border-gray-300"
            />
            Allow multiple answers
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="startsAt">Start date (local time)</Label>
              <Input id="startsAt" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="endsAt">End date (local time)</Label>
              <Input id="endsAt" type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
            </div>
          </div>
        </fieldset>

        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
        {success ? <p role="status" className="text-sm text-green-700">{success}</p> : null}

        {canManageApp ? (
          <fieldset disabled={saving} className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
            {question.status === "draft" || question.status === "paused" ? (
              <Button type="button" variant="outline" onClick={() => void handleAction("activate")}>
                Activate
              </Button>
            ) : null}
            {question.status === "active" ? (
              <Button type="button" variant="outline" onClick={() => void handleAction("pause")}>
                Pause
              </Button>
            ) : null}
            {question.status !== "archived" ? (
              <Button type="button" variant="outline" onClick={() => setConfirmArchive(true)}>
                Archive
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={() => void handleAction("duplicate")}>
              Duplicate
            </Button>
          </fieldset>
        ) : null}
      </form>

      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title="Archive question"
        description="Archived questions will no longer be shown to mobile users."
        confirmLabel="Archive"
        destructive
        loading={saving}
        onConfirm={() => handleAction("archive")}
      />
    </div>
  );
}
