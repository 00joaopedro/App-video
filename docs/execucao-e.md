# E · Validação integrada de imagens

**Código em revisão. Homologação em aparelhos próprios: pendente.** Sem vídeo, pagamento, serviços externos ou abertura pública. A etapa E usa a preparação antes chamada de E0. A decisão do fundador é deixar a parte financeira para depois de concluir e validar a experiência de uso. Não há dependência financeira para F.

## O que a automação consegue afirmar

- A sessão web envia um pedido ao servidor. Após a confirmação, a fila persiste no PostgreSQL, não no celular. O agente Windows precisa estar autorizado, compatível, conectado e em sessão ativa. A API e o banco precisam estar disponíveis para atribuir ou entregar. A máquina atende o pedido elegível mais antigo, sem escolher cliente, formato ou preço.
- A tela consulta somente o pedido já aceito, com frequência menor em esperas longas. Oculta ou sem rede, suspende a consulta e tenta novamente ao retornar. **Ver depois** libera o formulário sem apagar o pedido. Reabrir a mesma sessão consulta o histórico. A sessão dura até 12 horas; depois, emitir convite para o **mesmo apelido**. Se não houve confirmação de entrada, conferir o histórico antes de criar outro pedido. Não prometer envio offline.
- A página inclui manifesto para tela inicial e ícones de 192 e 512 px. Não há service worker armazenando PNGs, textos ou sessões. Não há geração offline, binário APK ou aviso push. A tela usa a sessão do site. Rede privada, HTTPS confiável no celular e convite individual conforme [C](execucao-c.md). Não ignorar erros de certificado em aparelho real. A emulação em Chromium não valida o Android físico, a instalação nem regras de bateria.
- O teste integrado E passa 100 pedidos do modo de imagem em dez contas por API, PostgreSQL e quatro conexões WSS de teste. Repete cada POST com a mesma chave, usa os três formatos e verifica pixels sintéticos, arquivo privado, negativa entre contas, saldos e bloqueio de edição do extrato. O agente Rust real é testado à parte com motor de teste. Os tempos dessa rodada não estimam geração com IA.

## Como medir com o mínimo de trabalho manual

1. Hoje: sem pesos nos aparelhos leves. No Android e nos dois notebooks clientes, conferir convite, texto e formatos, histórico, troca de rede, saída de sessão e download com os modos A1/B da raiz. A1 é efêmero e **não** comprova fila persistente. Não usar HTTP com material privado.
2. Quando a máquina dedicada estiver disponível: confirmar fabricante e modelo, RAM e VRAM reais, driver e espaço livre. Executar apenas o diagnóstico de [D](execucao-d.md) primeiro. A VRAM de 8 GB não confirma CUDA nem que o modelo caberá. Se não houver suporte, parar aqui e decidir outro motor. Nenhuma necessidade de executar a bancada de pesos em todos os aparelhos.
3. Se compatível e com licença do modelo verificada, repetir a calibração dos três formatos, conectado à tomada. A política mudou de versão e rejeita o perfil anterior. Usar o roteiro de D e consultar os dados por PowerShell na máquina do agente:

~~~powershell
& $env:ENGINE_PYTHON $env:ENGINE_SCRIPT --diagnose
& $env:ENGINE_PYTHON $env:ENGINE_SCRIPT --summary
~~~

O primeiro comando é uma leitura. O segundo requer um perfil calibrado da versão atual e resume até 30 medições por formato, incluindo calibração. Mostra tempo mediano e p95, pico térmico observado na GPU, menor margem, amostras sob pressão térmica e tentativas sem teto rígido de CPU. Não identifica o pedido, não imprime caminhos nem prova entrega. Uma proteção que encerra o processo à força pode não entrar nessa janela. Confira a data da última calibração e motivos no painel local com `--status`. Não enviar o perfil bruto. Não presumir que sensores da CPU ou memória da GPU sejam medidos em graus: o termômetro disponível é o núcleo da GPU NVIDIA.

### Temperatura como sinal principal, sem abandonar outras proteções

- O controle local não modifica firmware, potência, clock ou tensão. Usa um teto de política de 85 °C ou um valor inferior quando o driver informa o ponto de redução térmica menos 3 °C. Isso não é uma recomendação de operação nem substitui os limites do fabricante. A margem é a diferença entre esse teto e o sensor atual. Não confundir graus com a referência de 80% da D.
- Antes de iniciar, manter a margem conservadora da D. Durante a entrega, reduzir o ritmo logo que a margem cai a 8 °C ou menos, ou quando sobe pelo menos 3 °C entre leituras consecutivas já a 12 °C ou menos do teto. Aumentar os intervalos entre passos, preservando o pedido, e recuperar aos poucos após quatro leituras favoráveis. Não reduzir automaticamente a qualidade.
- Um pico de ocupação isolado não cancela nem implica superaquecimento. Ocupação persistente da GPU sozinha, com folga nos demais recursos e sem calor, pede uma pequena folga entre passos e não derruba progressivamente a CPU. CPU, RAM, VRAM e tomada continuam independentes. Se outra carga já ocupa a GPU, não assumir que ela é nossa: aguardar antes de reservar. A meta de 80% é de conforto e não uma trava global.
- Interrupção do motor por risco crítico, ausência persistente de telemetria, falha, prazo ou pedido do dono continua possível. A política não controla o driver inteiro, o calor da CPU, outros programas nem comandos CUDA em andamento. Nunca induzir superaquecimento para testar o corte. Na perda da tentativa vale a regra de [C](execucao-c.md); não há retomada dos passos de difusão.

### Roteiro da bancada real

- Começar por um pedido do Android pelo modo de imagens: entrada confirmada → fechar tela → máquina gera → reabrir na mesma conta → baixar o PNG e avaliar. Repetir com queda da rede do **cliente** e, separadamente, desconexão do agente. Testar pausa após entrega e retomada sem autorizar novos clientes. Não fechar à força para rotina.
- Quando a primeira imagem for satisfatória, usar um lote próprio e isolado, por exemplo `e_bancada01`. Usar dez apelidos técnicos novos do fundador de `e_bancada01_01` a `e_bancada01_10`, não dez pessoas. Exemplo: `npm run invite -- e_bancada01_01`. Usar convites individuais no modo de imagens, não no de amostras. Não reutilizar apelidos antigos; a emissão invalida sessões anteriores. Não usar material privado.
- Dez descrições variadas por conta. Variar tema/iluminação/composição e registrar se o pedido foi atendido. Revezar os três formatos continuamente até 34/33/33. Não enviar os cem de uma vez: até três ativos por conta. Observar a bandeja e o uso normal do notebook, a fila sem agente, a volta da rede, a reabertura e a privacidade entre contas. Conferir resultados e rodar a revisão antes do expurgo de sete dias. Não remover falhas da amostra.
- Após build, no terminal da API, sem expor a URL do banco nem capturas de convites:

~~~sh
npm run pilot:stats
npm run pilot:review -- e_bancada01
~~~

O primeiro resume 24 h; o segundo lê o lote completo, sem prazo artificial de 24 h. Tempo p50/p95 inclui fila do servidor, não é o tempo local do motor. Código 1 indica erro, 2 pendência, 0 consistência. O relatório verifica dez contas com dez pedidos do motor, mínimo de 30 por formato, tentativas, presença de resultados, resumos repetidos, tempos e extrato fictício. Não expõe códigos, conteúdo, imagens, resumos de arquivos ou identificadores. Mesmo uma saída consistente não comprova qual IA produziu os pixels. Verificar visualmente e registrar gasto real de energia por entrega aceita separadamente. Não há preço nem estimativa pré-aprovada.

## Antes de F — vídeo de cinco segundos

| Evidência | Critério para avançar |
| --- | --- |
| Ambiente | GPU e sensores confirmados, modelo de imagem compatível, pesos e uso autorizados, três formatos elegíveis. |
| Aparelhos | Android físico e dois computadores clientes conseguem pedir e recuperar a imagem; computador Windows de geração responde ao dono durante o trabalho. |
| Integração | Lote de bancada consistente, sem vazamento ou reserva/devolução duplicada; nenhum pedido abandonado sem solução. |
| Medições | Conferir p95 local por formato dentro do orçamento de 210 s, p95 de ponta a ponta, qualidade, margem térmica, falhas, energia e interferência com o desktop. Rever cada ocorrência crítica. |
| Decisão humana | Fundador avalia qualidade e conforto e autoriza a próxima etapa. Validar licença, memória e estratégia do motor de vídeo separadamente; imagem aprovada não garante que vídeo caiba na mesma placa. |

A primeira entrega de F deve ser uma prova privada de **uma imagem → um clipe de 5 s**, não um vídeo longo. Pode-se planejar ou testar contratos sem GPU, mas não aprovar desempenho, escolher um modelo definitivo nem encomendar serviços pagos sem evidência. Sem alterar a política de fila.

## Caminho do Android depois da E

Atualização: o [piloto E.1](execucao-e1.md) entrega o cliente nativo e o ensaio local. O texto abaixo descreve o plano anterior, não uma homologação.

1. Usar o cliente web com ícone e histórico. A página não precisa manter a tela acesa. A máquina que gera e a API não podem depender da aba.
2. APK nativo assinado para o dono: convite, histórico, download privado e aviso de conclusão por opção do usuário. Notificação sem imagem ou descrição na tela bloqueada. Manter a consulta autenticada como fonte do resultado. Distribuição pelo site ou loja em etapa própria.
3. Se o proprietário quiser ceder processamento no Android, fazer um teste separado de tarefas pequenas e retomáveis, com autorização visível, opção de sair, rede, tomada, memória e estado térmico. Só sinalizar disponibilidade para trabalho compatível; nunca copiar o banco ou distribuir prompts privados. Usar WorkManager para trabalho tolerante a adiamento, não como processo garantido 24 h. Para operação iniciada pelo usuário, avaliar serviço em primeiro plano com notificação e tipo correspondente à finalidade real. Respeitar cota, encerramento e retomada. Não reclassificar inferência arbitrária como processamento de mídia para obter tempo. Converter a interface em APK por si só não resolve a suspensão.
4. Não contar o celular como executor de difusão ou vídeo antes de validar consumo, aquecimento, consentimento e retomada reais. O app de controle pode vir primeiro. Um cliente de fundo não substitui o agente Windows.

Referências: [trabalho persistente](https://developer.android.com/develop/background-work/background-tasks/persistent), [limites de serviços](https://developer.android.com/develop/background-work/services/fgs/timeout), [estado térmico Android](https://developer.android.com/games/optimize/adpf/thermal), [sensores NVIDIA](https://docs.nvidia.com/deploy/nvidia-smi/).
