param(
    [int]$Port = 4173,
    [string]$Python = "",
    [string]$ModelDirectory = "",
    [switch]$Foreground
)

$ErrorActionPreference = "Stop"
$appRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$entryPoint = Join-Path $appRoot "local_runtime/server.py"
if (-not (Test-Path -LiteralPath $entryPoint)) { throw "Local inference server is missing: $entryPoint" }

if ([string]::IsNullOrWhiteSpace($Python)) {
    if (Test-Path -LiteralPath (Join-Path $appRoot ".venv/Scripts/python.exe")) {
        $Python = Join-Path $appRoot ".venv/Scripts/python.exe"
    } else {
        $resolved = Get-Command python -ErrorAction SilentlyContinue
        if (-not $resolved) { throw "Python 3.9 or newer is required. Install the packages in local_runtime/requirements.txt first." }
        $Python = $resolved.Source
    }
}

if (-not [string]::IsNullOrWhiteSpace($ModelDirectory)) {
    $env:EMOTION_CLASSIFIER_MODEL_DIR = [IO.Path]::GetFullPath($ModelDirectory)
}
$effectiveModelRoot = if (-not [string]::IsNullOrWhiteSpace($ModelDirectory)) { $ModelDirectory } elseif (-not [string]::IsNullOrWhiteSpace($env:EMOTION_CLASSIFIER_MODEL_DIR)) { $env:EMOTION_CLASSIFIER_MODEL_DIR } else { Join-Path $appRoot "models" }
$instanceIdentity = "{0}`n{1}" -f ([IO.Path]::GetFullPath($appRoot).ToLowerInvariant()), ([IO.Path]::GetFullPath($effectiveModelRoot).ToLowerInvariant())
$instanceHasher = [Security.Cryptography.SHA256]::Create()
try { $expectedInstanceKey = [BitConverter]::ToString($instanceHasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($instanceIdentity))).Replace("-", "").ToLowerInvariant().Substring(0, 20) }
finally { $instanceHasher.Dispose() }
$env:PORT = "$Port"
$env:HOST = "127.0.0.1"
$env:HF_HUB_OFFLINE = "1"
$env:TRANSFORMERS_OFFLINE = "1"
$env:PYTHONUTF8 = "1"
$env:OPENBLAS_NUM_THREADS = "1"
$env:OMP_NUM_THREADS = "1"
$env:MKL_NUM_THREADS = "1"
$env:NUMEXPR_NUM_THREADS = "1"

$url = "http://127.0.0.1:$Port/"
try {
    $existing = Invoke-RestMethod -Uri "$url/api/health" -TimeoutSec 2
    if ($existing.status -eq "ok" -and $existing.service -eq "Local emotion-classification service" -and $existing.instanceKey -eq $expectedInstanceKey) {
        Write-Host "The local model service is already running: $url"
        exit 0
    }
} catch { }

$portProbe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
try {
    $portProbe.Start()
} catch {
    throw "Port $Port is already in use or unavailable. Retry with -Port $([Math]::Min(65535, $Port + 1))."
} finally {
    $portProbe.Stop()
}

if ($Foreground) {
    Write-Host "Local emotion-classification service: $url"
    & $Python -u $entryPoint
    exit $LASTEXITCODE
}

$logRoot = Join-Path $appRoot "logs"
New-Item -ItemType Directory -Force -Path $logRoot | Out-Null
$stdout = Join-Path $logRoot "local-server.stdout.log"
$stderr = Join-Path $logRoot "local-server.stderr.log"
$process = Start-Process -FilePath $Python -ArgumentList @("-u", ('"{0}"' -f $entryPoint)) -WorkingDirectory $appRoot -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
Start-Sleep -Milliseconds 800
if ($process.HasExited) {
    $detail = if (Test-Path -LiteralPath $stderr) { Get-Content -LiteralPath $stderr -Raw } else { "" }
    throw "The local server exited during startup. $detail"
}
Write-Host "Local emotion-classification service is running: $url"
Write-Host "Installed model packs are detected at startup; see the Test results tab for missing packs."
