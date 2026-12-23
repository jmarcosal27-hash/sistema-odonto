import type { AnamnesisQuestion } from "../types.ts";

type Q = Omit<AnamnesisQuestion, "id">;

const t = (section: Q["section"], text: string, extra: Partial<Q> = {}): Q => ({ text, kind: "text", section, ...extra });
const y = (section: Q["section"], text: string, extra: Partial<Q> = {}): Q => ({ text, kind: "yesno", section, ...extra });

const CIRURGIA: Q["contexts"] = ["geral", "cirurgia"];

/**
 * Modelo padrão de anamnese (v2). Texto próprio, em linguagem simples.
 * Perguntas "core" mantêm o texto adaptável, mas não saem da ficha.
 * Revisão clínica pelo dentista responsável é necessária antes do uso (ver reviewedBy no template).
 */
export const ANAMNESE_PADRAO_V2: { name: string; version: string; questions: Q[] } = {
  name: "Anamnese padrão",
  version: "2.0",
  questions: [
    // Identificação (CPF/RG e endereço ficam no cadastro do paciente)
    t("identificacao", "Nome completo"),
    t("identificacao", "Data de nascimento"),
    t("identificacao", "Telefone para contato"),

    // Motivo da consulta
    t("motivo", "O que trouxe você à consulta? Quando isso começou?"),
    t("motivo", "Como isso mudou desde o começo?"),
    t("motivo", "O que você já fez a respeito?"),
    t("motivo", "Em que parte da boca ou do rosto você sente o incômodo?"),
    t("motivo", "De 0 a 10, qual a intensidade da dor hoje? (0 é sem dor)"),
    t("motivo", "Quando foi sua última consulta com dentista?"),
    t("motivo", "Como é a sua rotina de higiene? Escovação, fio dental e enxaguante."),

    // Alergias e medicamentos
    y("alergias_medicamentos", "Tem alergia a algum medicamento, como antibiótico ou anti-inflamatório?", { alert: true, core: true, summaryKey: "alergia" }),
    y("alergias_medicamentos", "Já teve alergia, desmaio ou coração acelerado depois de anestesia no dentista?", { alert: true, core: true }),
    y("alergias_medicamentos", "Tem alergia a látex?", { alert: true, core: true, help: "Látex é a borracha de luvas e de alguns materiais." }),
    y("alergias_medicamentos", "Tem alergia a metal ou a outro material usado em tratamentos?", { alert: true }),
    y("alergias_medicamentos", "Usa algum medicamento, suplemento ou chá medicinal? Se sim, escreva os nomes.", { core: true, summaryKey: "medicamentos" }),
    y("alergias_medicamentos", "Usa remédio para afinar o sangue ou evitar coágulos (anticoagulante)?", { alert: true, core: true, summaryKey: "anticoagulante", help: "Inclui quem toma aspirina todos os dias ou remédio que evita trombose." }),
    y("alergias_medicamentos", "Usa ou já usou remédio para os ossos, em comprimido ou injeção (como bifosfonato ou denosumabe)?", { alert: true, core: true, help: "Se sim, escreva quando usou e por quanto tempo." }),
    y("alergias_medicamentos", "Tem osteoporose?"),
    y("alergias_medicamentos", "Está grávida, pode estar grávida ou amamentando?", { alert: true, core: true, summaryKey: "gestacao", help: "Se não se aplica a você, marque \"Não se aplica\"." }),

    // Coração e sangue
    y("coracao_sangue", "Tem pressão alta (hipertensão)?", { core: true, summaryKey: "pressao" }),
    y("coracao_sangue", "Tem pressão baixa?"),
    y("coracao_sangue", "Tem algum problema no coração?", { alert: true, core: true, summaryKey: "cardiaco", help: "Inclui arritmia, que é o batimento fora do ritmo." }),
    y("coracao_sangue", "Usa marca-passo ou outro aparelho no peito para o coração?", { alert: true }),
    y("coracao_sangue", "Já teve endocardite, febre reumática ou fez troca de válvula do coração?", { alert: true, core: true, help: "Endocardite é uma infecção na parte interna do coração." }),
    y("coracao_sangue", "Já teve infarto, derrame (AVC) ou colocou stent?", { alert: true, core: true, help: "Se sim, escreva quando foi." }),
    y("coracao_sangue", "Quando se corta, o sangramento demora a parar?", { alert: true, core: true }),
    y("coracao_sangue", "Tem anemia?"),

    // Saúde geral
    y("saude_geral", "Está em tratamento médico no momento?"),
    y("saude_geral", "Teve internação ou cirurgia nos últimos 12 meses?", { help: "O prazo de 12 meses é só uma referência." }),
    y("saude_geral", "Tem diabetes?", { alert: true, core: true, summaryKey: "diabetes" }),
    y("saude_geral", "Tem ou já teve problema nos rins?", { alert: true }),
    y("saude_geral", "Tem ou já teve problema no fígado?", { alert: true }),
    y("saude_geral", "Tem asma, bronquite ou outro problema no pulmão?"),
    y("saude_geral", "Já teve convulsão ou epilepsia?", { alert: true }),
    y("saude_geral", "Costuma desmaiar ou passar mal com agulha, sangue ou anestesia?"),
    y("saude_geral", "Tem doença autoimune?", { core: true, help: "Doença autoimune é quando o corpo ataca as próprias células, como lúpus." }),
    y("saude_geral", "Tem imunidade baixa?", { alert: true }),
    y("saude_geral", "Fez transplante de órgão ou de medula?", { alert: true }),
    y("saude_geral", "Tem ou já teve câncer? Se sim, qual tratamento fez?", { alert: true, core: true, help: "Por exemplo, cirurgia, quimioterapia, radioterapia ou imunoterapia." }),
    y("saude_geral", "Já fez radioterapia na cabeça ou no pescoço?", { alert: true }),
    y("saude_geral", "Tem alguma doença que pode passar para outras pessoas, como hepatite, HIV ou tuberculose?", { core: true, help: "Só o dentista e a equipe de saúde veem esta resposta." }),
    y("saude_geral", "Sente medo ou ansiedade para ser atendido no dentista?"),
    // HOF
    y("saude_geral", "Já teve reação a preenchedor ou toxina botulínica?", { alert: true, contexts: ["hof"] }),
    y("saude_geral", "Já fez preenchimento ou colocou algum material no rosto?", { contexts: ["hof"], help: "Se sim, escreva o que foi e quando." }),
    y("saude_geral", "Tem infecção de pele ativa na região a tratar?", { alert: true, contexts: ["hof"], help: "Por exemplo, espinhas inflamadas, feridas ou manchas vermelhas com secreção." }),
    y("saude_geral", "Tem herpes labial que volta com frequência?", { contexts: ["hof"] }),
    y("saude_geral", "Sua cicatrização costuma deixar cicatriz grossa ou elevada?", { contexts: ["hof"], help: "Queloide é uma cicatriz que cresce além do corte." }),
    y("saude_geral", "Tem miastenia ou outra doença dos nervos ou dos músculos?", { alert: true, contexts: ["hof"] }),
    y("saude_geral", "Usa aspirina ou anti-inflamatório quase todo dia?", { contexts: ["hof"], help: "Esses remédios podem causar manchas roxas depois do procedimento." }),

    // Saúde bucal
    y("saude_bucal", "A gengiva sangra?"),
    y("saude_bucal", "Algum dente está mole?"),
    y("saude_bucal", "Tem alguma ferida na boca que não sara há mais de 15 dias?", { alert: true }),
    y("saude_bucal", "Sente a boca seca?"),
    y("saude_bucal", "Sente dor ao mastigar?"),
    y("saude_bucal", "Sente dor, estalo ou travamento ao abrir a boca?"),
    y("saude_bucal", "Range ou aperta os dentes de dia ou à noite?"),
    y("saude_bucal", "Usa aparelho, placa ou prótese, ou tem implante na boca?"),
    y("saude_bucal", "Já teve algum problema em tratamento no dentista, como sangramento que não parou, desmaio, reação à anestesia ou infecção?"),
    // Orto
    y("saude_bucal", "Acorda com dor de cabeça ou dor no rosto, perto do ouvido?", { contexts: ["orto"] }),

    // Hábitos
    y("habitos", "Fuma ou usa tabaco de qualquer tipo (inclui narguilé e vape)?"),
    t("habitos", "Quantas vezes por semana toma bebida alcoólica?"),
    y("habitos", "Usa maconha, cocaína, crack ou outras drogas?", { help: "Você pode preferir conversar com o dentista." }),
    y("habitos", "Tem ou teve o hábito de chupar dedo, roer unha ou morder objetos?", { contexts: ["orto"] }),
    y("habitos", "Respira pela boca ou ronca durante o sono?", { contexts: ["orto"] }),
    t("habitos", "Tem mais alguma informação sobre a sua saúde que a equipe deva saber?"),
  ],
};

export const ANAMNESE_DECLARACAO =
  "Declaro que informei o que sei sobre a minha saúde. Pude tirar minhas dúvidas e me comprometo a avisar a equipe se algo mudar. " +
  "Li o aviso sobre o uso dos meus dados. " +
  "Se o paciente for menor ou não puder assinar, assina o responsável legal, com nome e parentesco. " +
  "Esta ficha não é um consentimento para procedimento nem uma autorização de uso de imagem.";

// A redação final deste aviso depende da política de privacidade da clínica e deve ser validada pelo jurídico.
export const ANAMNESE_AVISO_DADOS =
  "Os dados de saúde desta ficha são usados para o seu atendimento e para cumprir obrigações legais, como a guarda do prontuário, e ficam sob sigilo profissional. " +
  "A clínica é a responsável por esses dados. Para pedir acesso ou correção, fale com a clínica. " +
  "Preencher esta ficha não autoriza a divulgação das suas informações.";

export const ANAMNESE_FONTES: string[] = [
  "Texto escrito para o SmillicOS.",
  "O dentista responsável deve revisar o modelo antes de usá-lo.",
];
