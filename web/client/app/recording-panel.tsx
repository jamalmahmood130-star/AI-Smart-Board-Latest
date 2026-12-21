"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "../lib/api";
import { recordingCopy as words } from "../lib/copy";
import { canCapture, captureLecture, maximumRecordingBytes } from "../lib/capture";

type Recording = { id: string; state: "queued" | "processing" | "ready" | "failed"; transcript: string | null; created_at: string };
type Capture = Awaited<ReturnType<typeof captureLecture>>;

function elapsed(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, "0")).join(":");
}

export function RecordingPanel({ lectureId, report, active }: {
  lectureId: string;
  report: (status: string) => void;
  active: (pending: boolean) => void;
}) {
  const path = "/lectures/" + lectureId + "/recordings";
  const [items, setItems] = useState<Recording[]>([]);
  const [supported, setSupported] = useState(true);
  const [phase, setPhase] = useState<"idle" | "permission" | "capturing" | "uploading">("idle");
  const [seconds, setSeconds] = useState(0);
  const [confirmStop, setConfirmStop] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [draft, setDraft] = useState<Blob>();
  const [transcript, setTranscript] = useState<{ id: string; text: string }>();
  const [pendingDelete, setPendingDelete] = useState<string>();
  const [working, setWorking] = useState(false);
  const capture = useRef<Capture | null>(null);
  const uploadAbort = useRef<AbortController | null>(null);
  const discard = useRef(false);
  const mounted = useRef(false);
  const started = useRef(0);

  const processing = items.some((item) => item.state === "processing" || item.state === "queued");
  useEffect(() => {
    active(phase !== "idle" || !!draft);
    const message = phase === "capturing" ? words.recording + " " + elapsed(seconds)
      : phase === "uploading" ? words.uploading : phase === "permission" ? words.permission
      : processing ? words.processing : draft ? words.pending : "";
    report(message);
  }, [active, draft, phase, processing, report, seconds]);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    setSupported(canCapture());
    const refresh = () => api<Recording[]>(path, { signal: controller.signal }).then(setItems).catch(() => {
      if (!controller.signal.aborted) setError(words.listError);
    });
    void refresh();
    const poll = window.setInterval(refresh, 3500);
    return () => {
      mounted.current = false;
      report("");
      active(false);
      controller.abort();
      window.clearInterval(poll);
      uploadAbort.current?.abort();
      discard.current = true;
      if (capture.current?.recorder.state === "recording") capture.current.recorder.stop();
      capture.current?.release();
    };
  }, [active, path, report]);

  useEffect(() => {
    if (phase !== "capturing") return;
    const timer = window.setInterval(() => {
      const duration = Math.floor((Date.now() - started.current) / 1000);
      setSeconds(duration);
      if (duration >= 3600 && capture.current?.recorder.state === "recording") capture.current.recorder.stop();
    }, 250);
    return () => window.clearInterval(timer);
  }, [phase]);

  function failure(result: unknown) {
    setError(result instanceof ApiError ? result.message : words.operationError);
  }

  async function send(blob: Blob) {
    const controller = new AbortController();
    uploadAbort.current = controller;
    setPhase("uploading");
    setError("");
    setStatus("");
    const body = new FormData();
    body.set("file", blob, blob.type.startsWith("video/mp4") ? "lecture.mp4" : "lecture.webm");
    try {
      const result = await api<Recording>(path, { method: "POST", body, signal: controller.signal });
      setItems((entries) => [result, ...entries.filter((entry) => entry.id !== result.id)]);
      setDraft(undefined);
      setStatus(words.submitted);
    } catch (result) {
      if (controller.signal.aborted) setStatus(words.uploadCancelled);
      else failure(result);
    } finally {
      uploadAbort.current = null;
      setPhase("idle");
    }
  }

  async function start() {
    if (capture.current || phase !== "idle") return;
    setPhase("permission");
    setError("");
    setStatus("");
    setConfirmStop(false);
    discard.current = false;
    setSeconds(0);
    try {
      const session = await captureLecture();
      if (!mounted.current) {
        session.release();
        return;
      }
      capture.current = session;
      const parts: Blob[] = [];
      let bytes = 0;
      session.recorder.ondataavailable = ({ data }) => {
        if (!data.size || discard.current) return;
        if (bytes + data.size > maximumRecordingBytes) {
          if (session.recorder.state === "recording") session.recorder.stop();
          return;
        }
        parts.push(data);
        bytes += data.size;
      };
      session.recorder.onstop = () => {
        session.release();
        capture.current = null;
        if (!mounted.current) return;
        setConfirmStop(false);
        if (!discard.current && bytes > 0) {
          const blob = new Blob(parts, { type: session.recorder.mimeType });
          setDraft(blob);
          void send(blob);
        } else {
          setPhase("idle");
          setStatus(words.discarded);
        }
      };
      session.recorder.onerror = () => setError(words.operationError);
      session.video.addEventListener("ended", () => {
        if (session.recorder.state === "recording") session.recorder.stop();
      }, { once: true });
      started.current = Date.now();
      session.recorder.start(1000);
      setPhase("capturing");
    } catch {
      capture.current?.release();
      capture.current = null;
      setPhase("idle");
      setError(words.permissionError);
    }
  }

  function stop(drop: boolean) {
    discard.current = drop;
    if (capture.current?.recorder.state === "recording") capture.current.recorder.stop();
  }

  async function remove(id: string) {
    setWorking(true);
    setError("");
    try {
      await api(path + "/" + id, { method: "DELETE" });
      setItems((entries) => entries.filter((item) => item.id !== id));
      setStatus(words.deleted);
      setPendingDelete(undefined);
    } catch (result) {
      failure(result);
    } finally {
      setWorking(false);
    }
  }

  async function saveTranscript(event: React.FormEvent) {
    event.preventDefault();
    if (!transcript) return;
    setWorking(true);
    setError("");
    try {
      const result = await api<Recording>(path + "/" + transcript.id + "/transcript", {
        method: "PUT", body: JSON.stringify({ transcript: transcript.text }),
      });
      setItems((entries) => entries.map((item) => item.id === result.id ? result : item));
      setTranscript(undefined);
      setStatus(words.transcriptSaved);
    } catch (result) {
      failure(result);
    } finally {
      setWorking(false);
    }
  }

  return <div className="panel-content">
    <h2>{words.title}</h2>
    <p>{words.explain}</p>
    {!supported && <p role="status">{words.unsupported}</p>}
    {phase === "idle" && !draft && <button className="primary" disabled={!supported} onClick={() => void start()}>{words.start}</button>}
    {phase === "capturing" && (confirmStop ? <div className="recorder-controls">
      <p role="status">{words.stopConfirm}</p>
      <button className="primary" onClick={() => stop(false)}>{words.stopSave}</button>
      <button className="danger" onClick={() => stop(true)}>{words.discard}</button>
      <button className="secondary" onClick={() => setConfirmStop(false)}>{words.resume}</button>
    </div> : <button className="danger" onClick={() => setConfirmStop(true)}>{words.stop}</button>)}
    {phase === "permission" && <p role="status"><progress aria-label={words.permission} /> {words.permission}</p>}
    {phase === "uploading" && <><p role="status"><progress aria-label={words.uploading} /> {words.uploading}</p>
      <button className="secondary" onClick={() => uploadAbort.current?.abort()}>{words.cancelUpload}</button></>}
    {phase === "idle" && draft && <div className="recorder-controls">
      <button className="primary" onClick={() => void send(draft)}>{words.retry}</button>
      <button className="secondary" onClick={() => { setDraft(undefined); setStatus(words.discarded); }}>{words.discard}</button>
    </div>}
    {items.map((item) => <div className="recording-item" key={item.id}>
      <strong>{new Date(item.created_at + "Z").toLocaleString()}</strong>
      <p>{words.states[item.state]}</p>
      {item.state === "ready" && <a className="download" href={"/api" + path + "/" + item.id + "/video"}>{words.download}</a>}
      {item.state === "ready" && <button className="secondary" onClick={() => setTranscript({ id: item.id, text: item.transcript ?? "" })}>{words.transcript}</button>}
      {item.transcript && <a className="download" href={"/api" + path + "/" + item.id + "/transcript"}>{words.downloadTranscript}</a>}
      {pendingDelete === item.id ? <>
        <p>{words.deleteConfirm}</p>
        <button className="danger" disabled={working} onClick={() => void remove(item.id)}>{words.delete}</button>
        <button className="secondary" disabled={working} onClick={() => setPendingDelete(undefined)}>{words.cancel}</button>
      </> : <button className="text-button" onClick={() => setPendingDelete(item.id)}>{words.delete}</button>}
    </div>)}
    {transcript && <form onSubmit={saveTranscript}>
      <label>{words.transcript}<textarea rows={5} maxLength={12000} value={transcript.text} onChange={(event) =>
        setTranscript({ id: transcript.id, text: event.target.value })} /></label>
      <button className="primary" disabled={working}>{words.saveTranscript}</button>
      <button className="secondary" type="button" disabled={working} onClick={() => setTranscript(undefined)}>{words.cancel}</button>
    </form>}
    {status && <p role="status">{status}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>;
}
