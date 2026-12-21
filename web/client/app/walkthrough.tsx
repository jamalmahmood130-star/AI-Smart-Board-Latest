"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { helpCopy as words } from "../lib/copy";

export function Walkthrough({ userId }: { userId: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const key = "smart-board-walkthrough-" + userId;
  useEffect(() => {
    try {
      if (!localStorage.getItem(key) && !dialog.current?.open) dialog.current?.showModal();
    } catch {
      // The Help page remains available when shared-browser storage is disabled.
    }
  }, [key]);

  const last = step === words.steps.length - 1;

  function close() {
    try { localStorage.setItem(key, "seen"); } catch { /* Storage may be disabled. */ }
    dialog.current?.close();
  }

  return <dialog ref={dialog} className="walkthrough" aria-labelledby="walkthrough-title" onCancel={close}>
    <h2 id="walkthrough-title">{words.walkthrough}</h2>
    <p className="hint">{step + 1} / {words.steps.length}</p>
    <h3>{words.steps[step].title}</h3>
    <p>{words.steps[step].text}</p>
    <div className="lecture-actions">
      {step > 0 && <button className="secondary" onClick={() => setStep(step - 1)}>{words.previous}</button>}
      <button className="primary" autoFocus onClick={() => last ? close() : setStep(step + 1)}>{last ? words.finish : words.next}</button>
      {!last && <button className="text-button" onClick={close}>{words.skip}</button>}
      <Link className="download" href="/help" onClick={close}>{words.title}</Link>
    </div>
  </dialog>;
}
