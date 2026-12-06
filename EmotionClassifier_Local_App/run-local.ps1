param(
    [int]$Port = 4173,
    [string]$Python = "",
    [string]$ModelDirectory = "",
    [ValidateSet("classic", "extension")]
    [string]$WebApp = "classic",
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
        if (-not $resolved) { throw "Python 3.11 or newer is required. Install the packages in local_runtime/requirements.txt first." }
        $Python = $resolved.Source
    }
}

if (-not [string]::IsNullOrWhiteSpace($ModelDirectory)) {
    $env:EMOTION_CLASSIFIER_MODEL_DIR = [IO.Path]::GetFullPath($ModelDirectory)
}
$env:PORT = "$Port"
$env:HOST = "127.0.0.1"
$env:HF_HUB_OFFLINE = "1"
$env:TRANSFORMERS_OFFLINE = "1"
$env:PYTHONUTF8 = "1"
$env:OPENBLAS_NUM_THREADS = "1"
$env:OMP_NUM_THREADS = "1"
$env:MKL_NUM_THREADS = "1"
$env:NUMEXPR_NUM_THREADS = "1"

$origin = "http://127.0.0.1:$Port"
$url = "$origin/$($WebApp.ToLowerInvariant())/"
$runtimeRoot = Split-Path -Parent $entryPoint
$expectedInstanceKey = & $Python (Join-Path $runtimeRoot "cli_probe.py") instance-key $runtimeRoot
if ($LASTEXITCODE -ne 0 -or $expectedInstanceKey -notmatch '^[0-9a-f]{20}$') {
    throw "Could not identify the local inference service with the selected Python."
}

function Test-AppHealth {
    try {
        $health = Invoke-RestMethod -Uri "$origin/api/health" -TimeoutSec 2
        return ($health.status -eq "ok" -and $health.service -eq "Local emotion-classification service" -and
                $health.instanceKey -eq $expectedInstanceKey -and $health.webApps -contains $WebApp)
    } catch { return $false }
}

if (Test-AppHealth) {
    Write-Host "The local model service is already running: $url"
    return
}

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
$deadline = [DateTime]::UtcNow.AddSeconds(15)
while (-not $process.HasExited -and [DateTime]::UtcNow -lt $deadline) {
    if (Test-AppHealth) {
        Write-Host "Local emotion-classification service is running: $url"
        return
    }
    Start-Sleep -Milliseconds 200
}
if (-not $process.HasExited) { Stop-Process -InputObject $process -ErrorAction SilentlyContinue }
$detail = if (Test-Path -LiteralPath $stderr) { Get-Content -LiteralPath $stderr -Tail 10 | Out-String } else { "" }
throw "The local server did not start with the selected Web App. See $stderr`n$detail"
