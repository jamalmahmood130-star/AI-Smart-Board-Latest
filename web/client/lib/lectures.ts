import { copy } from "./copy";

export type Subject = (typeof copy.subjects)[number];
export type Lecture = { id: string; title: string; subject: Subject; revision: number; updated_at: string };
