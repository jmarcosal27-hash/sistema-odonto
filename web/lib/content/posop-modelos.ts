// Modelos da casa de orientações pós-procedimento. Texto de apoio ao paciente, em linguagem simples.
// Regras: sem nome de medicamento, dose, intervalo ou duração de remédio; sem promessa de resultado.
// A prescrição é transcrita pelo profissional em cada documento. Todo texto deve ser revisado pelo dentista responsável.
import type { PostopBlock, PostopBlockKind, PostopPeriod, PostopTemplate } from "../types";

type Alvo = "tooth" | "arch" | "none";
type Linha = [PostopPeriod, PostopBlockKind, string];

const SUFIXO: Record<PostopPeriod, string> = {
  primeiras_24h: "24h",
  dias_2_3: "2a3",
  dias_4_7: "4a7",
  depois: "depois",
};

const APOIO =
  "Estas orientações são de apoio e não substituem a conversa com seu dentista, que pode ajustá-las ao seu caso.";

// Tom único: "seu dentista" (inclusive na harmonização, feita por dentista) e "o consultório" para contato.
const MEDICACAO: Linha = ["primeiras_24h", "fazer", "Se seu dentista prescreveu medicação, use exatamente como ele indicou."];
const MEDICACAO_REPETE: Linha = ["dias_2_3", "fazer", "Se seu dentista prescreveu medicação, continue usando exatamente como ele indicou."];
const COMPRESSA: Linha = ["primeiras_24h", "fazer", "Use compressa fria por fora do rosto, em períodos curtos, como seu dentista orientou. Não encoste gelo direto na pele."];
const GAZE: Linha = ["primeiras_24h", "fazer", "Se foi usada gaze, morda com firmeza, sem trocar de posição, pelo tempo que seu dentista indicou."];
const SANGRAMENTO: Linha = ["primeiras_24h", "procurar", "Sangramento intenso que não para: avise o consultório. Se for muito e não parar, ou se não conseguir falar com o consultório, vá ao pronto-socorro."];
const VIAS_AEREAS: Linha = ["primeiras_24h", "procurar", "Dificuldade para respirar, engolir ou abrir a boca, ou inchaço que fecha o olho ou desce para o pescoço: vá a um pronto-socorro agora e avise o consultório."];
const VIAS_AEREAS_SISO: Linha = ["primeiras_24h", "procurar", "Dificuldade para respirar ou engolir, ou inchaço que fecha o olho ou desce para o pescoço: vá a um pronto-socorro agora e avise o consultório."];
const SOPRO_24H: Linha = ["primeiras_24h", "evitar", "Não assoe o nariz com força e evite avião e mergulho pelo tempo que seu dentista indicar. Se espirrar, deixe a boca aberta."];
const SOPRO: Linha = ["dias_2_3", "evitar", "Continue sem assoar o nariz com força e evite avião e mergulho pelo tempo que seu dentista indicar."];

// Sinais de alerta comuns: só para modelos cirúrgicos e canal (inchaço/febre).
const FEBRE: Linha = ["dias_2_3", "procurar", "Febre: avise o consultório."];
const INCHACO: Linha = ["dias_4_7", "procurar", "Inchaço que continua aumentando depois do 3º dia, ou que vem com febre: entre em contato com o consultório. Se houver dificuldade para engolir, vá ao pronto-socorro."];
const DOR_PIORA: Linha = ["dias_4_7", "procurar", "Dor que piora em vez de melhorar com o passar dos dias: entre em contato com o consultório."];
const PUS: Linha = ["dias_4_7", "procurar", "Pus ou mau cheiro na região: entre em contato com o consultório."];
const COMUNS_CIRURGICOS: Linha[] = [FEBRE, INCHACO, DOR_PIORA, PUS];
const COMUNS_CANAL: Linha[] = [FEBRE, INCHACO];

interface Spec {
  key: string;
  name: string;
  area: string;
  intro: string;
  linhas: Linha[];
  comuns?: Linha[];
}

const SPECS: Spec[] = [
  {
    key: "extracao_simples",
    name: "Extração de dente",
    area: "Cirurgia",
    intro: "Foi retirado um dente. No lugar forma-se um coágulo, que funciona como um curativo natural e precisa ficar ali para a gengiva cicatrizar.",
    comuns: COMUNS_CIRURGICOS,
    linhas: [
      VIAS_AEREAS,
      SANGRAMENTO,
      GAZE,
      ["primeiras_24h", "fazer", "Descanse e, ao deitar, mantenha a cabeça um pouco mais alta que o corpo."],
      ["primeiras_24h", "fazer", "Prefira alimentos frios ou mornos, líquidos ou pastosos, e mastigue do lado oposto."],
      MEDICACAO,
      ["primeiras_24h", "evitar", "Não cuspa com força, não use canudo e não mexa no local com a língua, o dedo ou objetos."],
      ["primeiras_24h", "evitar", "Evite esforço físico, bochechos fortes e cigarro pelo tempo que seu dentista indicar. Quanto mais tempo sem fumar, melhor a cicatrização."],
      ["primeiras_24h", "informacao", "Um pouco de sangue misturado na saliva é esperado nas primeiras horas."],
      ["dias_2_3", "fazer", "Escove os outros dentes normalmente e, perto da região, com bastante cuidado."],
      MEDICACAO_REPETE,
      ["dias_2_3", "procurar", "Dor forte e latejante, ou sensação de que o coágulo saiu do lugar: avise o consultório."],
      ["dias_4_7", "fazer", "Volte aos poucos à alimentação habitual, conforme se sentir confortável."],
      ["depois", "fazer", "Compareça ao retorno marcado, se houver, para seu dentista avaliar a cicatrização."],
      ["depois", "informacao", "A gengiva costuma levar algum tempo para fechar e o local pode parecer diferente nesse período."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "extracao_siso",
    name: "Extração de siso",
    area: "Cirurgia",
    intro: "Foi retirado um dente do siso, às vezes com corte na gengiva e pontos. Inchaço e desconforto são comuns nos primeiros dias.",
    comuns: COMUNS_CIRURGICOS,
    linhas: [
      VIAS_AEREAS_SISO,
      SANGRAMENTO,
      GAZE,
      COMPRESSA,
      ["primeiras_24h", "fazer", "Descanse com a cabeça um pouco elevada. Prefira alimentos frios ou mornos e macios, e mastigue do lado oposto."],
      MEDICACAO,
      ["primeiras_24h", "evitar", "Não cuspa com força, não use canudo e não mexa no local com a língua ou com objetos."],
      ["primeiras_24h", "evitar", "Evite esforço físico, sol forte, bebida alcoólica e cigarro pelo tempo que seu dentista indicar. Quanto mais tempo sem fumar, melhor a cicatrização."],
      ["primeiras_24h", "informacao", "Um pouco de sangue misturado na saliva é esperado nas primeiras horas."],
      ["dias_2_3", "informacao", "O inchaço costuma ser maior nos primeiros dias e depois melhora aos poucos. Algum roxo no rosto também pode aparecer."],
      ["dias_2_3", "informacao", "Abrir a boca com dificuldade é comum nos primeiros dias e melhora aos poucos. Procure o consultório se piorar."],
      ["dias_4_7", "fazer", "Se houver pontos, escove os dentes com cuidado, sem encostar a escova neles, e faça a higiene que seu dentista orientou."],
      ["depois", "fazer", "Compareça ao retorno marcado, se houver, para avaliar a cicatrização e, se houver pontos, retirá-los."],
      ["depois", "procurar", "Dormência no lábio, queixo ou língua que não passa ou que parece aumentar: avise o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "implante",
    name: "Instalação de implante",
    area: "Implantes",
    intro: "Foi colocado um implante, uma peça que substitui a raiz do dente e se integra ao osso aos poucos. O resultado pode ser influenciado pelos seus cuidados e por fatores de cada pessoa.",
    comuns: COMUNS_CIRURGICOS,
    linhas: [
      VIAS_AEREAS,
      SANGRAMENTO,
      COMPRESSA,
      ["primeiras_24h", "fazer", "Descanse, mantenha a cabeça um pouco elevada e prefira alimentos frios ou mornos e pastosos."],
      MEDICACAO,
      ["primeiras_24h", "evitar", "Não pressione nem mexa no local com a língua, o dedo ou objetos. Não puxe o lábio para olhar."],
      ["primeiras_24h", "evitar", "Evite esforço físico e cigarro pelo tempo que seu dentista indicar. Quanto mais tempo sem fumar, melhor a integração do implante ao osso."],
      ["dias_2_3", "fazer", "Escove os outros dentes normalmente e a região do implante com cuidado, como seu dentista ensinou."],
      ["dias_4_7", "fazer", "Mantenha a limpeza da região com escova macia e use apenas os produtos de higiene que seu dentista indicou."],
      ["dias_4_7", "evitar", "Se houver prótese provisória sobre a região, use-a só como seu dentista autorizou."],
      ["depois", "fazer", "Compareça às consultas de acompanhamento. O tempo de cicatrização do osso varia de pessoa para pessoa."],
      ["depois", "evitar", "Não morda alimentos duros nem force o implante antes de seu dentista liberar."],
      ["depois", "procurar", "Dormência no lábio, queixo ou língua que não passa ou parece aumentar: avise o consultório."],
      ["depois", "procurar", "Implante ou peça que pareça solta, mexendo ou incomodando ao mastigar: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "enxerto_osseo",
    name: "Enxerto ósseo",
    area: "Implantes",
    intro: "Foi feito um enxerto para reforçar o osso da região, com um material colocado no local. Esse material precisa de tempo e calma para cicatrizar.",
    comuns: COMUNS_CIRURGICOS,
    linhas: [
      VIAS_AEREAS,
      SANGRAMENTO,
      COMPRESSA,
      ["primeiras_24h", "fazer", "Descanse com a cabeça um pouco elevada e prefira alimentos frios ou mornos e pastosos."],
      MEDICACAO,
      ["primeiras_24h", "evitar", "Não pressione nem mexa no local. Não puxe o lábio para olhar. Evite esforço físico e cigarro pelo tempo que seu dentista indicar."],
      ["dias_2_3", "fazer", "Mantenha a alimentação macia e mastigue do lado oposto ao procedimento."],
      MEDICACAO_REPETE,
      ["dias_2_3", "informacao", "Podem sair alguns grãozinhos do material pela boca nos primeiros dias. Avise o consultório se forem muitos."],
      ["depois", "fazer", "Compareça às consultas de acompanhamento. A cicatrização do osso é lenta e varia de pessoa para pessoa."],
      ["depois", "procurar", "Saída de muito material pela boca, ou a gengiva abrindo no local: avise o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "levantamento_seio",
    name: "Levantamento do seio da face",
    area: "Implantes",
    intro: "Foi feito um levantamento do seio da face, uma cavidade vazia no osso acima dos dentes de cima, para ganhar osso para o implante. A região precisa de calma para cicatrizar.",
    comuns: COMUNS_CIRURGICOS,
    linhas: [
      VIAS_AEREAS,
      ["primeiras_24h", "procurar", "Sangramento intenso pela boca ou pelo nariz que não para: avise o consultório. Se for muito, ou se não conseguir falar com ele, vá ao pronto-socorro."],
      COMPRESSA,
      ["primeiras_24h", "fazer", "Descanse com a cabeça um pouco elevada e prefira alimentos frios ou mornos e pastosos."],
      MEDICACAO,
      SOPRO_24H,
      ["primeiras_24h", "evitar", "Não pressione nem mexa no local. Não puxe o lábio para olhar. Evite esforço físico e cigarro pelo tempo que seu dentista indicar."],
      ["dias_2_3", "informacao", "Um pouco de secreção do nariz com traço de sangue pode aparecer nos primeiros dias. Avise o consultório se for intenso."],
      ["dias_2_3", "fazer", "Mantenha a alimentação macia e mastigue do lado oposto ao procedimento."],
      SOPRO,
      ["dias_4_7", "evitar", "Evite assoar o nariz com força, avião e mergulho pelo tempo que seu dentista indicar."],
      ["depois", "fazer", "Compareça às consultas de acompanhamento. A cicatrização do osso é lenta e varia de pessoa para pessoa."],
      ["depois", "procurar", "Líquido passando do nariz para a boca, ou saída de muito material pela boca: avise o consultório."],
      ["depois", "procurar", "Nariz entupido de um lado com dor ou pressão forte no rosto que não melhora: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "canal",
    name: "Tratamento de canal",
    area: "Endodontia",
    intro: "Foi feito o tratamento do canal do dente, ou uma etapa dele, para limpar e proteger o interior da raiz. O dente pode ficar sensível por alguns dias.",
    comuns: COMUNS_CANAL,
    linhas: [
      ["primeiras_24h", "fazer", "Se houve anestesia, espere passar totalmente antes de comer. É fácil morder lábio, língua ou bochecha sem sentir."],
      ["primeiras_24h", "fazer", "Escove e passe fio dental normalmente, com cuidado na região do dente tratado."],
      MEDICACAO,
      ["primeiras_24h", "evitar", "Evite mastigar alimentos duros ou pegajosos com o dente tratado. Ele pode estar frágil."],
      ["dias_2_3", "informacao", "Sensibilidade ao mastigar ou um desconforto leve costuma aparecer e tende a diminuir aos poucos."],
      MEDICACAO_REPETE,
      ["dias_4_7", "fazer", "Mastigue de preferência do outro lado até seu dentista fazer a restauração final do dente."],
      ["dias_4_7", "procurar", "Se foi colocada restauração provisória e ela caiu ou quebrou: procure o consultório para proteger o dente."],
      ["depois", "fazer", "Volte para a restauração final ou a coroa no prazo combinado. Adiar pode deixar o dente mais exposto e frágil."],
      ["depois", "evitar", "Mesmo depois de restaurado, evite morder objetos duros com esse dente."],
      ["depois", "procurar", "Mordida que parece alta ou dor ao fechar a boca que continua: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "restauracao",
    name: "Restauração em resina",
    area: "Dentística",
    intro: "Foi feita uma restauração em resina para reconstruir parte do dente. A anestesia, se usada, pode continuar fazendo efeito por um tempo depois da consulta.",
    linhas: [
      ["primeiras_24h", "fazer", "Se houve anestesia, espere passar antes de comer, para não morder lábio, língua ou bochecha sem perceber."],
      ["primeiras_24h", "fazer", "Faça a higiene normalmente, com escova macia e fio dental, com cuidado perto do dente restaurado."],
      ["primeiras_24h", "evitar", "Evite alimentos muito duros e pegajosos com o dente restaurado nas primeiras horas."],
      ["primeiras_24h", "informacao", "Com a anestesia, a mordida pode parecer estranha. Confira de novo quando o efeito passar."],
      ["dias_2_3", "informacao", "Sensibilidade ao frio, ao calor ou à mordida pode aparecer e costuma diminuir com o passar dos dias."],
      ["dias_2_3", "fazer", "Observe se a mordida está confortável. Se parecer alta ou diferente, avise seu dentista para ajustar."],
      ["dias_4_7", "fazer", "Passe o fio dental com cuidado ao lado da restauração, sem puxá-lo para cima."],
      ["dias_4_7", "procurar", "Sensibilidade forte que não melhora, ou mordida que continua alta: entre em contato com o consultório."],
      ["depois", "fazer", "Faça revisões periódicas. Seu dentista confere se a restauração continua bem ajustada."],
      ["depois", "evitar", "Evite roer unhas, morder canetas e abrir embalagens com os dentes."],
      ["depois", "informacao", "Alimentos e bebidas que mancham, como café e vinho, podem escurecer a restauração com o tempo."],
      ["depois", "procurar", "Pedaço da restauração que quebrou ou saiu, ou dor no dente que não para: entre em contato com o consultório."],
      ["depois", "procurar", "Gengiva inchada ou com pus perto do dente restaurado: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "raspagem",
    name: "Raspagem e tratamento da gengiva",
    area: "Periodontia",
    intro: "Foi feita uma limpeza profunda abaixo da gengiva para retirar placa e tártaro. A gengiva pode ficar sensível e sangrar um pouco nos primeiros dias.",
    linhas: [
      ["primeiras_24h", "fazer", "Se houve anestesia, espere passar antes de comer. Prefira alimentos macios, frios ou mornos."],
      ["primeiras_24h", "evitar", "Evite alimentos duros, muito quentes, picantes ou ácidos, que podem irritar a gengiva."],
      ["primeiras_24h", "evitar", "Evite fumar pelo tempo que seu dentista indicar. Quanto mais tempo sem fumar, melhor a cicatrização da gengiva."],
      ["primeiras_24h", "procurar", "Sangramento forte que não para: entre em contato com o consultório. Se não conseguir falar com ele, vá ao pronto-socorro."],
      ["dias_2_3", "fazer", "Continue escovando com escova macia e movimentos suaves, inclusive perto da gengiva sensível."],
      ["dias_2_3", "fazer", "Use fio dental ou escovas interdentais (escovinhas para limpar entre os dentes) como seu dentista ensinou. Essa limpeza é essencial."],
      ["dias_2_3", "informacao", "Um pequeno sangramento ao escovar é comum no começo e costuma diminuir com a higiene regular."],
      ["dias_4_7", "fazer", "Se seu dentista indicou algum enxaguante ou gel, use somente como foi orientado."],
      ["dias_4_7", "informacao", "Os dentes podem ficar mais sensíveis ao frio e parecer mais espaçados, porque a gengiva se ajusta."],
      ["dias_4_7", "procurar", "Gengiva muito inchada, com pus, ou febre: entre em contato com o consultório."],
      ["depois", "fazer", "Mantenha a higiene diária e as consultas de manutenção no intervalo indicado por seu dentista."],
      ["depois", "procurar", "Sangramento ao escovar que aumenta ou não melhora depois de alguns dias: entre em contato com o consultório."],
      ["depois", "procurar", "Dente que parece mole ou sensibilidade muito forte: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "clareamento",
    name: "Clareamento",
    area: "Dentística",
    intro: "Foi feito ou iniciado o clareamento dos dentes. Eles podem ficar mais sensíveis por um tempo, e o resultado varia de pessoa para pessoa.",
    linhas: [
      ["primeiras_24h", "fazer", "Siga exatamente o modo de uso e o tempo de aplicação que seu dentista indicou."],
      ["primeiras_24h", "fazer", "Escove com escova macia e creme dental suave, sem esfregar com força."],
      ["primeiras_24h", "evitar", "Se usar moldeira em casa, não deixe o gel na gengiva e não aumente o tempo por conta própria."],
      ["primeiras_24h", "evitar", "Evite o que mancha, como café, chá, vinho, refrigerante escuro, molhos escuros e cigarro, pelo tempo que seu dentista indicar."],
      ["primeiras_24h", "evitar", "Evite alimentos e bebidas muito quentes ou muito gelados enquanto os dentes estiverem sensíveis."],
      ["dias_2_3", "informacao", "A sensibilidade costuma ser passageira e pode aparecer como pequenas pontadas ao tomar algo gelado ou ao respirar."],
      ["dias_2_3", "fazer", "Se a sensibilidade incomodar, avise seu dentista. Ele pode ajustar o uso ou orientar produtos para isso."],
      ["dias_2_3", "procurar", "Coceira, vermelhidão ou inchaço nos lábios ou na boca depois do uso do gel: pare e avise o consultório."],
      ["dias_4_7", "fazer", "Mantenha a boa higiene diária. Dentes limpos tendem a manter melhor a cor."],
      ["dias_4_7", "informacao", "A cor pode mudar aos poucos e de forma diferente entre os dentes. Restaurações e coroas não clareiam."],
      ["depois", "fazer", "Compareça à revisão marcada, se houver, para seu dentista avaliar o resultado."],
      ["depois", "informacao", "Com o tempo a cor pode escurecer de novo. Seu dentista avalia se um retoque é indicado."],
      ["depois", "procurar", "Dor forte ou que não passa, ou gengiva muito dolorida ou ferida que não melhora: avise o consultório."],
      ["depois", "procurar", "Sensibilidade que atrapalha comer ou dormir: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "protese_provisorio",
    name: "Coroa, prótese fixa ou provisório",
    area: "Prótese",
    intro: "Foi colocada uma coroa, prótese fixa ou peça provisória sobre o dente preparado. Se for peça provisória, ela é mais frágil e protege o dente até a peça final ficar pronta.",
    linhas: [
      ["primeiras_24h", "fazer", "Se houve anestesia, espere passar antes de comer, para não morder lábio, língua ou bochecha sem perceber."],
      ["primeiras_24h", "fazer", "Escove normalmente, inclusive ao redor da peça, com cuidado e escova macia."],
      ["primeiras_24h", "fazer", "Ao usar fio dental, solte-o deslizando para o lado em vez de puxar para cima, para não soltar a peça."],
      ["primeiras_24h", "evitar", "Evite alimentos duros e pegajosos, como balas, chicletes e carnes difíceis, do lado da peça."],
      ["primeiras_24h", "procurar", "Se foi colocada peça provisória e você engasgar ou engolir a peça, procure atendimento de urgência."],
      ["dias_2_3", "informacao", "Sensibilidade ao frio, ao calor ou à mordida pode acontecer e costuma diminuir aos poucos."],
      ["dias_2_3", "fazer", "Mastigue de preferência do outro lado até seu dentista liberar o uso normal."],
      ["dias_4_7", "evitar", "Se foi colocada peça provisória, não cole a peça por conta própria nem tente ajustá-la ou lixá-la em casa."],
      ["dias_4_7", "procurar", "Se foi colocada peça provisória e ela soltou, quebrou ou saiu: guarde-a e procure o consultório o quanto antes."],
      ["dias_4_7", "procurar", "Dor forte ou gengiva inchada ao redor da peça: entre em contato com o consultório."],
      ["depois", "fazer", "Compareça à consulta para colocar a peça final. Adiar pode deixar o dente desprotegido ou mudar de posição."],
      ["depois", "evitar", "Evite morder objetos duros ou abrir embalagens com a peça."],
      ["depois", "procurar", "Mordida que parece alta ou desconfortável que continua: entre em contato com o consultório para ajuste."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "aparelho",
    name: "Aparelho ortodôntico (colocação e manutenção)",
    area: "Ortodontia",
    intro: "Foi colocado ou ajustado o aparelho ortodôntico. Os dentes podem ficar doloridos e a boca precisa de um tempo para se acostumar.",
    linhas: [
      ["primeiras_24h", "fazer", "Prefira alimentos macios nos primeiros dias. O desconforto costuma ser maior logo após a colocação ou o ajuste."],
      ["primeiras_24h", "fazer", "Se alguma parte ferir a bochecha ou o lábio, use a cera ortodôntica, se seu dentista forneceu."],
      ["primeiras_24h", "fazer", "Se o desconforto incomodar, fale com seu dentista sobre o que pode ser usado."],
      ["primeiras_24h", "evitar", "Evite alimentos duros ou pegajosos. Corte maçã e pão em pedaços pequenos."],
      ["dias_2_3", "fazer", "Se o aparelho é fixo, escove depois das refeições, inclusive ao redor dos braquetes (as peças coladas nos dentes) e dos fios."],
      ["dias_2_3", "fazer", "Se usa alinhadores, tire para comer e escove os dentes antes de recolocar."],
      ["dias_2_3", "fazer", "Use fio dental com passador ou escovinhas interdentais (que limpam entre os dentes), como seu dentista ensinou."],
      ["dias_2_3", "informacao", "Pequenas feridas na boca são comuns no começo e costumam melhorar quando a boca se adapta."],
      ["dias_4_7", "evitar", "Não mexa nos fios nem tente entortar ou consertar peças do aparelho por conta própria."],
      ["dias_4_7", "procurar", "Se o aparelho é fixo: braquete solto, fio saindo ou peça quebrada que fere a boca: entre em contato com o consultório."],
      ["dias_4_7", "procurar", "Dor forte que não melhora com o passar dos dias: fale com o consultório."],
      ["depois", "fazer", "Compareça às consultas de manutenção. Faltar pode atrasar o tratamento."],
      ["depois", "procurar", "Ferida na boca que não melhora, mesmo usando a cera: avise o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "toxina",
    name: "Toxina botulínica",
    area: "Harmonização",
    intro: "Foi aplicada toxina botulínica para relaxar alguns músculos do rosto. O efeito costuma aparecer aos poucos e varia de pessoa para pessoa.",
    linhas: [
      ["primeiras_24h", "procurar", "A qualquer momento: dificuldade para respirar, engolir ou falar, ou inchaço de boca ou língua com falta de ar: vá ao pronto-socorro ou ligue 192 (SAMU)."],
      ["primeiras_24h", "fazer", "Evite deitar e abaixar a cabeça pelo tempo que seu dentista orientar."],
      ["primeiras_24h", "fazer", "Lave o rosto com delicadeza e evite maquiagem sobre os pontos da aplicação nas primeiras horas."],
      ["primeiras_24h", "evitar", "Não esfregue nem pressione a região tratada, a menos que seu dentista tenha indicado."],
      ["primeiras_24h", "evitar", "Evite exercício intenso e calor forte, como sauna, pelo tempo que seu dentista orientar."],
      ["dias_2_3", "informacao", "Pequenas marcas vermelhas ou roxas nos pontos da aplicação podem aparecer e costumam sumir sozinhas."],
      ["dias_2_3", "informacao", "O efeito costuma aparecer aos poucos, ao longo de alguns dias, e pode demorar para ficar completo."],
      ["dias_2_3", "procurar", "Vermelhidão forte e quente, dor que aumenta ou secreção no local da aplicação: entre em contato com o consultório."],
      ["dias_4_7", "fazer", "Proteja a pele do sol com filtro solar, principalmente na região tratada."],
      ["dias_4_7", "informacao", "O resultado varia de pessoa para pessoa. Ajustes devem ser avaliados e feitos apenas por seu dentista."],
      ["depois", "fazer", "Compareça à revisão marcada. Seu dentista avalia o resultado e se há necessidade de ajuste."],
      ["depois", "procurar", "Nas próximas semanas, se notar pálpebra caída, visão dupla ou rosto que parece muito torto: entre em contato com o consultório."],
      ["depois", "informacao", "O efeito não é permanente. O intervalo para uma nova aplicação é definido por seu dentista."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "preenchimento",
    name: "Preenchimento com ácido hialurônico",
    area: "Harmonização",
    intro: "Foi aplicado ácido hialurônico para preencher ou dar contorno a uma região do rosto. Um pouco de inchaço é esperado nos primeiros dias.",
    linhas: [
      ["primeiras_24h", "procurar", "A qualquer momento, com dor forte, pele esbranquiçada ou arroxeada, manchas que se espalham ou mudança na visão: procure urgência agora, mesmo fora do horário, e avise seu dentista. Sem resposta dele, vá ao pronto-socorro ou ligue 192 (SAMU)."],
      ["primeiras_24h", "procurar", "Dificuldade para respirar ou engolir, ou inchaço forte de boca ou língua: vá ao pronto-socorro ou ligue 192 (SAMU)."],
      ["primeiras_24h", "fazer", "Lave o rosto com delicadeza. Use compressa fria só se seu dentista indicar, sem pressionar. Não encoste gelo direto na pele."],
      ["primeiras_24h", "fazer", "Mantenha a cabeça um pouco elevada ao deitar, se isso for confortável e seu dentista concordar."],
      ["primeiras_24h", "evitar", "Não aperte nem esfregue a região tratada, a menos que seu dentista tenha indicado."],
      ["primeiras_24h", "evitar", "Evite exercício intenso, calor forte, como sauna, e bebida alcoólica pelo tempo que seu dentista orientar."],
      ["dias_2_3", "informacao", "Inchaço leve, pequenas manchas roxas e sensibilidade ao toque são esperados e costumam melhorar aos poucos."],
      ["dias_2_3", "informacao", "Pequenas irregularidades podem ser sentidas no início e costumam se acomodar. Não tente corrigir sozinho."],
      ["dias_4_7", "fazer", "Proteja a pele do sol com filtro solar e evite exposição intensa na região tratada."],
      ["dias_4_7", "procurar", "Vermelhidão intensa e quente, pus ou febre: entre em contato com o consultório."],
      ["depois", "fazer", "Compareça à revisão marcada. Seu dentista avalia o resultado e se há necessidade de ajuste."],
      ["depois", "informacao", "O resultado e o tempo que ele dura variam de pessoa para pessoa. Seu dentista orienta eventuais retoques."],
      ["depois", "procurar", "Caroço duro ou dolorido que não melhora, ou diferença evidente entre os lados do rosto: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
];

function montar(spec: Spec): Omit<PostopTemplate, "id" | "createdAt" | "reviewedBy" | "reviewedAt"> {
  const contadores = new Map<string, number>();
  const blocks: PostopBlock[] = [...spec.linhas, ...(spec.comuns ?? [])].map(([period, kind, text]) => {
    const base = `${spec.key}-${SUFIXO[period]}-${kind}`;
    const n = (contadores.get(base) ?? 0) + 1;
    contadores.set(base, n);
    return { id: `${base}-${n}`, period, kind, text };
  });
  return { key: spec.key, name: spec.name, area: spec.area, intro: spec.intro, blocks };
}

export const POSOP_MODELOS: Omit<PostopTemplate, "id" | "createdAt" | "reviewedBy" | "reviewedAt">[] = SPECS.map(montar);

/** O que o profissional marca ao emitir: dentes, arcadas ou nada. */
export const POSOP_TARGET: Record<string, Alvo> = {
  extracao_simples: "tooth",
  extracao_siso: "tooth",
  implante: "tooth",
  enxerto_osseo: "tooth",
  levantamento_seio: "tooth",
  canal: "tooth",
  restauracao: "tooth",
  raspagem: "arch",
  clareamento: "arch",
  protese_provisorio: "tooth",
  aparelho: "arch",
  toxina: "none",
  preenchimento: "none",
};
