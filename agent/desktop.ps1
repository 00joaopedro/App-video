# Uso voluntário, por sessão e sem privilégios administrativos. Não instala serviço.
#requires -Version 5.1
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT' -or -not [Environment]::UserInteractive) {
    throw 'Abra no Windows, na sessão do proprietário.'
}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$exe = Join-Path $PSScriptRoot 'target\release\image-agent.exe'
foreach ($path in @($exe,$env:ENGINE_PYTHON,$env:ENGINE_SCRIPT,$env:AGENT_CA)) {
    if (-not $path -or -not [IO.Path]::IsPathRooted($path) -or -not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw 'Confira o executável de release, o Python, o motor e o certificado local.'
    }
}
if (-not $env:AGENT_TOKEN -or -not $env:AGENT_URL) {throw 'Configure a sessão privada do agente.'}
if (-not $env:AGENT_STATE) { $env:AGENT_STATE = Join-Path $HOME '.image-pilot' }
$answer = [Windows.Forms.MessageBox]::Show(
    'Autorizar esta sessão a gerar imagens na máquina? A fila é automática. Use o ícone na bandeja para pausar depois da entrega ou encerrar.',
    'Processamento local', 'YesNo','Question','Button2')
if ($answer -ne 'Yes') { return }
$mutex = New-Object Threading.Mutex($false,'Local\AppImagePilotD1')
if (-not $mutex.WaitOne(0)) {throw 'Já existe uma sessão de bandeja neste usuário.'}
$icon = New-Object Windows.Forms.NotifyIcon
$menu = New-Object Windows.Forms.ContextMenuStrip
$tick = New-Object Windows.Forms.Timer
$proc = $null
function Set-Mode([string]$action) {
    # O Python de controle não precisa das credenciais da máquina ou do banco.
    $secret = $env:AGENT_TOKEN
    $db = $env:DATABASE_URL
    try {
        Remove-Item Env:AGENT_TOKEN,Env:DATABASE_URL -ErrorAction SilentlyContinue
        & $env:ENGINE_PYTHON $env:ENGINE_SCRIPT $action | Out-Null
        if ($LASTEXITCODE -ne 0) {throw 'Falha no controle do agente.'}
    } finally {
        $env:AGENT_TOKEN = $secret
        $env:DATABASE_URL = $db
    }
}
try {
    $icon.Icon = [Drawing.SystemIcons]::Application
    $icon.Text = 'Plataforma: inicializando'
    $icon.ContextMenuStrip = $menu
    $icon.Visible = $true
    $pause = $menu.Items.Add('Pausar após esta entrega')
    $resume = $menu.Items.Add('Retomar fila automática')
    $exitItem = $menu.Items.Add('Concluir e sair')
    $emergency = $menu.Items.Add('Emergência: interromper agora')
    $pause.add_Click({ Set-Mode '--pause'; $icon.Text='Plataforma: sem novos pedidos' })
    $resume.add_Click({ Set-Mode '--resume'; $icon.Text='Plataforma: fila automática' })
    $exitItem.add_Click({
        Set-Mode '--stop'
        $pause.Enabled=$false
        $resume.Enabled=$false
        $icon.Text='Plataforma: concluindo e saindo'
    })
    $emergency.add_Click({
        if ([Windows.Forms.MessageBox]::Show('Interromper o trabalho atual? A tentativa poderá ter que ser refeita.', 'Proteção', 'YesNo','Warning','Button2') -eq 'Yes') {
            Set-Mode '--emergency'
            $icon.Text='Plataforma: interrupção solicitada'
        }
    })
    Set-Mode '--resume'
    $proc = Start-Process -FilePath $exe -NoNewWindow -PassThru
    $tick.Interval = 2000
    $tick.add_Tick({
        if ($proc.HasExited) { [Windows.Forms.Application]::ExitThread(); return }
        $local = Join-Path $env:AGENT_STATE 'status.json'
        try {
            $now = Get-Content -Raw -Encoding UTF8 -LiteralPath $local | ConvertFrom-Json
            $mode = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $env:AGENT_STATE 'mode.json') | ConvertFrom-Json
            if ($mode.mode -eq 'running' -and $now.state -match '^[a-z_]{1,35}$') {
                $icon.Text = "Plataforma: $($now.state)"
            }
        } catch { } # Sem amostra inicial ou durante troca atômica.
    })
    $tick.Start()
    [Windows.Forms.Application]::Run()
} finally {
    try {Set-Mode '--stop'} finally {
        $tick.Stop()
        $icon.Visible = $false
        $tick.Dispose()
        $menu.Dispose()
        $icon.Dispose()
        $mutex.ReleaseMutex()
        $mutex.Dispose()
    }
}
