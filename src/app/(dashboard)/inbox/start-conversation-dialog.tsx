"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { adminApi } from "@/lib/admin-api";
import type { App } from "@/lib/admin-types";

export function StartConversationDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [userGuid, setUserGuid] = useState("");
  const [apps, setApps] = useState<Pick<App, "id" | "name">[]>([]);
  const [appId, setAppId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setUserGuid("");
    setApps([]);
    setAppId("");
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !userGuid.trim() || (apps.length > 0 && !appId)) return;
    setBusy(true);
    setError(null);
    try {
      const result = await adminApi.startInboxConversation(userGuid.trim(), appId || undefined);
      if ("conversationId" in result) {
        setOpen(false);
        reset();
        router.push(`/inbox/${result.conversationId}`);
      } else {
        setApps(result.apps);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open conversation");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => {
      if (busy) return;
      if (!nextOpen) reset();
      setOpen(nextOpen);
    }}>
      <DialogTrigger asChild>
        <Button>Send message</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Send message</DialogTitle>
        <DialogDescription>Enter the recipient’s User GUID to open a conversation.</DialogDescription>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <Label htmlFor="recipient-guid">User GUID</Label>
            <Input
              id="recipient-guid"
              value={userGuid}
              onChange={(event) => {
                setUserGuid(event.target.value);
                setApps([]);
                setAppId("");
                setError(null);
              }}
              required
              maxLength={128}
              disabled={busy}
            />
          </div>
          {apps.length > 0 ? (
            <div className="space-y-2">
              <Label htmlFor="recipient-app">App</Label>
              <Select value={appId} onValueChange={setAppId} disabled={busy}>
                <SelectTrigger id="recipient-app">
                  <SelectValue placeholder="Select the recipient’s app" />
                </SelectTrigger>
                <SelectContent>
                  {apps.map((app) => <SelectItem key={app.id} value={app.id}>{app.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
          <Button type="submit" disabled={busy || !userGuid.trim() || (apps.length > 0 && !appId)}>
            {busy ? "Opening…" : "Open conversation"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
