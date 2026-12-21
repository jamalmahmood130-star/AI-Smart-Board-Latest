"use client";

import Link from "next/link";
import { CategoryMenu, ToolGroup } from "./category-menu";
import { PageNavigation } from "./page-navigation";
import { Spelling } from "./spelling";
import { TeachingToolbar } from "./teaching-toolbar";
import { useCallback, useEffect, useRef, useState } from "react";
import { slideBounds } from "../lib/slide-bounds";
import { react, Tldraw, createTLStore, getSnapshot, loadSnapshot, type Editor, type TLStoreSnapshot } from "tldraw";
import "tldraw/tldraw.css";
import { getAssetUrls } from "@tldraw/assets/selfHosted";
import { ApiError, api } from "../lib/api";
import { copy, lectureCopy as words } from "../lib/copy";
import type { Lecture } from "../lib/lectures";
import { FilesPanel } from "./files-panel";
import { filesCopy, recordingCopy, recognitionCopy, assistantCopy, subjectCopy, helpCopy } from "../lib/copy";
import dynamic from "next/dynamic";

const boardAssetUrls = getAssetUrls({ baseUrl: "/board-assets" });

const SubjectPanel = dynamic(() => import("./subject-panel").then((module) => module.SubjectPanel));
const AssistantPanel = dynamic(() => import("./assistant-panel").then((module) => module.AssistantPanel));
const RecognitionPanel = dynamic(() => import("./recognition-panel").then((module) => module.RecognitionPanel));
const RecordingPanel = dynamic(() => import("./recording-panel").then((module) => module.RecordingPanel));

type LoadedLecture = Lecture & { document: TLStoreSnapshot | null };

export function Board({ id, close }: { id: string; close: () => void }) {
  const [ready, setReady] = useState<{ lecture: LoadedLecture; store: ReturnType<typeof createTLStore> }>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api<LoadedLecture>("/lectures/" + id, { signal: controller.signal }).then((lecture) => {
      if (controller.signal.aborted) return;
      const store = createTLStore();
      if (lecture.document) loadSnapshot(store, { document: lecture.document });
      setReady({ lecture, store });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(failure instanceof ApiError ? failure.message : words.loadError);
    });
    return () => controller.abort();
  }, [id, reload]);

  if (ready) return <BoardWorkspace {...ready} close={close} />;
  return <main className="board-message">
    <button className="secondary" onClick={close}>{words.back}</button>
    {error ? <>
      <p role="alert" className="error">{error}</p>
      <button className="primary" onClick={() => { setError(""); setReload(reload + 1); }}>{words.retry}</button>
    </> : <p role="status"><progress aria-label={words.opening} /> {words.opening}</p>}
  </main>;
}

function BoardWorkspace({ lecture, store, close }: {
  lecture: LoadedLecture; store: ReturnType<typeof createTLStore>; close: () => void;
}) {
  const [status, setStatus] = useState(words.saved as string);
  const [error, setError] = useState("");
  const [dark, setDark] = useState(false);
  const [offline, setOffline] = useState(false);
  const [editor, setEditor] = useState<Editor>();
  const [panel, setPanel] = useState<"files" | "recorder" | "recognition" | "assistant" | "subject">();
  const [filePending, setFilePending] = useState(false);
  const [recorderVisited, setRecorderVisited] = useState(false);
  const [recordingPending, setRecordingPending] = useState(false);
  const [recordingStatus, setRecordingStatus] = useState("");
  const secondaryPending = useRef(false);
  secondaryPending.current = filePending || recordingPending;
  const [saveMode, setSaveMode] = useState<"manual" | "paused" | "auto">("manual");
  const automatic = useRef(false);
  const changes = useRef(0);
  const persisted = useRef(0);
  const revision = useRef(lecture.revision);
  const running = useRef(false);
  const blocked = useRef(false);
  const alive = useRef(false);
  const retry = useRef<() => void>(() => {});

  useEffect(() => {
    alive.current = true;
    function dirty() {
      return changes.current !== persisted.current;
    }
    async function save(manual = false) {
      if ((!manual && !automatic.current) || !dirty() || running.current || (blocked.current && !manual)) return;
      const checkpoint = changes.current;
      running.current = true;
      setStatus(words.saving);
      setError("");
      try {
        const result = await api<{ revision: number }>("/lectures/" + lecture.id + "/board", {
          method: "PUT",
          body: JSON.stringify({ revision: revision.current, document: getSnapshot(store).document }),
          signal: AbortSignal.timeout(20_000),
        });
        if (!alive.current) return;
        revision.current = result.revision;
        persisted.current = checkpoint;
        blocked.current = false;
        setStatus(dirty() ? words.unsaved : words.saved);
      } catch (failure) {
        if (!alive.current) return;
        blocked.current = failure instanceof ApiError && failure.status < 500;
        setStatus(words.unsaved);
        setError(failure instanceof ApiError ? failure.message : words.saveError);
      } finally {
        running.current = false;
      }
    }
    retry.current = () => { void save(true); };
    const unsubscribe = store.listen(() => {
      changes.current += 1;
      if (!running.current) setStatus(words.unsaved);
    }, { source: "user", scope: "document" });
    const autosave = window.setInterval(() => { void save(); }, 3000);
    const reconnect = () => { setOffline(false); void save(); };
    const disconnect = () => { setOffline(true); };
    setOffline(!navigator.onLine);
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty() || secondaryPending.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", disconnect);
    return () => {
      alive.current = false;
      unsubscribe();
      window.clearInterval(autosave);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", disconnect);
    };
  }, [lecture.id, store]);

  function leave() {
    if ((!secondaryPending.current && changes.current === persisted.current) || window.confirm(words.discard)) close();
  }

  const mountEditor = useCallback((instance: Editor) => {
    const fit = () => {
      instance.updateViewportScreenBounds(instance.getContainer());
      instance.setCamera(instance.getCamera(), { reset:true, immediate:true });
    };
    let fittedPage = "";
    const stop = react("fit lecture page", () => {
      const page = instance.getCurrentPage();
      if (page.id === fittedPage) return;
      fittedPage = page.id;
      const bounds = slideBounds(instance,page);
      if (!page.meta.slideBounds) instance.updatePage({ id:page.id, meta:{...page.meta,slideBounds:[bounds.x,bounds.y,bounds.w]} });
      instance.setCameraOptions({ constraints:{bounds,origin:{x:0.5,y:0.5},padding:{x:0,y:0},
        behavior:"contain",initialZoom:"fit-x",baseZoom:"fit-x"}, zoomSteps:[1,1.5,2,3,4] });
      fit();
    });
    const observer = new ResizeObserver(fit);
    observer.observe(instance.getContainer());
    setEditor(instance);
    setDark(instance.user.getUserPreferences().colorScheme === "dark");
    return () => { observer.disconnect(); stop(); };
  }, []);

  function changeTheme() {
    editor?.user.updateUserPreferences({ colorScheme: dark ? "light" : "dark" });
    setDark(!dark);
  }

  return <main className="board-workspace">
    <header className="board-header">
      <button className="secondary" onClick={leave}>{words.back}</button>
      <h1>{lecture.title}</h1>
      <span className="board-subject">{lecture.subject}</span>
      <div className="save-state">
        <CategoryMenu title={saveMode === "auto" ? "Auto-save on" : saveMode === "paused" ? "Saving paused" : "Save"} disabled={status === words.saving}>
          <button onClick={() => { automatic.current = false; setSaveMode("manual"); retry.current(); }}>Save now</button>
          <button aria-pressed={saveMode === "paused"} onClick={() => { automatic.current = false; setSaveMode("paused"); }}>Don’t save</button>
          <button aria-pressed={saveMode === "auto"} onClick={() => { automatic.current = true; setSaveMode("auto"); retry.current(); }}>Auto-save</button>
        </CategoryMenu>
        <span role="status">{status}</span>
      </div>

      <CategoryMenu title="Classroom tools" disabled={!editor || filePending}>
        <ToolGroup title="Lesson materials">
          <button onClick={() => setPanel("files")}>{filesCopy.title}</button>
          <button onClick={() => { setRecorderVisited(true); setPanel("recorder"); }}>{recordingCopy.title}</button>
        </ToolGroup>
        <ToolGroup title="Teaching">
          <button onClick={() => setPanel("recognition")}>{recognitionCopy.title}</button>
          <button onClick={() => setPanel("assistant")}>{assistantCopy.title}</button>
          <button onClick={() => setPanel("subject")}>{subjectCopy.title}</button>
        </ToolGroup>
        <ToolGroup title="Appearance"><button onClick={changeTheme}>{dark ? "Use light board" : "Use dark board"}</button></ToolGroup>
        {panel && <button onClick={() => setPanel(undefined)}>Close panel</button>}
      </CategoryMenu>
      <Link className="download" href="/help" target="_blank" rel="noopener noreferrer" aria-label={helpCopy.newTab}>{helpCopy.title}</Link>
      {recordingStatus && <span className={recordingStatus.startsWith(recordingCopy.recording) ? "recording-live" : "recording-status"} aria-live={recordingStatus.startsWith(recordingCopy.recording) ? "off" : "polite"}>{recordingStatus}</span>}
    </header>
    {editor && <><TeachingToolbar editor={editor} /><Spelling editor={editor} /></>}
    {offline && <p className="offline" role="status">{copy.offline}</p>}
    {error && <div className="board-notice"><p role="alert" className="error">{error}</p>
      <button className="secondary" onClick={() => retry.current()}>{words.retrySave}</button>
    </div>}
    <div className="board-area">
    <section className="board-canvas" aria-label={words.canvas}>
      <div className="slide-sheet"><Tldraw store={store} hideUi assetUrls={boardAssetUrls} onMount={mountEditor} licenseKey={process.env.NEXT_PUBLIC_TLDRAW_LICENSE_KEY} /></div>
    </section>
    {editor && panel === "files" && <aside className="board-panel" aria-label={filesCopy.title}>
      <FilesPanel editor={editor} lectureId={lecture.id} title={lecture.title} active={setFilePending} />
    </aside>}
    {editor && panel === "recognition" && <aside className="board-panel" aria-label={recognitionCopy.title}>
      <RecognitionPanel editor={editor} lectureId={lecture.id} />
    </aside>}
    {editor && panel === "assistant" && <aside className="board-panel" aria-label={assistantCopy.title}>
      <AssistantPanel editor={editor} lectureId={lecture.id} />
    </aside>}
    {editor && panel === "subject" && <aside className="board-panel" aria-label={subjectCopy.title}>
      <SubjectPanel editor={editor} lecture={lecture} />
    </aside>}
    {recorderVisited && <aside className="board-panel" aria-label={recordingCopy.title} hidden={panel !== "recorder"}>
      <RecordingPanel lectureId={lecture.id} report={setRecordingStatus} active={setRecordingPending} />
    </aside>}
    </div>
    {editor && <PageNavigation editor={editor} />}
  </main>;
}








