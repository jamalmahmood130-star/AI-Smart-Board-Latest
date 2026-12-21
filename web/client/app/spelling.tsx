"use client";

import { useEffect, useState } from "react";
import { useValue, type Editor } from "tldraw";
import nspell from "nspell";

async function dictionary() {
  const [aff, dic] = await Promise.all(["index.aff", "index.dic"].map(async file => {
    const response = await fetch("/board-assets/" + file);
    if (!response.ok) throw new Error("Dictionary unavailable");
    return response.text();
  }));
  return nspell(aff, dic);
}

let english: ReturnType<typeof dictionary> | undefined;

export function Spelling({editor}: {editor: Editor}) {
  const rich = useValue("typing", () => editor.getRichTextEditor(), [editor]);
  const [hint, setHint] = useState<{word:string; start:number; choices:string[]}>();
  useEffect(() => {
    setHint(undefined);
    if (!rich || rich.isDestroyed) return;
    rich.view.dom.spellcheck = true;
    let timer: number;
    let version = 0;
    function check() {
      const token = ++version;
      window.clearTimeout(timer);
      setHint(undefined);
      timer = window.setTimeout(async () => {
        if (!rich || rich.isDestroyed) return;
        const { $from, empty } = rich.state.selection;
        if (!empty) return;
        const before = $from.parent.textBetween(0,$from.parentOffset);
        const match = /\b([A-Za-z']{3,30})[ .,!?]*$/.exec(before);
        if (!match) return;
        const word = match[1];
        const start = $from.start() + match.index;
        try {
          const checker = await (english ??= dictionary());
          if (version !== token || checker.correct(word)) return;
          setHint({word,start,choices:checker.suggest(word).slice(0, 7)});
        } catch { english = undefined; }
      }, 400);
    }
    rich.on("update",check);
    rich.on("selectionUpdate",check);
    return () => {
      version++;
      window.clearTimeout(timer);
      rich.off("update",check);
      rich.off("selectionUpdate",check);
    };
  },[rich]);
  if (!hint || !rich) return null;
  return <div className="spell-strip" aria-live="polite">
    <span>Check “{hint.word}”</span>
    {hint.choices.map(choice => <button key={choice} onMouseDown={event=>event.preventDefault()} onClick={()=>{
      const end = hint.start + hint.word.length;
      if (!rich.isDestroyed && rich.state.doc.textBetween(hint.start,end) === hint.word) {
        rich.chain().focus().insertContentAt({from:hint.start,to:end},choice).run();
      }
      setHint(undefined);
    }}>{choice}</button>)}
    <button onMouseDown={event=>event.preventDefault()} onClick={()=>setHint(undefined)}>Ignore</button>
  </div>;
}
