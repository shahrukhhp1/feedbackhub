"use client";

import { useEffect, useId, useState, type ComponentProps, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { adminApi } from "@/lib/admin-api";

type MemberEmailInputProps = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (value: string) => void;
};

export function MemberEmailInput({ value, onChange, disabled, className, ...props }: MemberEmailInputProps) {
  const listId = useId();
  const query = value.trim();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [result, setResult] = useState<{ query: string; emails: string[] }>();

  useEffect(() => {
    if (!open || disabled || query.length < 2 || query.length > 320) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void adminApi.listMemberEmailSuggestions(query, controller.signal).then(({ items }) => {
        if (!controller.signal.aborted) setResult({ query, emails: items.map(({ email }) => email) });
      }).catch(() => {
        if (!controller.signal.aborted) setResult({ query, emails: [] });
      });
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [disabled, open, query]);

  const emails = open && !disabled && result?.query === query ? result.emails : [];
  const expanded = emails.length > 0;
  const activeEmail = emails[activeIndex];

  function selectEmail(email: string) {
    onChange(email);
    setActiveIndex(-1);
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!expanded) {
      if (event.key === "ArrowDown") setOpen(true);
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % emails.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((index) => index <= 0 ? emails.length - 1 : index - 1);
        break;
      case "Enter":
        if (activeEmail) {
          event.preventDefault();
          selectEmail(activeEmail);
        }
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        setActiveIndex(-1);
        break;
    }
  }

  return (
    <div className={`relative ${className ?? ""}`}>
      <Input
        {...props}
        type="email"
        autoComplete="off"
        value={value}
        disabled={disabled}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={activeEmail ? `${listId}-${activeIndex}` : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          setActiveIndex(-1);
          setOpen(true);
          onChange(event.target.value);
        }}
      />
      {expanded && (
        <ul id={listId} role="listbox" aria-label="Suggested emails"
          className="absolute inset-x-0 top-full z-50 mt-1 rounded-md border bg-white py-1 text-sm shadow-md">
          {emails.map((email, index) => (
            <li key={email} role="option" id={`${listId}-${index}`} aria-selected={index === activeIndex}
              className="cursor-pointer break-all px-3 py-2 hover:bg-blue-50 aria-selected:bg-blue-50"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectEmail(email)}>
              {email}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
