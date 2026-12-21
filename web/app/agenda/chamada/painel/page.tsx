"use client";

import { CallDisplay } from "@/components/call-display";
import { useCalls } from "@/lib/use-calls";

/** Aba para abrir na TV. Mostra somente as chamadas públicas; não lista pacientes. */
export default function Page() {
  const { calls } = useCalls();
  return <CallDisplay calls={calls} />;
}
