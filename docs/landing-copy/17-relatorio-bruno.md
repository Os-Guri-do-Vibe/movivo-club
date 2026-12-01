# Landing page MOVIVO: avaliação de copy e proposta nova

Relatório de Bruno Castro (Copy e Conteúdo) · 2026-11-30
Escopo: copy completa da landing pública (`apps/web/src/components/landing` e `apps/web/src/lib/landing`). Todo texto proposto está sem travessão.

**Status: implementado em 2026-11-30.** O que entrou, o que mudou em relação à proposta e a auditoria final estão na seção 11.

---

## 1. Resumo executivo

A página está bem escrita, honesta e sem violações de guardrail (varredura feita: nenhum "diagnóstico", "tratamento", "cura" ou "garantido" em texto para pessoas, nenhum travessão). O problema não é qualidade. O problema é **ordem e ênfase**:

1. **O hero vende a feature, não a dor.** "Treino e dieta que cabem na sua rotina. Acompanhados todo dia no WhatsApp." descreve o produto. A dor mais forte do ICP (começar, largar, recomeçar) só aparece na 2ª seção, como item 01 de uma lista.
2. **O H1 atual tem 73 caracteres.** Com a fonte do hero (até 84 px, coluna de 720 px, cerca de 17 caracteres por linha) ele ocupa 4 a 5 linhas no desktop. O pedido é cerca de 2.
3. **A prova principal chega tarde.** Sem depoimentos, a autoridade do Leonardo (CREF) é a nossa única prova forte, e ela está na 7ª seção. Para um produto de IA no WhatsApp, a pergunta "isso é sério ou é um robô?" aparece logo depois do "como funciona".
4. **Há repetição que cansa:** "quando a vida muda, o plano muda junto" aparece 3 vezes (Como funciona, Acompanhamento, pilares do Manifesto). Os pilares do Manifesto repetem o que Como funciona e a Oferta dizem depois.
5. **Pequenos ruídos de conversão:** CTA no masculino ("Quero ser acompanhado"), "sem cobrança nem culpa" (ambíguo com pagamento), link de "gerenciar assinatura" dentro do cartão da oferta, "responsável técnico certificado" (CREF é registro, não certificação), crítica a "uma IA" numa página cujo atendimento é de IA.

**Recomendação principal para o hero:**

> **H1:** Chega de recomeçar **toda segunda.**
> **Subheadline:** Treino e dieta no seu WhatsApp, acompanhados todo dia e ajustados quando a semana aperta.
> **CTA:** Começar meus 7 dias grátis
> **Micro:** Sem app, sem cartão e sem cobrança automática. Depois, a partir de R$ 67,90/mês.
> **Selo de confiança:** Método e supervisão de profissional com CREF ativo.

Nova ordem da página: Hero, Problema, Como funciona, **Quem está por trás (sobe da 7ª para a 4ª)**, Acompanhamento, Nutrição, Modalidades e Para quem, Oferta, FAQ, CTA final.

---

## 2. Objetivo da peça

Aumentar a taxa de visitante para **anamnese iniciada** (`form_started`) e, principalmente, **anamnese concluída** (trial iniciado), sem prometer resultado e mantendo o CREF visível. O hero precisa passar o teste dos 10 segundos: em 10 segundos a pessoa entende a dor, o como e o risco zero.

## 3. Público e contexto

- **ICP:** 18 a 30 anos, digital-native, sensível a preço, rotina corrida, já tentou academia, app ou dieta e largou.
- **Estado mental ao chegar:** cético ("mais um app"), um pouco culpado ("eu é que não tenho disciplina"), sem tempo para ler.
- **Linguagem dele (voz do cliente):** "segunda eu começo", "não consigo manter", "a rotina não deixa", "não sei se estou fazendo certo". A própria página já tem a melhor frase de dor ("Começa motivado e, em poucas semanas, a rotina vence o treino."); ela só está no lugar errado.
- **Tráfego:** majoritariamente mobile e vindo de Instagram/anúncios. O H1 precisa casar com a mensagem do anúncio (message match).

---

## 4. Copy proposta

### 4.1 HERO (`sections/hero.tsx`)

**Diagnóstico.** Claro sobre o que é, mas é descrição de produto. Falta a dor, falta o resultado, falta autoridade perto do CTA. O lead começa por uma negação ("Sem aplicativo") quando deveria começar pelo benefício. A microlinha de risco zero é ótima e deve ficar. O chat animado é o melhor ativo da página (mostra em vez de contar) e deve ficar como está.

O layout tem duas partes no H1 (`titleMain` em branco, `titleSub` em Verde Pulso). As variações abaixo usam essa divisão sem mudar a estrutura: em branco a frase, em verde o golpe.

#### Variações de H1 + subheadline

| # | Ângulo | H1 (branco / **verde**) | Caracteres | Subheadline (como) |
|---|---|---|---|---|
| **V1 (recomendada)** | Dor: o ciclo de recomeçar | Chega de recomeçar / **toda segunda.** | 32 | Treino e dieta no seu WhatsApp, acompanhados todo dia e ajustados quando a semana aperta. |
| V2 | Dor: largar no meio | Começar é fácil. / **Difícil é não largar.** | 38 | A MOVIVO acompanha seu treino e sua dieta todo dia no WhatsApp e ajusta o plano quando a rotina aperta. |
| V3 | Dor: o plano feito para a semana perfeita | O plano era perfeito. / **A semana, não.** | 36 | Treino e dieta no WhatsApp que se ajustam ao seu dia: troca o exercício, encurta o treino, refaz a refeição. |
| V4 | Dor sem culpa (reenquadramento) | O problema nunca foi / **força de vontade.** | 38 | Faltava acompanhamento. Na MOVIVO, treino e dieta chegam no seu WhatsApp e são acompanhados todo dia. |
| V5 | Resultado (constância) | Treino e dieta / **que você consegue manter.** | 40 | No seu WhatsApp, acompanhados todo dia e ajustados quando a semana aperta. Sem baixar aplicativo. |

Todas cabem em 2 a 3 linhas no desktop e até 4 no mobile (contra 4 a 5 linhas do H1 atual).

Versão "didática em 3 passos" da subheadline, para usar com qualquer H1 se o layout aguentar 3 linhas:
> Você responde algumas perguntas, recebe treino e dieta no WhatsApp e é acompanhado todo dia.

#### Microcopy do hero (vale para todas as variações)

| Elemento | Hoje | Proposta |
|---|---|---|
| CTA principal | Começar 7 dias grátis | **Começar meus 7 dias grátis** |
| CTA secundário | Ver como funciona | Ver como funciona (manter) |
| Microlinha | Sem cartão e sem cobrança automática. Depois, a partir de R$ 67,90/mês. | **Sem app, sem cartão e sem cobrança automática.** Depois, a partir de **R$ 67,90/mês**. |
| Modalidades | Musculação · Corrida · HYROX · Híbrido | Manter |
| Selo de confiança (novo, linha pequena abaixo das modalidades) | (não existe) | **Método e supervisão de profissional com CREF ativo.** |

Se o selo não couber no mobile, a alternativa mais curta é: "Método com CREF ativo."

#### Conversa do iPhone (`chat-scripts.ts`)

Manter. Uma correção de concordância que vale para o produto também, porque o script copia a API palavra por palavra (`planning/plan-delivery.service.ts`):
- Hoje: "Ana, seu protocolo de treino e dieta estão prontos."
- Proposta: "Ana, seus protocolos de treino e de dieta estão prontos."

### 4.2 O PROBLEMA (`sections/manifesto.tsx`)

**Diagnóstico.** É a melhor seção da página. Com a dor subindo para o hero, ela passa a fazer o papel de **agitação** (PAS). O reenquadramento "Não é falta de força de vontade. É falta de estrutura" é forte e deve ficar. Cortes: o 5º item (longo e com "sozinho" no masculino), a palavra "alguém" (sugere uma pessoa conversando todo dia, e quem conversa é a IA) e os três pilares (repetem Como funciona e a Oferta).

- **Rótulo:** O problema
- **H2 (manter):** Você não precisa de / mais uma ficha de treino.
- **Lead:** Precisa de um plano que acompanhe a sua vida, inclusive nas semanas que não saem como planejado.
- **Situações (4):**
  1. Começa motivado e, em poucas semanas, a rotina vence o treino.
  2. Treina com esforço, mas não sabe se está fazendo o certo para o seu objetivo.
  3. O treino vem de um lugar, a dieta de outro, e um não conversa com o outro.
  4. Segue um plano feito para a semana perfeita, que quase nunca acontece.
- **Virada:** Não é falta de ~~força de vontade~~. **É falta de estrutura** e de acompanhamento de verdade no dia a dia.
- **Solução (manter a animação):** Treino. Nutrição. Acompanhamento. / Uma estratégia só.
- **Lead da solução:** Em vez de juntar aplicativos, planilhas e conselhos soltos, você tem tudo integrado na conversa que já abre todo dia. Cada parte considera as outras, e tudo parte de você: objetivo, rotina, preferências e evolução.
- **Pilares:** cortar. Se o design precisar deles, usar títulos de resultado e uma linha só:
  - Treino que cabe na sua semana.
  - Alimentação que conversa com o treino.
  - Ajuste quando a vida muda.

### 4.3 COMO FUNCIONA + WHATSAPP (`sections/how-it-works.tsx`)

**Diagnóstico.** H2 excelente. Os rótulos dos passos falam de nós ("Conhecemos você", "Construímos sua estratégia"); a pessoa quer se ver fazendo. O passo 2 é o lugar natural para mostrar quem define o método (CREF), e hoje não mostra. O passo 4 repete a frase que volta na seção Acompanhamento.

- **Rótulo:** Como funciona
- **H2 (manter):** Simples de começar. Fácil de manter.
- **Passo 01**
  - Rótulo: Você conta
  - Título: Você conta quem é e aonde quer chegar.
  - Texto: Uma anamnese online sobre objetivo, rotina, experiência, onde você treina, alimentação e saúde. Você responde uma vez, no seu tempo.
- **Passo 02**
  - Rótulo: Você recebe
  - Título: Seu treino e seu plano alimentar chegam no WhatsApp.
  - Texto: Montados dentro do método de um profissional de Educação Física com CREF, com revisão da equipe. Em PDF e num link sempre atualizado.
- **Passo 03**
  - Rótulo: Você treina
  - Título: O dia a dia acontece na conversa.
  - Texto: Todo dia o treino chega no seu WhatsApp. Você registra o que fez, manda a refeição por foto, áudio ou texto e responde um check-in rápido.
- **Passo 04**
  - Rótulo: Seu plano se ajusta
  - Título: A semana mudou? O plano também.
  - Texto: Dormiu mal, a agenda apertou, o aparelho estava ocupado? Conte na conversa: o exercício é trocado, o treino fica mais curto ou a semana é reorganizada.
- **Bloco WhatsApp:** manter selo, título ("Seu acompanhamento acontece no WhatsApp. Sem baixar outro aplicativo.") e os três pontos.
  - CTA: **Começar meus 7 dias grátis**
  - Nota (manter): Sem cartão. Seu plano chega no WhatsApp.

### 4.4 QUEM ESTÁ POR TRÁS (`sections/trust.tsx`): **subir para depois de Como funciona**

**Diagnóstico.** Sem depoimentos, esta é a prova da página. Ela responde à objeção que o Como funciona acabou de criar ("então é uma IA?"). O H2 atual é genérico. "Responsável técnico certificado" está tecnicamente impreciso: CREF é registro.

- **Rótulo:** Quem está por trás
- **H2:** Por trás de cada mensagem, um método com CREF.
- **Pilares:**
  1. **Metodologia baseada em evidências.** Critérios de treino e alimentação escritos a partir da ciência do exercício e da nutrição.
  2. **Regras definidas por profissionais.** A tecnologia só age dentro das políticas publicadas por profissionais registrados nos seus conselhos.
  3. **Avaliação humana quando importa.** Sinais de saúde, dores e situações fora das regras vão para a equipe, com responsável técnico registrado no CREF.
- **Transparência:** **Com transparência:** quem conversa com você no WhatsApp é a assistente da MOVIVO, uma inteligência artificial. Ela responde a qualquer hora, sempre dentro da metodologia e das regras definidas por profissionais.
- **Cartão do Leonardo:** manter como está (nome, "Regulamentado CREF sob o nº 206778-G/SP", 15+ anos, professor, drawer de formação). É honesto e marca "em andamento" onde é em andamento.

### 4.5 ACOMPANHAMENTO (`sections/follow-up.tsx`)

**Diagnóstico.** O diferencial real está aqui, mas o lead diz "Um aplicativo ou uma IA conseguem montar um treino", o que entra em choque com a seção que revela que o atendimento é uma IA. "Os resultados aparecem" soa como promessa. "Sem cobrança nem culpa" pode ser lido como "sem cobrar dinheiro". "Quero ser acompanhado" exclui metade do público.

- **Rótulo:** O acompanhamento
- **H2:** Montar um plano é fácil. Difícil é continuar.
- **Lead:** A rotina muda, a disposição oscila, aparecem dúvidas novas. É aí que quase todo mundo larga, e é aí que a MOVIVO está: todo dia, na mesma conversa, ajustando o caminho com você.
- **Ritmo (manter os itens, são fatos do produto):** Todo dia / Toda semana / Todo mês / A cada ciclo.
- **Título das mudanças:** E quando a semana sai do roteiro:
  - **Dormiu mal.** O treino do dia pode ficar mais leve ou mais curto.
  - **A agenda apertou.** A semana é reorganizada para caber no tempo que você tem.
  - **Apareceu um desconforto.** O exercício é adaptado e, se preciso, um profissional avalia.
  - **Sumiu por uns dias.** A MOVIVO chama você de volta, sem sermão e sem culpa.
- **CTA:** **Começar meus 7 dias grátis**
- **Nota:** 7 dias grátis · sem cartão

### 4.6 NUTRIÇÃO (`sections/nutrition.tsx`)

**Diagnóstico.** Conteúdo bom, H2 descritivo. O ICP não larga a dieta por falta de cálculo; larga porque ela não sobrevive a um dia normal. Vender isso. Acrescentar que as porções da foto são estimadas (o produto já diz isso no chat; a página deve dizer também).

- **Rótulo:** Nutrição integrada
- **H2:** Comer bem sem virar refém do plano.
- **Lead:** Seu plano alimentar nasce do seu objetivo, do seu treino e da comida que você já come, e se adapta quando o dia não sai como previsto. Incluso na assinatura, sem custo extra.
- **Itens:**
  1. **Com a comida que você gosta.** Calorias e proteínas definidas para o seu objetivo e o seu treino, sem os alimentos que você evita.
  2. **Registro numa foto.** Mande o prato por foto, áudio ou texto. Calorias e macros voltam na hora, com porções estimadas que você pode corrigir.
  3. **Faltou um ingrediente? Tudo bem.** Conte o que tem em casa e receba uma refeição possível, com o resto do dia equilibrado.
  4. **Refeição livre, sem culpa.** Prevista desde o início, para o plano caber na vida real.
  5. **Revista toda semana.** Peso, registros e treino lidos juntos para ajustar a alimentação quando necessário.
- **Aviso (manter):** A orientação alimentar da MOVIVO não substitui o acompanhamento de profissionais de saúde em casos clínicos.

### 4.7 MODALIDADES + PARA QUEM É (`sections/modalities.tsx`)

**Diagnóstico.** Seção visualmente forte e boa para autosseleção. Falta o ICP principal na lista "É para você se": quem já começou e parou. O item 3 está longo demais para escanear.

- **H2 (manter):** Escolha a sua. / Ou combine.
- **Lead:** Cada modalidade tem método próprio. O que muda é como ele se aplica a você: no seu nível, no seu tempo e no seu objetivo.
- **Textos das modalidades:** manter.
- **Nota de outros esportes (manter):** Joga futebol, pedala, luta ou pratica outro esporte? Conte na anamnese: o plano considera esse esforço na sua semana.
- **H3:** Feito para quem quer continuar desta vez.
- **É para você se:**
  1. Já começou e parou mais de uma vez, e quer conseguir manter.
  2. Vai começar agora e quer fazer certo desde o primeiro treino.
  3. Já treina, mas parou de evoluir ou quer acompanhamento de perto.
  4. Quer ganhar massa, perder gordura, correr melhor, encarar uma prova ou ter mais saúde.
- **Não é para você se (manter os 4).**
- **Nota final (manter):** Se a anamnese indicar um ponto de atenção de saúde, a equipe avalia antes de liberar o seu plano.

### 4.8 OFERTA (`sections/pricing.tsx`, `pricing-plans.tsx`, `lib/landing/pricing.ts`)

**Diagnóstico.** "Um plano. Tudo incluso." é ótimo. Faltam: ancoragem de preço por dia (o número fica pequeno e concreto), reforço de risco zero colado no botão, e tirar do cartão o link de "gerenciar assinatura" (é para quem já é aluno; para o lead, é ruído e sugere "vou ter trabalho para cancelar"). "Sem desconto" no mensal é enquadramento negativo.

- **Rótulo:** A oferta
- **H2 (manter):** Um plano. Tudo incluso.
- **Lead:** Treino, plano alimentar e acompanhamento todo dia, por menos de R$ 2,30 por dia no plano anual. Você escolhe só o período.
  - Conta: R$ 67,90 × 12 = R$ 814,80 ÷ 365 = R$ 2,23 por dia. Implementar derivado do catálogo, como os demais preços, nunca digitado.
- **Nome do cartão (manter):** Acompanhamento completo
- **Selo do mensal:** "Sem desconto" vira **Sem fidelidade**
- **CTA:** **Começar meus 7 dias grátis**
- **Linha sob o CTA (nova):** Hoje você não paga nada. Sem cartão e sem cobrança automática.
- **Remover do cartão:** "Para gerenciar sua assinatura, acesse movivo.com.br/conta" (levar para o rodapé e para a resposta de cancelamento no FAQ).
- **Incluso em qualquer período (reordenar, resultado primeiro):**
  1. Treino do dia no WhatsApp
  2. Plano de treino individual
  3. Plano alimentar integrado
  4. Ajustes quando a rotina muda
  5. Registro de refeições por foto, áudio ou texto
  6. Dúvidas a qualquer hora
  7. Check-ins diários e semanais
  8. Relatório mensal e reavaliação
  9. Metodologia baseada em ciência e supervisão profissional
  10. Acesso ao MOVIVO CLUB
- **Nota de rodapé (manter):** O teste começa quando você termina a anamnese. Depois, cartão ou Pix, só se decidir continuar. Para maiores de 18 anos.

### 4.9 FAQ (`lib/landing/faq.ts`)

**Diagnóstico.** Respostas boas e autocontidas. Faltam as duas objeções centrais do ICP (tempo e "e se eu largar de novo"). A ordem começa por definição de produto, quando quem chega ao FAQ já está decidindo: risco e confiança primeiro. A resposta "consultoria de treino e nutrição potencializada por IA" é jargão.

- **H2 (manter):** Antes de começar
- **Nova ordem:** teste-grátis, aplicativo, quem-responde, profissional, **tempo (nova)**, **pausa (nova)**, experiência, academia, modalidades, nutrição, adaptação, preço, cancelamento, saúde.
- **Nova: Quanto tempo por dia isso me toma?**
  Fora o treino, poucos minutos: abrir o treino do dia, registrar o que fez, mandar a foto da refeição e responder um check-in rápido. Se o dia apertar, dá para pedir um treino mais curto.
  *(validar "poucos minutos" com Lucas antes de publicar)*
- **Nova: E se eu ficar uns dias sem treinar?**
  Acontece. A MOVIVO percebe quando você some, chama você de volta sem sermão e ajusta a semana para você retomar de onde dá, sem recomeçar do zero.
- **A MOVIVO é um aplicativo? (reescrita)**
  Não. A MOVIVO é um acompanhamento de treino e alimentação que acontece no WhatsApp. O plano, o treino do dia e os check-ins abrem em links na própria conversa, sem login e sem baixar nada.
- **Como funciona o teste grátis? (reescrita)**
  Você usa a MOVIVO por 7 dias antes de decidir, com o plano completo e o acompanhamento no WhatsApp. Não é preciso cadastrar cartão e não há cobrança automática ao fim do teste: você só paga se escolher continuar.
- **Existe acompanhamento profissional? (reescrita)**
  Sim. A metodologia e as regras de treino são definidas por profissionais registrados. O responsável técnico é Leonardo Rodrigues Brito, profissional de Educação Física, Regulamentado CREF sob o nº 206778-G/SP. Casos sensíveis e sinais de saúde passam por avaliação humana.
- **Posso cancelar? (acrescentar o link que saiu do cartão)**
  Sim, a qualquer momento, em movivo.com.br/conta, sem precisar justificar. Depois de contratar, você também tem 7 dias para desistir com devolução do valor pago, como prevê o Código de Defesa do Consumidor.
- Demais perguntas: manter.

### 4.10 CTA FINAL (`sections/final-cta.tsx`)

**Diagnóstico.** "Você já tem o potencial. Agora tem a estrutura." é bom e fecha o reenquadramento do Manifesto. Se a V1 vencer no hero, o fechamento deve fechar o mesmo laço aberto no topo (efeito de fechamento de ciclo). "Cancele quando quiser" convive mal com "sem cobrança automática".

**Se o hero for a V1:**
- **Cartaz:** A próxima segunda / não é recomeço. / **É continuação.**
- **Lead:** Responda a anamnese, receba seu treino e seu plano alimentar no WhatsApp e teste por 7 dias, sem cartão.
- **CTA:** **Começar meus 7 dias grátis**
- **Micro:** Sem cobrança automática. Depois, a partir de R$ 67,90/mês.

**Se o hero for outra variação:** manter o cartaz atual e trocar só o CTA e a micro acima.

### 4.11 Navegação, barra fixa, rodapé e SEO

- **Navbar (botão compacto):** Começar grátis (manter).
- **Menu mobile, nota:** "Sem cobrança durante o período de teste." vira **Sem cartão e sem cobrança automática.** (igual ao resto da página).
- **Barra fixa mobile:** **Começar meus 7 dias grátis**
- **Rodapé:** manter a descrição e a linha do responsável técnico. Acrescentar "Gerenciar assinatura" aos links legais (`/conta`).
- **SEO (`lib/landing/seo.ts`):**
  - Title: **MOVIVO | Treino e dieta com acompanhamento no WhatsApp** (54 caracteres; hoje "Movivo" está em caixa baixa, fora da marca).
  - Description: **Treino e dieta no WhatsApp, acompanhados todo dia e ajustados à sua rotina. Musculação, corrida, HYROX ou híbrido. 7 dias grátis, sem cartão.** (147 caracteres)

### 4.12 Nova ordem das seções (`landing.tsx`)

| # | Hoje | Proposta | Por quê |
|---|---|---|---|
| 1 | Hero | Hero (dor + como + risco zero + CREF) | 10 segundos para decidir ficar |
| 2 | Problema | Problema (agitação, sem pilares) | Identificação e tirar a culpa |
| 3 | Como funciona + WhatsApp | Como funciona + WhatsApp | Mostrar o mecanismo |
| 4 | Modalidades + Para quem | **Quem está por trás** | Responde "é uma IA?" no momento em que a dúvida nasce |
| 5 | Nutrição | **Acompanhamento** | O diferencial que resolve a dor do hero |
| 6 | Acompanhamento | **Nutrição** | Aprofunda o "tudo integrado" |
| 7 | Quem está por trás | **Modalidades + Para quem** | Autosseleção antes do preço |
| 8 | Oferta | Oferta | |
| 9 | FAQ | FAQ (reordenado, +2 perguntas) | |
| 10 | CTA final | CTA final (fecha o laço do hero) | |

Ressalva: se a maior parte do tráfego vier de anúncios segmentados por modalidade (corrida, HYROX), testar Modalidades na posição 4 e Quem está por trás na 5.

---

## 5. Racional das escolhas

**Por que "Chega de recomeçar toda segunda."**
- **É a dor exata do ICP**, nas palavras dele. "Segunda eu começo" é expressão cultural brasileira ligada a dieta e academia; a pessoa se reconhece sem precisar ler a página inteira. Informação sobre si mesmo recebe prioridade de atenção (efeito de autorreferência).
- **Fala da perda, não do ganho.** Cada recomeço desperdiça esforço que já foi feito. Aversão à perda move mais do que a promessa de ganho, e o faz sem prometer resultado.
- **É concreta e curta** (32 caracteres, 5 palavras). Frase concreta é processada mais rápido e lembrada melhor; cabe em 2 linhas no desktop. Os guias de hero convergem em proposta de valor com cerca de 10 palavras ou menos.
- **Não é promessa de resultado.** É um convite para sair de um ciclo, não um "você vai emagrecer X kg". Por isso a subheadline não diz "nunca mais", e nada no hero fala de corpo, peso ou prazo.
- **Aplica o princípio do fundador:** o resultado vendido é **constância** (continuar), que é a transformação que o ICP nunca teve. O produto (WhatsApp, IA, PDFs) entra na subheadline como o "como".

**Por que a subheadline "Treino e dieta no seu WhatsApp, acompanhados todo dia e ajustados quando a semana aperta."**
- Diz em uma frase o quê (treino e dieta), onde (WhatsApp, que já explica que não é app), com que frequência (todo dia) e o mecanismo que quebra o ciclo (ajusta quando a semana aperta). Responde a dor do H1 ponto a ponto.
- "Seu WhatsApp" gera posse: o produto mora num lugar que a pessoa já abre todo dia.
- "Acompanhados", não "por alguém": não insinua que um humano conversa o tempo todo.

**Por que "Começar meus 7 dias grátis"**
- Primeira pessoa no botão: a pessoa lê o botão como a própria decisão. Há teste público (ContentVerve, citado pela Leadpages) com aumento de cadastros ao trocar "your" por "my" num trial gratuito; tratamos como hipótese, por isso vai para teste.
- Mantém "7 dias grátis", que é a oferta concreta, e evita "plano grátis" (em português "plano" também é plano de assinatura e confundiria com plano gratuito).

**Por que "Sem app, sem cartão e sem cobrança automática."**
- Três remoções de risco em ritmo de três, colados no botão, onde a ansiedade aparece. Leva o "não é aplicativo" para a microlinha e libera a subheadline para o benefício.

**Por que o selo CREF no hero**
- Autoridade é a única prova que temos hoje e é real. Para um produto de IA em saúde (conteúdo YMYL), credencial perto do CTA reduz a objeção "é um robô montando meu treino". E cumpre o guardrail de CREF visível em qualquer comunicação sobre o protocolo.

**Por que subir "Quem está por trás"**
- O Como funciona apresenta tecnologia; a dúvida "quem garante?" nasce ali e hoje só é respondida 4 seções depois. Prova perto da objeção converte mais do que prova no fim.

**Dados que embasam o foco em clareza e leitura simples**
- NN/g: os primeiros 10 segundos decidem se a pessoa fica; a proposta de valor precisa estar clara nesse intervalo.
- Unbounce (relatório 2024): páginas escritas em nível de leitura de 5º a 7º ano têm conversão mediana de 11,1%, contra 5,3% em nível universitário. A copy proposta corta jargão ("estratégia", "potencializada por IA", "protocolo") dos pontos de decisão.

---

## 6. Checagem de guardrails de linguagem

| Guardrail | Situação na copy proposta |
|---|---|
| Sem "diagnóstico", "tratamento", "cura" | OK. Varredura feita na copy atual e na nova. |
| Sem resultado garantido (kg, prazo) | OK. Nenhum número de corpo ou prazo. Removido "os resultados aparecem" do Acompanhamento. "Chega de recomeçar" é convite, não garantia. |
| IA não decide nem prescreve sozinha | OK. "Montados dentro do método de um profissional com CREF, com revisão da equipe"; transparência da IA mantida na seção de confiança e no FAQ. Removidos "alguém" (sugeria humano conversando) e a crítica a "uma IA". |
| CREF visível | Melhorado: selo novo no hero, passo 2 do Como funciona, seção de confiança mais alta na página, FAQ com nome e número. "Certificado" corrigido para "registrado". |
| Sem depoimentos ou números inventados | OK. Nenhum depoimento, contador de alunos ou "mais popular". O único número novo (R$ 2,23 por dia) é aritmética do catálogo. |
| Não é aplicativo | OK. "Seu WhatsApp" na subheadline e "Sem app" na microlinha do hero. |
| Sem travessão | OK em todo texto proposto. |
| Linguagem inclusiva | Corrigido "Quero ser acompanhado" e "sozinho". |

**Ponto para o Alexandre (CLO) antes de publicar:** a palavra **"dieta"** em destaque (hero, SEO). Prescrição dietética é atividade privativa de nutricionista (Lei 8.234/1991). A página diz "regras definidas por profissionais registrados nos seus conselhos", mas o único profissional nomeado tem CREF, e a formação em Nutrição dele está em andamento. Se a metodologia alimentar não tiver um nutricionista com CRN responsável, recomendo trocar "dieta" por "alimentação" nos pontos de destaque. Versão pronta da subheadline nesse caso:
> Treino e alimentação no seu WhatsApp, acompanhados todo dia e ajustados quando a semana aperta.

Também vale o Alexandre confirmar o enquadramento de "consultoria" e o uso do número de registro em ambiente online (a Resolução CREF nº 582/2025 trata de divulgação de serviço online sem o número de registro; a página já exibe o número, o que está a nosso favor).

---

## 7. Alternativas consideradas

- **Manter o H1 atual e só encurtar** ("Treino e dieta que cabem na sua rotina."). Descartado como principal: segue descrevendo o produto. Fica como **controle** do teste.
- **H1 de resultado físico** ("O corpo que você quer, no seu ritmo"). Descartado: promessa estética, perto do limite de resultado garantido, e genérico.
- **H1 de canal** ("Seu personal e seu nutri no WhatsApp"). Descartado: "personal" e "nutri" sugerem um humano dedicado e um nutricionista que não estão garantidos; risco de propaganda enganosa e de conselho.
- **H1 com IA em destaque** ("Treino com IA no WhatsApp"). Descartado para o H1: IA virou commodity, gera a objeção "é robô" e coloca a tecnologia como quem decide. A IA aparece com transparência mais abaixo.
- **"Você não largou por preguiça. Largou sozinho."** Forte, mas masculino e com "sozinho" sugerindo companhia humana. Virou a V4, neutra.
- **CTA "Quero meu plano"**. Descartado: ambiguidade com plano de assinatura e não comunica o grátis.
- **Comparar preço com personal + nutricionista** na oferta. Descartado até termos fonte de preço de mercado verificável.

---

## 8. Sugestão de teste A/B

**Teste 1 (prioridade): H1 + subheadline do hero**
- **Braços:** Controle (H1 atual) × V1 (dor: recomeçar). Se o tráfego permitir um 3º braço, V5 (resultado: constância), para separar o efeito "dor" do efeito "resultado".
- **Mantido igual entre braços:** CTA, microlinha, selo e chat (testar uma variável por vez).
- **Métrica primária:** anamnese concluída por visitante único (trial iniciado).
- **Secundárias:** clique no CTA do hero, `form_started`, rolagem até Como funciona, rejeição.
- **Tamanho:** com conversão de base de 5% e efeito mínimo detectável de 20% relativo (5% para 6%), cerca de 7.600 visitantes por braço (alfa 5%, poder 80%). Rodar no mínimo 2 semanas completas, mesmo que bata a amostra antes.
- **Ferramenta:** experimento com feature flag no PostHog (já instrumentado).
- **Se o tráfego for baixo:** antes do teste ao vivo, rodar um teste de 5 segundos (Lyssna ou similar) com pelo menos 100 pessoas do ICP por variação, perguntando "o que esse serviço faz?" e "para quem é?". Levar as 2 melhores para o teste ao vivo.
- **Message match:** se a V1 vencer, os anúncios devem usar o mesmo gancho ("segunda-feira").

**Teste 2:** "Começar 7 dias grátis" × "Começar meus 7 dias grátis" (todos os botões ao mesmo tempo).

**Teste 3:** selo CREF no hero, com × sem. Métrica: anamnese concluída e taxa de abertura da pergunta "Quem conversa comigo no WhatsApp?" no FAQ (se cair, o selo está respondendo a objeção mais cedo).

---

## 9. Próximos passos

1. **Alexandre (CLO):** validar "dieta" × "alimentação" e o selo "Método e supervisão de profissional com CREF ativo".
2. **Lucas (PM):** confirmar "poucos minutos por dia" e "com revisão da equipe" no passo 2 (está de acordo com a Fila do Profissional?).
3. **Felipe (Frontend):** aplicar a copy, a nova ordem das seções e o selo no hero; derivar o "por dia" do catálogo; tirar "gerenciar assinatura" do cartão da oferta; corrigir a concordância da mensagem de protocolos prontos na API e no `chat-scripts.ts`.
4. **Igor (Growth):** montar o Teste 1 no PostHog com a métrica de anamnese concluída.
5. **Renata (CS) + Bruno:** começar a coletar depoimentos reais (com consentimento) dos primeiros alunos no dia 14 e no dia 30. Quando existirem, entra uma faixa de prova social entre Como funciona e Quem está por trás.
6. **Camila (Social):** alinhar os ganchos dos Reels e anúncios com o H1 vencedor.

---

## 10. Fontes consultadas

- Nielsen Norman Group, How Long Do Users Stay on Web Pages: https://www.nngroup.com/articles/how-long-do-users-stay-on-web-pages/
- Unbounce, Conversion Benchmark Report (mediana de 6,6% e efeito do nível de leitura): https://unbounce.com/conversion-benchmark-report/ e https://unbounce.com/conversion-benchmark-report/methodology/
- Unbounce, clareza da proposta de valor: https://unbounce.com/landing-pages/increase-conversions-by-improving-the-clarity-of-your-value-proposition/
- Stripe Atlas, Writing copy for landing pages: https://stripe.com/en-cn/guides/atlas/landing-page-copy
- CXL, voz do cliente e camadas de dor: https://cxl.com/voice-of-customer/ e https://cxl.com/blog/3-layers-of-customer-pain-points/
- Leadpages, teste de texto de botão (relato do teste ContentVerve "your" × "my"): https://www.leadpages.com/blog/landing-page-button-text-fix
- DreamHost, hero com proposta de valor em até 10 palavras: https://www.dreamhost.com/blog/homepage-hero-design/
- OptiMonk, fórmulas de headline: https://www.optimonk.com/website-headlines
- Lyssna, teste de 5 segundos para headlines: https://www.lyssna.com/templates/how-to-choose-your-best-headline/
- SurveyMonkey, tamanho de amostra em teste de mensagem: https://www.surveymonkey.com/learn/market-research/message-testing-examples/
- Resolução CREF nº 582/2025 (serviço online e número de registro): https://www.normasbrasil.com.br/norma/resolucao-582-2025_475478.html
- Resolução CONFEF nº 488/2023 (consultoria entre as atividades): https://ses.sp.bvs.br/wp-content/uploads/2023/07/U_RS-CONFEF-488_100723.pdf
- Resolução CONFEF nº 542/2024 (referência ao Código de Ética, Resolução 508/2023): https://www.normasbrasil.com.br/norma/resolucao-542-2024_463073.html
- CONAR, visão sobre publicidade em saúde (anexos do Código): https://portal.cfm.org.br/wp-content/uploads/2025/06/Forum_Codame_Laissa-Shimabucoro-Publicidade-Medica-A-visao-do-CONAR.pdf
- Ofertas concorrentes de consultoria online (Hotmart): https://hotmart.com/pt-br/marketplace/produtos/consultoria-treino-e-dieta/N81661914Q

**Limitações declaradas:**
- Não encontrei o artigo exato do Código de Ética CONFEF (Res. 508/2023) sobre publicidade com promessa de resultado, nem a redação exata do CONAR sobre emagrecimento. O guardrail "sem resultado garantido" segue a decisão interna do projeto e o princípio geral de não induzir o consumidor a erro; a validação final é do Alexandre.
- Não há benchmark público confiável de conversão específico para consultoria fitness por WhatsApp no Brasil. Os números do teste A/B usam 5% como base hipotética; trocar pela taxa real do PostHog antes de dimensionar.
- O dado do teste "your × my" vem de fonte secundária; por isso está como hipótese de teste, não como certeza.

---

## 11. Implementação e auditoria final (2026-11-30)

### 11.1 O que entrou no código

| Onde | Mudança |
|---|---|
| Hero | H1 revisado na 11.6 ("Largou o treino e a dieta de novo? / O problema não era você."), subheadline do como, CTA "Começar meus 7 dias grátis", microlinha "Sem app, sem cartão e sem cobrança automática", selo "Método com responsável técnico registrado no CREF." com link para Quem está por trás. |
| Problema | 4 situações (saiu a 5ª), virada sem "alguém", lead da solução sem "profissionais". Pilares mantidos (o grid do design depende deles), reescritos como benefício e sem repetir as seções seguintes. |
| Como funciona | Passos na voz do aluno (Você conta, Você recebe, Você treina, Seu plano se ajusta); passo 2 com "dentro dos métodos definidos por um profissional registrado" (ajuste do fundador; o CREF segue visível no selo do hero e em Quem está por trás); passo 4 com os três ajustes que existem no produto. |
| Acompanhamento | "Montar um plano é fácil. Difícil é continuar."; sem crítica a "uma IA"; sem "os resultados aparecem"; "sem sermão e sem culpa"; CTA neutro em gênero. |
| Quem está por trás | H2 "Por trás de cada mensagem, um método validado por um profissional." (ajuste do fundador; o CREF segue no cartão do Leonardo); "certificado" virou "registrado no CREF". |
| Nutrição | H2 "Comer bem sem virar refém do plano."; porções estimadas e corrigíveis. |
| Para quem é | Novo 1º item para quem já começou e parou; H3 "Feito para quem quer continuar desta vez." |
| Oferta | Preço por dia derivado do catálogo (`lowestDailyCents`, arredonda para cima: R$ 2,24); "Sem fidelidade" no mensal; risco zero colado no botão; link de gestão saiu do cartão e foi para o rodapé e o FAQ; incluso reordenado com resultado primeiro. |
| FAQ | Ordem por risco e confiança; +2 perguntas (tempo por dia, dias sem treinar); "consultoria potencializada por IA" virou linguagem simples; nome e CREF do responsável derivados de `site.ts`. |
| CTA final | "Desta vez, / o plano / acompanha você." respondendo o H1 (revisado na 11.6); micro sem "cancele quando quiser". |
| Navbar, barra fixa, rodapé, SEO | CTAs em primeira pessoa; nota do menu igual ao resto da página; "Gerenciar assinatura" no rodapé; title ("Movivo - Treino e dieta com acompanhamento no WhatsApp", formato definido pelo fundador) e description novos. |

**Nova ordem:** Hero, Problema, Como funciona, Acompanhamento, Quem está por trás, Modalidades, Nutrição, Oferta, FAQ, CTA final.

### 11.2 Diferenças em relação à proposta (e por quê)

- **Ordem das seções.** A ordem da seção 4.12 deixaria Modalidades (escuro) colada na Oferta (escuro) e Como funciona (branco) colada em Quem está por trás (Névoa), quebrando a alternância de temas do design. A ordem implementada mantém a alternância perfeita e ainda sobe a prova da 7ª para a 5ª posição, com o Acompanhamento (que resolve a dor do H1) logo depois do Como funciona.
- **"Com revisão da equipe" no passo 2 não entrou.** O código da API mostra que nem todo protocolo passa por revisão humana antes de chegar (há liberação automática com janela de revisão, e a Fila do Profissional só quando a política pede). Publicar isso seria promessa falsa. O passo 2 diz só o que é verdade: o plano é feito dentro dos métodos definidos por um profissional registrado.
- **Selo do hero.** "Método e supervisão de profissional com CREF ativo" virou "Método com responsável técnico registrado no CREF": "supervisão" sugere que alguém olha cada plano, o que o produto não garante.
- **FAQ de tempo.** "Poucos minutos" não foi medido; a resposta descreve as ações sem quantificar.
- **Preço por dia.** R$ 2,24 (arredondado para cima), não R$ 2,23: nunca anunciar menos do que se paga.
- **Concordância do chat do hero** ("seu protocolo de treino e dieta estão prontos") ficou como está: o roteiro espelha a mensagem real da API (`plan-delivery.service.ts`). Corrigir exige mudar o produto; fica como próximo passo.

### 11.3 Auditoria final (0 a 10)

| Critério | Antes | Depois | Por quê |
|---|---|---|---|
| Clareza da proposta de valor | 7 | 8 | H1 + subheadline dizem dor, o quê, onde e como em 2 frases. O H1 sozinho não diz o produto; a subheadline e o iPhone fazem isso. |
| Força da headline | 5 | 8 | Dor nas palavras do público, 32 caracteres, 2 linhas em todas as larguras (antes 4 a 5 no desktop). Falta validar com dados. |
| Qualidade da subheadline | 6 | 8 | Responde o H1 com o mecanismo (todo dia, ajusta quando a semana aperta) e já elimina "é app?". |
| Identificação com a dor | 6 | 9 | A dor sobe para o H1, volta no Problema, no Para quem é e no fechamento. |
| Intensidade do desejo | 6 | 7 | Constância como transformação. Limitado por não podermos prometer resultado nem mostrar casos reais. |
| Diferenciação | 7 | 8 | WhatsApp + ajuste diário + CREF aparecem já no hero; a crítica a "uma IA" saiu. |
| Construção de valor | 6 | 7 | Preço por dia, tudo incluso com resultado primeiro. Falta ancoragem externa verificável. |
| Tratamento das objeções | 7 | 9 | Risco zero colado em todo CTA, "é IA?" respondido logo depois de surgir, FAQ com tempo e recaída. |
| Credibilidade e prova social | 5 | 6 | CREF no hero e prova mais cedo. Sem depoimentos, este é o teto honesto. |
| Qualidade dos CTAs | 6 | 8 | Um texto só, em primeira pessoa, neutro em gênero, com redução de risco ao lado de cada botão. |
| Fluidez da jornada | 6 | 8 | Dor, agitação, mecanismo, solução da dor, prova, autosseleção, oferta, objeções, fechamento do laço. Menos repetição. |

### 11.4 Os três maiores gargalos que ainda restam

1. **Zero prova social real.** É o maior teto de conversão da página e não se resolve com copy. Ação: Renata + Bruno coletam depoimentos com consentimento no dia 14 e no dia 30; entram numa faixa entre Quem está por trás e Modalidades (regra já prevista em `LANDING_IMPLEMENTATION.md`).
2. **"Dieta" sem nutricionista com CRN responsável.** Risco regulatório que, se questionado, derruba confiança. Ação: Alexandre decide; se for o caso, trocar "dieta" por "alimentação" no hero, no SEO e no title (versões prontas na seção 6).
3. **H1 não validado com dados.** A troca é uma aposta embasada, não uma certeza. Ação: Igor roda o Teste 1 (seção 8) no PostHog com anamnese concluída como métrica, e Camila alinha os ganchos dos anúncios ("segunda-feira") para message match.

### 11.5 Validação técnica

- `tsc --noEmit`: ok. `eslint` nos arquivos alterados: ok. `vitest run src/components/landing src/lib/landing`: 74 testes passando (inclui os guardrails de linguagem e o novo teste de `lowestDailyCents`).
- Playwright `e2e/home.e2e.ts` contra `next dev`: 21 de 24 passaram. O teste "link externo com âncora" falha 3/3 também no código original (instabilidade do dev server, anterior a esta mudança); os outros dois foram instáveis e passaram ao repetir.
- Medição no navegador: H1 em 2 linhas de 320 a 1920 px, bloco de conversão inteiro (com o selo CREF) acima da dobra no mobile, nenhum overflow horizontal.

### 11.6 Revisão do H1 (2026-11-30, decisão do fundador)

**Por que mudou.** "Chega de recomeçar toda segunda." gerava identificação, mas sozinho não dizia o que a MOVIVO resolve nem como. Para tráfego frio de anúncio, isso fere a regra de clareza acima de criatividade. Foram apresentadas 3 opções com dor + o quê + como; o fundador escolheu a de reenquadramento.

- **H1:** Largou o treino e a dieta de novo? / **O problema não era você.**
- **Subheadline:** Faltava acompanhamento. Na MOVIVO, seu treino e sua dieta chegam no WhatsApp, são acompanhados todo dia e se ajustam quando a semana aperta.
- **CTA final (responde o H1):** Desta vez, / o plano / **acompanha você.**

**Leitura em 10 segundos:** dor nomeada com a categoria (treino e dieta), culpa retirada (identificação), causa (faltava acompanhamento), mecanismo (WhatsApp, todo dia, se ajusta) e próximo passo (7 dias grátis, sem cartão).

**Trade-offs aceitos.**
- O H1 fala com quem já largou. Quem vai começar do zero se vê menos no topo; o item 2 de "Para quem é" e o FAQ de experiência cobrem esse público. Se os anúncios para iniciantes crescerem, testar a opção 1 ("Pare de recomeçar. / Treino e dieta acompanhados todo dia no WhatsApp.") nesse público.
- O reenquadramento "não é falta de força de vontade" aparece também no Problema. É repetição com função: o hero afirma, o Problema prova com as situações.
- Medição: H1 em 3 linhas no desktop (4 no mobile e em 1920 px), CTA principal acima da dobra em todas as larguras, sem overflow.

**Notas revisadas:** clareza 8 → 9, headline 8 → 9, subheadline 8 → 9, identificação 9 → 10.

