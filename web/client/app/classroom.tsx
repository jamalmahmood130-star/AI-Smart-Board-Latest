"use client";

import Link from "next/link";
import { Walkthrough } from "./walkthrough";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError, api, type Profile } from "../lib/api";
import { copy, helpCopy } from "../lib/copy";
import { Board } from "./board-loader";
import { LectureList } from "./lecture-list";

export function Classroom() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [pending, setPending] = useState(copy.verifying as string);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [lecture, setLecture] = useState<string>();
  const registering = mode === "register";

  useEffect(() => {
    const controller = new AbortController();
    api<Profile>("/auth/me", { signal: controller.signal }).then(setProfile).catch((failure: unknown) => {
      if (!controller.signal.aborted && !(failure instanceof ApiError && failure.status === 401)) {
        setError(copy.connectionError);
      }
    }).finally(() => {
      if (!controller.signal.aborted) setPending("");
    });
    const connectivity = () => setOffline(!navigator.onLine);
    connectivity();
    window.addEventListener("offline", connectivity);
    window.addEventListener("online", connectivity);
    return () => {
      controller.abort();
      window.removeEventListener("offline", connectivity);
      window.removeEventListener("online", connectivity);
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setPending(registering ? copy.signingUp : copy.signingIn);
    try {
      setProfile(await api<Profile>("/auth/" + mode, {
        method: "POST", body: JSON.stringify(Object.fromEntries(form)),
      }));
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : copy.connectionError);
    } finally {
      setPending("");
    }
  }

  async function signOut() {
    setError("");
    setPending(copy.signingOut);
    try {
      await api("/auth/logout", { method: "POST" });
      setProfile(null);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : copy.connectionError);
    } finally {
      setPending("");
    }
  }

  if (profile && lecture) return <Board key={lecture} id={lecture} close={() => setLecture(undefined)} />;

  return <>
    <header className="site-header">
      <span className="brand"><span className="brand-icon" aria-hidden="true">✦</span>{copy.brand}</span>
      <div className="site-actions"><Link className="download" href="/help">{helpCopy.title}</Link>{profile && <button className="secondary" disabled={!!pending} onClick={signOut}>{copy.signOut}</button>}</div>
    </header>
    {offline && <p role="status" className="offline">{copy.offline}</p>}
    {profile ? <><Walkthrough userId={profile.id} /><LectureList open={setLecture} /></> : <main className="landing">
      <section className="intro" aria-labelledby="classroom-title">
        <div className="subject-line">{copy.subjects.join("  ·  ")}</div>
        <h1 id="classroom-title">{copy.headline}</h1>
        <p>{copy.tagline}</p>
      </section>
      <section className="entry" aria-labelledby="account-title">
        <h2 id="account-title">{registering ? copy.signUp : copy.signIn}</h2>
        
          <p>{registering ? copy.signUpHint : copy.signInHint}</p>
          <form key={mode} onSubmit={submit}>
            {registering && <label>{copy.name}<input name="name" autoComplete="name" maxLength={50} required /></label>}
            <label>{copy.email}<input type="email" name="email" autoComplete="username" maxLength={254} required /></label>
            <label>{copy.password}<input type="password" name="password" autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 12 : 1} maxLength={128} aria-describedby={registering ? "password-hint" : undefined} required /></label>
            {registering && <span id="password-hint" className="hint">{copy.passwordHint}</span>}
            <button className="primary" disabled={!!pending || offline} type="submit">{registering ? copy.signUp : copy.signIn}</button>
          </form>
          <div className="switch-form">
            <span>{registering ? copy.hasAccount : copy.noAccount}</span>
            <button className="text-button" disabled={!!pending} onClick={() => { setError(""); setMode(registering ? "login" : "register"); }}>{registering ? copy.signIn : copy.signUp}</button>
          </div>

        <div aria-live="polite" role="status">{pending && <p><progress aria-label={pending} /> {pending}</p>}</div>
        {error && <p role="alert" className="error">{error}</p>}
      </section>
    </main>}
  </>;
}
