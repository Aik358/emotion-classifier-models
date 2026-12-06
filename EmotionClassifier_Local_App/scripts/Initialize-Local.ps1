param([switch]$Preview, [string]$Python = "")

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$appRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $appRoot "local_runtime"
$script:DefaultReleaseBase = "https://github.com/Aik358/emotion-classifier-models/releases/download/v2026.11.23"
$script:ExtensionReleaseBase = "https://github.com/Aik358/emotion-classifier-models/releases/download/v2026.12.07"
$configRoot = Join-Path $env:LOCALAPPDATA "EmotionClassifier"
$legacyConfigRoot = Join-Path $configRoot ".previous-install"
if (Test-Path -LiteralPath $env:LOCALAPPDATA -PathType Container) {
    foreach ($candidateConfig in (Get-ChildItem -LiteralPath $env:LOCALAPPDATA -Directory -ErrorAction SilentlyContinue)) {
        if ($candidateConfig.FullName.Equals([IO.Path]::GetFullPath($configRoot), [StringComparison]::OrdinalIgnoreCase)) { continue }
        $rootFile = Join-Path $candidateConfig.FullName "model-root.json"
        if (Test-Path -LiteralPath $rootFile -PathType Leaf) {
            try {
                $savedRoot = Get-Content -LiteralPath $rootFile -Raw | ConvertFrom-Json
                if ($savedRoot.path -and (Test-Path -LiteralPath $savedRoot.path -PathType Container)) { $legacyConfigRoot = $candidateConfig.FullName; break }
            } catch { }
        }
        $pathsFile = Join-Path $candidateConfig.FullName "model-paths.json"
        if (Test-Path -LiteralPath $pathsFile -PathType Leaf) {
            try {
                $savedPaths = Get-Content -LiteralPath $pathsFile -Raw | ConvertFrom-Json
                foreach ($property in $savedPaths.PSObject.Properties) {
                    if ($property.Value -and (Test-Path -LiteralPath ([string]$property.Value))) { $legacyConfigRoot = $candidateConfig.FullName; break }
                }
                if ($legacyConfigRoot -eq $candidateConfig.FullName) { break }
            } catch { }
        }
    }
}
$rootConfig = Join-Path $configRoot "model-root.json"
$pathConfig = Join-Path $configRoot "model-paths.json"
$manifestPath = Join-Path $appRoot "MODEL_DOWNLOAD_MANIFEST.json"
$extensionManifestPath = Join-Path $appRoot "EXTENSION_DOWNLOAD_MANIFEST.json"
$bundledArchive = Join-Path $appRoot "model-assets/classic_models.zip"
$script:ModelRoot = Join-Path $appRoot "models"
$script:PythonExe = ""
$script:PythonRunPath = ""
$script:PythonPrefix = @()
$script:PythonVersion = ""
$script:RuntimeHome = ""
$script:Stack = $null
$script:StackProbeError = ""
$script:NeuralReady = $true
$script:Language = "en"

$script:EnglishText = [ordered]@{
    "选择一个 Python 环境以继续。" = "Select a Python environment to continue."
    "检测到多个 Python 环境。选择要用于本地推理的环境：" = "Multiple Python environments found. Select one for local inference:"
    "使用 ↑ / ↓ 移动，Enter 确认。完整依赖环境会标记 recommended。" = "Use Up / Down to move and Enter to select. Complete environments are marked recommended."
    "推理库检测：已安装与缺失项如下。" = "Inference dependency scan: installed and missing packages are listed below."
    "推理库检测：按所选 Python 环境逐项检查完成。" = "Inference libraries checked individually for the selected Python environment."
    "缺少的库：" = "Missing packages: "
    "版本不符的库：" = "Version-incompatible packages: "
    "补装缺失或不兼容的推理库？ [Y/N]" = "Create an isolated runtime and install the required inference libraries? [Y/N]"
    "推理库检测程序运行失败，无法判断本机依赖状态：" = "Inference-library detection failed; local dependency status is unknown:"
    "推理库版本探针返回了不完整结果。" = "The inference-library version probe returned incomplete results."
    "为避免重复下载或覆盖依赖，本次不会运行安装器。" = "To avoid duplicate downloads or overwriting packages, the installer will not run."
    "推理库检测失败；已停止且未改动本机依赖。" = "Dependency detection failed. Stopped without changing installed packages."
    "PyTorch DLL 未能加载。依赖已存在且不会重复下载；请先释放系统提交内存后重新运行 BAT。" = "PyTorch DLLs could not load. Existing packages will not be downloaded again. Free system commit memory, then rerun the BAT file."
    "这通常是 Windows 页面文件/提交内存不足，或 CUDA DLL 初始化失败。先关闭其他大型本地模型进程。" = "This is often caused by low Windows page-file/commit memory or a CUDA DLL initialization failure. Close other large local-model processes first."
    "继续使用经典 scikit-learn 模型？Transformer 模型将暂时隐藏 [Y/N]" = "Continue with classical scikit-learn models? Transformer models will be hidden for now [Y/N]"
    "下载并安装缺少的推理库？ [Y/N]" = "Download and install the missing inference libraries? [Y/N]"
    "保留单份模型 ZIP 作离线备份？ [Y/N；推荐 N 以节省磁盘]" = "Keep one model ZIP as an offline backup? [Y/N; N saves disk space]"
    "输入本机模型的绝对路径；权重不会复制，网页也不会公开该路径。" = "Enter the absolute path to a local model. Weights are not copied, and the web app will not expose this path."
    "传统模型填 .joblib 文件；Transformer 模型填完整模型目录。" = "For classical models, enter a .joblib file. For Transformer models, enter the complete model directory."
    "E5 teacher 目录需包含完整 encoder/tokenizer 与 classifier.json。" = "The E5 teacher directory must contain the full encoder/tokenizer and classifier.json."
    "Transformer 模型需要完整目录路径，不是单独的权重文件。" = "A Transformer model requires its complete directory, not a standalone weight file."
    "release URL 格式无效。" = "Invalid release URL format."
    "Release/npm 清单与此 App 固定的模型版本不一致，已停止安装。" = "The Release/npm manifest does not match the model version pinned by this app. Installation stopped."
    "4173–4199 均被占用，请先关闭其他本地服务。" = "Ports 4173–4199 are all in use. Close another local service first."
    "下载并安装 94.60% 多分支扩展（需要 C6 与 E1 基座）。" = "Download and install the 94.60% multi-branch extension (requires the C6 and E1 base packs)."
    "扩展模型已就绪；成绩来自官方 2,000 样本 test 评估。" = "The extension is installed; the score is from the official 2,000-example test evaluation."
    "本地服务未通过健康检查；请查看 logs 文件夹。" = "The local service did not pass its health check. See the logs folder."
    "URL 可在支持的终端中 Ctrl+单击；服务只监听 127.0.0.1。" = "Ctrl-click the URL in a supported terminal. The service listens only on 127.0.0.1."
    "尚未检测到模型，请选择初始化来源：" = "No models were found. Choose a model source:"
    "[预览模式] 以下仅展示菜单；未下载、解压、绑定或启动任何服务。" = "[Preview] Menus only. No downloads, extraction, path binding, or services were started."
    "环境自检     模型选择     本机推理" = "Environment Check     Model Setup     Local Inference"
    "EMOTION CLASSIFIER  ·  本地情绪分类  ·  初始化向导" = "EMOTION CLASSIFIER  ·  Local emotion classifier  ·  Setup wizard"
    "请从列出的选项中选择。" = "Choose one of the listed options."
    "配置文件无法读取：" = "Could not read configuration file: "
    "扫描 PATH 中的 Python 环境" = "Scan Python environments on PATH"
    "没有找到可运行的 Python 3.11+。" = "No runnable Python 3.11+ interpreter was found."
    "指定路径不是可运行的 Python 3.11+：" = "The selected path is not a runnable Python 3.11+ interpreter: "
    "现在打开 Python 下载页？ [Y/N]" = "Open the Python download page now? [Y/N]"
    "已打开 Python 官方下载页。安装后重新运行 Initialize-Local.bat。" = "Opened the official Python download page. Install Python, then run Initialize-Local.bat again."
    "请安装 Python 3.11 或更高版本，再重新运行 Initialize-Local.bat。" = "Install Python 3.11 or newer, then run Initialize-Local.bat again."
    "选择推理环境" = "Select an inference environment"
    "可用环境" = "available environments"
    "依赖完整" = "all dependencies ready"
    "依赖缺失" = "dependencies missing"
    "版本不符" = "version mismatches"
    "缺少的库" = "Missing packages"
    "版本不符的库" = "Incompatible packages"
    "将只补装缺失或版本不符的库。" = "The app-specific runtime will install the pinned dependency set without changing other Python environments."
    "检查 PyTorch 与推理库" = "Check PyTorch and inference libraries"
    "推理依赖检查：已安装的版本符合性如下；MISSING 项将会下载补装。" = "Dependency check: installed versions are shown below; MISSING packages can be installed."
    "尚缺：" = "Missing: "
    "[预览] 将运行 setup-local.ps1 安装缺少项。" = "[Preview] setup-local.ps1 would install the missing packages."
    "依赖安装失败。" = "Dependency installation failed."
    "一键下载全部模型包" = "Download all model bundles"
    "将从固定 GitHub Release 下载全部缺失模型，逐包校验、安装并清理 ZIP。" = "Download missing models from the pinned GitHub Releases; verify each pack and remove its temporary ZIP after installation."
    "完整模型包约 3.13 GiB；将跳过已安装模型，下载后逐个校验并安装，成功后自动清理 ZIP。" = "All model packs total about 3.13 GiB. Installed packs are skipped; each download is verified and its ZIP removed after installation."
    "下载并安装全部尚缺模型？ [Y/N]" = "Download and install all missing model packs? [Y/N]"
    "没有缺失的模型包。" = "All model packs are already installed."
    "已安装，跳过：" = "Already installed; skipping: "
    "正在检查固定 GitHub Release 清单……" = "Checking the pinned GitHub Release manifest..."
    "GitHub Release 地址（回车使用内置固定地址）：" = "GitHub Release URL (press Enter for the pinned default): "
    "内置 Release 地址：" = "Pinned release: "
    "检查模型存储盘空间……" = "Checking model storage space..."
    "全部缺失模型已安全安装；下载 ZIP 已清理。" = "All missing model packs are installed and verified; temporary ZIPs were removed."
    "没有检测到可从 Release 安装的缺失模型。" = "No missing model bundle is available to install from this release."
    "正在创建或复用 App 专用推理环境：" = "Preparing or reusing the app-specific inference environment: "
    "依赖安装将只写入 App 专用环境，不会改动其他 Python 环境。" = "Dependencies are installed only in the app-specific environment; other Python environments remain untouched."
    "依赖安装后仍缺少推理库。" = "Inference libraries are still missing after installation."
    "依赖安装后检测程序失败：" = "Dependency detection failed after installation: "
    "安装后推理库检测程序失败：" = "Dependency detection failed after installation: "
    "[预览] PyTorch DLL 导入将在启动本地服务前做单独自检。" = "[Preview] PyTorch DLL loading will be checked separately before the local service starts."
    "正在验证 PyTorch 运行时 DLL ……" = "Checking PyTorch runtime DLLs..."
    "PyTorch 已安装，但当前无法载入运行时 DLL：" = "PyTorch is installed, but its runtime DLLs could not be loaded:"
    "现在重试 PyTorch 导入？ [Y/N]" = "Retry importing PyTorch now? [Y/N]"
    "切换为经典模型模式；不会尝试启动无法加载的 Transformer 权重。" = "Switching to classical-model mode. Transformer weights will not be loaded."
    "✓ PyTorch $($runtime.version) 已加载  ·  CUDA 可用" = "✓ PyTorch $($runtime.version) loaded  ·  CUDA available"
    "✓ PyTorch $($runtime.version) 已加载  ·  CUDA 不可用，将运行 CPU 推理" = "✓ PyTorch $($runtime.version) loaded  ·  CUDA unavailable; inference will use the CPU"
    "没有检测到全部推理库，将仅下载缺少项；不会重复安装已满足版本要求的包。" = "A clean app-specific runtime will be created and the pinned inference dependencies installed there."
    "[预览] 将运行 setup-local.ps1；本次没有执行安装。" = "[Preview] setup-local.ps1 would run; nothing was installed."
    "推理依赖安装失败。" = "Inference dependency installation failed."
    "虚拟环境未创建：" = "Virtual environment was not created: "
    "安装后仍未检测到全部推理库。" = "Some inference libraries are still missing after installation."
    "依赖安装完成，但 PyTorch DLL 仍未能加载：" = "Installation finished, but PyTorch runtime DLLs still could not load: "
    "✓ 依赖安装完成；torch $($runtime.version)  ·  CUDA=$($runtime.cuda)" = "✓ Dependencies installed; torch $($runtime.version)  ·  CUDA=$($runtime.cuda)"
    "本机模型状态" = "Local model status"
    "● 已就绪" = "● Ready"
    "○ 未安装" = "○ Not installed"
    "选择模型编号" = "Select a model number"
    "请提供绝对路径。" = "Enter an absolute path."
    "此模型需要指向 .joblib 文件。" = "This model requires a .joblib file path."
    "E1 目录需包含 config/tokenizer、encoder 权重、head.safetensors 和 training.json。" = "The E1 directory must contain config/tokenizer files, encoder weights, head.safetensors, and training.json."
    "目录缺少 config.json、权重或 tokenizer 文件。" = "The directory is missing config.json, model weights, or tokenizer files."
    "选择模型包" = "Select a model pack"
    "一键安装全部缺失模型包（GitHub Release，约 3.13 GiB）" = "Install all missing model packs in one go (GitHub Release, about 3.13 GiB)"
    "一键下载并安装全部缺失模型包（GitHub Release，约 3.13 GiB）" = "Install all missing model packs from the pinned GitHub Release (about 3.13 GiB)"
    "创建 App 专用运行环境并安装推理依赖？ [Y/N]" = "Create an app-specific runtime and install the required inference libraries? [Y/N]"
    "[预览] 将创建 App 专用运行环境并安装固定推理依赖；尚未执行。" = "[Preview] An app-specific runtime with pinned inference dependencies would be created; nothing was installed."
    "经典模型 B1 / B2 / M3 / M4 · 9.2 MB" = "Classical models B1 / B2 / M3 / M4 · 9.2 MB"
    "独立 E5 teacher · 0.46 GiB" = "Standalone E5 teacher · 0.46 GiB"
    "BERT-base（仅报告验证集）· 0.41 GiB" = "BERT-base (validation only) · 0.41 GiB"
    "App 内模型清单缺失：" = "App model manifest is missing: "
    "路径检查失败：" = "Path validation failed: "
    "✓ 已绑定 " = "✓ Bound "
    "；原模型文件保持原位。" = "; the original model files remain in place."
    "只允许 HTTPS 下载源。" = "Only HTTPS download sources are allowed."
    "下载失败（curl exit " = "Download failed (curl exit "
    "模型 ZIP 文件大小校验失败。" = "Model ZIP size check failed."
    "SHA-256 校验失败；未安装模型。" = "SHA-256 verification failed. Model was not installed."
    "安装目标已存在：" = "Installation target already exists: "
    "。为保护已有模型，没有覆盖。" = ". The existing model was not overwritten."
    "模型盘空间不足，至少需要约 " = "Insufficient model-disk space; at least approximately "
    " GiB。" = " GiB is required."
    "✓ SHA-256 校验通过，正在安全展开模型文件……" = "✓ SHA-256 verified. Safely extracting model files..."
    "模型展开未完成；现有权重不会被覆盖。" = "Model extraction did not finish. Existing weights were not overwritten."
    "✓ 模型已安装到所选目录。" = "✓ Model installed in the selected directory."
    "）。" = ")."
    "已保留一份可复用模型 ZIP；npm tarball 等临时下载已清理。" = "Kept one reusable model ZIP; temporary downloads such as npm tarballs were removed."
    "下载缓存已清理；仅保留展开后的推理模型。" = "Download cache cleared; only the extracted inference model remains."
    "GitHub Release 资产基址示例：" = "GitHub Release asset base URL example:"
    "正在读取 Release SHA-256 清单……" = "Reading the Release SHA-256 manifest..."
    "Release 清单中找不到 " = "Not found in the Release manifest: "
    "正在下载 " = "Downloading "
    "npm 包需在 package 根目录包含同名 ZIP 资产：" = "The npm package must contain the matching ZIP at its package root: "
    "npm 包名（例如 @scope/emotion-model-c6）" = "npm package name (for example, @scope/emotion-model-c6)"
    "npm 版本（例如 1.0.0）" = "npm version (for example, 1.0.0)"
    "npm 包名和版本都不能为空。" = "npm package name and version are required."
    "npm registry 未返回 tarball 地址和完整性信息。" = "The npm registry did not return a tarball URL and integrity value."
    "正在下载 npm tarball ……" = "Downloading npm tarball..."
    "npm tarball 缺少 sha512 完整性值。" = "The npm tarball has no SHA-512 integrity value."
    "npm tarball SHA-512 校验失败。" = "npm tarball SHA-512 verification failed."
    "npm 包没有包含指定 ZIP。" = "The npm package does not contain the requested ZIP."
    "模型下载清单无法读取。" = "Could not read the model download manifest."
    "下载源" = "Download source"
    "按 tag 资产清单校验 SHA-256" = "Verify SHA-256 against the tag asset manifest"
    "校验 npm tarball SHA-512" = "Verify npm tarball SHA-512"
    "选择来源" = "Select a source"
    "随包经典模型 ZIP 不存在。" = "The bundled classical-model ZIP is missing."
    "随包模型为 B1、B2、M3、M4 C=1 / C=4，大小约 9.2 MB。" = "The bundled pack contains B1, B2, M3, and M4 (C=1 / C=4), about 9.2 MB."
    "请选择模型存储位置；权重不会写入 NPM 安装目录。" = "Choose where to store models. Weights are not saved in the npm installation directory."
    "默认：" = "Default: "
    "绝对路径；回车使用默认位置" = "Absolute path; press Enter to use the default"
    "新模型目录绝对路径" = "Absolute path for the new model directory"
    "模型目录必须是绝对路径。" = "The model directory must be an absolute path."
    "✓ 模型存储目录已切换。" = "✓ Model storage directory changed."
    "没有可运行的模型，请先绑定或安装模型。" = "No runnable models. Bind or install a model first."
    "正在启动 localhost 推理服务……" = "Starting the localhost inference service..."
    "本地服务启动脚本失败。" = "The local service launcher failed."
    "✓ 初始化成功" = "✓ Initialization complete"
    "本地端口" = "Local URL"
    "可用模型" = "Available models"
    "现在自动打开浏览器？ [Y/N]" = "Open the browser now? [Y/N]"
    "初始化摘要" = "Initialization summary"
    "已安装" = "installed"
    "本地模型" = "Local models"
    "推理库" = "Inference libraries"
    "正在检查 torch DLL 加载状态" = "checking torch DLL loading"
    "安装步骤已预览，尚未执行" = "installation previewed; not run"
    "当前仅开放经典 CPU 模型；页面文件/DLL 问题修复后可重新初始化神经网络模型。" = "Only classical CPU models are enabled. Rerun initialization after fixing the page-file/DLL issue to enable neural models."
    "个入口已就绪" = " model entries ready"
    "模型目录" = "Model directory"
    "启动本地 App" = "Start the local app"
    "选择网页界面" = "Choose a Web App"
    "经典版 · 轻量情绪分类界面（默认）" = "Classic Web App · Lightweight classification (default)"
    "扩展版 · 决策路径、研究图表与架构展示" = "Extension Web App · Decision path, research charts, and architecture"
    "网页界面编号 [回车 = 经典版，Q = 返回]" = "Web App [Enter = Classic, Q = Back]"
    "如需体验 94.60% 模型，请在模型菜单安装扩展包。研究界面也可使用已安装的其他模型。" = "Install the 94.60% extension from the model menu to try it. The research interface also works with other installed models."
    "界面文件缺失；请完整解压 App ZIP。" = "Web App files are missing. Extract the complete App ZIP."
    "另一窗口仍在启动本地服务，请稍后重试。" = "Another window is starting the local service. Please try again shortly."
    "已复用本地推理服务。" = "Reused the local inference service."
    "网页界面" = "Web App"
    "绑定本机模型的绝对路径（不复制权重）" = "Use an absolute path to a local model (no weight copies)"
    "下载模型（GitHub Release / npm）" = "Download models (GitHub Release / npm)"
    "使用随包经典模型（B1 / B2 / M3 / M4）" = "Use bundled classical models (B1 / B2 / M3 / M4)"
    "更改模型存储目录" = "Change model directory"
    "[4] 一键下载全部基础模型与扩展（GitHub Release，约 4.9 GiB）" = "[4] Download all base models and the extension (about 4.9 GiB from GitHub)"
    "[3] 一键下载全部基础模型与扩展（GitHub Release，约 4.9 GiB）" = "[3] Download all base models and the extension (about 4.9 GiB from GitHub)"
    "[7] 下载并安装 94.60% 多分支扩展（需要 C6 与 E1 基座）" = "[7] Download and install the 94.60% multi-branch extension (requires C6 and E1 base models)"
    "[6] 下载并安装 94.60% 多分支扩展（需要 C6 与 E1 基座）" = "[6] Download and install the 94.60% multi-branch extension (requires C6 and E1 base models)"
    "退出" = "Quit"
    "使用本机其他目录中的模型（输入绝对路径）" = "Use a model from another local directory (enter its absolute path)"
    "使用随包经典模型（9.2 MB）" = "Use bundled classical models (9.2 MB)"
    "初始化已取消。" = "Initialization cancelled."
    "检查本机模型目录" = "Check local model directory"
    "操作未完成：" = "Operation incomplete: "
    "现有模型与本机路径配置未覆盖。" = "Existing models and local-path settings were not overwritten."
    "初始化失败：" = "Initialization failed: "
    "路径" = "path"
    "请选择" = "Choose "
    "绝对" = "absolute "
}

function Convert-UiText([string]$Text) {
    if ($script:Language -ne "en" -or $null -eq $Text) { return $Text }
    foreach ($key in ($script:EnglishText.Keys | Sort-Object { $_.Length } -Descending)) {
        $Text = $Text.Replace([string]$key, [string]$script:EnglishText[$key])
    }
    return $Text
}

function Write-Host {
    [CmdletBinding()]
    param(
        [Parameter(Position = 0)] [AllowNull()] [object[]]$Object,
        [string]$Separator = " ",
        [ConsoleColor]$ForegroundColor,
        [ConsoleColor]$BackgroundColor,
        [switch]$NoNewline
    )
    $message = Convert-UiText (($Object | ForEach-Object { [string]$_ }) -join $Separator)
    $arguments = @{ Object = $message }
    if ($PSBoundParameters.ContainsKey("ForegroundColor")) { $arguments.ForegroundColor = $ForegroundColor }
    if ($PSBoundParameters.ContainsKey("BackgroundColor")) { $arguments.BackgroundColor = $BackgroundColor }
    if ($NoNewline) { $arguments.NoNewline = $true }
    Microsoft.PowerShell.Utility\Write-Host @arguments
}

function Read-Host {
    [CmdletBinding()]
    param([Parameter(Position = 0)] [string]$Prompt, [switch]$AsSecureString)
    $arguments = @{ Prompt = (Convert-UiText $Prompt) }
    if ($AsSecureString) { $arguments.AsSecureString = $true }
    Microsoft.PowerShell.Utility\Read-Host @arguments
}

function Select-UiLanguage {
    Microsoft.PowerShell.Utility\Write-Host ""
    Microsoft.PowerShell.Utility\Write-Host "  Language / 语言"
    Microsoft.PowerShell.Utility\Write-Host "  [1] English (default)"
    Microsoft.PowerShell.Utility\Write-Host "  [2] 简体中文"
    $choice = Microsoft.PowerShell.Utility\Read-Host "  Enter 1 or 2 / 输入 1 或 2"
    if ($choice -and $choice.Trim() -eq "2") { $script:Language = "zh" } else { $script:Language = "en" }
}

[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = [Console]::OutputEncoding

$modelNames = [ordered]@{
    b1 = "TF-IDF + Logistic Regression"
    b2 = "Multinomial Naive Bayes"
    m3 = "Unigram + Bigram"
    m4_c1 = "Balanced Logistic Regression C=1"
    m4 = "Balanced Logistic Regression C=4"
    e1 = "Multilingual-E5 full fine-tune"
    c5 = "RoBERTa-base / E5 teacher gate"
    c6 = "RoBERTa-large / pairwise heads"
    teacher_e5 = "Frozen E5 teacher diagnostic"
    bert = "BERT-base (validation only)"
}

function Write-Rule { Write-Host ("  " + ("─" * 68)) -ForegroundColor DarkCyan }
function Write-Banner {
    Write-Host ""
    Write-Host "  ╭────────────────────────────────────────────────────────────────────╮" -ForegroundColor Cyan
    if ($script:Language -eq "en") {
        foreach ($line in @("EMOTION CLASSIFIER  ·  Local Setup Wizard", "Environment Check  ·  Model Setup  ·  Local Inference")) {
            $padding = [Math]::Max(0, 66 - $line.Length)
            $left = [Math]::Floor($padding / 2)
            $right = $padding - $left
            Write-Host ("  │  {0}{1}{2}{3}│" -f (" " * $left), $line, (" " * $right), "") -ForegroundColor $(if ($line.StartsWith("EMOTION")) { "Cyan" } else { "DarkCyan" })
        }
    } else {
        Write-Host "  │  Emotion Classifier  ·  本地情绪分类  ·  初始化向导             │" -ForegroundColor Cyan
        Write-Host "  │  环境自检     模型选择     本机推理                               │" -ForegroundColor DarkCyan
    }
    Write-Host "  ╰────────────────────────────────────────────────────────────────────╯" -ForegroundColor Cyan
    Write-Host ""
}
function Write-Step([string]$Number, [string]$Title) {
    Write-Host "  [$Number] $Title" -ForegroundColor Cyan
}
function Write-SuccessRow([string]$Text) {
    $display = Convert-UiText $Text
    $visual = [regex]::Replace($display, '[^\x00-\x7F]', '  ')
    $padding = [Math]::Max(1, 66 - $visual.Length)
    Write-Host ("  │  {0}{1}│" -f $display, (" " * $padding)) -ForegroundColor Green
}
function Read-Menu([string]$Prompt, [string[]]$Allowed) {
    while ($true) {
        $rawAnswer = Read-Host "  $Prompt"
        if ($null -eq $rawAnswer) { throw "Input ended while waiting for a menu choice." }
        $answer = $rawAnswer.Trim().ToLowerInvariant()
        if ($Allowed -contains $answer) { return $answer }
        Write-Host "  请从列出的选项中选择。" -ForegroundColor Yellow
    }
}
function Write-JsonAtomic([string]$Path, $Value) {
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Path) | Out-Null
    $temp = "$Path.$([guid]::NewGuid().ToString('N')).tmp"
    $json = ConvertTo-Json -InputObject $Value -Depth 8
    [IO.File]::WriteAllText($temp, $json + "`n", (New-Object System.Text.UTF8Encoding($false)))
    if (Test-Path -LiteralPath $Path -PathType Leaf) {
        # File.Replace requires a valid backup path on Windows PowerShell/.NET Framework.
        # Passing $null here throws "The path is not of a legal form" on the second run.
        $backup = "$Path.$([guid]::NewGuid().ToString('N')).bak"
        try { [IO.File]::Replace($temp, $Path, $backup) }
        finally { if (Test-Path -LiteralPath $backup -PathType Leaf) { Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue } }
    } else { [IO.File]::Move($temp, $Path) }
}
function Read-JsonFile([string]$Path, $Default) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $Default }
    try { return (Get-Content -LiteralPath $Path -Raw | ConvertFrom-Json) }
    catch { Write-Host "  配置文件无法读取：$(Split-Path -Leaf $Path)" -ForegroundColor Yellow; return $Default }
}

function Test-PythonCandidate([string]$Executable, [string[]]$PrefixArgs) {
    if (-not $Executable) { return $null }
    $probe = Join-Path $runtimeRoot "cli_probe.py"
    try {
        $callArgs = @($PrefixArgs) + @($probe, "python")
        $output = & $Executable @callArgs 2>$null
        if ($LASTEXITCODE -ne 0) { return $null }
        $parts = ($output -join "").Split([char]9)
        if ($parts.Count -lt 4 -or $parts[0] -ne "3") { return $null }
        $majorMinor = [version]("{0}.{1}" -f $parts[0], $parts[1])
        if ($majorMinor -lt [version]"3.11") { return $null }
        return [pscustomobject]@{ Executable = $Executable; PrefixArgs = @($PrefixArgs); Version = $parts[2]; Path = $parts[3] }
    } catch {
        $script:StackProbeError = $_.Exception.Message
        return $null
    }
}
function Get-StackForCandidate($Candidate) {
    $probe = Join-Path $runtimeRoot "cli_probe.py"
    try {
        $arguments = @($Candidate.PrefixArgs) + @($probe, "stack")
        $output = & $Candidate.Executable @arguments 2>&1
        if ($LASTEXITCODE -ne 0) { return $null }
        $parts = ($output -join "").Split([char]9)
        if ($parts.Count -lt 6) { return $null }
        $names = @("torch", "transformers", "scikit-learn", "joblib", "safetensors", "numpy")
        $versions = @{}
        for ($i = 0; $i -lt $names.Count; $i++) { $versions[$names[$i]] = [string]$parts[$i] }
        $missing = @($names | Where-Object { $versions[$_] -eq "MISSING" })
        $incompatible = @($names | Where-Object { $versions[$_] -like "INCOMPATIBLE*" })
        $probeErrors = @($names | Where-Object { $versions[$_] -like "ERROR*" })
        return [pscustomobject]@{
            torch = $versions["torch"]; transformers = $versions["transformers"]; sklearn = $versions["scikit-learn"];
            joblib = $versions["joblib"]; safetensors = $versions["safetensors"]; numpy = $versions["numpy"];
            missing = $missing; incompatible = $incompatible; probeErrors = $probeErrors;
            readyCount = $names.Count - $missing.Count - $incompatible.Count - $probeErrors.Count
        }
    } catch { return $null }
}

function Find-PythonCandidates {
    if ($Python) {
        $explicit = Test-PythonCandidate $Python @()
        if (-not $explicit) { throw "指定路径不是可运行的 Python 3.11+：$Python" }
        $explicit | Add-Member -NotePropertyName Stack -NotePropertyValue (Get-StackForCandidate $explicit) -Force
        return @($explicit)
    }

    $paths = [System.Collections.Generic.List[string]]::new()
    $seen = @{}
    $addPath = {
        param([string]$Path)
        if ([string]::IsNullOrWhiteSpace($Path) -or -not (Test-Path -LiteralPath $Path -PathType Leaf)) { return }
        $full = [IO.Path]::GetFullPath($Path)
        $key = $full.ToLowerInvariant()
        if (-not $seen.ContainsKey($key)) { $seen[$key] = $true; $paths.Add($full) }
    }

    # Reuse virtual environments alongside the app or in its containing project.
    $cursor = Get-Item -LiteralPath $appRoot
    while ($cursor) {
        & $addPath (Join-Path $cursor.FullName ".venv/Scripts/python.exe")
        & $addPath (Join-Path $cursor.FullName "venv/Scripts/python.exe")
        if (-not $cursor.Parent) { break }
        $cursor = $cursor.Parent
    }

    foreach ($commandName in @("python", "python3")) {
        foreach ($command in (Get-Command $commandName -All -ErrorAction SilentlyContinue)) {
            if ($command.CommandType -eq "Application") { & $addPath $command.Source }
        }
    }

    foreach ($launcher in (Get-Command py -All -ErrorAction SilentlyContinue | Where-Object CommandType -eq "Application")) {
        try {
            $listed = @(& $launcher.Source -0p 2>$null)
            foreach ($line in $listed) {
                if ([string]$line -match '(?i)([A-Z]:\\.*?python\.exe)\s*$') { & $addPath $Matches[1] }
            }
        } catch { }
    }

    $uv = Get-Command uv -ErrorAction SilentlyContinue
    if ($uv) {
        try {
            $resolved = @(& $uv.Source python find --system 2>$null)
            if ($LASTEXITCODE -eq 0 -and $resolved.Count -gt 0) { & $addPath (($resolved -join "").Trim()) }
        } catch { }
    }

    # Reuse per-user runtimes created by this initializer. The old app-root
    # .venv may belong to another project or contain a damaged pip install.
    $perUserRuntimeRoots = @((Join-Path $configRoot "runtimes"), (Join-Path $legacyConfigRoot "runtimes"))
    foreach ($perUserRuntimeRoot in $perUserRuntimeRoots) {
        if (Test-Path -LiteralPath $perUserRuntimeRoot -PathType Container) {
            foreach ($runtimeDirectory in (Get-ChildItem -LiteralPath $perUserRuntimeRoot -Directory -ErrorAction SilentlyContinue)) {
                & $addPath (Join-Path $runtimeDirectory.FullName "Scripts/python.exe")
            }
        }
    }

    $candidates = @()
    $resolvedSeen = @{}
    foreach ($path in $paths) {
        $candidate = Test-PythonCandidate $path @()
        if (-not $candidate) { continue }
        $resolvedKey = ([IO.Path]::GetFullPath($candidate.Path)).ToLowerInvariant()
        if ($resolvedSeen.ContainsKey($resolvedKey)) { continue }
        $resolvedSeen[$resolvedKey] = $true
        $stack = Get-StackForCandidate $candidate
        $candidate | Add-Member -NotePropertyName Stack -NotePropertyValue $stack -Force
        $candidate | Add-Member -NotePropertyName RuntimeHome -NotePropertyValue (Get-CandidateRuntimeHome $candidate) -Force
        $candidates += $candidate
    }
    return @($candidates)
}

function Get-TerminalTextElements([string]$Text) {
    $elements = [System.Collections.Generic.List[string]]::new()
    $iterator = [Globalization.StringInfo]::GetTextElementEnumerator($Text)
    while ($iterator.MoveNext()) { $elements.Add([string]$iterator.GetTextElement()) }
    return $elements.ToArray()
}

function Get-TerminalCellWidth([string]$Text) {
    $width = 0
    foreach ($element in @(Get-TerminalTextElements $Text)) {
        for ($offset = 0; $offset -lt $element.Length;) {
            $codePoint = [char]::ConvertToUtf32($element, $offset)
            $category = [Globalization.CharUnicodeInfo]::GetUnicodeCategory($element, $offset)
            if ($category -notin @([Globalization.UnicodeCategory]::NonSpacingMark,
                    [Globalization.UnicodeCategory]::EnclosingMark,
                    [Globalization.UnicodeCategory]::Format)) {
                $wide = ($codePoint -ge 0x1100 -and $codePoint -le 0x115F) -or
                    ($codePoint -ge 0x2E80 -and $codePoint -le 0xA4CF) -or
                    ($codePoint -ge 0xAC00 -and $codePoint -le 0xD7A3) -or
                    ($codePoint -ge 0xF900 -and $codePoint -le 0xFAFF) -or
                    ($codePoint -ge 0xFE10 -and $codePoint -le 0xFE6F) -or
                    ($codePoint -ge 0xFF01 -and $codePoint -le 0xFF60) -or
                    ($codePoint -ge 0xFFE0 -and $codePoint -le 0xFFE6) -or
                    ($codePoint -ge 0x1F300 -and $codePoint -le 0x1FAFF)
                $width += if ($wide) { 2 } else { 1 }
            }
            if ([char]::IsHighSurrogate($element[$offset])) { $offset += 2 } else { $offset++ }
        }
    }
    return $width
}

function Limit-TerminalText([string]$Text, [int]$MaximumWidth) {
    if ($MaximumWidth -le 0 -or (Get-TerminalCellWidth $Text) -le $MaximumWidth) { return $Text }
    $elements = @(Get-TerminalTextElements $Text)
    $ellipsis = "…"
    $remaining = [Math]::Max(0, $MaximumWidth - (Get-TerminalCellWidth $ellipsis))
    $leftBudget = [Math]::Ceiling($remaining / 2)
    $rightBudget = $remaining - $leftBudget
    $left = [System.Collections.Generic.List[string]]::new()
    $leftWidth = 0
    for ($index = 0; $index -lt $elements.Count; $index++) {
        $cellWidth = Get-TerminalCellWidth $elements[$index]
        if ($leftWidth + $cellWidth -gt $leftBudget) { break }
        $left.Add($elements[$index]); $leftWidth += $cellWidth
    }
    $right = [System.Collections.Generic.List[string]]::new()
    $rightWidth = 0
    for ($index = $elements.Count - 1; $index -ge $left.Count; $index--) {
        $cellWidth = Get-TerminalCellWidth $elements[$index]
        if ($rightWidth + $cellWidth -gt $rightBudget) { break }
        $right.Insert(0, $elements[$index]); $rightWidth += $cellWidth
    }
    return (($left.ToArray() -join "") + $ellipsis + ($right.ToArray() -join ""))
}

function Format-PythonCandidateLine([int]$Index, $Candidate, [string]$Summary, [int]$MaximumWidth) {
    $line = "  * [{0}] Python {1} · {2} · {3}" -f ($Index + 1), $Candidate.Version, $Summary, $Candidate.Path
    return Limit-TerminalText $line $MaximumWidth
}

function Find-Python {
    $candidates = @(Find-PythonCandidates)
    if ($candidates.Count -eq 0) { return $null }
    $script:PythonCandidates = $candidates
    if ($Python -or $candidates.Count -eq 1) { return $candidates[0] }

    $interactiveSelection = -not $Preview -and -not [Console]::IsInputRedirected
    if ($interactiveSelection) { [Console]::Clear() }
    Write-Host "  检测到多个 Python 环境。选择要用于本地推理的环境：" -ForegroundColor Cyan
    if ($interactiveSelection) { Write-Host "  使用 ↑ / ↓ 移动，Enter 确认。完整依赖环境会标记 recommended。" -ForegroundColor DarkGray }
    $menuRowStart = if ($interactiveSelection) { [Console]::CursorTop } else { 0 }
    for ($i = 0; $i -lt $candidates.Count; $i++) {
        $candidate = $candidates[$i]
        $stack = $candidate.Stack
        if ($script:Language -eq "zh") {
            $summary = if ($stack -and $stack.readyCount -eq 6) { "6/6 依赖完整 · 推荐" }
                elseif ($stack) { "已就绪 $($stack.readyCount)/6 · 缺失 $($stack.missing.Count) · 版本不符 $($stack.incompatible.Count)" }
                else { "依赖检测失败" }
        } else {
            $summary = if ($stack -and $stack.readyCount -eq 6) { "6/6 READY · RECOMMENDED" }
            elseif ($stack) {
                if ($script:Language -eq "zh") { "已就绪 $($stack.readyCount)/6 · 缺失 $($stack.missing.Count) · 版本不符 $($stack.incompatible.Count)" }
                else { "$($stack.readyCount)/6 ready · missing $($stack.missing.Count) · incompatible $($stack.incompatible.Count)" }
            } else { if ($script:Language -eq "zh") { "依赖检测失败" } else { "dependency probe failed" } }
        }
        if ($interactiveSelection) {
            $consoleWidth = [Math]::Min([Console]::BufferWidth, [Console]::WindowWidth)
            $maxWidth = [Math]::Max(1, $consoleWidth - 6)
            $line = Format-PythonCandidateLine $i $candidate $summary $maxWidth
        } else { $line = "  * [{0}] Python {1} · {2} · {3}" -f ($i + 1), $candidate.Version, $summary, $candidate.Path }
        Write-Host $line -ForegroundColor $(if ($stack -and $stack.readyCount -eq 6) { "Green" } else { "White" })
    }
    $bestIndex = 0
    for ($i = 1; $i -lt $candidates.Count; $i++) {
        $score = if ($candidates[$i].Stack) { $candidates[$i].Stack.readyCount } else { 0 }
        $bestScore = if ($candidates[$bestIndex].Stack) { $candidates[$bestIndex].Stack.readyCount } else { 0 }
        if ($score -gt $bestScore) { $bestIndex = $i }
    }
    if ($Preview) {
        Write-Host "  [预览] 将默认选择依赖最完整的环境；真实运行时会显示可选择菜单。" -ForegroundColor DarkYellow
        return $candidates[$bestIndex]
    }
    if ([Console]::IsInputRedirected) {
        $choices = @(); for ($i = 1; $i -le $candidates.Count; $i++) { $choices += [string]$i }
        $selected = Read-Menu "输入环境编号 [默认 $($bestIndex + 1)]" $choices
        return $candidates[[int]$selected - 1]
    }
    if (-not $interactiveSelection) {
        $choices = @(); for ($i = 1; $i -le $candidates.Count; $i++) { $choices += [string]$i }
        $selected = Read-Menu "输入环境编号 [默认 $($bestIndex + 1)]" $choices
        return $candidates[[int]$selected - 1]
    }
    [Console]::WriteLine("  ↑ / ↓ 选择，Enter 确认；Esc 取消。")
    $selectedIndex = $bestIndex
    $menuEndRow = [Console]::CursorTop
    $paintMarker = {
        for ($row = 0; $row -lt $candidates.Count; $row++) {
            [Console]::SetCursorPosition(2, $menuRowStart + $row)
            [Console]::Write($(if ($row -eq $selectedIndex) { "> " } else { "  " }))
        }
        [Console]::SetCursorPosition(0, $menuEndRow)
    }
    & $paintMarker
    while ($true) {
        $key = [Console]::ReadKey($true).Key
        if ($key -eq [ConsoleKey]::UpArrow) { $selectedIndex = ($selectedIndex - 1 + $candidates.Count) % $candidates.Count; & $paintMarker }
        elseif ($key -eq [ConsoleKey]::DownArrow) { $selectedIndex = ($selectedIndex + 1) % $candidates.Count; & $paintMarker }
        elseif ($key -eq [ConsoleKey]::Enter) { [Console]::WriteLine(); return $candidates[$selectedIndex] }
        elseif ($key -eq [ConsoleKey]::Escape) { throw "Python environment selection cancelled." }
    }
}
function Get-CandidateRuntimeHome($Candidate) {
    $perUserRuntimeRoot = [IO.Path]::GetFullPath((Join-Path $configRoot "runtimes"))
    $candidatePath = [IO.Path]::GetFullPath($Candidate.Path)
    $prefix = $perUserRuntimeRoot.TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    if ($candidatePath.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
        return (Split-Path -Parent (Split-Path -Parent $candidatePath))
    }

    $identity = "{0}`n{1}`n{2}" -f ([IO.Path]::GetFullPath($appRoot).ToLowerInvariant()), $candidatePath.ToLowerInvariant(), $Candidate.Version
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $digest = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($identity))).Replace("-", "").ToLowerInvariant() }
    finally { $sha.Dispose() }
    return (Join-Path $perUserRuntimeRoot $digest.Substring(0, 24))
}

function Set-Python($Candidate) {
    $script:PythonExe = $Candidate.Executable
    $script:PythonRunPath = $Candidate.Path
    $script:PythonPrefix = @($Candidate.PrefixArgs)
    $script:PythonVersion = $Candidate.Version
    $script:RuntimeHome = if ($Candidate.RuntimeHome) { $Candidate.RuntimeHome } else { Get-CandidateRuntimeHome $Candidate }
}
function Invoke-Python([string[]]$Arguments) {
    $all = @($script:PythonPrefix) + @($Arguments)
    & $script:PythonExe @all
}
function Test-InferenceStack {
    $probe = Join-Path $runtimeRoot "cli_probe.py"
    try {
        $output = Invoke-Python @($probe, "stack") 2>&1
        if ($LASTEXITCODE -ne 0) {
            $script:StackProbeError = ($output | Out-String).Trim()
            return $null
        }
        $parts = ($output -join "").Split([char]9)
        if ($parts.Count -lt 6) {
            $script:StackProbeError = "推理库版本探针返回了不完整结果。"
            return $null
        }
        $names = @("torch", "transformers", "scikit-learn", "joblib", "safetensors", "numpy")
        $versions = @{}
        for ($i = 0; $i -lt $names.Count; $i++) { $versions[$names[$i]] = $parts[$i] }
        $missing = @($names | Where-Object { [string]$versions[$_] -eq "MISSING" })
        $incompatible = @($names | Where-Object { [string]$versions[$_] -like "INCOMPATIBLE*" })
        $probeErrors = @($names | Where-Object { [string]$versions[$_] -like "ERROR*" })
        return [pscustomobject]@{
            torch = $versions["torch"]; transformers = $versions["transformers"]; sklearn = $versions["scikit-learn"];
            joblib = $versions["joblib"]; safetensors = $versions["safetensors"]; numpy = $versions["numpy"];
            missing = $missing; incompatible = $incompatible; probeErrors = $probeErrors
        }
    } catch { return $null }
}

function Test-TorchRuntime {
    $probe = Join-Path $runtimeRoot "cli_probe.py"
    $output = Invoke-Python @($probe, "torch-runtime") 2>&1
    $text = ($output -join "`n").Trim()
    if ($LASTEXITCODE -ne 0 -or $text.StartsWith("ERROR`t")) { return [pscustomobject]@{ ok = $false; output = $text } }
    $parts = $text.Split([char]9)
    if ($parts.Count -lt 3 -or $parts[0] -ne "OK") { return [pscustomobject]@{ ok = $false; output = $text } }
    return [pscustomobject]@{ ok = $true; version = $parts[1]; cuda = ($parts[2] -eq "True"); output = $text }
}

function Ensure-Python {
    Write-Step "1/4" "扫描 PATH 中的 Python 环境"
    $candidate = Find-Python
    if (-not $candidate) {
        Write-Host "  没有找到可运行的 Python 3.11+。" -ForegroundColor Yellow
        if ((Read-Menu "现在打开 Python 下载页？ [Y/N]" @("y", "n")) -eq "y") {
            Start-Process "https://www.python.org/downloads/windows/"
            Write-Host "  已打开 Python 官方下载页。安装后重新运行 Initialize-Local.bat。" -ForegroundColor Yellow
            return $false
        }
        return $false
        if ($false -and -not $candidate) {
            Start-Process "https://www.python.org/downloads/windows/"
            Write-Host "  请安装 Python 3.11+，再重新运行 Initialize-Local.bat。" -ForegroundColor Yellow
            return $false
        }
    }
    Set-Python $candidate
    $script:Stack = $candidate.Stack
    Write-Host "  ✓ Python $($candidate.Version)  ·  $($candidate.Path)" -ForegroundColor Green
    if ($script:PythonCandidates.Count -gt 1 -and $candidate.Stack) {
        $scanText = if ($script:Language -eq "zh") { "依赖扫描：{0}/6 个兼容库" -f $candidate.Stack.readyCount } else { "Dependency scan: {0}/6 compatible libraries found." -f $candidate.Stack.readyCount }
        Write-Host $scanText -ForegroundColor $(if ($candidate.Stack.readyCount -eq 6) { "Green" } else { "Yellow" })
    }
    return $true
}

function Ensure-InferenceLibraries {
    Write-Step "2/4" "检查 PyTorch 与推理库"
    $script:StackProbeError = ""
    if (-not $script:Stack) { $script:Stack = Test-InferenceStack }
    if (-not $script:Stack -and $script:StackProbeError) {
        Write-Host "  推理库检测程序运行失败，无法判断本机依赖状态：" -ForegroundColor Red
        Write-Host "  $($script:StackProbeError)" -ForegroundColor DarkGray
        Write-Host "  为避免重复下载或覆盖依赖，本次不会运行安装器。" -ForegroundColor Yellow
        throw "推理库检测失败；已停止且未改动本机依赖。"
    }
    if ($script:Stack) {
        $needsInstall = @($script:Stack.missing) + @($script:Stack.incompatible)
        if ($needsInstall.Count -eq 0) {
            Write-Host "  ✓ PyTorch $($script:Stack.torch)  ·  Transformers $($script:Stack.transformers)  ·  scikit-learn $($script:Stack.sklearn)" -ForegroundColor Green
        } else {
            Write-Host "  推理库检测：按所选 Python 环境逐项检查完成。" -ForegroundColor Yellow
            Write-Host ("  torch={0}  ·  transformers={1}  ·  sklearn={2}" -f $script:Stack.torch,$script:Stack.transformers,$script:Stack.sklearn) -ForegroundColor DarkGray
        }
        if ($needsInstall.Count -gt 0) {
            if ($script:Stack.missing.Count -gt 0) { Write-Host "  缺少的库：$($script:Stack.missing -join ', ')" -ForegroundColor Yellow }
            if ($script:Stack.incompatible.Count -gt 0) { Write-Host "  版本不符的库：$($script:Stack.incompatible -join ', ')" -ForegroundColor Yellow }
            Write-Host "  依赖安装将只写入 App 专用环境，不会改动其他 Python 环境。" -ForegroundColor DarkGray
            if ($Preview) { Write-Host "  [预览] 将创建 App 专用运行环境并安装固定推理依赖；尚未执行。" -ForegroundColor DarkYellow; return $true }
            if ((Read-Menu "创建 App 专用运行环境并安装推理依赖？ [Y/N]" @("y", "n")) -eq "n") { return $false }
            & (Join-Path $appRoot "setup-local.ps1") -Python $script:PythonRunPath -EnvironmentPath $script:RuntimeHome
            if ($LASTEXITCODE -ne 0) { throw "依赖安装失败。" }
            $venv = Join-Path $script:RuntimeHome "Scripts/python.exe"
            if (-not (Test-Path -LiteralPath $venv -PathType Leaf)) { throw "隔离推理环境未创建：$venv" }
            $script:PythonExe = $venv; $script:PythonRunPath = $venv; $script:PythonPrefix = @()
            $script:StackProbeError = ""
            $script:Stack = Test-InferenceStack
            if (-not $script:Stack -and $script:StackProbeError) { throw "依赖安装后检测程序失败：$($script:StackProbeError)" }
            if (-not $script:Stack -or $script:Stack.missing.Count -gt 0 -or $script:Stack.incompatible.Count -gt 0) { throw "依赖安装后仍缺少推理库或存在版本不符项。" }
        }
        if ($Preview) { Write-Host "  [预览] PyTorch DLL 导入将在启动本地服务前做单独自检。" -ForegroundColor DarkYellow; return $true }
        Write-Host "  正在验证 PyTorch 运行时 DLL ……" -ForegroundColor DarkCyan
        $runtime = Test-TorchRuntime
        if (-not $runtime.ok) {
            Write-Host "  PyTorch 已安装，但当前无法载入运行时 DLL：" -ForegroundColor Yellow
            Write-Host "  $($runtime.output)" -ForegroundColor DarkGray
            Write-Host "  这通常是 Windows 页面文件/提交内存不足，或 CUDA DLL 初始化失败。先关闭其他大型本地模型进程。" -ForegroundColor Yellow
            if ((Read-Menu "现在重试 PyTorch 导入？ [Y/N]" @("y", "n")) -eq "y") { $runtime = Test-TorchRuntime }
        if (-not $runtime.ok) {
            if ((Read-Menu "继续使用经典 scikit-learn 模型？Transformer 模型将暂时隐藏 [Y/N]" @("y", "n")) -eq "n") {
                throw "PyTorch DLL 未能加载。依赖已存在且不会重复下载；请先释放系统提交内存后重新运行 BAT。"
            }
            $script:NeuralReady = $false
            Write-Host "  ✓ 切换为经典模型模式；不会尝试启动无法加载的 Transformer 权重。" -ForegroundColor Yellow
            return $true
        }
        }
        if ($runtime.cuda) { Write-Host "  ✓ PyTorch $($runtime.version) 已加载  ·  CUDA 可用" -ForegroundColor Green }
        else { Write-Host "  ✓ PyTorch $($runtime.version) 已加载  ·  CUDA 不可用，将运行 CPU 推理" -ForegroundColor DarkYellow }
        return $true
    }
    Write-Host "  没有检测到全部推理库；将安装到独立的本地推理环境，不改动所选 Python 环境。" -ForegroundColor Yellow
    if ($Preview) { Write-Host "  [预览] 将运行 setup-local.ps1；本次没有执行安装。" -ForegroundColor DarkYellow; return $true }
    if ((Read-Menu "创建 App 专用运行环境并安装推理依赖？ [Y/N]" @("y", "n")) -eq "n") { return $false }
    & (Join-Path $appRoot "setup-local.ps1") -Python $script:PythonRunPath -EnvironmentPath $script:RuntimeHome
    if ($LASTEXITCODE -ne 0) { throw "推理依赖安装失败。" }
    $venv = Join-Path $script:RuntimeHome "Scripts/python.exe"
    if (-not (Test-Path -LiteralPath $venv)) { throw "虚拟环境未创建：$venv" }
    $script:PythonExe = $venv
    $script:PythonRunPath = $venv
    $script:PythonPrefix = @()
    $script:StackProbeError = ""
    $script:Stack = Test-InferenceStack
    if (-not $script:Stack -and $script:StackProbeError) { throw "安装后推理库检测程序失败：$($script:StackProbeError)" }
    if (-not $script:Stack -or $script:Stack.missing.Count -gt 0 -or $script:Stack.incompatible.Count -gt 0) { throw "安装后仍未检测到全部兼容推理库。" }
    $runtime = Test-TorchRuntime
    if (-not $runtime.ok) { throw "依赖安装完成，但 PyTorch DLL 仍未能加载：$($runtime.output)" }
    Write-Host "  ✓ 依赖安装完成；torch $($runtime.version)  ·  CUDA=$($runtime.cuda)" -ForegroundColor Green
    return $true
}

function Get-ModelInventory {
    $env:EMOTION_CLASSIFIER_MODEL_DIR = $script:ModelRoot
    $env:EMOTION_CLASSIFIER_MODEL_PATHS_FILE = $pathConfig
    $env:EMOTION_CLASSIFIER_CLASSICAL_ONLY = if ($script:NeuralReady) { "0" } else { "1" }
    $probe = Join-Path $runtimeRoot "cli_probe.py"
    try {
        $output = Invoke-Python @($probe, "inventory", $runtimeRoot) 2>$null
        if ($LASTEXITCODE -ne 0) { return @() }
        return @(($output -join "`n") | ConvertFrom-Json)
    } catch { return @() }
}

function Show-Models($Models) {
    Write-Host ""
    Write-Host "  本机模型状态" -ForegroundColor Cyan
    Write-Rule
    foreach ($model in $Models) {
        $status = if ($model.ready) { "● 已就绪" } else { "○ 未安装" }
        $color = if ($model.ready) { "Green" } else { "DarkGray" }
        Write-Host ("  {0,-12} {1,-52} {2}" -f $model.id, $model.name, $status) -ForegroundColor $color
    }
    Write-Rule
}

function Read-ModelId($Models) {
    Write-Host ""
    $map = @{}
    for ($i = 0; $i -lt $Models.Count; $i++) {
        $key = [string]($i + 1)
        $map[$key] = $Models[$i].id
        Write-Host ("  [{0}] {1,-12} {2}" -f $key, $Models[$i].id, $Models[$i].name)
    }
    $selected = Read-Menu "选择模型编号" @($map.Keys)
    return $map[$selected]
}

function Test-ModelPath([string]$ModelId, [string]$InputPath) {
    if (-not [IO.Path]::IsPathRooted($InputPath)) { throw "请提供绝对路径。" }
    $full = [IO.Path]::GetFullPath($InputPath)
    if ($ModelId -in @("b1", "b2", "m3", "m4", "m4_c1")) {
        if (-not (Test-Path -LiteralPath $full -PathType Leaf) -or [IO.Path]::GetExtension($full).ToLowerInvariant() -ne ".joblib") { throw "此模型需要指向 .joblib 文件。" }
        return $full
    }
    if (-not (Test-Path -LiteralPath $full -PathType Container)) { throw "Transformer 模型需要完整目录路径，不是单独的权重文件。" }
    if ($ModelId -eq "extension_9460") {
        $required = @(
            "scale/roberta_scale/seed_13/model.safetensors",
            "scale/roberta_scale/seed_42/model.safetensors",
            "scale/roberta_scale/seed_2026/model.safetensors",
            "deltas/c6/c6_120k_upper8_delta.safetensors",
            "deltas/e5_reranker/e5_pair_reranker_top2_delta.safetensors"
        )
        foreach ($relative in $required) { if (-not (Test-Path -LiteralPath (Join-Path $full $relative) -PathType Leaf)) { throw "Extension folder is incomplete; missing $relative." } }
    } elseif ($ModelId -eq "e1") {
        if (-not (Test-Path (Join-Path $full "config.json")) -or -not (Test-Path (Join-Path $full "tokenizer.json")) -or -not (Test-Path (Join-Path $full "model.safetensors")) -or -not (Test-Path (Join-Path $full "head.safetensors")) -or -not (Test-Path (Join-Path $full "training.json"))) { throw "E1 目录需包含 config/tokenizer、encoder 权重、head.safetensors 和 training.json。" }
    } elseif ($ModelId -eq "teacher_e5") {
        if (-not (Test-Path (Join-Path $full "encoder/config.json")) -or -not (Test-Path (Join-Path $full "encoder/model.safetensors")) -or -not (Test-Path (Join-Path $full "encoder/tokenizer.json")) -or -not (Test-Path (Join-Path $full "classifier.json"))) { throw "E5 teacher 目录需包含完整 encoder/tokenizer 与 classifier.json。" }
    } else {
        $weights = (Test-Path (Join-Path $full "model.safetensors")) -or (Test-Path (Join-Path $full "pytorch_model.bin"))
        $tokenizer = (Test-Path (Join-Path $full "tokenizer.json")) -or (Test-Path (Join-Path $full "vocab.json")) -or (Test-Path (Join-Path $full "vocab.txt"))
        if (-not (Test-Path (Join-Path $full "config.json")) -or -not $weights -or -not $tokenizer) { throw "目录缺少 config.json、权重或 tokenizer 文件。" }
    }
    return $full
}

function Add-LocalPath($Models) {
    $id = Read-ModelId $Models
    Write-Host "  输入本机模型的绝对路径；权重不会复制，网页也不会公开该路径。" -ForegroundColor DarkCyan
    Write-Host "  传统模型填 .joblib 文件；Transformer 模型填完整模型目录。" -ForegroundColor DarkGray
    $inputPath = (Read-Host "  $id 路径").Trim().Trim('"')
    try { $resolved = Test-ModelPath -ModelId $id -InputPath $inputPath }
    catch { Write-Host "  路径检查失败：$($_.Exception.Message)" -ForegroundColor Red; return }
    $paths = @{}
    $saved = Read-JsonFile -Path $pathConfig -Default $null
    if (-not $saved) { $saved = Read-JsonFile -Path (Join-Path $legacyConfigRoot "model-paths.json") -Default @{} }
    if ($saved -is [System.Management.Automation.PSCustomObject]) { foreach ($property in $saved.PSObject.Properties) { $paths[$property.Name] = [string]$property.Value } }
    elseif ($saved -is [System.Collections.IDictionary]) { foreach ($key in $saved.Keys) { $paths[[string]$key] = [string]$saved[$key] } }
    $paths[$id] = $resolved
    Write-JsonAtomic -Path $pathConfig -Value $paths
    Write-Host "  ✓ 已绑定 $id；原模型文件保持原位。" -ForegroundColor Green
}

function Read-LocalManifest {
    if (-not (Test-Path -LiteralPath $manifestPath)) { throw "App 内模型清单缺失：$manifestPath" }
    return (Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json)
}

function Select-Bundle($Manifest) {
    $labels = @{
        "classic_models.zip" = "经典模型 B1 / B2 / M3 / M4 · 9.2 MB"
        "roberta_base_c3_c5.zip" = "RoBERTa-base C3 / C5 · 0.47 GiB"
        "roberta_large_c6.zip" = "RoBERTa-large C6 · 1.33 GiB"
        "multilingual_e5_e1.zip" = "Multilingual-E5 E1 · 0.46 GiB"
        "multilingual_e5_teacher.zip" = "独立 E5 teacher · 0.46 GiB"
        "bert_base.zip" = "BERT-base（仅报告验证集）· 0.41 GiB"
    }
    $archives = @($Manifest.archives)
    for ($i = 0; $i -lt $archives.Count; $i++) { Write-Host ("  [{0}] {1}" -f ($i + 1), $labels[$archives[$i].bundle]) }
    $allowed = @(); for ($i = 1; $i -le $archives.Count; $i++) { $allowed += [string]$i }
    return $archives[[int](Read-Menu "选择模型包" $allowed) - 1]
}

function Get-FreeBytes([string]$Path) {
    $driveName = [IO.Path]::GetPathRoot([IO.Path]::GetFullPath($Path)).TrimEnd('\').TrimEnd(':')
    $drive = Get-PSDrive -Name $driveName -ErrorAction SilentlyContinue
    if ($drive) { return [long]$drive.Free }
    return [long]::MaxValue
}

function Get-Sha256([string]$Path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($Path)
    try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace("-", "").ToLowerInvariant() }
    finally { $stream.Dispose(); $sha.Dispose() }
}

function Download-Https([string]$Url, [string]$Destination) {
    if ($Url -notmatch '^https://') { throw "只允许 HTTPS 下载源。" }
    $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
    if ($curl) {
        & $curl.Source --fail --location --retry 2 --progress-bar --output $Destination $Url
        if ($LASTEXITCODE -ne 0) { throw "下载失败（curl exit $LASTEXITCODE）。" }
    } else {
        Invoke-WebRequest -Uri $Url -OutFile $Destination -UseBasicParsing
    }
}

function Install-ModelArchive([string]$ArchivePath, $ReleaseRecord, $PinnedRecord) {
    if ([long]$ReleaseRecord.bytes -ne [long]$PinnedRecord.bytes -or $ReleaseRecord.sha256 -ne $PinnedRecord.sha256) {
        throw "Release/npm 清单与此 App 固定的模型版本不一致，已停止安装。"
    }
    $file = Get-Item -LiteralPath $ArchivePath
    if ($file.Length -ne [long]$PinnedRecord.bytes) { throw "模型 ZIP 文件大小校验失败。" }
    $hash = Get-Sha256 $ArchivePath
    if ($hash -ne $PinnedRecord.sha256) { throw "SHA-256 校验失败；未安装模型。" }
    $target = Join-Path $script:ModelRoot $PinnedRecord.install_directory
    if (Test-Path -LiteralPath $target) { throw "安装目标已存在：$($PinnedRecord.install_directory)。为保护已有模型，没有覆盖。" }
    $required = [long]$PinnedRecord.bytes + [long]$PinnedRecord.model_weight_bytes + 256MB
    if ((Get-FreeBytes $script:ModelRoot) -lt $required) { throw "模型盘空间不足，至少需要约 $([Math]::Ceiling($required/1GB)) GiB。" }
    New-Item -ItemType Directory -Force -Path $script:ModelRoot | Out-Null
    Write-Host "  ✓ SHA-256 校验通过，正在安全展开模型文件……" -ForegroundColor Green
    $extractor = Join-Path $runtimeRoot "extract_model_archive.py"
    $callArgs = @($script:PythonPrefix) + @($extractor, $ArchivePath, $script:ModelRoot, [string]$PinnedRecord.install_directory, "--max-bytes", [string]$PinnedRecord.model_weight_bytes)
    & $script:PythonExe @callArgs
    if ($LASTEXITCODE -ne 0) { throw "模型展开未完成；现有权重不会被覆盖。" }
    Write-Host "  ✓ 模型已安装到所选目录。" -ForegroundColor Green
}

function Finalize-DownloadedFiles([string]$Archive, [string[]]$ExtraFiles) {
    $keep = Read-Menu "保留单份模型 ZIP 作离线备份？ [Y/N；推荐 N 以节省磁盘]" @("y", "n")
    if ($keep -eq "y") {
        $destination = [IO.Path]::ChangeExtension($Archive, ".zip")
        if (Test-Path -LiteralPath $destination) {
            $stem = [IO.Path]::GetFileNameWithoutExtension($destination)
            $folder = Split-Path -Parent $destination
            $destination = Join-Path $folder "$stem-$(Get-Date -Format 'yyyyMMdd-HHmmss').zip"
        }
        Move-Item -LiteralPath $Archive -Destination $destination
        foreach ($path in $ExtraFiles) { if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path } }
        Write-Host "  已保留一份可复用模型 ZIP；npm tarball 等临时下载已清理。" -ForegroundColor DarkCyan
        return
    }
    foreach ($path in (@($Archive) + @($ExtraFiles))) { if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path } }
    Write-Host "  下载缓存已清理；仅保留展开后的推理模型。" -ForegroundColor DarkCyan
}

function Get-PinnedGitHubRelease([string]$Base, $PinnedArchives) {
    if ($base -notmatch '^https://github\.com/.+/releases/download/[^/]+$') { throw "Release URL 格式无效。" }
    Write-Host "  正在读取 Release SHA-256 清单……" -ForegroundColor Cyan
    $remoteManifest = Invoke-RestMethod -Uri "$base/download-manifest.json" -TimeoutSec 45
    if (-not $remoteManifest.archives) { throw "Release 清单中没有模型资产列表。" }
    foreach ($pinned in $PinnedArchives) {
        $remote = $remoteManifest.archives | Where-Object { $_.bundle -eq $pinned.bundle } | Select-Object -First 1
        if (-not $remote -or [long]$remote.bytes -ne [long]$pinned.bytes -or [string]$remote.sha256 -ne [string]$pinned.sha256) {
            throw "Release 清单与此 App 固定版本不一致：$($pinned.bundle)。没有开始下载。"
        }
    }
    return $remoteManifest
}

function Get-GitHubReleaseBase {
    Write-Host "  内置 Release 地址：$script:DefaultReleaseBase" -ForegroundColor DarkGray
    $entered = (Read-Host "  GitHub Release 地址（回车使用内置固定地址）：").Trim().TrimEnd('/')
    $base = if ([string]::IsNullOrWhiteSpace($entered)) { $script:DefaultReleaseBase } else { $entered }
    if ($base -notmatch '^https://github\.com/.+/releases/download/[^/]+$') { throw "Release URL 格式无效。" }
    return $base
}

function Install-GitHubBundle($Base, $Selected, $PinnedRecord, $RemoteRecord) {
    $target = Join-Path $script:ModelRoot $PinnedRecord.install_directory
    if (Test-Path -LiteralPath $target) {
        Write-Host "  已安装，跳过：$($PinnedRecord.install_directory)" -ForegroundColor DarkYellow
        return $false
    }
    $staging = Join-Path $script:ModelRoot ".downloads"
    New-Item -ItemType Directory -Force -Path $staging | Out-Null
    $archive = Join-Path $staging "$($Selected.bundle).part"
    try {
        Write-Host "  正在下载 $($Selected.bundle) ……" -ForegroundColor Cyan
        Download-Https -Url "$Base/$($Selected.bundle)" -Destination $archive
        Install-ModelArchive -ArchivePath $archive -ReleaseRecord $RemoteRecord -PinnedRecord $PinnedRecord
    } catch {
        if (Test-Path -LiteralPath $archive -PathType Leaf) { Remove-Item -LiteralPath $archive -Force -ErrorAction SilentlyContinue }
        throw
    }
    if (Test-Path -LiteralPath $archive -PathType Leaf) { Remove-Item -LiteralPath $archive -Force }
    return $true
}

function Add-GitHubBundle($Selected, $PinnedRecord) {
    $base = Get-GitHubReleaseBase
    $release = Get-PinnedGitHubRelease $base @($PinnedRecord)
    $remote = $release.archives | Where-Object { $_.bundle -eq $Selected.bundle } | Select-Object -First 1
    [void](Install-GitHubBundle $base $Selected $PinnedRecord $remote)
}

function Add-AllGitHubBundles {
    $manifest = Read-LocalManifest
    if (-not $manifest -or -not $manifest.archives) { throw "模型下载清单无法读取。" }
    Write-Host "  全部基础模型与 94.60% 扩展约 4.9 GiB；逐包校验、跳过已安装项并自动清理 ZIP。" -ForegroundColor Yellow
    if ((Read-Menu "下载并安装全部尚缺模型？ [Y/N]" @("y", "n")) -eq "n") { return }

    $records = @($manifest.archives)
    $base = $script:DefaultReleaseBase
    $release = Get-PinnedGitHubRelease $base $records
    $networkRecords = @($records | Where-Object { $_.bundle -ne "classic_models.zip" })
    $pending = @($networkRecords | Where-Object { -not (Test-Path -LiteralPath (Join-Path $script:ModelRoot $_.install_directory) -PathType Container) })
    $classic = $records | Where-Object { $_.bundle -eq "classic_models.zip" } | Select-Object -First 1
    $classicTarget = Join-Path $script:ModelRoot $classic.install_directory
    $needsClassic = -not (Test-Path -LiteralPath $classicTarget -PathType Container)
    $extensionManifest = Read-JsonFile -Path $extensionManifestPath -Default $null
    if (-not $extensionManifest) { throw "扩展模型下载清单缺失；为避免只下载一部分模型，本次已停止。" }
    $extensionPending = $false
    if ($extensionManifest) {
        foreach ($asset in $extensionManifest.assets) {
            $marker = Join-Path (Join-Path $script:ModelRoot $asset.install_directory) ".asset-install.json"
            $saved = Read-JsonFile -Path $marker -Default $null
            if (-not $saved -or $saved.bundle -ne $asset.bundle -or $saved.sha256 -ne $asset.sha256) { $extensionPending = $true }
        }
    }
    if (-not $needsClassic -and $pending.Count -eq 0 -and -not $extensionPending) {
        Write-Host "  没有缺失的模型包。" -ForegroundColor Green
        return
    }

    $neededModelBytes = if ($needsClassic) { [long]$classic.model_weight_bytes } else { 0L }
    $largestTemporary = 0L
    foreach ($item in $pending) {
        $neededModelBytes += [long]$item.model_weight_bytes
        if ([long]$item.bytes -gt $largestTemporary) { $largestTemporary = [long]$item.bytes }
    }
    foreach ($asset in $extensionManifest.assets) {
        $assetTarget = Join-Path $script:ModelRoot $asset.install_directory
        $assetMarker = Join-Path $assetTarget ".asset-install.json"
        $savedAsset = Read-JsonFile -Path $assetMarker -Default $null
        if (-not $savedAsset -or $savedAsset.bundle -ne $asset.bundle -or $savedAsset.sha256 -ne $asset.sha256) {
            if (Test-Path -LiteralPath $assetTarget) { throw "扩展目录已存在但没有匹配的完整性标记：$assetTarget。先检查该目录，再重试。" }
            $neededModelBytes += [long]$asset.expanded_bytes
            if ([long]$asset.bytes -gt $largestTemporary) { $largestTemporary = [long]$asset.bytes }
        }
    }
    $peakBytes = $neededModelBytes + $largestTemporary + 256MB
    if ($peakBytes -gt 0) {
        Write-Host "  检查模型存储盘空间……" -ForegroundColor DarkCyan
        if ((Get-FreeBytes $script:ModelRoot) -lt $peakBytes) {
            throw "模型盘空间不足；本次完整安装需要约 $([Math]::Ceiling($peakBytes/1GB)) GiB 可用空间（含解压模型与最大临时 ZIP）。没有开始下载。"
        }
    }

    $installedCount = 0
    if ($needsClassic) {
        Add-BundledClassic
        $installedCount++
    } else { Write-Host "  已安装，跳过：classic" -ForegroundColor DarkYellow }
    foreach ($pinned in $networkRecords) {
        $target = Join-Path $script:ModelRoot $pinned.install_directory
        if (Test-Path -LiteralPath $target -PathType Container) {
            Write-Host "  已安装，跳过：$($pinned.install_directory)" -ForegroundColor DarkYellow
            continue
        }
        $remote = $release.archives | Where-Object { $_.bundle -eq $pinned.bundle } | Select-Object -First 1
        if (Install-GitHubBundle $base $pinned $pinned $remote) { $installedCount++ }
    }
    Add-ExtensionBundle
    $staging = Join-Path $script:ModelRoot ".downloads"
    if ((Test-Path -LiteralPath $staging -PathType Container) -and -not (Get-ChildItem -LiteralPath $staging -Force | Select-Object -First 1)) {
        Remove-Item -LiteralPath $staging -Force
    }
    if ($installedCount -gt 0) { Write-Host "  全部缺失模型已安全安装；下载 ZIP 已清理。" -ForegroundColor Green }
    else { Write-Host "  没有检测到可从 Release 安装的缺失模型。" -ForegroundColor DarkYellow }
}

function Add-ExtensionBundle {
    $extension = Read-JsonFile -Path $extensionManifestPath -Default $null
    if (-not $extension -or $extension.release_tag -ne "v2026.12.07") { throw "扩展模型下载清单缺失或版本不匹配。" }
    $baseManifest = Read-LocalManifest
    $local = $extension.assets
    $remoteManifest = Invoke-RestMethod -Uri "$($extension.release_base)/extension_manifest.json" -TimeoutSec 45
    if ($remoteManifest.release_tag -ne $extension.release_tag) { throw "GitHub 扩展 Release tag 与本地固定版本不一致。" }
    foreach ($pinned in $local) {
        $remote = $remoteManifest.inference_assets | Where-Object { $_.asset -eq $pinned.bundle } | Select-Object -First 1
        if (-not $remote -or [long]$remote.bytes -ne [long]$pinned.bytes -or [string]$remote.sha256 -ne [string]$pinned.sha256) {
            throw "GitHub 扩展资产与本地固定清单不一致：$($pinned.bundle)"
        }
    }

    $missingBytes = 0L
    $largestTemporary = 0L
    foreach ($required in $extension.required_base_models) {
        $target = Join-Path $script:ModelRoot $required.install_directory
        $modelPath = if ($required.model_directory -eq ".") { $target } else { Join-Path $target $required.model_directory }
        $weight = Join-Path $modelPath "model.safetensors"
        if (Test-Path -LiteralPath $weight -PathType Leaf) {
            if ((Get-Sha256 $weight) -ne $required.weight_sha256) { throw "本机 $($required.model_directory) 基座权重哈希不匹配；没有覆盖已有文件。" }
            continue
        }
        if (Test-Path -LiteralPath $target -PathType Container) { throw "扩展基座目录已存在但权重不完整：$target。为保护已有文件，没有覆盖。" }
        $pinned = $baseManifest.archives | Where-Object { $_.bundle -eq $required.bundle } | Select-Object -First 1
        if (-not $pinned) { throw "下载清单没有扩展所需基座：$($required.bundle)" }
        $missingBytes += [long]$pinned.model_weight_bytes
        if ([long]$pinned.bytes -gt $largestTemporary) { $largestTemporary = [long]$pinned.bytes }
    }
    foreach ($asset in $local) {
        $target = Join-Path $script:ModelRoot $asset.install_directory
        $marker = Join-Path $target ".asset-install.json"
        if (Test-Path -LiteralPath $marker -PathType Leaf) {
            $saved = Read-JsonFile -Path $marker -Default $null
            if ($saved -and $saved.bundle -eq $asset.bundle -and $saved.sha256 -eq $asset.sha256) { continue }
            throw "扩展资产目录存在但安装标记不匹配：$target。为保护已有权重，没有覆盖。"
        }
        if (Test-Path -LiteralPath $target) { throw "扩展资产目录已存在但缺少完整性标记：$target。请先检查该目录。" }
        $missingBytes += [long]$asset.expanded_bytes
        if ([long]$asset.bytes -gt $largestTemporary) { $largestTemporary = [long]$asset.bytes }
    }
    $preflightBytes = $missingBytes + $largestTemporary + 256MB
    if ((Get-FreeBytes $script:ModelRoot) -lt $preflightBytes) {
        throw "模型盘空间不足；本次扩展安装需要约 $([Math]::Ceiling($preflightBytes/1GB)) GiB 可用空间（含最终模型与最大临时 ZIP）。没有开始下载。"
    }

    foreach ($required in $extension.required_base_models) {
        $target = Join-Path $script:ModelRoot $required.install_directory
        $modelPath = if ($required.model_directory -eq ".") { $target } else { Join-Path $target $required.model_directory }
        $weight = Join-Path $modelPath "model.safetensors"
        if (Test-Path -LiteralPath $weight -PathType Leaf) {
            if ((Get-Sha256 $weight) -ne $required.weight_sha256) { throw "本机 $($required.model_directory) 基座权重哈希不匹配；没有覆盖已有文件。" }
            continue
        }
        $pinned = $baseManifest.archives | Where-Object { $_.bundle -eq $required.bundle } | Select-Object -First 1
        if (-not $pinned) { throw "下载清单没有扩展所需基座：$($required.bundle)" }
        $base = $script:DefaultReleaseBase
        $release = Get-PinnedGitHubRelease $base @($pinned)
        $remote = $release.archives | Where-Object { $_.bundle -eq $pinned.bundle } | Select-Object -First 1
        [void](Install-GitHubBundle $base $pinned $pinned $remote)
        if (-not (Test-Path -LiteralPath $weight -PathType Leaf) -or (Get-Sha256 $weight) -ne $required.weight_sha256) {
            throw "扩展所需基座安装后未通过权重 SHA-256 核验：$($required.bundle)"
        }
    }

    foreach ($pinned in $local) {
        $target = Join-Path $script:ModelRoot $pinned.install_directory
        $marker = Join-Path $target ".asset-install.json"
        if (Test-Path -LiteralPath $marker -PathType Leaf) {
            $saved = Read-JsonFile -Path $marker -Default $null
            if ($saved -and $saved.bundle -eq $pinned.bundle -and $saved.sha256 -eq $pinned.sha256) {
                Write-Host "  已安装且哈希标记匹配：$($pinned.bundle)" -ForegroundColor DarkYellow
                continue
            }
            throw "扩展资产目录存在但安装标记不匹配：$target。为保护已有权重，没有覆盖。"
        }
        if (Test-Path -LiteralPath $target) { throw "扩展资产目录已存在但缺少完整性标记：$target。请先检查该目录。" }
        $requiredBytes = [long]$pinned.bytes + [long]$pinned.max_expanded_bytes + 256MB
        if ((Get-FreeBytes $script:ModelRoot) -lt $requiredBytes) {
            throw "磁盘空间不足，安装 $($pinned.bundle) 至少需要约 $([Math]::Ceiling($requiredBytes/1GB)) GiB 临时可用空间。"
        }
        $staging = Join-Path $script:ModelRoot ".downloads"
        New-Item -ItemType Directory -Force -Path $staging | Out-Null
        $archive = Join-Path $staging "$($pinned.bundle).part"
        try {
            Write-Host "  正在下载扩展资产 $($pinned.bundle) ……" -ForegroundColor Cyan
            Download-Https -Url "$($extension.release_base)/$($pinned.bundle)" -Destination $archive
            if ((Get-Item -LiteralPath $archive).Length -ne [long]$pinned.bytes -or (Get-Sha256 $archive) -ne $pinned.sha256) {
                throw "扩展 ZIP 的长度或 SHA-256 不匹配：$($pinned.bundle)"
            }
            $extractor = Join-Path $runtimeRoot "extract_extension_archive.py"
            $callArgs = @($script:PythonPrefix) + @($extractor, $archive, $script:ModelRoot,
                $pinned.install_directory, "--max-bytes", [string]$pinned.max_expanded_bytes,
                "--expected-top-level") + @($pinned.expected_top_level) + @(
                "--bundle", $pinned.bundle, "--sha256", $pinned.sha256, "--release", $extension.release_tag)
            & $script:PythonExe @callArgs
            if ($LASTEXITCODE -ne 0) { throw "扩展资产安全解压失败：$($pinned.bundle)" }
        } finally {
            if (Test-Path -LiteralPath $archive -PathType Leaf) { Remove-Item -LiteralPath $archive -Force -ErrorAction SilentlyContinue }
        }
    }
    Write-Host "  ✓ 94.60% 扩展模型已安装；可在模型选择器中运行。" -ForegroundColor Green
}

function Add-NpmBundle($Selected, $PinnedRecord) {
    Write-Host "  npm 包需在 package 根目录包含同名 ZIP 资产：$($Selected.bundle)" -ForegroundColor DarkCyan
    $package = (Read-Host "  npm 包名（例如 @scope/emotion-model-c6）").Trim()
    $version = (Read-Host "  npm 版本（例如 1.0.0）").Trim()
    if (-not $package -or -not $version) { throw "npm 包名和版本都不能为空。" }
    $encoded = [uri]::EscapeDataString($package)
    $metadata = Invoke-RestMethod -Uri "https://registry.npmjs.org/$encoded/$version" -TimeoutSec 45
    if (-not $metadata.dist.tarball -or -not $metadata.dist.integrity) { throw "npm registry 未返回 tarball 地址和完整性信息。" }
    $staging = Join-Path $script:ModelRoot ".downloads"
    New-Item -ItemType Directory -Force -Path $staging | Out-Null
    $tarball = Join-Path $staging "$($Selected.bundle).tgz"
    $archive = Join-Path $staging "$($Selected.bundle).part"
    Write-Host "  正在下载 npm tarball ……" -ForegroundColor Cyan
    Download-Https -Url $metadata.dist.tarball -Destination $tarball
    $expectedSri = ($metadata.dist.integrity -split '\s+' | Where-Object { $_ -like "sha512-*" } | Select-Object -First 1)
    if (-not $expectedSri) { throw "npm tarball 缺少 sha512 完整性值。" }
    $sha = [Security.Cryptography.SHA512]::Create()
    $stream = [IO.File]::OpenRead($tarball)
    try { $actualSri = "sha512-" + [Convert]::ToBase64String($sha.ComputeHash($stream)) }
    finally { $stream.Dispose(); $sha.Dispose() }
    if ($actualSri -ne $expectedSri) { throw "npm tarball SHA-512 校验失败。" }
    $extractor = Join-Path $runtimeRoot "extract_npm_model.py"
    $callArgs = @($script:PythonPrefix) + @($extractor, $tarball, $Selected.bundle, $archive, "--max-bytes", [string]$PinnedRecord.bytes)
    & $script:PythonExe @callArgs
    if ($LASTEXITCODE -ne 0) { throw "npm 包没有包含指定 ZIP。" }
    $remote = [pscustomobject]@{ bytes = $PinnedRecord.bytes; sha256 = $PinnedRecord.sha256 }
    Install-ModelArchive -ArchivePath $archive -ReleaseRecord $remote -PinnedRecord $PinnedRecord
    Finalize-DownloadedFiles -Archive $archive -ExtraFiles @($tarball)
}

function Add-DownloadedBundle {
    $manifest = Read-JsonFile -Path $manifestPath -Default $null
    if (-not $manifest) { throw "模型下载清单无法读取。" }
    $selected = Select-Bundle $manifest
    $pinned = $manifest.archives | Where-Object { $_.bundle -eq $selected.bundle } | Select-Object -First 1
    Write-Host ""
    Write-Host "  下载源" -ForegroundColor Cyan
    Write-Host "  [1] GitHub Release  ·  按 tag 资产清单校验 SHA-256" -ForegroundColor White
    Write-Host "  [2] npm Registry    ·  校验 npm tarball SHA-512" -ForegroundColor White
    $source = Read-Menu "选择来源" @("1", "2")
    if ($source -eq "1") { Add-GitHubBundle -Selected $selected -PinnedRecord $pinned }
    else { Add-NpmBundle -Selected $selected -PinnedRecord $pinned }
}

function Add-BundledClassic {
    $manifest = Read-JsonFile -Path $manifestPath -Default $null
    $record = $manifest.archives | Where-Object { $_.bundle -eq "classic_models.zip" } | Select-Object -First 1
    if (-not (Test-Path -LiteralPath $bundledArchive)) { throw "随包经典模型 ZIP 不存在。" }
    Write-Host "  随包模型为 B1、B2、M3、M4 C=1 / C=4，大小约 9.2 MB。" -ForegroundColor DarkCyan
    Install-ModelArchive -ArchivePath $bundledArchive -ReleaseRecord $record -PinnedRecord $record
}

function Select-ModelRoot {
    $saved = Read-JsonFile -Path $rootConfig -Default $null
    if (-not $saved -or -not $saved.path -or -not (Test-Path -LiteralPath $saved.path -PathType Container)) {
        $saved = Read-JsonFile -Path (Join-Path $legacyConfigRoot "model-root.json") -Default $saved
    }
    if ($saved -and $saved.path -and (Test-Path -LiteralPath $saved.path -PathType Container)) {
        $script:ModelRoot = [IO.Path]::GetFullPath([string]$saved.path)
        return
    }
    $default = Join-Path $appRoot "models"
    if ($Preview) {
        $script:ModelRoot = $default
        return
    }
    Write-Host "  请选择模型存储位置；权重不会写入 NPM 安装目录。" -ForegroundColor DarkCyan
    Write-Host "  默认：$default" -ForegroundColor DarkGray
    $chosen = (Read-Host "  绝对路径；回车使用默认位置").Trim().Trim('"')
    if ($chosen) { $script:ModelRoot = [IO.Path]::GetFullPath($chosen) }
    else { $script:ModelRoot = $default }
    New-Item -ItemType Directory -Force -Path $script:ModelRoot | Out-Null
    Write-JsonAtomic -Path $rootConfig -Value @{ path = $script:ModelRoot }
}

function Change-ModelRoot {
    $chosen = (Read-Host "  新模型目录绝对路径").Trim().Trim('"')
    if (-not $chosen) { return }
    if (-not [IO.Path]::IsPathRooted($chosen)) { throw "模型目录必须是绝对路径。" }
    $full = [IO.Path]::GetFullPath($chosen)
    New-Item -ItemType Directory -Force -Path $full | Out-Null
    $script:ModelRoot = $full
    Write-JsonAtomic -Path $rootConfig -Value @{ path = $full }
    Write-Host "  ✓ 模型存储目录已切换。" -ForegroundColor Green
}

function Test-Port([int]$Port) {
    $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
    $started = $false
    try { $probe.Start(); $started = $true; return $true }
    catch { return $false }
    finally { if ($started) { $probe.Stop() } }
}

function Select-WebApp([switch]$PreviewMenu) {
    Write-Host ""
    Write-Host "  选择网页界面" -ForegroundColor Cyan
    Write-Host "  [1] 经典版 · 轻量情绪分类界面（默认）" -ForegroundColor White
    Write-Host "  [2] 扩展版 · 决策路径、研究图表与架构展示" -ForegroundColor White
    if ($PreviewMenu) { return }
    switch (Read-Menu "网页界面编号 [回车 = 经典版，Q = 返回]" @("", "1", "2", "q")) {
        "2" { return "extension" }
        "q" { return "" }
        default { return "classic" }
    }
}

function Get-LocalServerProcess([int]$Port) {
    $listeners = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique)
    if ($listeners.Count -ne 1) { return }
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $($listeners[0])" -ErrorAction SilentlyContinue
    $serverPath = (Join-Path $runtimeRoot "server.py").Replace('/', '\')
    $commandLine = ([string]$processInfo.CommandLine).Replace('/', '\')
    if ($commandLine -match ('(?:^|\s)"?' + [regex]::Escape($serverPath) + '"?(?:\s|$)')) {
        return Get-Process -Id $listeners[0] -ErrorAction SilentlyContinue
    }
}

function Ensure-LocalApp([string]$WebApp) {
    $env:EMOTION_CLASSIFIER_MODEL_DIR = $script:ModelRoot
    $env:EMOTION_CLASSIFIER_MODEL_PATHS_FILE = $pathConfig
    $expectedKey = Invoke-Python @((Join-Path $runtimeRoot "cli_probe.py"), "instance-key", $runtimeRoot)
    if ($LASTEXITCODE -ne 0 -or $expectedKey -notmatch '^[0-9a-f]{20}$') {
        throw "Could not identify the local inference service with the selected Python."
    }
    $port = $null
    $firstFree = $null
    $previous = $null
    $previousPort = $null
    for ($candidatePort = 4173; $candidatePort -lt 4200; $candidatePort++) {
        if (Test-Port $candidatePort) {
            if ($null -eq $firstFree) { $firstFree = $candidatePort }
            continue
        }
        try { $health = Invoke-RestMethod -Uri "http://127.0.0.1:$candidatePort/api/health" -TimeoutSec 1 }
        catch { continue }
        $legacyService = [string]$health.service -match '^[A-Za-z0-9_-]+ local model inference$'
        if ($health.status -ne "ok" -or ($health.service -ne "Local emotion-classification service" -and -not $legacyService)) { continue }
        if ($health.instanceKey -eq $expectedKey -and $health.webApps -contains $WebApp) {
            Write-Host "  已复用本地推理服务。" -ForegroundColor DarkCyan
            return $candidatePort
        }
        if ($null -eq $previous) {
            $previous = Get-LocalServerProcess $candidatePort
            if ($previous) { $previousPort = $candidatePort }
        }
    }
    if ($previous) {
        Write-Host "  检测到旧的本地模型进程，正在安全重启以应用当前模型与配置……" -ForegroundColor DarkYellow
        Stop-Process -InputObject $previous -Force -ErrorAction Stop
        for ($attempt = 0; $attempt -lt 30 -and -not (Test-Port $previousPort); $attempt++) { Start-Sleep -Milliseconds 200 }
        if (-not (Test-Port $previousPort)) { throw "The previous local server still holds port $previousPort. Close it and retry." }
        $port = $previousPort
    } else {
        $port = $firstFree
    }
    if ($null -eq $port) { throw "4173–4199 均被占用，请关闭其他本地服务后重试。" }
    Write-Host "  正在启动 localhost 推理服务……" -ForegroundColor Cyan
    & (Join-Path $appRoot "run-local.ps1") -Python $script:PythonRunPath -ModelDirectory $script:ModelRoot -Port $port -WebApp $WebApp
    return $port
}

function Start-LocalApp($Models, [string]$WebApp) {
    if ($WebApp -eq "extension" -and -not ($Models | Where-Object { $_.id -eq "extension_9460" -and $_.ready })) {
        Write-Host "  如需体验 94.60% 模型，请在模型菜单安装扩展包。研究界面也可使用已安装的其他模型。" -ForegroundColor Yellow
    }
    $pageRelativePath = if ($WebApp -eq "classic") { "classic_webapp/index.html" } else { "index.html" }
    if (-not (Test-Path -LiteralPath (Join-Path $runtimeRoot $pageRelativePath) -PathType Leaf)) {
        throw "界面文件缺失；请完整解压 App ZIP。"
    }
    $mutex = [Threading.Mutex]::new($false, "Local\EmotionClassifierLauncher")
    $locked = $false
    try {
        try { $locked = $mutex.WaitOne(20000) }
        catch [Threading.AbandonedMutexException] { $locked = $true }
        if (-not $locked) { throw "另一窗口仍在启动本地服务，请稍后重试。" }
        $port = Ensure-LocalApp $WebApp
    } finally {
        if ($locked) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }
    $url = "http://127.0.0.1:$port/$WebApp/"
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 3
    $webAppName = if ($WebApp -eq "classic") { "Classic Web App" } else { "Extension Web App" }
    Write-Host ""
    Write-Host "  ╭────────────────────────────────────────────────────────────────────╮" -ForegroundColor Green
    Write-SuccessRow "✓ 初始化成功"
    Write-SuccessRow "网页界面  $webAppName"
    Write-SuccessRow ("本地端口  {0}" -f $url)
    Write-SuccessRow ("可用模型  {0} / {1}" -f $health.availableModels, $health.totalModels)
    Write-Host "  ╰────────────────────────────────────────────────────────────────────╯" -ForegroundColor Green
    Write-Host "  URL 可在支持的终端中 Ctrl+单击；服务只监听 127.0.0.1。" -ForegroundColor Gray
    if ((Read-Menu "现在自动打开浏览器？ [Y/N]" @("y", "n")) -eq "y") { Start-Process $url }
    return $true
}

function Show-Menu($Models, [switch]$PreviewMenu) {
    $ready = @($Models | Where-Object ready)
    Write-Banner
    Write-Host "  初始化摘要" -ForegroundColor Cyan
    Write-Rule
    Write-Host ("  Python        ✓ {0}" -f $script:PythonVersion) -ForegroundColor Green
    if ($script:Stack -and $script:Stack.missing.Count -eq 0 -and $script:Stack.incompatible.Count -eq 0) {
        Write-Host ("  PyTorch        ✓ 已安装 {0}" -f $script:Stack.torch) -ForegroundColor Green
        Write-Host ("  推理库         ✓ Transformers {0}   ·   scikit-learn {1}" -f $script:Stack.transformers, $script:Stack.sklearn) -ForegroundColor Green
        if ($Preview) {
            $runtimeCheck = if ($script:Language -eq "zh") { "  运行时 DLL    ! 预览模式，尚未检测" } else { "  Runtime DLL    ! previewed; not checked" }
            Write-Host $runtimeCheck -ForegroundColor DarkYellow
        }
    } elseif ($script:Stack) {
        $torchState = if ($script:Stack.missing -contains "torch") { "missing / version mismatch" } else { "installed" }
        if ($script:Language -eq "zh") {
            $libraryState = "缺失或版本不符"
            Write-Host ("  PyTorch        ! {0} ({1})" -f "未安装或版本不符", $script:Stack.torch) -ForegroundColor Yellow
            Write-Host ("  推理库         ! {0}：{1}" -f $libraryState, ($script:Stack.missing -join ", ")) -ForegroundColor Yellow
        } else {
            Write-Host ("  PyTorch        ! {0} ({1})" -f $torchState, $script:Stack.torch) -ForegroundColor Yellow
            Write-Host ("  Inference libs ! missing / incompatible: {0}" -f ($script:Stack.missing -join ", ")) -ForegroundColor Yellow
        }
    } elseif ($script:NeuralReady -and -not $Preview) { Write-Host "  推理库         ! 正在检查 torch DLL 加载状态" -ForegroundColor Yellow }
    else { Write-Host "  推理库         ! 安装步骤已预览，尚未执行" -ForegroundColor Yellow }
    if (-not $script:NeuralReady) { Write-Host "  推理模式       ! 当前仅开放经典 CPU 模型；页面文件/DLL 问题修复后可重新初始化神经网络模型。" -ForegroundColor Yellow }
    Write-Host ("  本地模型       {0} / {1} 个入口已就绪" -f $ready.Count, $Models.Count) -ForegroundColor $(if ($ready.Count) { "Green" } else { "Yellow" })
    Write-Host ("  模型目录       {0}" -f $script:ModelRoot) -ForegroundColor DarkGray
    Write-Rule
    if ($ready.Count -gt 0) {
        Write-Host "  [1] 启动本地 App" -ForegroundColor White
        Write-Host "  [2] 绑定本机模型的绝对路径（不复制权重）" -ForegroundColor White
        Write-Host "  [3] 下载模型（GitHub Release / npm）" -ForegroundColor White
        Write-Host "  [4] 一键下载全部基础模型与扩展（GitHub Release，约 4.9 GiB）" -ForegroundColor White
        Write-Host "  [5] 使用随包经典模型（B1 / B2 / M3 / M4）" -ForegroundColor White
        Write-Host "  [6] 更改模型存储目录" -ForegroundColor White
        Write-Host "  [7] 下载并安装 94.60% 多分支扩展（需要 C6 与 E1 基座）" -ForegroundColor White
        Write-Host "  [Q] 退出" -ForegroundColor DarkGray
        if ($PreviewMenu) { return "" }
        return Read-Menu "选择操作" @("1", "2", "3", "4", "5", "6", "7", "q")
    }
    Write-Host "  尚未检测到模型，请选择初始化来源：" -ForegroundColor Yellow
    Write-Host "  [1] 使用本机其他目录中的模型（输入绝对路径）" -ForegroundColor White
    Write-Host "  [2] 下载模型（GitHub Release / npm）" -ForegroundColor White
    Write-Host "  [3] 一键下载全部基础模型与扩展（GitHub Release，约 4.9 GiB）" -ForegroundColor White
    Write-Host "  [4] 使用随包经典模型（9.2 MB）" -ForegroundColor White
    Write-Host "  [5] 更改模型存储目录" -ForegroundColor White
    Write-Host "  [6] 下载并安装 94.60% 多分支扩展（需要 C6 与 E1 基座）" -ForegroundColor White
    Write-Host "  [Q] 退出" -ForegroundColor DarkGray
    if ($PreviewMenu) { return "" }
    return Read-Menu "选择操作" @("1", "2", "3", "4", "5", "6", "q")
}

try {
    Select-UiLanguage
    Write-Banner
    if (-not (Ensure-Python)) { exit 1 }
    if (-not (Ensure-InferenceLibraries)) { Write-Host "  初始化已取消。" -ForegroundColor Yellow; exit 1 }
    Select-ModelRoot
    $env:EMOTION_CLASSIFIER_MODEL_PATHS_FILE = $pathConfig
    $env:EMOTION_CLASSIFIER_APP_ROOT = $appRoot
    $env:EMOTION_CLASSIFIER_MODEL_DIR = $script:ModelRoot

    if ($Preview) {
        Write-Step "3/4" "检查本机模型目录"
        $models = Get-ModelInventory
        Show-Models $models
        Write-Host "  [预览模式] 以下仅展示菜单；未下载、解压、绑定或启动任何服务。" -ForegroundColor DarkYellow
        Show-Menu $models -PreviewMenu | Out-Null
        Select-WebApp -PreviewMenu
        exit 0
    }

    while ($true) {
        Write-Step "3/4" "检查本机模型目录"
        $models = Get-ModelInventory
        $choice = Show-Menu $models
        try {
            if ($models.Count -and ($models | Where-Object ready).Count -gt 0) {
                switch ($choice) {
                    "1" {
                        $webApp = Select-WebApp
                        if ($webApp) {
                            Write-Step "4/4" "启动本地端口"
                            if (Start-LocalApp $models $webApp) { exit 0 }
                        }
                    }
                    "2" { Add-LocalPath $models }
                    "3" { Add-DownloadedBundle }
                    "4" { Add-AllGitHubBundles }
                    "5" { Add-BundledClassic }
                    "6" { Change-ModelRoot }
                    "7" { Add-ExtensionBundle }
                    "q" { exit 0 }
                }
            } else {
                switch ($choice) {
                    "1" { Add-LocalPath $models }
                    "2" { Add-DownloadedBundle }
                    "3" { Add-AllGitHubBundles }
                    "4" { Add-BundledClassic }
                    "5" { Change-ModelRoot }
                    "6" { Add-ExtensionBundle }
                    "q" { exit 0 }
                }
            }
        } catch {
            Write-Host ""
            Write-Host "  操作未完成：$($_.Exception.Message)" -ForegroundColor Red
            Write-Host "  现有模型与本机路径配置未覆盖。" -ForegroundColor DarkGray
        }
        Write-Host ""
    }
} catch {
    Write-Host ""
    Write-Host "  初始化失败：$($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
