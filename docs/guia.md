# Guia de continuidade da plataforma

Começar toda execução lendo este documento, o README e o estado real do PR. Distinguir decisão, hipótese e resultado medido. No fim de cada execução, atualizar o registro abaixo com o que foi testado, o que falta e alterações de escopo. Não fazer merge nem ativar serviços pagos, implantação ou acesso público sem autorização.

## Decisões do fundador

- **Distribuição por demanda (C em diante, imagem e vídeo):** quem cede a máquina escolhe se fica disponível, nunca qual cliente ou pedido atender. O servidor atribui o pedido elegível mais antigo, por ordem de entrada aceita. Não priorizar por conta, dinheiro, reenvio ou preferência do executor. Retomar pela posição original após falha. Ordem de início não é ordem de conclusão. Não oferecer catálogo, busca ou escolha antes de atribuir. O agente só recebe os campos técnicos e o conteúdo necessário, sem perfil do cliente.

- Imagem a partir de texto primeiro. Vídeo depois, com direção por cena, edição por segundo/quadro e possibilidade de alterar só um trecho. Marca em aberto: usar nomes técnicos neutros. Não publicar anexos originais, endereços dos dispositivos, códigos de acesso ou dados privados.
- Teste inicial: só os aparelhos do fundador. Depois, pessoas convidadas; sem cadastro aberto. Nada de Pix real, remuneração ou saque no piloto. Os créditos futuros de teste não podem virar dinheiro.
- Android: APK de teste da E.1 e navegador, envio, acompanhamento e download. O celular não precisa baixar o modelo, nem executar trabalho em segundo plano para fazer pedidos.
- Máquina de geração: Windows 11, cerca de 8 GB de VRAM dedicada segundo o fundador. Confirmar fabricante, modelo, memória dedicada, RAM, driver e espaço disponível. Não assumir CUDA ou desempenho.
- Segunda máquina Windows 11: i5-1235U, Iris Xe integrada e 8 GB de RAM compartilhada, segundo a ficha enviada. Candidata a preparação, miniaturas e montagem, após teste. Não somar RAM compartilhada à VRAM da outra máquina.
- Windows 10, 4 GB de RAM, i5 de 7ª geração: cliente e testes leves, sem pesos de geração. Não encaminhar dados privados a equipamento sem manutenção adequada. Nenhuma máquina foi medida ainda.

### Disponibilidade e conforto (D em diante, também para vídeo)

- O dono precisa poder usar a máquina normalmente. Mesma medição automática em cada instalação; não homologar por nome ou prometer a mesma capacidade. Guardar desempenho local por formato e reavaliar pressão antes de cada retirada, sem enviar telemetria pessoal ao cliente.
- Meta de 80% separada por recurso, não média do aparelho. Dar preferência aos programas do dono. Reduzir a velocidade antes de pausar, recuperar gradualmente, evitar novas reservas sem margem. Um pico de utilização da GPU não basta para abortar. Interrupção automática só em último caso; o dono mantém a palavra final. Sem multa, perda de prioridade deliberada ou débito duplicado. Ainda há prazo e tentativas finitos, não há retomada de latentes.
- Não impor alterações no driver, BIOS, limites térmicos ou energia. Consultar potência quando disponível, admitir um perfil mais conservador via ferramenta oficial do fabricante, por escolha do dono. Medir novamente. Não equiparar watts a ocupação.
- Distribuição futura pelo site: Windows primeiro, instalador assinado com ícone e controle de sessão; inicialização automática só por opção explícita. Android primeiro como cliente (pedir, acompanhar, baixar; considerar app assinado). Processamento móvel apenas em estudo separado, visível e consentido, respeitando sistema, bateria e temperatura. Nenhum aplicativo deve exigir fechar outros programas ou desativar proteções.

## Como as IAs trabalharão

**Um agente é uma função do sistema com uma tarefa e limites. Não exige um modelo exclusivo.** O agente local que conecta o notebook à fila é um programa, não o cérebro criativo. O coordenador decide quais etapas são necessárias. A interface deve separar simulação, geração real e edição. Não usar API paga ou enviar conteúdo a terceiros por padrão.

| Função | Entrada → saída | Limite |
| --- | --- | --- |
| Organizador atual | Texto → sugestão local de espaços e pontuação | Não é IA. Aceitar ou descartar; editar o resultado antes de enviar. |
| Refinador proposto | Original, idioma e condições obrigatórias → versão sugerida + diferenças + dúvidas | Opcional. Nunca substituir silenciosamente; permitir gerar com o original. |
| Planejador de cenas | Texto aprovado, referências e duração → linha do tempo revisável | Não inventar duração, preço, marca, fala ou restrição. Pedir decisão se houver conflito. |
| Gerador visual | Versão aprovada + formato + parâmetros → imagem ou trecho | Um modelo compatível por vez. Não prometer VRAM ou velocidade antes de medir. |
| Editor de precisão | Instrução localizada + material existente → alterações não destrutivas | Preferir corte, recorte, máscara e composição à regeneração total. |
| Validador | Arquivo + plano aprovado → medições e alertas | Separar defeito técnico de julgamento visual. Só concluir após validação. |

O refinador e o planejador devem ser isolados por tarefa, contexto e contrato de saída. Podem compartilhar um único modelo de linguagem local executado em sequência. Primeiro comparar regras simples contra um modelo pequeno em português. Não manter LLM e difusão simultaneamente na GPU de 8 GB sem medição. Se o refinador falhar, manter disponível o pedido original. Nada de chave no navegador, execuções arbitrárias sugeridas por modelo ou acesso do modelo ao saldo.

### Contrato de refino futuro

1. Guardar original sem alteração, separadamente da versão de trabalho, com acesso do titular e prazo de retenção. A1 não persiste prompts; B salva o texto enviado, ainda sem versionar a edição.
2. Registrar itens protegidos: texto literal, números, nomes, cores exigidas, contagem de objetos, negativas, proporções e horários. Preservar português e as intenções; nunca traduzir trechos literais por conta própria.
3. Retornar sugestão, lista de mudanças e dúvidas; comparar com as restrições. Se houver contradição, perguntar em vez de inventar. Cancelar deve preservar o original. Guardar versão aprovada, modelo e parâmetros para reproduzir o pedido quando houver persistência.
4. Exemplo de teste: “2 frascos azuis, sem pessoas, preço R$ 12,90, vertical”. Aceitar luz suave como sugestão separada; rejeitar mudança de cor, número, preço ou orientação. O preço pode ficar em uma camada de texto independente.
5. Em imagem já criada, pedir área e alteração; oferecer máscara, comparar antes/depois e recompor os pixels externos a partir do original. Medir a diferença fora da máscara em formato sem perdas. Não regenerar um cartaz inteiro apenas para trocar a legenda.

### Edição de vídeo por cenas e tempo — decisão de projeto, não disponível ainda

O usuário poderá escrever instruções em segundos e revisar cartões por cena antes de gastar créditos. Guardar a taxa de quadros como fração e converter os limites absolutos em quadros inteiros com uma regra de arredondamento única. Intervalos incluem o início e excluem o fim. Calcular duração por diferença de limites, não arredondando durações isoladas.

Exemplo de 10 segundos a 24 fps, sem transições sobrepostas:

| Cena | Intervalo | Quadros incluídos | Ação e edição |
| --- | --- | --- | --- |
| A | 0–3 s | 0–71 | Produto imóvel, referência visual aprovada |
| B | 3–7 s | 72–167 | Aproximação progressiva mantendo embalagem e cor |
| C | 7–10 s | 168–239 | Exibir “R$ 12,90” sobre camada de produto |

- Validar duração total, lacunas, sobreposições não declaradas e limites antes de enviar à GPU. Transições devem ter duração e sobreposição explícitas na linha do tempo. Um bloco técnico de 5 s não é uma cena obrigatória.
- O planejador propõe enquadramento, ação, referência, movimento, textos e elementos travados. O usuário pode mudar uma cena ou travar as aprovadas. Gerar uma prévia de baixo custo antes da versão final.
- Para trocar o preço, alterar só a camada de texto e remontar. Para alterar um objeto, tentar edição localizada e conferir os quadros vizinhos. Para refazer B, reaproveitar A e C, verificar continuidade nas duas bordas e pedir aprovação antes de mexer em uma cena travada. Planejar cache por versão e dependência, não só por semente.
- Montagem determinística com FFmpeg: cortes, texto, sobreposições, zoom programado e exportação. Verificar por decodificação os 240 quadros, a entrada do preço no quadro 168 e a duração de 10 s. Testar ainda alteração de uma cena, perda de conexão, repetição sem cobrança dupla e conflito de horários.
- Não garantir que uma IA faça uma mão tocar um objeto exatamente no quadro 168. Exigir conferência visual e, se necessário, outra tentativa ou ajuste manual. O corte pode ser preciso mesmo quando o conteúdo gerado varia.

Referências para implementação: [filtros do FFmpeg](https://ffmpeg.org/ffmpeg-filters.html), [edição por máscara](https://huggingface.co/docs/diffusers/en/using-diffusers/inpaint) e [uso de memória](https://huggingface.co/docs/diffusers/en/optimization/memory).

## Sequência e critérios de passagem

| Etapa | Entrega e condição para avançar |
| --- | --- |
| A1 · base | NestJS + TypeScript, cliente web, contratos, fila de exemplo, teste local e CI. Validar nos celulares reais. |
| A2 · bancada | No mesmo PR, preparar diagnóstico Windows e roteiro reprodutível para uma imagem local. Medir em hardware real antes de aprovar o motor. |
| B · pedidos | Contas por convite, sessões, Prisma/PostgreSQL, propriedade por usuário, carteira de teste e fila durável. Testar concorrência, indisponibilidade, saldo e retomada. |
| C · imagem real | Agente próprio Rust por WSS, motor local separado, armazenamento privado e validação confiável. Testar celular → GPU → arquivo privado, inclusive perda da conexão. |
| D · piloto | Métricas, privacidade, moderação, retenção, alertas de custo e teste representativo de 100 pedidos. Nenhum débito duplicado ou acesso indevido. |
| E · validação integrada | [Bancada de imagens](execucao-e.md), telemetria térmica, uso simultâneo, retomada no celular e conferência de 100 entregas. Homologar em aparelhos próprios antes de aprovar vídeo. |
| Futuro · pagamentos | Fora da sequência atual por decisão do fundador. Só reconsiderar depois da experiência de uso concluída e por nova autorização; não é requisito para F. |
| F–H · vídeo | Imagem para vídeo curto, plano por cenas e exportação. Aprovar 5 s, depois 10, 20 e 30 s separadamente, medindo continuidade, custo e tempo. |
| I–J · terceiros | Piloto independente sem dinheiro e sem conteúdo privado por padrão. Só depois considerar recompensas e saques auditados. |

### A2: como escolher o primeiro motor

Confirmar GPU no Gerenciador de Tarefas → Desempenho → GPU → memória dedicada. Confirmar RAM em Memória; não é necessário número de série. A captura da Iris Xe não é da GPU dedicada.

Começar com uma imagem por pedido, SDXL Base sem refinador de imagem, 768 × 768 e depois 1024 × 1024 se couber. O refinador visual atua em pixels ou representações internas da imagem; não é o agente que melhora o texto. Comparar FLUX.1-schnell se viável. Antes de baixar, conferir licença, versão, integridade, disco e compatibilidade do motor; não baixar pesos na CI. Confirmar termos comerciais antes de qualquer oferta. Não presumir licença comercial do FLUX.1-dev.

Protocolo proposto: 10 descrições fixas em português × 3 repetições por configuração possível. Registrar tempo de carregamento separado de tempo por imagem, mediana, p95, pico de memória dedicada e RAM, falhas, energia medida e aceitação visual. Avaliar se vale descarregar partes do modelo para a CPU. Guardar resultados sem dados pessoais. Não prometer custo, resolução, duração, taxa de sucesso ou disponibilidade antes das medições. Um CI verde não é uma medição de GPU.

### Evolução sem confundir o simulador com produção

- O relógio do simulador não comprova trabalho. Em B, usar pedidos persistentes e tentativas exclusivas com prazo, transação e seleção concorrente no PostgreSQL. Garantir idempotência de criação, conclusão e estorno. Rejeitar conclusão vencida; reter só o resultado validado. Usar reserva e baixa em registros separados; toda correção por novo lançamento. Nunca confiar em custo ou status enviado pelo cliente.
- Prever API e banco em rede privada, pesos versionados no executor, mídia privada fora da API, URLs breves por objeto e tentativa. Não enviar o prompt completo em logs. Não instalar agentes em outras máquinas sem autorização. Agente local com limites e interrupção pelo dono; sem tarefas arbitrárias.
- Validação em toda entrega: identidade da tentativa, arquivo decodificável, tamanho, resolução e integridade independente. Hash não comprova correspondência ao pedido. Em vídeo verificar duração, quadros e transições. Depois: tarefas de controle, amostragem, quarentena e revisão humana. Bloquear execução remunerada do pedido próprio desde o primeiro caso; máquinas internas não criam saldo sacável. Não punir por IP ou semelhança visual isolados.
- Preço de R$ 0,05/imagem é hipótese dos anexos, não tarifa. Medir custos por entrega aceita incluindo esperas, tentativas, energia, taxas e armazenamento. Separar despesas fixas de variáveis e recompensa externa de custo próprio. Rede pública, agentes de terceiros, aluguel de GPU e vídeos longos não serão ativados por data.

## Registro de execução

**A1 — implementada para revisão.** Testes locais de API/contrato e navegador em tela estreita e desktop. Não testado em Android físico nem em GPU. Sem postagem de prompts em serviços externos. Para testar, seguir o [README](../README.md).

**B — implementada para revisão, sem exigir a bancada A2.** PR separado sobre a base A1. Os modos antigos continuam disponíveis explicitamente. O piloto exige PostgreSQL e usa a mesma ilustração fixa, não um modelo. [Instalação e testes](../README.md). Sem deploy, Railway ou pagamentos.

- Operador emite um convite individual (24 h, uso único) pelo terminal. Sessão de até 12 h em cookie HttpOnly e SameSite estrito; reemitir revoga o acesso anterior, preservando a conta. Banco guarda resumos dos códigos, não os códigos. Sem cadastro aberto. Somente rede de teste confiável; não há TLS no modo LAN.
- Saldo inicial de 10 unidades fictícias por conta. A API determina dono, custo e estado. Um pedido reserva uma unidade em transação com a criação. A mesma chave e conteúdo na mesma conta retomam o pedido, inclusive com saldo esgotado. Conteúdo diferente com a mesma chave é conflito. A interface mostra os 10 pedidos mais recentes.
- Executor interno reserva uma tentativa por 30 s; após queda, o pedido pode ser retomado. Só o token vigente pode concluir. Após três tentativas vencidas, a próxima coleta encerra e estorna. Não há endpoint para o cliente definir o resultado. A baixa confirma **apenas o fluxo de amostra**. Antes de aceitar imagens reais, exigir armazenamento privado e validação independente.
- Testes automatizados: regressão A1, convites e sessões, acesso entre contas, reenvio, corrida pelo último crédito, reversão de transação, vencimento e troca de tentativa, conclusão contra estorno, retomada e navegador em duas dimensões. PostgreSQL local descartável; nenhum teste com dados de usuários.
- Limites: texto do pedido persistido sem política automática de descarte. Usar só exemplos fictícios. Antes de acesso externo: HTTPS, proteção contra abuso, retenção e remoção, revisão de acesso, recuperação e validação em aparelhos físicos. Não há saldo real, Pix ou saque.

**C — software de bancada para revisão; geração real ainda não homologada.** [Contrato, instalação e limitações](execucao-c.md). A fila passou a usar ticket global e atribuição transacional, sem pular pedidos bloqueados. As amostras antigas não disputam a fila do motor. Canal WSS exclusivo para agentes autorizados, reserva de 5 min, três tentativas e estorno único. O executor recebe só texto e dimensões. PNG privado recodificado no servidor e vinculado à conta; nenhum arquivo na pasta pública.

- Testado: migração, concorrência entre máquinas e contas, reenvio, queda e retomada, bloqueio do primeiro pedido, mensagem de escolha rejeitada, prazo, estorno sem máquina conectada, saldo e entrega única. Integração HTTPS/WSS, agente Rust compilado e motor sintético, navegador móvel emulado com download de 576 × 1024, acesso negado após sair. Sem simulação de sucesso no modo C.
- Não testado: IA com pesos reais, GPU dedicada, Windows e Android físicos, latência, qualidade visual e consumo. Não abrir a convidados externos. Como o operador da máquina pode inspecionar o processo, não há confidencialidade do texto em relação ao dono da máquina.
- Próximo: A2 e validação C em hardware próprio. Se a GPU estiver indisponível, preparar D sem declarar C aprovada. Não ativar serviços pagos, Pix, vídeo ou terceiros sem nova autorização. Para vídeo, reutilizar a política de atribuição por antiguidade e compatibilidade técnica definida pelo servidor, sem divulgar clientes.

**D — código do piloto privado para revisão, não homologação física.** [Medição, proteção, fila, retenção, custos e roteiro](execucao-d.md). O agente consulta sensores antes da reserva. O Windows ganhou um protótipo de bandeja por sessão, não um instalador. Controles de CPU e limites da GPU exigem verificação no hardware; a política de 80% é adaptativa. Perfil inicial apenas para uma NVIDIA compatível. A fila mantém ordem automática e não oferece seleção por pedido.

- Verificado em ambiente de teste: sequência de carga sintética, 100 amostras no banco com dez contas e quatro consumidores concorrentes em lotes, entrega duplicada rejeitada, triagem, expurgo, alerta de estimativa e fluxo WSS sintético. Não foram 100 imagens geradas por IA. Não declarar a bancada aprovada.

**E — validação automatizada integrada, sem homologação física.** [Roteiro, condições para F e Android](execucao-e.md). A margem até o teto térmico da GPU e a subida da temperatura são prioritárias. Uso, memória e energia continuam como proteções independentes. Rever os limites e a fluidez na máquina real; nenhuma mudança de BIOS ou controle automático de potência. Perfil novo exige recalibração.

- O trabalho confirmado permanece no servidor quando o telefone perde a rede ou fecha a aba. O cliente web recebeu manifesto, ícones, retomada e opção de ver depois. Não há APK, push nem processamento local Android. Decisão futura: app cliente primeiro; testar contribuição voluntária em tarefas curtas separadamente, sem exigir disponibilidade permanente.
- Bancada automática: 100 pedidos sintéticos do motor em dez contas e quatro conexões WSS, idempotência, três formatos, isolamento, relatório de lote e navegador móvel com queda e retorno. Não contar estes pedidos como gerações com IA. Antes de F, conferir dispositivos próprios, saídas reais, custo, latência e conforto; rever qualidade e licença. Sem merge automático ou liberação comercial.


**E.1 — piloto Android nativo para revisão.** [Instalação, APK, testes locais e homologação E.2](execucao-e1.md). Substitui o estado sem APK da E. Acompanhamento de pedido confirmado e uma única tarefa local de teste, agendados pelo sistema, são coisas distintas. Sem execução de modelos generativos ou de trabalho de terceiros no telefone. Sem teto universal garantido. A demonstração muda a paleta, não usa IA. E.2 é a rodada em hardware real e não precisa de novo desenvolvimento para começar.
