"use client";

import { useEffect, useRef } from "react";
import { PageRecordType, useValue, type Editor } from "tldraw";

export function PageNavigation({ editor }: { editor: Editor }) {
  const pages = useValue("lecture pages", () => editor.getPages(), [editor]);
  const current = useValue("current lecture page", () => editor.getCurrentPageId(), [editor]);
  const activeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeButton.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  function addPage() {
    const id = PageRecordType.createId();
    editor.markHistoryStoppingPoint("add lecture page");
    editor.createPage({ id, name: "Page " + (pages.length + 1) });
    if (editor.getPage(id)) editor.setCurrentPage(id);
  }

  return <nav className="lecture-pages" aria-label="Lecture pages">
    <div className="lecture-page-list">
      {pages.map(page => <button key={page.id} type="button"
        ref={page.id === current ? activeButton : undefined}
        aria-current={page.id === current ? "page" : undefined}
        onClick={() => editor.setCurrentPage(page.id)}>{page.name}</button>)}
    </div>
    <button className="primary" type="button" disabled={pages.length >= editor.options.maxPages}
      onClick={addPage}>+ Add page</button>
  </nav>;
}
