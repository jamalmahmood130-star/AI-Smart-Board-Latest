"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Editor } from "tldraw";
import { ApiError, api } from "../lib/api";
import { assistantCopy as words } from "../lib/copy";
import { insertBoardText } from "../lib/board-text";
import { insertFlowDiagram } from "../lib/board-diagram";

type Kind = keyof typeof words.options;
type Suggestion = { text: string; uncertain: boolean; diagram_nodes: string[] };

export function AssistantPanel({ editor, lectureId }: { editor: Editor; lectureId: string }) {
  const [kind, setKind] = useState<Kind>("formula");
  const [form, setForm] = useState("");
  const [suggestion, setSuggestion] = useState<Suggestion>();
  const [template, setTemplate] = useState<string>(words.templates[0].body);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const operation = useRef<AbortController | null>(null);
  const recent = useRef<string[]>([]);
  useEffect(() => () => operation.current?.abort(), []);

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError("");
    setStatus("");
    setSuggestion(undefined);
    try {
      const response = await api<Suggestion>("/lectures/" + lectureId + "/assistant", {
        method: "POST", body: JSON.stringify({ prompt: form, kind }), signal: controller.signal,
      });
      setSuggestion(response);
    } catch (failure) {
      if (controller.signal.aborted) setStatus(words.cancelled);
      else setError(failure instanceof ApiError ? failure.message : words.error);
    } finally {
      setBusy(false);
      operation.current = null;
    }
  }

  function add(text: string) {
    insertBoardText(editor, text.trim());
    setStatus(words.inserted);
  }

  return <div className="panel-content">
    <h2>{words.title}</h2>
    <p>{words.explain}</p>
    <form onSubmit={request}>
      <label>{words.kind}<select value={kind} onChange={(event) => setKind(event.target.value as Kind)}>
        {Object.entries(words.options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>{words.prompt}<textarea required minLength={3} maxLength={2400} value={form} rows={4}
        onChange={(event) => setForm(event.target.value)} /></label>
      <button className="primary" disabled={busy}>{words.ask}</button>
    </form>
    {busy && <><p role="status"><progress aria-label={words.working} /> {words.working}</p>
      <button className="secondary" onClick={() => operation.current?.abort()}>{words.cancel}</button></>}
    {suggestion && <section className="ai-suggestion" aria-label={words.generated}>
      <strong>{words.generated}</strong>
      <p>{suggestion.uncertain ? words.uncertain : words.review}</p>
      <label>{words.edit}<textarea value={suggestion.text} rows={6} onChange={(event) =>
        setSuggestion({ ...suggestion, text: event.target.value })} /></label>
      <button className="primary" disabled={!suggestion.text.trim()} onClick={() => add(suggestion.text)}>{words.insert}</button>
      {suggestion.diagram_nodes.length > 1 && <>
        {suggestion.diagram_nodes.map((node, index) => <label key={index}>{words.node} {index + 1}
          <input value={node} maxLength={55} onChange={(event) => {
            const diagram_nodes = [...suggestion.diagram_nodes];
            diagram_nodes[index] = event.target.value;
            setSuggestion({ ...suggestion, diagram_nodes });
          }} /></label>)}
        <button className="secondary" disabled={suggestion.diagram_nodes.some((node) => !node.trim())}
          onClick={() => { insertFlowDiagram(editor, suggestion.diagram_nodes); setStatus(words.inserted); }}>{words.diagram}</button>
      </>}
      <button className="text-button" onClick={() => { setSuggestion(undefined); setStatus(words.dismissed); }}>{words.dismiss}</button>
    </section>}
    <h3>{words.templateTitle}</h3>
    <label>{words.choose}<select value={template} onChange={(event) => setTemplate(event.target.value)}>
      {[...words.templates].sort((a, b) => Number(recent.current.includes(b.body)) - Number(recent.current.includes(a.body)))
        .map((option) => <option key={option.label} value={option.body}>{option.label}</option>)}
    </select></label>
    <button className="secondary" onClick={() => {
      recent.current = [template, ...recent.current.filter((item) => item !== template)].slice(0, 2);
      add(template);
    }}>{words.insertTemplate}</button>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>;
}
