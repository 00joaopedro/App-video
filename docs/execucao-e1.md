# E.1 · Android privado — guia de bancada

**APK de teste, Android 10+ (API 29). Sem publicação, cobrança, merge ou autorização para terceiros.** A E.1 entrega o cliente nativo e um ensaio local. A E.2 é a validação física; não é preciso esperar outro PR para começar o roteiro abaixo. O navegador da E continua funcionando de forma independente.

## Só com o telefone

Use o APK privado de teste, não um espelho. Verifique a procedência. Não desligue as proteções do Android. Esta assinatura é de desenvolvimento, sem distribuição comercial nem cadastro de desenvolvedor. Cada ambiente gera a própria chave; uma compilação de outra origem pode não atualizar sobre a anterior. Desinstalar remove sessão, ensaio e dados privados locais, mas não apaga pedidos do servidor nem imagens já exportadas.

1. Abra **Testar sem servidor**. Tente vazio (deve ser recusado), depois informe uma cena fictícia. Crie e salve uma amostra em cada proporção: 1:1 (768 × 768), 16:9 (1024 × 576), 9:16 (576 × 1024). Confira na galeria em Imagens / Plataforma. O Android só grava ali ao tocar em salvar. É uma ilustração procedural cuja paleta varia, não uma IA, uma interpretação de texto ou um pedido na fila.
2. Na tela inicial, escolha **Testar em segundo plano**, leia e autorize um teste. Conecte o carregador, minimize, use outro app ou bloqueie a tela e volte. Confira o teste, abra o PNG e use **Cancelar e limpar teste**. Repita cancelando antes de executar. Não force a parada do app durante o cenário normal. A espera é controlada pelo sistema; não prometa tempo máximo.
3. Essa tarefa local faz um desenho sintético e uma compactação PNG. Requer carga, bateria e espaço suficientes. Adia o início com estado térmico moderado ou pior e não inicia em aparelho classificado pelo Android como de pouca RAM. O tempo mede o desenho e gravação, não a espera. Não é uma medição de IA, de VRAM, de pixels por segundo sustentáveis ou de temperatura em °C. O Android pode adiar, cancelar ou perder agendamentos ao reiniciar. Não há serviço permanente, desbloqueio de bateria, uso da galeria alheia ou contribuição de trabalho a terceiros.

## Com a fila, sem GPU — amostras B por HTTPS

O servidor precisa estar ativo. Pode usar um computador leve com Node 24, PostgreSQL local e OpenSSL 3, sem Railway, sem a máquina dedicada e sem Windows como requisito para o cliente. Prepare o banco privado B como no [README](../README.md), incluindo instalação, build, .env e migrações. Não conecte ao banco real. Para esta bancada, use **apenas** o modo abaixo, não o B HTTP, nem A1. Restrinja o acesso à rede privada dos aparelhos de teste, sem redirecionamento no roteador.

Exemplo PowerShell no computador da API, no diretório do projeto. Substitua o endereço pelo IPv4 privado da interface Wi-Fi. Use uma pasta nova fora do projeto. Não sobrescreva um certificado do modo de imagens.

~~~powershell
$ip = '192.168.1.15'
$tls = Join-Path $HOME ('piloto-' + [guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $tls | Out-Null
$env:AGENT_CERT = Join-Path $tls 'servidor.crt'
$env:AGENT_KEY = Join-Path $tls 'servidor.key'
$env:PORT = '3000'
openssl req -x509 -newkey rsa:2048 -nodes -days 7 -keyout $env:AGENT_KEY -out $env:AGENT_CERT -subj '/CN=Piloto' -addext 'basicConstraints=critical,CA:FALSE' -addext "subjectAltName=IP:$ip" -addext 'extendedKeyUsage=serverAuth'
npm run mobile:pair -- $ip
npm run invite -- celular01
npm run start:mobile
~~~

- Salve a chave privada apenas no servidor. O comando de pareamento cria **piloto.json** com IP, porta e certificado público, sem convite, senha, sessão ou chave privada. Não substitui um arquivo existente. Para trocar IP, porta ou certificado, remova o arquivo de pareamento antigo depois de conferir o caminho e gere outro. A API atende toda a LAN: limite a porta aos aparelhos do piloto e pare ao terminar.
- No celular, no mesmo Wi-Fi, transfira apenas piloto.json por canal confiável. Toque em **Conectar ao piloto** e selecione o arquivo. Compare endereço e todos os pares SHA-256 com o terminal antes de prosseguir. Não instale uma autoridade certificadora no sistema e não aceite alertas de certificado. O app restringe o destino a HTTPS com SAN correspondente, IP privado ou 127.0.0.1 (teste local), sem redirecionamento. O convite é separado e individual.
- Entre, envie um pedido e espere **Pedido confirmado**. Antes dessa mensagem não há garantia de envio. Em caso de perda da resposta, abra o histórico antes de criar outro. A mesma tentativa sem edição nessa tela preserva a chave. Não existe fila de envio offline. A fila persistente é do servidor. Aqui a amostra comprova a transição de estado e o saldo; o servidor de amostras não entrega um PNG de IA. Não desconte créditos reais.
- Confira os dez pedidos recentes, minimize e reabra o aplicativo, alterne a rede e teste a saída. O acompanhamento com aviso é opcional, acompanha somente o último pedido escolhido e pode ser cancelado. O Android pode adiar os avisos. Sem permissão, use o histórico. Não há notificação com descrição ou imagem. A consulta não é um executor de IA. A sessão privada dura até 12 h; um novo convite **para o mesmo apelido** invalida a sessão anterior. Use apelidos separados nos aparelhos usados ao mesmo tempo.
- A sessão é cifrada com Android Keystore. Sair remove os dados locais da conexão. Se o servidor não confirmar a saída, renove o convite para invalidar a sessão remota. O servidor segue a política do piloto B/C: descrições, registros e imagens não são apagados pelo logout. Use dados fictícios. Nunca mande fotos de convites, perfil bruto ou arquivos .env.

## Imagem por IA e aprovação E.2

Siga [C](execucao-c.md) e [D](execucao-d.md) para o modo de imagens. Use o certificado de servidor com o IP da API no SAN, gere o arquivo de pareamento para esse endereço e inicie com `npm run start:images -- --lan`, não junto com start:mobile. No APK, o canal real permite abrir o PNG privado concluído, conferir proporção e salvar uma cópia na galeria. Não inicie essa rodada sem verificar hardware, licença e perfil térmico.

Os pesos ficam em MODEL_DIR no disco do executor. Os pedidos aceitos ficam no PostgreSQL; a API encaminha o mais antigo elegível a um agente autorizado, não uma lista para o operador escolher. Cada pedido de imagem abre o motor Python, lê os pesos locais, alterna CPU e GPU quando necessário e encerra o processo ao terminar. O cliente não traz SDXL. Sem executor o pedido aguarda. O refinador opcional de texto, a edição por intervalos e o vídeo são propostas separadas; não há modelo de vídeo ou linguagem embarcado.

**E.2 – anote uma linha por teste**, sem prompts privados ou dados de acesso:

| Aparelho, versão | Modo e formato | Tela apagada / rede / carga | Espera e tempo exibido | Resultado, consumo, desconforto e erros |
| --- | --- | --- | --- | --- |
| Android | local ou conectado | | | |
| Windows 10 · i5 7ª, 4 GB | cliente | | | |
| Windows 11 · i5-1235U, Iris Xe, 8 GB | cliente / API | | | |
| Windows 11 · 8 GB VRAM declarados | diagnóstico, calibração e motor se elegível | | | |

Validar instalação, negação de avisos, agendamento, cancelamento, histórico após interrupção e perda de rede, privacidade entre duas contas, exportação e retomada. Repetir em outro Android se disponível. Não fixar meta de 80% apenas por termômetro. Não abrir contribuição de terceiros. Para F ainda valem os critérios de [E](execucao-e.md), inclusive lote com imagens de verdade, avaliação do fundador e autorização. Primeiro experimento planejado: imagem → clipe de cinco segundos.

## Reproduzir a verificação

Linux ou WSL, bash, JDK 21, ferramentas usuais de arquivo, Android SDK: plataforma 36 e Build Tools 35.0.0 em ANDROID_HOME. Fontes Java 17 e APIs nativas (JobScheduler / JobService). Sem bibliotecas de execução externas, serviço 24 h ou ativação no boot. A dependência JSON da JVM usa hash fixado e não entra no APK.

~~~sh
bash android/build.sh
bash android/tests/test.sh
# Depois da preparação do banco local de testes (ver README), com TEST_DATABASE_URL:
REQUIRE_ANDROID_TEST=1 npm run test:db
# Em emulador descartável já inicializado, com adb, opcional:
python3 android/tests/smoke.py
~~~

O build valida assinatura, alinhamento e soma do binário. A CI empacota só o APK e sua soma no push da branch. Chave de depuração privada por ambiente, não indicada para distribuição permanente. A JVM usa o cliente Java real por TLS, incluindo certificado trocado, reenvio, proteção da sessão e leitura dos bytes PNG de controle com isolamento entre contas. Não valida decodificação Android, Keystore, notificações, aparelho físico, GPU ou IA. O smoke de interface é separado: não contar como executado sem emulador. A versão web não é o APK.
