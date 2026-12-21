"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function CategoryMenu({ title, children, disabled = false }: {
  title: string; children: ReactNode; disabled?: boolean;
}) {
  const root = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (root.current && !root.current.contains(event.target as Node)) root.current.open = false;
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  if (disabled) return <button className="secondary" disabled>{title}</button>;
  return <details ref={root} className="category-menu" name="board-navigation"
    onToggle={e => { if (!e.currentTarget.open) e.currentTarget.querySelectorAll("details").forEach(d => d.open = false); }}
    onKeyDown={e => {
      if (e.key === "Escape" && root.current) {
        e.stopPropagation();
        root.current.open = false;
        root.current.querySelector("summary")?.focus();
      }
    }}>
    <summary>{title}</summary>
    <div className="category-list" onClick={e => {
      if ((e.target as HTMLElement).closest("button") && root.current) {
        root.current.open = false;
        if (root.current.contains(document.activeElement)) root.current.querySelector("summary")?.focus();
      }
    }}>{children}</div>
  </details>;
}

export function ToolGroup({ title, children }: { title: string; children: ReactNode }) {
  return <details className="tool-group">
    <summary>{title}</summary><div>{children}</div>
  </details>;
}

