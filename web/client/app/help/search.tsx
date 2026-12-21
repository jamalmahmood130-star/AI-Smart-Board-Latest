"use client";

import { useState } from "react";
import { helpCopy as words } from "../../lib/copy";

export function HelpSearch() {
  const [query, setQuery] = useState("");
  const term = query.toLocaleLowerCase().trim();
  const results = words.articles.filter((article) => (article.title + " " + article.text).toLocaleLowerCase().includes(term));
  return <>
    <label>{words.search}<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    <p role="status">{results.length} {words.matches}</p>
    <div className="help-results">
      {results.map((article) => <article className="entry" key={article.title}>
        <h2>{article.title}</h2>
        <p>{article.text}</p>
      </article>)}
      {!results.length && <p>{words.empty}</p>}
    </div>
  </>;
}
