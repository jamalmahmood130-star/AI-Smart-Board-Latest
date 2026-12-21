"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ApiError, api } from "../lib/api";
import { copy, lectureCopy as words } from "../lib/copy";
import type { Lecture } from "../lib/lectures";

export function LectureList({ open }: { open: (id: string) => void }) {
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [pending, setPending] = useState(words.loading as string);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const [confirm, setConfirm] = useState<Lecture | null>(null);
  const showError = (failure: unknown) => setError(failure instanceof ApiError ? failure.message : copy.connectionError);

  useEffect(() => {
    const controller = new AbortController();
    api<Lecture[]>("/lectures", { signal: controller.signal }).then((results) => {
      setLectures(results);
      setMore(results.length === 50);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) showError(failure);
    }).finally(() => {
      if (!controller.signal.aborted) setPending("");
    });
    return () => controller.abort();
  }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setPending(words.creating);
    setError("");
    try {
      const lecture = await api<Lecture>("/lectures", { method: "POST", body: JSON.stringify(fields) });
      open(lecture.id);
    } catch (failure) {
      showError(failure);
      setPending("");
    }
  }

  async function remove(lecture: Lecture) {
    setPending(words.deleting);
    setError("");
    try {
      await api("/lectures/" + lecture.id, { method: "DELETE" });
      setLectures((items) => items.filter((item) => item.id !== lecture.id));
      setConfirm(null);
    } catch (failure) {
      showError(failure);
    } finally {
      setPending("");
    }
  }

  async function loadMore() {
    setPending(words.loading);
    setError("");
    try {
      const results = await api<Lecture[]>("/lectures?offset=" + lectures.length);
      setLectures((items) => [...items, ...results.filter((result) => !items.some((item) => item.id === result.id))]);
      setMore(results.length === 50);
    } catch (failure) {
      showError(failure);
    } finally {
      setPending("");
    }
  }

  return <main className="lecture-home">
    <h1>{words.title}</h1>
    <section className="entry" aria-labelledby="new-lecture">
      <h2 id="new-lecture">{words.newLecture}</h2>
      <form className="lecture-form" onSubmit={create}>
        <label>{words.lectureTitle}<input name="title" required maxLength={80} /></label>
        <label>{words.subject}<select name="subject">{copy.subjects.map((subject) => <option key={subject}>{subject}</option>)}</select></label>
        <button className="primary" disabled={!!pending}>{words.create}</button>
      </form>
    </section>
    <section aria-labelledby="recent-lectures">
      <h2 id="recent-lectures">{words.recent}</h2>
      {!!pending && <p role="status"><progress aria-label={pending} /> {pending}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {!pending && !error && lectures.length === 0 && <p>{words.empty}</p>}
      <ul className="lecture-list">
        {lectures.map((lecture) => <li key={lecture.id}>
          <div><strong>{lecture.title}</strong><span>{lecture.subject}</span></div>
          {confirm?.id === lecture.id ? <div className="lecture-actions">
            <span role="status">{words.confirmDelete}</span>
            <button className="secondary" disabled={!!pending} onClick={() => setConfirm(null)}>{words.cancel}</button>
            <button className="danger" disabled={!!pending} onClick={() => remove(lecture)}>{words.delete}</button>
          </div> : <div className="lecture-actions">
            <button className="secondary" aria-label={words.open + " " + lecture.title} onClick={() => open(lecture.id)}>{words.open}</button>
            <button className="text-button" aria-label={words.delete + " " + lecture.title} onClick={() => setConfirm(lecture)}>{words.delete}</button>
          </div>}
        </li>)}
      </ul>
      {more && <button className="secondary" disabled={!!pending} onClick={loadMore}>{words.more}</button>}
    </section>
  </main>;
}
