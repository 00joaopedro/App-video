# E.1 · Android privado — guia de bancada

**APK de teste, Android 10+ (API 29). Sem publicação, cobrança, merge ou autorização para terceiros.** A E.1 entrega o cliente nativo e um ensaio local. A E.2 é a validação física; não é preciso esperar outro PR para começar o roteiro abaixo. O navegador da E continua funcionando de forma independente.

## E.1.4 · Sessão de contribuição por toque (opção 2)

Atualização do diagnóstico de bancada E.1.3 (código 4 → 5). O resultado antigo pode reaparecer até iniciar outra rodada. A sessão local é independente do agendamento do Android e não mede a fila da plataforma. Não exige carregador, dados, notebook, IA ou servidor. Não recebe nem escolhe pedidos de clientes.

1. Abrir **Sessão de contribuição** no início ou no resultado anterior. Permitir as notificações para ter progresso e **Parar**. A permissão não inicia trabalho. A rodada substitui o resumo anterior; copiar antes de repetir.
2. Tocar **Iniciar sem imagem**. Assim que aparecer **Agora minimize o app**, usar Início e ficar 15 s em outro aplicativo, em tela cheia. Não fechar pelos recentes nem reabrir antes do fim. Voltar pelo ícone e **Copiar resumo**. Aprovar apenas **Serviço confirmado sem imagem** com 3 de 3. É a validação mínima no Redmi: não repetir a fila de dois minutos nem os formatos.
3. Somente com nível normal ou leve, repetir com **Iniciar com imagens**. Aguardar o fim do aviso e conferir **3 imagens concluídas**, as três durações e **Ver imagem do teste**. Três amostras locais 768 × 768 em série, sem IA; só a última pode ser aberta. Sem leitura, nível crítico ou superior, bateria abaixo de 20% ou falta de memória: não iniciar. Em moderado ou severo só há verificações leves, sem PNG. Não desativar proteções.
4. Controle opcional de cancelamento: iniciar sem imagem e usar **Parar** na notificação antes de concluir. Reabrir: **Sessão cancelada**, nunca sucesso. Uma notificação antiga não cancela outra rodada. Se falhar, copiar o resumo sem repetir em sequência.

O serviço curto não é permanente: iniciado com a tela do app aberta, prazo de 30 s para ocultar e limite total de 45 s conferido pelo app, sem reinício automático. O Android pode interromper ou suspender o processo. Monitorar mudanças térmicas e revalidar as condições a cada etapa. Reabrir antes do fim invalida a verificação. O resultado mede apenas a sessão local oculta; não certifica disponibilidade contínua, IA, GPU ou teto percentual. Na E.2 validar separadamente o fluxo conectado do piloto, sem atribuir ao celular geração remota ainda não implementada.

## E.1.3 · Separar chamada do Android e criação de imagem

Atualização da bancada E.1.2 (versionCode 3 → 4). Se um resumo antigo for restaurado, a nova regra só passa a valer ao iniciar outra rodada. Copiar o resultado anterior antes de substituí-lo.

- Em **Ver diagnóstico** ou **Testar em segundo plano**, selecionar **Testar só a fila → Agendar sem imagem**. Não exige carregador, rede, câmera, IA, convite ou novo serviço. Usar Início imediatamente e manter outro app em tela cheia por dois minutos. Não encerrar a tarefa pelos recentes, tirar prints enquanto espera ou alterar proteções. Voltar pelo ícone e copiar o resumo. A atividade precisa estar oculta no instante da chamada. Sem aviso, repetição automática ou consulta contínua em segundo plano.
- **Fila confirmada em segundo plano**: callback recebido fora da tela. **Fila acionada com o app aberto**: recebeu a chamada, mas a atividade estava visível. **Tempo de espera encerrado**: não houve início dentro da janela; não prova incompatibilidade. A fila pode adiar trabalhos. A janela é conferida na chamada ou na volta. O app não desenha nessa modalidade, não oferece arquivo nem declara uma geração aprovada.
- Modos rápido e agendado com PNG mantêm os limites originais: leitura térmica normal ou leve, bateria de pelo menos 20% e recursos disponíveis. O agendado com PNG exige também carga ativa conforme o Android. Restrição moderada ou severa não é temperatura em graus; é a decisão do sistema. Uma tomada conectada não basta para confirmar carga. Nunca desativar restrições do aparelho. O botão **Atualizar leitura** exibe os valores de agora sem alterar o relatório anterior.
- Somente a verificação de chamada, sem PNG, dispensa a condição de carga ativa e não executa processamento de imagem em nível moderado ou severo. Em nível crítico ou superior ou sem leitura térmica válida, nem a verificação é iniciada. Os limites de bateria, memória, armazenamento e as restrições do Android continuam ativos. A proteção é verificada novamente na entrega da tarefa. Não há retomada automática do desenho.
- Controle: simular tomada sem carga ativa, 65%, nível 3 no Android 15. O teste de imagem não deve desenhar e a verificação de fila não deve pedir carregador ou criar PNG. Repetir em nível crítico, cancelar, deixar o prazo vencer e testar retorno com a tela aberta. Simulação não mede temperatura real nem comprova que o fabricante vai liberar a fila.

## E.1.2 · Repetir só o agendado e conferir as capturas

**Plataforma · Diagnóstico** (app.piloto.lab, versionCode 3). Para atualizar a bancada E.1.1 (código 2), verificar pacote, certificado e versão com `python3 android/tests/update.py anterior.apk novo.apk`. Não substitui Plataforma · Teste. Se o instalador indicar conflito, não remover o app nem desativar proteções. A assinatura da bancada não é um canal permanente.

1. Se houver resumo salvo, sair do app e abri-lo pelo ícone. Tentar uma captura da tela **Segundo plano** aberta diretamente, inclusive após recriação. Início, amostras e diagnóstico locais permitem captura. Servidor, convite, pedidos, histórico e imagens privadas continuam protegidos. Se o fabricante bloquear o diagnóstico local, anotar a tela, versão e a mensagem exata; usar **Copiar resumo**. Não compartilhar telas de acesso.
2. Para repetir apenas a rodada agendada: ligar o carregador, tocar em **Repetir agendamento → Agendar** (ou **Testar agendamento do Android → Agendar**), usar Início imediatamente e ficar em outro aplicativo por **2 minutos completos** sem tela dividida ou janela flutuante. Não voltar para tirar print enquanto roda. Voltar pelo ícone e copiar o resumo antes de outra ação. A regra é app fora da tela durante todo o desenho e PNG. O retorno antecipado não é falha de renderização. Se a janela expirar, conferir o motivo registrado e não repetir indefinidamente.
3. O resumo distingue fonte conectada (EXTRA_PLUGGED) do estado informado por isCharging no pedido, no começo do desenho e no encerramento. Ausência de leitura não indica desconexão. A leitura intermediária só existe se houve tentativa de desenhar. A condição de carga do JobScheduler foi mantida. Economia, memória, carga e restrições não devem ser contornadas.
4. Controle negativo opcional após salvar o resumo: manter o app visível em uma rodada agendada. Caso o sistema execute nessa condição, o app deve explicar que a imagem existe, sem validar segundo plano nem sugerir a janela curta. Em outra rodada, cancelar antes de minimizar, reabrir e verificar **Teste cancelado**.

Os testes automatizados simulam Android 15, visibilidade da Activity e flags da janela. Não substituem captura física no HyperOS, agendamento do fabricante, inferência por IA ou medições de carga sustentada. Os cenários usam gráficos simulados; a distribuição nativa de gráficos do Robolectric foi excluída apenas do classpath de testes.

## E.1.1 · Diagnóstico local com Android 10+

O novo **Plataforma · Diagnóstico** (app.piloto.lab, versionCode 2) instala ao lado de **Plataforma · Teste** (app.piloto). Não desinstalar o antigo para executar estes testes. Sessões e resultados internos não migram. A primeira assinatura era local e não está disponível nesta bancada. Não usar uma compilação da CI para substituir a que está no celular. Não desligar proteções. Nenhuma etapa local exige rede, servidor, IA, convite ou autorização para consultar arquivos de terceiros.

1. Abrir **Testar em segundo plano → Iniciar teste rápido**. Quando aparecer **Agora minimize o app**, usar o gesto Início e abrir outra aplicação por 10 s. Voltar pelo ícone Diagnóstico. A tarefa iniciada pelo dono utiliza um serviço curto em primeiro plano com aviso do sistema. O desenho só começa depois que a atividade sai de cena. Limite para minimizar: 30 s, limite interno do serviço: 45 s. Não deslizar o app para fora dos recentes, encerrar à força, abrir em janela flutuante ou usar tela dividida. Não precisa do carregador. A permissão de notificação de pedidos não é requisito para o teste.
2. **Teste concluído** exige que a tela fique oculta desde o início até a entrega do arquivo. Se o app voltou à tela no meio, a imagem pode existir sem aprovar o teste. Ver a imagem e copiar o resumo **antes** de repetir. O teste rápido não comprova que o Android libera processamento agendado ou contínuo.
3. Depois, com carregador, **Testar agendamento do Android → Agendar**. Minimizar e usar outro app por dois minutos. O sistema pode iniciar após 12 s, não é um prazo garantido. A janela de início da amostra é de dois minutos. O teste que chegar depois não desenha; ao voltar, a tela verifica o vencimento. O Android 14+ pode informar o motivo da espera. O cabo na tomada, sozinho, não comprova que a condição de carga da fila foi atendida. Uma espera não é reprovação automática.
4. Cancelar uma rodada antes de minimizar. Ao reabrir, conferir que não houve falso sucesso. Limpar o teste. Se possível, repetir o teste rápido em outro Android. A UI confere o estado a cada segundo enquanto visível e ao retornar. Não deixa uma rotina permanente, não inicia no boot, não solicita isenção da economia de bateria.
5. Validar descrição vazia e os três PNGs locais na galeria em **Testar sem servidor**: 1:1 (768 × 768), 16:9 (1024 × 576) e 9:16 (576 × 1024). O texto muda apenas a paleta de uma ilustração fixa. Não é análise de texto, inferência ou trabalho de outro usuário.

### O que registrar e o que não inferir

Anotar modelo, Android, versão do sistema do fabricante se conhecida e resultado. **Copiar resumo** só põe o texto visível na área de transferência. Ele inclui modelo, versão, estado do teste, espera, duração do desenho e PNG, bateria, condição de carga, indicador térmico, economia e restrição de fundo. Sem número de série, convite, sessão, rede, descrição, fotos ou upload automático. Uma amostra substitui a anterior. Apagar resultado remove o resumo e a imagem interna, não o que tiver sido copiado para fora ou salvo na galeria.

A tarefa não começa abaixo de 20% de bateria, sem leitura de carga, com indicador térmico moderado ou superior ou pouca memória. O agendamento exige também carga ativa, espaço e bateria avaliados pelo Android. Não medir temperatura em graus a partir dessas categorias, nem extrapolar tempo de PNG para GPU, geração por IA ou disponibilidade 24 h. Não fazer teste de estresse. Não aprovar F por este resultado.

### Como atualizar o mesmo aplicativo

A assinatura local de bancada (--lab) serve apenas para avaliação e depende da área temporária. A CI usa --ci, sem devolver uma compilação de identidade diferente como atualização. Não incluir o arquivo da chave em commits, artefatos, APK, logs ou no chat.

Para iniciar a sequência durável, o proprietário deve escolher uma identidade de aplicativo e guardar a chave de assinatura com cópia segura **antes** da primeira instalação desse canal. Para a variante diagnóstica, o pacote fixo é app.piloto.lab. A assinatura da cópia de bancada é diferente de uma futura chave do proprietário: elas não são intercambiáveis. Não há migração automática de uma assinatura perdida. Manter a mesma chave desde a primeira versão permanente; manter também um APK anterior autêntico fora de android/build.

- Linux/WSL: JDK 21, Android SDK 36 e Build Tools 35.0.0. Crie a chave fora do repositório com keytool, protegida e com backup privado. Para PKCS12, senha da entrada e do arquivo iguais. Obtenha PILOT_KEYSTORE, PILOT_KS_PASS e PILOT_ALIAS (padrão piloto) por ambiente local seguro. Não cole a senha no histórico.
- Primeira compilação com identidade própria: `bash android/build.sh --owner`. Para uma versão sucessora suba versionCode, atualize versionName e use `bash android/build.sh --update /caminho/versao-anterior.apk`. O script verifica assinatura de ambos, pacote idêntico, um mesmo certificado e código estritamente maior. Ele não instala, substitui nem envia arquivos para o celular. Esta política conservadora não tenta rotação de chaves.
- A instalação manual de cada nova versão nativa pede confirmação do Android. Para reduzir trabalho, avaliar teste interno da Play Store com uma conta do proprietário e atualizações automáticas. Ainda não há publicação, instalador automático ou download de código remoto.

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
bash android/build.sh --lab
bash android/tests/test.sh
# Maven 3.9 e unzip para cenários Android 15 simulados na JVM:
bash android/tests/scenarios.sh
# Depois da preparação do banco local de testes (ver README), com TEST_DATABASE_URL:
REQUIRE_ANDROID_TEST=1 npm run test:db
# Em emulador descartável já inicializado, com adb, opcional:
python3 android/tests/smoke.py
~~~

O build valida assinatura, alinhamento e soma do binário. Os cenários Robolectric usam dependências de teste, não incluídas no APK. Verificam ciclo de vida, PNG, cancelamento, restrições e cópia; não validam física, regras do HyperOS, consumo, sensor real ou instalação. O teste de interface por adb só deve ser feito em emulador descartável. A verificação HTTPS usa PostgreSQL descartável e PNG de controle. Seguem pendentes Keystore, notificações, reconexão, GPU e IA em hardware real.
