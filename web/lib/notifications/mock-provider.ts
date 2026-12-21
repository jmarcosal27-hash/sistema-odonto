import type { ConfirmationProvider, ConfirmationRequest, ConfirmationResult } from "./provider.ts";

/** Provedor simulado: não faz chamada de rede, não lê credencial, não envia nada. `failFor` serve para testar falhas. */
export function mockProvider(opts: { failFor?: (r: ConfirmationRequest) => boolean } = {}): ConfirmationProvider & { sent: ConfirmationRequest[] } {
  const sent: ConfirmationRequest[] = [];
  return {
    sent,
    async sendConfirmation(r: ConfirmationRequest): Promise<ConfirmationResult> {
      if (opts.failFor?.(r)) return { ok: false, simulated: true, error: "falha simulada" };
      sent.push(r);
      return { ok: true, simulated: true };
    },
  };
}
