param(
    [string]$Python = "",
    [string]$EnvironmentPath = ""
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$appRoot = [IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))

if ([string]::IsNullOrWhiteSpace($Python)) {
    foreach ($command in (Get-Command python,python3 -All -ErrorAction SilentlyContinue)) {
        if ($command.CommandType -ne "Application") { continue }
        $candidatePython = $command.Source
        & $candidatePython -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)" 2>$null
        if ($LASTEXITCODE -eq 0) { $Python = $candidatePython; break }
    }
}
if ([string]::IsNullOrWhiteSpace($Python)) {
    throw "Python 3.11 or newer is required. Run Initialize-Local.bat and select a Python environment."
}

if ([string]::IsNullOrWhiteSpace($EnvironmentPath)) {
    $identityOutput = @(& $Python -c "import sys; print(sys.executable + '\t' + sys.version.split()[0])" 2>&1)
    if ($LASTEXITCODE -ne 0) { throw "Could not inspect the selected Python interpreter: $($identityOutput -join ' ')" }
    $identityParts = ($identityOutput -join "").Split([char]9)
    if ($identityParts.Count -lt 2) { throw "The selected Python interpreter returned an incomplete identity." }
    $identity = "{0}`n{1}`n{2}" -f $appRoot.ToLowerInvariant(), ([IO.Path]::GetFullPath($identityParts[0])).ToLowerInvariant(), $identityParts[1]
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $digest = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($identity))).Replace("-", "").ToLowerInvariant() }
    finally { $sha.Dispose() }
    $EnvironmentPath = Join-Path (Join-Path $env:LOCALAPPDATA "EmotionClassifier/runtimes") $digest.Substring(0, 24)
}

$runtimeRoot = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA "EmotionClassifier/runtimes"))
$runtimePath = [IO.Path]::GetFullPath($EnvironmentPath)
$runtimePrefix = $runtimeRoot.TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
if (-not $runtimePath.StartsWith($runtimePrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to install into a path outside the isolated per-user inference runtime folder: $runtimePath"
}

$venvPython = Join-Path $runtimePath "Scripts/python.exe"
$requirements = Join-Path $appRoot "local_runtime/requirements.txt"
if (-not (Test-Path -LiteralPath $requirements -PathType Leaf)) { throw "Runtime requirements are missing: $requirements" }

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $runtimePath) | Out-Null
if (-not (Test-Path -LiteralPath $venvPython -PathType Leaf)) {
    Write-Host "Creating an isolated Emotion Classifier Python environment under %LOCALAPPDATA%..."
    & $Python -m venv $runtimePath
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $venvPython -PathType Leaf)) {
        throw "Could not create the isolated Python environment from the selected interpreter."
    }
}

# A previously interrupted install may leave pip's files incomplete. Repair only
# the dedicated model-app environment; never modify the selected base interpreter.
& $venvPython -m pip --version *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Repairing pip in the isolated model-app environment..."
    $removeDamagedPip = @'
import pathlib, shutil, sys, sysconfig
runtime = pathlib.Path(sys.argv[1]).resolve()
if pathlib.Path(sys.prefix).resolve() != runtime:
    raise SystemExit("Refusing to repair pip outside the selected model-app environment")
site = pathlib.Path(sysconfig.get_paths()["purelib"]).resolve()
if runtime not in site.parents:
    raise SystemExit("The pip package directory is outside the selected model-app environment")
for pattern in ("pip", "pip-*.dist-info"):
    for item in site.glob(pattern):
        if item.is_dir():
            shutil.rmtree(item)
        elif item.is_file():
            item.unlink()
'@
    $cleanupOutput = @(& $venvPython -c $removeDamagedPip $runtimePath 2>&1)
    $cleanupExitCode = $LASTEXITCODE
    if ($cleanupExitCode -ne 0) {
        $cleanupOutput | ForEach-Object { Write-Host ([string]$_) }
        throw "Could not safely repair pip inside the dedicated model-app environment: $runtimePath"
    }
    $repairOutput = @(& $venvPython -m ensurepip --upgrade 2>&1)
    $repairExitCode = $LASTEXITCODE
    $repairOutput | ForEach-Object { Write-Host ([string]$_) }
    if ($repairExitCode -ne 0) {
        throw "pip could not be repaired in the isolated environment. Close this window and remove only this app runtime folder before retrying: $runtimePath"
    }
    & $venvPython -m pip --version *> $null
    if ($LASTEXITCODE -ne 0) {
        throw "pip remains unusable after ensurepip repair. Remove only this app runtime folder before retrying: $runtimePath"
    }
}

$env:HF_HUB_OFFLINE = "1"
$env:TRANSFORMERS_OFFLINE = "1"
Write-Host "Installing the pinned inference stack into the isolated model-app environment..."
$installOutput = @(& $venvPython -m pip install --disable-pip-version-check -r $requirements 2>&1)
$installExitCode = $LASTEXITCODE
$installOutput | ForEach-Object { Write-Host ([string]$_) }
if ($installExitCode -ne 0) {
    throw "Local runtime dependency installation failed (pip exit code $installExitCode). Check network access and the selected Python version, then retry."
}

& $venvPython -c "import torch, transformers, sklearn, joblib, safetensors, numpy; print('torch=' + torch.__version__ + '; transformers=' + transformers.__version__ + '; CUDA=' + str(torch.cuda.is_available()))"
if ($LASTEXITCODE -ne 0) { throw "Local inference libraries failed their import check." }
Write-Host "Local inference dependencies are ready. Start the app with .\run-local.ps1"
