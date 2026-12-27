# Plataforma

Protótipo local para testar o fluxo de criação de imagens no celular. **Não gera por IA.**
A ilustração de demonstração é fixa: a descrição não muda o desenho, só o formato muda o recorte.
Não usa créditos, Pix, APIs de IA, banco ou serviços de nuvem. Acesso por conta ainda não existe.

- [Guia do projeto e decisões sobre IA, prompts e edição](docs/guia.md)
- [Interface](apps/web) · [API](apps/api) · [Contrato comum](packages/contracts/image.ts)

## Rodar no notebook (Node.js 24.x com npm e Git)

No terminal, na raiz do projeto:

```sh
npm ci
npm run build
npm start
```

Abra http://127.0.0.1:3000 no próprio notebook. Troque a porta com a variável PORT se necessário.
Para encerrar, pressione Ctrl+C. Refaça o build depois de editar arquivos.

## Testar no Android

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

## Limites do protótipo

- GET /health e GET /api/session identificam o modo de teste e a necessidade do código.
- POST /api/previews aceita apenas prompt (até 1.200 unidades UTF-16, não vazio) e format (1:1, 16:9 ou 9:16); GET /api/previews/:id consulta o estado. A UI envia o cabeçalho x-studio-access. Em modo local o valor é local; não é autenticação de produção.
- Fila simulada por tempo decorrido; sem trabalhador real. Até 256 amostras em memória; vencimento em 30 minutos. O servidor não grava o prompt. A aba usa sessionStorage para o último identificador e o código. Recarregar a aba não equivale a histórico por usuário.
- Apenas a arte de teste vai para o PNG, não o texto. Nenhum peso de IA ou segredo deve entrar no Git.
