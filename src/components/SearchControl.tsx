"use client";
import { useState } from "react";
import { SakugaInput } from "@/components/SakugaControls";

/** One full-width search field with the magnifier inside it. Enter submits (the field is a web component, so Enter is handled here explicitly). */
export function SearchControl() {
  const [query, setQuery] = useState("");
  const go = () => location.assign(`/discover?q=${encodeURIComponent(query.trim())}`);
  return <form role="search" action="/discover" onSubmit={(e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); go(); }}
    onKeyDown={(e: React.KeyboardEvent<HTMLFormElement>) => { if (e.key === "Enter") { e.preventDefault(); go(); } }}
    className="m2m-search">
    <svg className="m2m-search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
    <SakugaInput label="Search" name="q" type="search" placeholder="Search..." value={query} onChange={setQuery} />
  </form>;
}
