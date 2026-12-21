// Contrato de envio de confirmação. NENHUMA implementação real existe: só o provedor simulado (mock-provider.ts).
// Quando houver integração oficial, ela implementa esta interface; nada fora deste arquivo precisa mudar.
export interface ConfirmationRequest {
  /** Chave de idempotência: o mesmo pedido repetido não pode gerar duas mensagens. */
  key: string;
  appointmentId: string;
  channel: "whatsapp";
  /** Só o necessário para montar a mensagem; nada de prontuário ou financeiro. */
  firstName: string;
  date: string;
  time: string;
}
export interface ConfirmationResult {
  ok: boolean;
  /** true = nada saiu do sistema. Simulação NUNCA conta como mensagem entregue. */
  simulated: boolean;
  /** Texto curto e sanitizado (sem telefone, sem nome completo). */
  error?: string;
}
export interface ConfirmationProvider {
  sendConfirmation(input: ConfirmationRequest): Promise<ConfirmationResult>;
}
