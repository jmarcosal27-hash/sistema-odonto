// Mapa de aplicação: cores por dose e nomes de arquivo (sem React, sem rede).

/** Cor de cada dose (unidades padrão). */
export const DOSE_COLORS = [
  { dose: 1, color: "#ffd400", label: "Amarelo" }, { dose: 2, color: "#ff3b30", label: "Vermelho" },
  { dose: 3, color: "#34c759", label: "Verde" }, { dose: 4, color: "#0a84ff", label: "Azul" },
  { dose: 5, color: "#af52de", label: "Roxo" }, { dose: 6, color: "#ff9500", label: "Laranja" },
  { dose: 7, color: "#111111", label: "Preto" },
] as const;

/** Assinatura de uma ficha concluída fica nos arquivos do paciente com este nome. */
export const signatureName = (recordId: string) => `assinatura-anamnese-${recordId}.png`;
