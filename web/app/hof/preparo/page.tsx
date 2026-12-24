import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOXIN_TOOLS } from "@/lib/flags";
import { HofPreparo } from "@/components/hof-preparo";

export const metadata: Metadata = { title: "Preparo do frasco" };

export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return <HofPreparo />;
}
