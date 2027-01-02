# C · atribuição automática e imagem privada

**Estado: integração em bancada, não aprovação de GPU.** A1 e B usam arte fixa. C só é ativada por comando explícito, sem substituição por amostra. Começar no mesmo notebook, com dados fictícios. Não habilitar terceiros, clientes reais ou vídeo. O processo só roda enquanto o dono o mantiver aberto. Desde D, usar a pausa após entrega pelo [controle local](execucao-d.md); fechar à força pode perder a tentativa. Não há botão para escolher um cliente, inspecionar ofertas, pular ou aceitar individualmente.

## Ordem de espera

1. A conta envia descrição e formato. O servidor escolhe o modo, emite a sequência de entrada no PostgreSQL e reserva o crédito na mesma transação. Reenvio idempotente não recebe outra posição. A fila considera **cada pedido**, não a idade da conta, o saldo, a máquina nem o tempo do último login. Ex.: Ana envia A, Beto envia B e Ana envia C. A primeira máquina livre recebe A e a segunda recebe B. Se B terminar antes de A, não houve inversão na distribuição.
2. Uma credencial por máquina autorizada. Desde D, só o sinal fixo de prontidão após diagnóstico local no WSS indica disponibilidade; o servidor atribui automaticamente o pedido elegível mais antigo. Não há consulta de lista, parâmetro de cliente, pedido, formato ou preço. Não usar SKIP LOCKED: um bloqueio breve na linha mais antiga não pode deixar outro pedido passar à frente. Só a atribuição é serializada. Geração e salvamento podem ocorrer simultaneamente.
3. A máquina recebe só texto, largura e altura. Uma reserva dura 300 s, o processo do motor tem até 255 s, incluindo carregar pesos e gerar. Apenas o socket da tentativa recebe o arquivo de volta para validação. Trocar a conexão não permite acessar outro pedido enquanto a reserva estiver ativa. Após vencimento, o pedido volta a ser elegível com seu ticket original. Entregas atrasadas não baixam créditos. Depois de três tentativas sem resultado, uma rotina na API estorna a reserva mesmo se todas as máquinas se desconectarem. Sem agente disponível, pedidos novos permanecem na fila. Não há cancelamento manual nesta fase.
4. No futuro, para vídeo, manter a mesma regra por trabalho executável: o servidor define compatibilidade e dependências, nunca o operador. Ex.: equipamento sem suporte a vídeo não deve bloquear a fila de imagens. **Não há geração de vídeo em C.**

A ordem é de atribuição, não de conclusão. Uma máquina com acesso administrativo pode ser desligada, modificada ou ler a descrição recebida. Isto não é computação confidencial nem garantia contra agentes adulterados. O protocolo não fornece escolha, listagem ou identificação da conta. Usar somente máquinas próprias e prompts fictícios. Não ativar máquinas públicas nem prometer anonimato.

## Verificar sem pesos, GPU ou nuvem

Na raiz: Node 24, npm, PostgreSQL 16 local descartável, Rust estável com Cargo, Python 3 e OpenSSL 3 no PATH. Em Linux, também toolchain C, pkg-config e cabeçalhos de OpenSSL. No Windows, preparar a cadeia de compilação do Rust e, se necessário, definir TEST_PYTHON com o caminho do python.exe. Os testes de integração usam um certificado efêmero e um motor de teste que produz um PNG sólido. Ele não representa uma geração por IA.

```sh
npm ci
npm run build
npx playwright install chromium --only-shell
cargo test --locked --manifest-path agent/Cargo.toml
npm run check
# Definir TEST_DATABASE_URL conforme README, nunca o banco do piloto.
npm run test:db
```

Inclui duas aplicações das migrações, fila real em PostgreSQL, dois agentes concorrentes na camada de atribuição, revogação de tentativas antigas, controle de saldo, WSS com agente Rust, HTTPS e navegador móvel simulado. O teste de fluxo usa `tests/postgres/engine-stub.py`; o motor real fica fora da CI. Sem confirmação de desempenho, hardware, licença dos pesos ou qualidade visual.

## Ativar o modo de bancada (só após preparar o motor)

1. Fechar a API da B. Fazer backup do banco de teste e seguir o [README](../README.md) até `npm run db:deploy`. Migração preserva as amostras antigas, sem convertê-las em pedidos de IA. Reutilizar a conta ou emitir convite. Apenas o notebook da API precisa do PostgreSQL. **Nunca copiar a URL do banco para o agente.**
2. Preparar um certificado de servidor e uma chave privada para o endereço do notebook da API, com o IP ou nome correspondente no SAN e uma CA de teste confiável. Guardar fora do Git. A chave privada fica só na API. O agente recebe o certificado público da CA, nunca a chave. No celular confiar na CA do piloto apenas nos dispositivos de teste autorizados. Não ignorar erros TLS.
3. Gerar localmente uma credencial para cada máquina. Não publicar a saída, anexar prints, adicionar ao Git ou passar o token na URL. Exemplo PowerShell na máquina autorizada:

```powershell
$env:AGENT_TOKEN = node -p "require('node:crypto').randomBytes(32).toString('hex')"
node -p "require('node:crypto').createHash('sha256').update(process.env.AGENT_TOKEN).digest('hex')"
```

Copiar apenas o resumo exibido para `AGENT_DIGESTS` da API (vários separados por vírgula, sem espaços). O segredo permanece no terminal do agente. Para revogar, remover o resumo e reiniciar a API. Uma máquina offline não deve receber mais de uma credencial. Não compartilhar tokens. Sem configuração completa o modo C deve falhar, não virar simulador.

4. No notebook da API, além de DATABASE_URL em .env, configurar AGENT_CERT e AGENT_KEY com caminhos absolutos de arquivos PEM e AGENT_DIGESTS. Executar `npm run start:images`. Padrão: navegador em https://127.0.0.1:3000 e agente em wss://127.0.0.1:3443/v1/image. Para outra máquina, definir AGENT_BIND com o IP privado da interface da API, usar `npm run start:images -- --lan`, incluir o IP no certificado e permitir somente os aparelhos próprios na rede privada. Não publicar portas. Usar outro perfil de navegador se vinha usando B por HTTP.
5. Na máquina de geração, instalar Rust, Python isolado e dependências do perfil de bancada (PyTorch compatível com CUDA, Diffusers, Transformers, Accelerate, Safetensors e Pillow). **Esse perfil é uma hipótese**, não foi escolhido como motor final. Não instalar ou baixar pesos antes de A2 confirmar fabricante, driver, memória e licença. O exemplo espera um diretório Diffusers SDXL Base local confiável, com variante fp16 em safetensors; não recebe endereço, modelo ou comandos por pedido. Não usar em GPU não confirmada. Definir no mesmo terminal da credencial, ajustando os caminhos:

```powershell
$env:AGENT_URL = "wss://127.0.0.1:3443/v1/image"
$env:AGENT_CA = "C:\piloto\ca.pem"
$env:ENGINE_PYTHON = "C:\piloto\.venv\Scripts\python.exe"
$env:ENGINE_SCRIPT = (Resolve-Path .\engine\render.py).Path
$env:MODEL_DIR = "C:\piloto\models\sdxl"
# Antes de iniciar o agente, seguir a calibração obrigatória da D (execucao-d.md).
# Só após aprovação e --resume, como alternativa à bandeja:
cargo run --locked --release --manifest-path agent/Cargo.toml
```

Usar `-- --once` no final para uma execução diagnóstica, sem seleção. O motor é um processo Python separado por trabalho. Pode ser necessário ajustar o limite após medir carga a frio e VRAM. O motor não recebe o token nem a URL do banco. O caminho do executável e do script é definido pelo operador local. Não instalar automaticamente, iniciar em segundo plano nem usar máquinas de terceiros.

## O que falta aprovar

- A2: confirmar a GPU, compatibilidade, versão do motor, licença e pesos, pico de VRAM e RAM, tempo de carga e geração. Testar os três formatos, reinício e desconexão na máquina física. Não interpretar sucesso do PNG sintético como validação de IA.
- Teste nos Android: usar convites diferentes; conferir fila, retomada pelo histórico, formato, arquivo baixado e isolamento entre contas. Não confundir fim da consulta automática após 3 min com cancelamento.
- PNG: máximo 4 MiB, 8 bits sem alfa, 768 × 768, 1024 × 576 ou 576 × 1024. O servidor decodifica e recodifica sem metadados e calcula SHA-256. Imagem, conclusão e crédito são gravados juntos. Leitura por sessão do dono, sem URL pública e sem cache compartilhado. Validação técnica não garante fidelidade ao texto, origem ou segurança editorial.
- Arquivos privados ficam no PostgreSQL do piloto e descrições ainda não expiram. Não confundir com criptografia em repouso. Antes de D: estabelecer descarte, cota, cópia de segurança, moderação e monitoramento de recursos. Antes de terceiros, revisar privacidade e mecanismos contra abuso. Não há Pix, saque, deploy ou serviço externo.
