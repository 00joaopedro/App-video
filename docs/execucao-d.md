# D · Bancada privada e uso simultâneo do notebook

**A [execução E](execucao-e.md) atualiza a política de carga abaixo.** Recalibrar com o código atual.

**Para o fundador, não para distribuição.** Atualizar banco (backup + `npm run db:deploy`), API, agente e motor juntos; repetir `npm run build`. Não há modo de escolher o cliente. A versão C do agente não sinaliza prontidão e não deve ser usada na D. Não usar informações pessoais nem abrir portas públicas.

## O que instalar em cada aparelho

| Aparelho | Papel agora |
| --- | --- |
| Android | Navegador: enviar, acompanhar e baixar. O processamento da fila é independente da aba. Sem APK ou renderização móvel. |
| Windows 10 com 4 GB e Windows 11 com Intel integrada | Navegador e testes de responsividade. Não instalar pesos. |
| Windows 11 com placa dedicada informada de 8 GB | Candidato ao diagnóstico. Confirmar o modelo e a RAM primeiro. Não é aprovação para gerar imagens. |

Uma régua comum não significa o mesmo motor para todo aparelho. O primeiro adaptador requer **uma GPU NVIDIA com CUDA e NVML disponíveis**, memória dedicada de pelo menos 6 GiB, 8 GiB de RAM visíveis e sensores válidos. Esses mínimos não garantem que o modelo caiba. Se a máquina não passar, não simular uma GPU, ignorar o diagnóstico ou forçar o driver. Registrar o motivo local e testar perfil mais leve em outra revisão. Dispositivo sem bateria detectada é tratado como fixo; conferir a leitura antes de aprovar notebooks.

## Primeiro diagnóstico, sem fila nem modelo

No notebook candidato, usar Python 3.11 ou 3.12 de 64 bits em ambiente virtual, com o driver oficial já validado. PowerShell na raiz:

~~~powershell
$env:ENGINE_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
$env:ENGINE_SCRIPT = (Resolve-Path .\engine\render.py).Path
$env:AGENT_STATE = Join-Path $HOME '.image-pilot'
& $env:ENGINE_PYTHON -m pip install psutil nvidia-ml-py
& $env:ENGINE_PYTHON $env:ENGINE_SCRIPT --diagnose
~~~

O diagnóstico só consulta sensores. Quando disponíveis, exibe limites de potência em watts. Não muda esses valores, não exige administrador para ajustá-los e não usa uma ferramenta de overclock. Um ajuste aceito pelo fabricante é opcional e manual; watts não correspondem a percentual de atividade. Se a leitura não estiver disponível, não presumir que exista ajuste. Não modificar BIOS, tensão ou proteções. [NVIDIA SMI](https://docs.nvidia.com/deploy/nvidia-smi/).

## Calibração local, fora da fila

Apenas depois de A2 confirmar compatibilidade, espaço, licença, procedência e integridade dos pesos. Preparar o ambiente de [C](execucao-c.md): PyTorch/CUDA, Diffusers com callback por passo, Accelerate, Transformers, Pillow, Safetensors, SDXL fp16 local. Não copiar banco ou credencial de cliente. Sem agente em execução, na tomada e com autorização do dono:

~~~powershell
$env:MODEL_DIR = 'C:\piloto\models\sdxl'
& $env:ENGINE_PYTHON $env:ENGINE_SCRIPT --resume
try {
    & $env:ENGINE_PYTHON $env:ENGINE_SCRIPT --benchmark
    if ($LASTEXITCODE -ne 0) { throw 'Calibração incompleta; não iniciar o agente.' }
    & $env:ENGINE_PYTHON $env:ENGINE_SCRIPT --status
    & $env:ENGINE_PYTHON $env:ENGINE_SCRIPT --ready
    if ($LASTEXITCODE -ne 0) { throw 'Confira o motivo com --status antes de conectar.' }
} finally { & $env:ENGINE_PYTHON $env:ENGINE_SCRIPT --stop }
~~~

- Uma medição local por formato (768×768, 1024×576 e 576×1024), sem enviar pedidos nem consumir saldo. Não repetir em paralelo. O mesmo perfil exclui medições concorrentes. Uma medição inicial é suficiente para triagem, não para homologação. Em cada instalação, usar sempre o mesmo diretório privado, uma só sessão e uma credencial. Não sincronizar perfis entre máquinas.
- O perfil armazena, por formato, as últimas 30 medições locais registradas, duração incluindo carregamento, picos amostrados, sucessos, falhas, mediana, p95 e imagens/hora estimadas em execução contínua. Não guarda prompts, clientes, imagens nem token. Queda abrupta pode não gravar a última amostra. Não é comprovação de entrega ao servidor.
- Recalibrar após mudança de perfil, driver, pesos, máquina ou 30 dias; o identificador usa metadados dos arquivos e não substitui verificação de integridade. A sessão só entra na fila com margem nos **três** formatos, p95 por formato até 210 s e três leituras favoráveis antes da conexão. Sem sensores, sem perfil ou com carga prévia alta, não há retirada. Dados do aparelho ficam locais; só é enviado o sinal fixo de prontidão.
- Código de saída de `--ready`: 0 apto, 20 encerrado, 21 aguardando. Erro de instalação ou leitura não é autorização. Uma mudança de carga entre diagnóstico e atribuição ainda pode causar perda de tentativa.

## Uso em segundo plano no Windows (protótipo)

Configurar WSS, AGENT_TOKEN, AGENT_CA e AGENT_URL conforme [C](execucao-c.md). Manter a sessão interativa aberta. Na raiz:

~~~powershell
cargo build --release --locked --manifest-path agent/Cargo.toml
.\agent\desktop.ps1
~~~

Só iniciar em máquina própria, em sessão autorizada pelo dono e após a calibração. O ícone na bandeja permite fechar a entrada de novos pedidos após a entrega, retomar, concluir e sair ou interromper em emergência. Atribuição em trânsito pode terminar. Para diagnóstico por terminal em vez da bandeja, executar o motor com `--resume` antes de iniciar o agente; controles locais: `--status`, `--pause`, `--resume`, `--stop` e `--emergency`. O controle depende do perfil correto. Sem instalação de serviço, inicialização automática, continuação após desligamento ou instalador assinado. Se o Windows não autorizar a execução do script, não desabilitar suas proteções.

### Reduzir antes de interromper

1. Meta de 80% do uso total **em cada** recurso: CPU, GPU, RAM e VRAM. Não somar as porcentagens. Verificar energia, temperatura da GPU, carga e margem prevista de memória. Sem trabalho novo se CPU/GPU ou memória já chegaram a 75%, se está na bateria detectada ou se falta margem térmica. A fila segue para outra máquina apta.
2. Durante uma geração, observar aproximadamente a cada segundo. Começar com prioridade baixa e tentar limitar somente a CPU do motor no Windows (Job Object, inicialmente 20%, ajuste de 5% a 40%; sem cap rígido se a API falhar). Reservar margem no alocador CUDA do PyTorch, usar offload e divisão da decodificação. Nem o cap do processo nem o alocador controlam todos os aplicativos. [CPU no Windows](https://learn.microsoft.com/windows/win32/api/winnt/ns-winnt-jobobject_cpu_rate_control_information) · [alocador CUDA](https://docs.pytorch.org/docs/stable/generated/torch.cuda.memory.set_per_process_memory_fraction.html).
3. Após duas leituras de pressão, reduzir o teto de CPU e dar intervalos progressivos entre passos de geração, até 650 ms, sem trocar o formato, reduzir passos ou reiniciar a imagem. Recuperar aos poucos após quatro leituras baixas. Isso não limita um kernel já em execução, não libera imediatamente memória alocada e não garante 80% rígidos. Não há leitura universal da temperatura da CPU.
4. Último recurso: temperatura crítica, risco grave de memória, perda persistente de sensores, prazo do motor ou emergência manual. O supervisor tenta encerrar apenas o motor e fechar a admissão; verificar a causa e retomar explicitamente. Prazo interno de 245 s; proteção no Rust aos 255 s e reserva de 300 s. Não há salvamento intermediário. Desconexão ou falha após a atribuição pode custar uma tentativa. Vencida a reserva, volta à ordem original; após três falhas, estorno único. Não cobrar dinheiro nem punir o dono por indisponibilidade.

## Operação do piloto

- Apenas testes próprios e fictícios. Motor: até três pedidos ativos por conta; triagem de alguns padrões de dados pessoais, credenciais e links antes da reserva. Não é moderação de imagens nem detector completo. Acesso do operador ao prompt continua possível. A fila antiga de amostra não serve como avaliação de conteúdo.
- Com o trabalhador da API ativo, a cada minuto remover em lotes de até 100 o texto e o PNG de pedidos encerrados há mais de sete dias. Mantém metadados e saldo. Não apaga downloads, backups ou arquivos do sistema operacional. Não confundir com eliminação imediata e irreversível. Validar política de backups e exclusão antes de abrir a convidados.
- Na API, após build e migração, `npm run pilot:stats` mostra apenas totais dos pedidos do motor criados nas últimas 24 h e p95 de ponta a ponta dos concluídos. Estimativa opcional: definir juntos PILOT_BRL_PER_ATTEMPT e PILOT_ALERT_BRL com ponto decimal. Tenta estimar por tentativas atribuídas, inclusive as que falharam, até três por pedido. Ausência de estimativa não indica custo zero. Saída 2 ao atingir orçamento, 1 por erro. Alerta local sob demanda, sem preço comercial, cobrança ou bloqueio. Medir energia na tomada separadamente.
- Testes sem GPU: comandos da C e `python -m unittest discover -s tests -p "test_*.py"`. Há 100 pedidos de amostra no PostgreSQL e uma sequência de 100 cargas simuladas. São experimentos distintos, não 100 renderizações reais. A CI verifica a sintaxe do PowerShell, não o comportamento da bandeja.

## E: o que ainda depende da bancada física

1. Um roteiro por instalação: navegador Android e PCs leves para pedidos e download; na GPU dedicada, diagnosticar e, se compatível, calibrar. Testar tomada, retirada do carregador, uso do navegador, chamada, jogo, pausa, retomada, expiração e desconexão. Não induzir sobreaquecimento real; simular falhas críticas.
2. Comparar a responsividade do desktop com e sem geração e registrar picos, tempo acima da meta, temperatura, leituras ausentes, suporte ao limite de CPU e potência. Ajustar a política pela medição, não pelo nome do notebook. Usar pesos e versões fixas. Se o modelo não couber, rever o modelo antes de flexibilizar proteções.
3. Validar na bancada 100 pedidos próprios nos três formatos, com qualidade revisada, p95, custo por entrega aceita, espera de fila, falhas e extrato. Conferir autorização, retomada, estorno, isolamento e descarte. Exigir zero entregas indevidas e zero baixas em duplicidade. A homologação real depende dessa etapa. Sem terceiros, publicação, Pix ou merge automático.
