"use client";

import dynamic from "next/dynamic";
import { lectureCopy as words } from "../lib/copy";

export const Board = dynamic(() => import("./board").then((module) => module.Board), {
  ssr: false,
  loading: () => <main className="board-message"><progress aria-label={words.opening} /> {words.opening}</main>,
});
