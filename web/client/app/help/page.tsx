import Link from "next/link";
import { helpCopy as words } from "../../lib/copy";
import { HelpSearch } from "./search";

export default function HelpPage() {
  return <main className="help-page">
    <Link className="download" href="/">{words.back}</Link>
    <h1>{words.title}</h1>
    <HelpSearch />
  </main>;
}
