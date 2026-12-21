"use client";

import { useEffect, useRef, useState } from "react";
import { getPointsFromDrawSegments, type Editor } from "tldraw";
import { ApiError, api } from "../lib/api";
import { recognitionCopy as words } from "../lib/copy";
import { insertBoardText } from "../lib/board-text";

type Recognition = { text: string; latex: string; uncertain: boolean; notes: string };

export function RecognitionPanel({ editor, lectureId }: { editor: Editor; lectureId: string }) {
  const [result, setResult] = useState<Recognition>();
  const [engine, setEngine] = useState("text");
  const offline = engine !== "gemini";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const work = useRef<AbortController | null>(null);
  useEffect(() => () => work.current?.abort(), []);

  async function recognize() {
    const selected = new Set(editor.getSelectedShapeIds());
    const shapes = editor.getCurrentPageShapesSorted().filter(shape => !selected.size || selected.has(shape.id)).filter(shape => shape.type === "draw");
    setStatus("");
    setError("");
    if (!shapes.length) {
      setError(words.empty);
      return;
    }
    const ids = shapes.map((shape) => shape.id);
    const bounds = editor.getShapesPageBounds(ids);
    if (!bounds || Math.max(bounds.w, bounds.h) === 0) {
      setError(words.empty);
      return;
    }
    setBusy(true);
    setResult(undefined);
    const controller = new AbortController();
    work.current = controller;
    try {
      if (offline) {
        const strokes = shapes.map(shape => {
          const transform = editor.getShapePageTransform(shape);
          return getPointsFromDrawSegments(shape.props.segments, shape.props.scaleX, shape.props.scaleY).map(local => {
            const point = transform.applyToPoint(local);
            return [point.x, point.y];
          });
        }).filter(stroke => stroke.length);
        const response = await api<Recognition>("/lectures/" + lectureId + "/recognition/offline", {
          method: "POST", body: JSON.stringify({strokes, content: engine}), signal: controller.signal,
        });
        setResult(response);
        return;
      }
      const image = await editor.toImage(ids, {
        format: "png", background: true, darkMode: false, pixelRatio: 1,
        scale: Math.min(2, 1500 / Math.max(bounds.w, bounds.h)),
      });
      controller.signal.throwIfAborted();
      const data = new FormData();
      data.set("file", image.blob, "handwriting.png");
      const response = await api<Recognition>("/lectures/" + lectureId + "/recognition", {
        method: "POST", body: data, signal: controller.signal,
      });
      setResult(response);
    } catch (failure) {
      if (controller.signal.aborted) setStatus(words.cancelled);
      else setError(failure instanceof ApiError ? failure.message : words.error);
    } finally {
      if (work.current === controller) work.current = null;
      setBusy(false);
    }
  }

  return <div className="panel-content">
    <h2>{words.title}</h2>
    <label>Recognition engine<select disabled={busy} value={engine} onChange={event => {
      setEngine(event.target.value); setResult(undefined); setError(""); setStatus("");
    }}>
      <option value="text">Offline · Handwritten text</option>
      <option value="digit">Offline · Single digit</option>
      <option value="gemini">Online · Gemini (text and LaTeX)</option>
    </select></label>
    <p>{engine === "digit" ? "Select one handwritten digit (0–9) to read it locally." : offline ? "Select pen strokes or read the whole page. The classroom computer processes the original pen movements locally." : words.explain}</p>
    <button className="primary" disabled={busy} onClick={() => void recognize()}>{words.recognize}</button>
    {busy && <><p role="status"><progress aria-label={words.working} /> {words.working}</p>
      <button className="secondary" onClick={() => work.current?.abort()}>{words.cancel}</button></>}
    {result && <>
      <p>{result.uncertain ? words.uncertain : words.review} {result.notes}</p>
      <label>{words.text}<textarea rows={4} value={result.text} onChange={(event) => setResult({ ...result, text: event.target.value })} /></label>
      {!offline && <label>{words.latex}<textarea rows={4} value={result.latex} onChange={(event) => setResult({ ...result, latex: event.target.value })} /></label>}
      <button className="primary" disabled={!result.text.trim()} onClick={() => { insertBoardText(editor, result.text.trim()); setStatus(words.inserted); }}>{words.insertText}</button>
      {!offline && <button className="secondary" disabled={!result.latex.trim()} onClick={() => { insertBoardText(editor, result.latex.trim()); setStatus(words.inserted); }}>{words.insertLatex}</button>}
      <button className="text-button" onClick={() => { setResult(undefined); setStatus(words.dismissed); }}>{words.dismiss}</button>
    </>}
    {status && <p role="status">{status}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>;
}



