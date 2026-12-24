"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UiIcon } from "@/components/ui-icon";

type Result = { kind: string; title: string; meta: string; href: string };

/** Barre de recherche de l’accueil du bureau : suggestions en direct, clavier, Entrée pour tout voir. */
export function AdminSearchBar() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const value = query.trim();
    if (value.length < 2) { setResults([]); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      fetch("/api/search?q=" + encodeURIComponent(value), { signal: controller.signal, cache: "no-store" })
        .then(response => response.ok ? response.json() : { results: [] })
        .then(data => { setResults(data.results || []); setActive(-1); setLoading(false); })
        .catch(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 220);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  useEffect(() => {
    const close = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const go = (href: string) => { setOpen(false); router.push(href); };
  const all = () => { const value = query.trim(); if (value.length >= 2) go("/search?q=" + encodeURIComponent(value)); };

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setActive(index => Math.min(index + 1, results.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(index => Math.max(index - 1, -1)); }
    else if (event.key === "Escape") { setOpen(false); }
    else if (event.key === "Enter") { event.preventDefault(); if (active >= 0 && results[active]) go(results[active].href); else all(); }
  }

  const showPanel = open && query.trim().length >= 2;
  return <div className="admin-search" ref={box}>
    <div className="admin-search-field">
      <UiIcon name="search" />
      <input
        type="search" value={query} placeholder="Un membre, un reçu, une facture…" title="Un membre, un réglage, une facture, un reçu, une publication…"
        aria-label="Rechercher dans l’application" aria-expanded={showPanel} aria-controls="admin-search-results" role="combobox" aria-autocomplete="list"
        onChange={event => { setQuery(event.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
      />
      {query && <button type="button" className="admin-search-clear" aria-label="Effacer" onClick={() => { setQuery(""); setResults([]); }}>×</button>}
    </div>
    {showPanel && <div className="admin-search-panel" id="admin-search-results" role="listbox">
      {loading && !results.length && <p className="admin-search-empty">Recherche…</p>}
      {!loading && !results.length && <p className="admin-search-empty">Rien trouvé pour « {query.trim()} ».</p>}
      {results.map((item, index) => <button type="button" role="option" aria-selected={index === active} key={item.href + index}
        className={index === active ? "is-active" : ""} onMouseEnter={() => setActive(index)} onClick={() => go(item.href)}>
        <span className="badge">{item.kind}</span>
        <span className="admin-search-text"><b>{item.title}</b>{item.meta && <small>{item.meta}</small>}</span>
        <span aria-hidden="true">›</span>
      </button>)}
      {results.length > 0 && <button type="button" className="admin-search-all" onClick={all}>Voir tous les résultats</button>}
    </div>}
  </div>;
}
