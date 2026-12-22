param(
    [string]$OllamaPath = (Join-Path $env:LOCALAPPDATA 'LibreChatMinimal\ollama\ollama.exe'),
    [string]$ModelDirectory = (Join-Path $env:LOCALAPPDATA 'LibreChatMinimal\models')
)
$ErrorActionPreference = 'Stop'
try {
    $running = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/version' -TimeoutSec 2
    Write-Output "Ollama уже запущена: $($running.version)"
    exit 0
} catch { }
if (-not (Test-Path -LiteralPath $OllamaPath -PathType Leaf)) {
    throw "Не найден Ollama runtime: $OllamaPath. Установите Ollama или передайте -OllamaPath."
}
New-Item -ItemType Directory -Force -Path $ModelDirectory | Out-Null
$runtimeDirectory = Split-Path $ModelDirectory
$env:OLLAMA_HOST = '0.0.0.0:11434'
$env:OLLAMA_NO_CLOUD = '1'
$env:OLLAMA_CONTEXT_LENGTH = '8192'
$env:OLLAMA_NUM_PARALLEL = '1'
$env:OLLAMA_MODELS = $ModelDirectory
$process = Start-Process -FilePath $OllamaPath -ArgumentList 'serve' -WindowStyle Hidden `
    -WorkingDirectory $runtimeDirectory `
    -RedirectStandardOutput (Join-Path $runtimeDirectory 'ollama.stdout.log') `
    -RedirectStandardError (Join-Path $runtimeDirectory 'ollama.stderr.log') -PassThru
$process.Id | Set-Content -LiteralPath (Join-Path $runtimeDirectory 'ollama.pid')
for ($attempt = 0; $attempt -lt 60; $attempt++) {
    try {
        $version = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/version' -TimeoutSec 1
        Write-Output "Ollama $($version.version) готова, PID $($process.Id)."
        exit 0
    } catch { Start-Sleep -Milliseconds 500 }
}
throw 'Ollama не стала доступна. Проверьте ollama.stderr.log в каталоге runtime.'
