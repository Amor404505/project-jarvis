param(
    [string]$ModelId = "Systran/faster-whisper-small",
    [string]$Mirror = "https://hf-mirror.com",
    [string]$TargetDir = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($TargetDir)) {
    $TargetDir = Join-Path $root "ai-service\data\models\faster-whisper-small"
}

$pythonExe = Join-Path $root "ai-service\.venv\Scripts\python.exe"
if (-not (Test-Path $pythonExe)) {
    throw "未找到 Python 虚拟环境：$pythonExe"
}

New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
$env:HF_ENDPOINT = $Mirror

Write-Host "[JARVIS Voice Model Cache] 模型: $ModelId" -ForegroundColor Cyan
Write-Host "[JARVIS Voice Model Cache] 镜像: $Mirror" -ForegroundColor Cyan
Write-Host "[JARVIS Voice Model Cache] 本地缓存目录（不入 Git）: $TargetDir" -ForegroundColor Cyan

$pyScript = @"
import os
from pathlib import Path
try:
    from huggingface_hub import snapshot_download
except ImportError:
    raise SystemExit("缺少 huggingface_hub，请先安装 ai-service/requirements-voice.txt")

model_id = os.environ["JARVIS_DL_MODEL_ID"]
target_dir = Path(os.environ["JARVIS_DL_TARGET_DIR"])
path = snapshot_download(repo_id=model_id, local_dir=str(target_dir), local_dir_use_symlinks=False)
print("DOWNLOADED_TO:", path)
"@

$env:JARVIS_DL_MODEL_ID = $ModelId
$env:JARVIS_DL_TARGET_DIR = $TargetDir
& $pythonExe -c $pyScript
if ($LASTEXITCODE -ne 0) {
    throw "语音模型下载失败，请检查网络或尝试切换 -Mirror 参数。"
}
Write-Host "语音模型缓存完成，可在 .env 中设置 FASTER_WHISPER_MODEL=$TargetDir" -ForegroundColor Green
