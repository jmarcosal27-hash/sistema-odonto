import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Controle de prótese" };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
