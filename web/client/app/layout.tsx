import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "AI Smart Board",
  description: "An interactive teaching board for Maths, Physics, Chemistry and Biology.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
