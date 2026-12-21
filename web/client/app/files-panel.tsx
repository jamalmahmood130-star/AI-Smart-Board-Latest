"use client";

import { useEffect, useRef, useState } from "react";
import type { Editor } from "tldraw";
import { api, ApiError } from "../lib/api";
import { filesCopy as words } from "../lib/copy";
import { exportBoardPdf, pdfPage, placeImage } from "../lib/board-media";

type UploadedFile = { id: string; original_name: string; media_type: string; byte_count: number };
const types = ["application/pdf", "image/png", "image/jpeg", "image/webp"];

export function FilesPanel({ editor, lectureId, title, active }: {
  editor: Editor; lectureId: string; title: string; active: (pending: boolean) => void;
}) {
  const path = "/lectures/" + lectureId + "/files";
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [selected, setSelected] = useState<UploadedFile>();
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState<number>();
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [download, setDownload] = useState("");
  useEffect(() => () => { if (download) URL.revokeObjectURL(download); }, [download]);
  const operation = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<UploadedFile[]>(path, { signal: controller.signal }).then(setFiles).catch(() => {
      if (!controller.signal.aborted) setError(words.listError);
    });
    return () => {
      controller.abort();
      operation.current?.abort();
    };
  }, [path]);

  async function run(message: string, work: (signal: AbortSignal) => Promise<string>) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    active(true);
    setBusy(message);
    setError("");
    setStatus("");
    try {
      const result = await work(controller.signal);
      setStatus(result);
    } catch (failure) {
      if (controller.signal.aborted) setStatus(words.cancelled);
      else setError(failure instanceof ApiError ? failure.message : words.operationError);
    } finally {
      operation.current = null;
      active(false);
      setBusy("");
    }
  }

  async function upload(file: File, signal: AbortSignal) {
    const body = new FormData();
    body.set("file", file);
    return api<UploadedFile>(path, { method: "POST", body, signal });
  }

  function addFile(file: File) {
    if (!types.includes(file.type) || !file.size || file.size > 15 * 1024 * 1024) {
      setError(words.invalid);
      return;
    }
    void run(words.uploading, async (signal) => {
      const saved = await upload(file, signal);
      setFiles((items) => [saved, ...items]);
      setSelected(saved);
      setPage(1);
      setTotal(undefined);
      return words.uploaded;
    });
  }

  function place() {
    if (!selected) return;
    void run(words.preparing, async (signal) => {
      let src = "/api" + path + "/" + selected.id;
      if (selected.media_type === "application/pdf") {
        const result = await pdfPage(src, page, signal);
        setTotal(result.total);
        if (!result.blob) throw new ApiError(400, words.pageRange + " " + result.total);
        const name = selected.original_name.slice(0, 90) + " — " + page + ".jpg";
        const rendered = await upload(new File([result.blob], name, { type: "image/jpeg" }), signal);
        setFiles((items) => [rendered, ...items]);
        src = "/api" + path + "/" + rendered.id;
        signal.throwIfAborted();
        placeImage(editor, { name, src, type: rendered.media_type, width: result.width, height: result.height });
      } else {
        const image = new Image();
        image.src = src;
        await image.decode();
        signal.throwIfAborted();
        placeImage(editor, { name: selected.original_name, src, type: selected.media_type,
          width: image.naturalWidth, height: image.naturalHeight });
      }
      return words.placed;
    });
  }

  return <div className="panel-content">
    <h2>{words.title}</h2>
    <label>{words.upload}<input type="file" accept={types.join(",")} disabled={!!busy} onChange={(event) => {
      const file = event.currentTarget.files?.[0];
      if (file) addFile(file);
      event.currentTarget.value = "";
    }} /></label>
    {files.length > 0 && <label>{words.select}
      <select disabled={!!busy} value={selected?.id ?? ""} onChange={(event) => {
        setSelected(files.find((file) => file.id === event.target.value));
        setPage(1);
        setTotal(undefined);
      }}>
        <option value="">{words.choose}</option>
        {files.map((file) => <option key={file.id} value={file.id}>{file.original_name}</option>)}
      </select>
    </label>}
    {selected?.media_type === "application/pdf" && <label>{words.page}{total ? " / " + total : ""}
      <input type="number" min={1} max={total} value={page} onChange={(event) => setPage(Math.max(1, Number(event.target.value) || 1))} />
    </label>}
    <button className="secondary" disabled={!selected || !!busy} onClick={place}>{words.place}</button>
    <button className="primary" disabled={!!busy} onClick={() => void run(words.exporting, async (signal) => {
      setDownload("");
      const blob = await exportBoardPdf(editor, signal, (progress) => setBusy(words.exporting + " " + progress));
      setDownload(URL.createObjectURL(blob)); return "PDF ready to download.";
    })}>Generate lecture PDF</button>{download && <a className="download" href={download} download={title + ".pdf"}>Download lecture PDF</a>}
    {busy && <><p role="status"><progress aria-label={busy} /> {busy}</p>
      <button className="secondary" onClick={() => operation.current?.abort()}>{words.cancel}</button></>}
    {status && <p role="status">{status}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}

