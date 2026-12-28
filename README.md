# Plataforma

O modo escolhido no servidor determina o resultado. **A1 e B continuam sendo demonstrações de arte fixa**. O modo C usa uma fila por ordem de chegada e uma máquina autorizada, sem simular sucesso quando não há agente conectado. A integração foi testada com PNG de controle, não com pesos reais.

| Para testar | Comando após a preparação |
| --- | --- |
| A1 · exemplo em memória | `npm start` |
| B · contas e amostra no PostgreSQL | `npm run start:pilot` |
| C · imagem privada via agente Rust | [Preparar WSS e motor local](docs/execucao-c.md) e executar `npm run start:images` |

Sem Pix, saque, hospedagem pública ou API de IA paga. Não precisa de GPU para rodar a suíte automatizada.

- [Guia do projeto, prompts, edição e decisões de fila](docs/guia.md)
- [Bancada C · ordem de chegada, agente e limites](docs/execucao-c.md)

- [D · medir capacidade, controlar a carga, usar a bandeja Windows e revisar o piloto](docs/execucao-d.md)

- [E · validação de imagens, temperatura, Android e critérios para F](docs/execucao-e.md)

- [E.1 · APK Android 10+, testes sem servidor, pareamento por HTTPS e roteiro E.2](docs/execucao-e1.md)

**E muda a política térmica.** Recalibre no aparelho dedicado antes de retornar à fila. O cliente pode sair após a confirmação e buscar o resultado no histórico. Isso exige que API, banco e agente estejam disponíveis para a entrega, não que o celular continue processando.

**D altera o protocolo de C.** Atualize API, migrações e agente juntos. Só conectar não reserva trabalho. A máquina precisa de autorização e calibração locais. Sem uma GPU compatível, use A1/B ou os testes automatizados; o motor não assume uma capacidade fictícia.

## Piloto privado B · contas e pedidos persistentes

Use Node.js 24.x com npm, Git e PostgreSQL 16 em um notebook. Os celulares só precisam do navegador.
Crie um banco vazio chamado `piloto` com um usuário local autorizado a criar as tabelas.
Na raiz do projeto, copie `.env.example` para `.env` (PowerShell: `Copy-Item .env.example .env`).
Preencha a URL com os dados do banco, codificando caracteres especiais da senha para URL. Não compartilhe o arquivo.

```sh
npm ci
npm run build
npm run db:deploy
npm run invite -- dono01
npm run start:pilot
```

1. Abra http://127.0.0.1:3000 no notebook e use o convite impresso no terminal. Para Android, em vez do último comando, use `npm run start:pilot -- --lan` e abra o endereço Wi-Fi mostrado pelo terminal. Use apenas os próprios aparelhos, na mesma rede privada de confiança. HTTP não protege o tráfego contra interceptação. Não abra portas na internet.
2. O convite expira em 24 h e só pode ser usado uma vez. A sessão dura até 12 h. Para trocar de aparelho ou entrar novamente, em outro terminal execute `npm run invite -- dono01`. **O mesmo apelido invalida o convite e a sessão anteriores**, sem repor créditos. Não é necessário emitir convite a cada reinício. Apelido: 3–32 caracteres, primeira letra de a–z, demais letras, números, _ ou -.
3. Confira o saldo e os dez pedidos mais recentes. Use um texto fictício: o piloto grava a descrição enviada no PostgreSQL, sem exclusão automática nesta etapa. Uma conta recebe 10 créditos de teste uma única vez. Cada amostra reserva 1; conclusão consome a reserva e falha definitiva a devolve. Nenhum crédito tem valor monetário.
4. Pare com Ctrl+C e reinicie no mesmo endereço. Confira o histórico e o saldo. Se perder a resposta de um envio, confira o histórico antes de criar outro; a mesma tentativa na página reutiliza a chave, mas recarregar e fazer um novo envio pode criar outro pedido.

Sem banco configurado, o piloto não inicia. **npm start e npm run start:lan iniciam somente a demonstração abaixo**, nunca o piloto.

## Demonstração A1 sem banco · notebook (Node.js 24.x com npm e Git)

No terminal, na raiz do projeto:

```sh
npm ci
npm run build
npm start
```

Abra http://127.0.0.1:3000 no próprio notebook. Troque a porta com a variável PORT se necessário.
Para encerrar, pressione Ctrl+C. Refaça o build depois de editar arquivos.

## Demonstração A1 · testar no Android

1. No notebook e celular, use **a mesma rede privada de confiança**, sem isolamento entre dispositivos.
2. Depois do build, pare o processo local e execute `npm run start:lan`. O terminal mostra os endereços e o código temporário compartilhado. Escolha o IPv4 da rede Wi-Fi (confirme com ipconfig). Se necessário, permita o aplicativo apenas na rede privada do Windows.
3. No navegador do celular, abra o endereço HTTP mostrado para a rede local, não 127.0.0.1. Toque em **Usar exemplo**, escolha o formato, informe o código do terminal e toque em **Testar geração**. Use apenas texto fictício.
4. Recarregue durante a fila na mesma aba, confira a retomada, amplie a imagem e baixe o PNG. Teste 1:1, 16:9 e 9:16. Verifique novamente com cada celular. Anote navegador, formato, erro e passo, sem divulgar códigos, IPs ou dados pessoais.
5. Encerre com Ctrl+C. Reiniciar troca o código e descarta os pedidos. Se a aba antiga mostrar acesso inválido, digite o código novo.

O modo normal escuta apenas em 127.0.0.1. O modo LAN escuta em todas as interfaces IPv4 e protege pedidos com um código por processo, **não com contas individuais**. A página e a amostra são públicas para a rede. HTTP local não é criptografado. Não expor à internet, encaminhar portas, usar redes públicas ou compartilhar o código em issues. Não há hospedagem pública neste PR.

## Verificar antes de enviar

```sh
npm ci
npx playwright install chromium --only-shell
npm run check
```

Em Linux, se necessário, inclua --with-deps na instalação do navegador. Para usar Chromium já instalado, defina CHROMIUM_PATH apontando para o executável. A validação compila os dois projetos, executa os testes com Node e abre Chromium com dois tamanhos de tela. A porta 3131 precisa estar livre. O workflow em .github/workflows/check.yml usa uma instalação limpa. Testes simulados não aprovam Android físico, velocidade da GPU ou qualidade de IA.

### Validar o piloto B

Para a suíte completa B/C, instale também **Rust/Cargo, Python 3 e OpenSSL 3** (veja [pré-requisitos](docs/execucao-c.md)). Depois de `npm run check`, defina `TEST_DATABASE_URL` no terminal para **outro banco local descartável** em localhost ou 127.0.0.1, sem parâmetros na URL. Não use dados reais. Exemplo PowerShell:

```powershell
$env:TEST_DATABASE_URL = "postgresql://USUARIO:SENHA@127.0.0.1:5432/piloto_teste"
npm run test:db
```

O usuário de teste precisa poder criar e remover schemas. O teste cria um schema aleatório, aplica as migrações duas vezes, verifica API, concorrência, saldo e navegador, e remove o schema ao final. A CI usa um PostgreSQL temporário, não o banco do piloto.

## Limites da demonstração A1

- GET /health e GET /api/session identificam o modo de teste e a necessidade do código.
- POST /api/previews aceita apenas prompt (até 1.200 unidades UTF-16, não vazio) e format (1:1, 16:9 ou 9:16); GET /api/previews/:id consulta o estado. A UI envia o cabeçalho x-studio-access. Em modo local o valor é local; não é autenticação de produção.
- Fila simulada por tempo decorrido; sem trabalhador real. Até 256 amostras em memória; vencimento em 30 minutos. O servidor não grava o prompt. A aba usa sessionStorage para o último identificador e o código. Recarregar a aba não equivale a histórico por usuário.
- Apenas a arte de teste vai para o PNG, não o texto. Nenhum peso de IA ou segredo deve entrar no Git.
