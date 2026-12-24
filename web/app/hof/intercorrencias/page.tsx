import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOXIN_TOOLS } from "@/lib/flags";
import { HofIntercorrencias } from "@/components/hof-intercorrencias";

export const metadata: Metadata = { title: "Intercorrências" };

export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return <HofIntercorrencias />;
}
