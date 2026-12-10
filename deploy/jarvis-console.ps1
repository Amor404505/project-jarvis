param(
    [switch]$NoSingleInstanceCheck
)

$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

. (Join-Path $PSScriptRoot "console-lib.ps1")

$rootDir = Split-Path -Parent $PSScriptRoot
$logsDir = Join-Path $rootDir "logs"
if (-not (Test-Path $logsDir)) {
    New-Item -ItemType Directory -Path $logsDir -Force | Out-Null
}
$consoleLogPath = Join-Path $logsDir "console-ops.log"
$startScriptPath = Join-Path $PSScriptRoot "start-dev.ps1"
$stopScriptPath = Join-Path $PSScriptRoot "stop-dev.ps1"

$appMutex = $null
$ownsMutex = $false
if (-not $NoSingleInstanceCheck) {
    $createdNew = $false
    $appMutex = New-Object System.Threading.Mutex($true, "Local\ProjectJarvisDevConsole", [ref]$createdNew)
    $ownsMutex = $createdNew
    if (-not $createdNew) {
        [System.Windows.Forms.MessageBox]::Show(
            "Project JARVIS 开发控制台已在运行中，请查看任务栏或桌面窗口。",
            "Project JARVIS 开发控制台",
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Information
        ) | Out-Null
        if ($appMutex) { $appMutex.Dispose() }
        return
    }
}

$script:CurrentActionProcess = $null
$script:CurrentActionType = ""
$script:StartTriggeredAt = [datetime]::MinValue
$script:LastStartError = ""
$script:IsRefreshing = $false

function Write-ConsoleOpsLog {
    param([string]$Message)
    $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Message
    $utf8Bom = New-Object System.Text.UTF8Encoding($true)
    $dir = Split-Path -Parent $consoleLogPath
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    [System.IO.File]::AppendAllText($consoleLogPath, $line + [Environment]::NewLine, $utf8Bom)
}

function Start-BackgroundScriptAction {
    param(
        [ValidateSet("start", "stop")]
        [string]$ActionType,
        [string]$ScriptPath,
        [hashtable]$ScriptParams = @{}
    )

    if ($script:CurrentActionProcess -and (-not $script:CurrentActionProcess.HasExited)) {
        [System.Windows.Forms.MessageBox]::Show(
            "当前已有操作正在执行中，请等待其完成后再试。",
            "提示",
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Warning
        ) | Out-Null
        return
    }

    $paramDesc = ($ScriptParams.GetEnumerator() | ForEach-Object { "-$($_.Key)=$($_.Value)" }) -join ' '
    $script:CurrentActionType = $ActionType
    if ($ActionType -eq "start") {
        $script:StartTriggeredAt = Get-Date
        $script:LastStartError = ""
        Write-ConsoleOpsLog "=== 触发【启动项目】($paramDesc) ==="
    } else {
        $script:StartTriggeredAt = [datetime]::MinValue
        $script:LastStartError = ""
        Write-ConsoleOpsLog "=== 触发【停止项目】 ==="
    }

    $hashPairs = @()
    foreach ($entry in $ScriptParams.GetEnumerator()) {
        $k = [string]$entry.Key
        $v = $entry.Value
        $valExpr = if ($v -is [bool]) {
            if ($v) { '$true' } else { '$false' }
        } elseif ($v -is [int] -or $v -is [long]) {
            "$v"
        } else {
            "'" + ([string]$v).Replace("'", "''") + "'"
        }
        $hashPairs += "$k = $valExpr"
    }
    $paramsHashExpr = "@{ " + ($hashPairs -join "; ") + " }"
    $escapedScript = $ScriptPath.Replace("'", "''")
    $escapedLog = $consoleLogPath.Replace("'", "''")

    $childCommand = @"
`$ErrorActionPreference = 'Stop'
`$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
`$targetScript = '$escapedScript'
`$targetLog = '$escapedLog'
`$targetParams = $paramsHashExpr
try {
    & `$targetScript @targetParams *>&1 | ForEach-Object {
        `$text = if (`$_ -is [System.Management.Automation.ErrorRecord]) {
            '[ERROR] ' + `$_.Exception.Message
        } else {
            `$_.ToString()
        }
        `$line = '[{0}] {1}' -f (Get-Date -Format 'HH:mm:ss'), `$text
        [System.IO.File]::AppendAllText(`$targetLog, `$line + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding(`$true)))
    }
    if (`$LASTEXITCODE -and `$LASTEXITCODE -ne 0) {
        exit `$LASTEXITCODE
    }
    exit 0
} catch {
    `$errLine = '[{0}] [ERROR] {1}' -f (Get-Date -Format 'HH:mm:ss'), `$_.Exception.Message
    [System.IO.File]::AppendAllText(`$targetLog, `$errLine + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding(`$true)))
    exit 1
}
"@

    $bytes = [System.Text.Encoding]::Unicode.GetBytes($childCommand)
    $encoded = [Convert]::ToBase64String($bytes)

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
    $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand $encoded"
    $psi.WorkingDirectory = $rootDir
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    [void]$proc.Start()
    $script:CurrentActionProcess = $proc

    $btnStart.Enabled = $false
    $btnStop.Enabled = $false
    if ($ActionType -eq "start") {
        $lblActionState.Text = "正在启动 JARVIS 各服务并检查就绪状态，请稍候..."
        $lblActionState.ForeColor = [System.Drawing.Color]::FromArgb(180, 100, 0)
    } else {
        $lblActionState.Text = "正在安全停止 JARVIS 服务（不影响 MySQL84 与其他程序）..."
        $lblActionState.ForeColor = [System.Drawing.Color]::FromArgb(180, 100, 0)
    }
    Update-ConsoleView
}

# 构建主窗体
$form = New-Object System.Windows.Forms.Form
$form.Text = "Project JARVIS 开发控制台"
$form.Size = New-Object System.Drawing.Size(980, 710)
$form.MinimumSize = New-Object System.Drawing.Size(940, 620)
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.Font = New-Object System.Drawing.Font("Microsoft YaHei UI", 9.5)
$form.BackColor = [System.Drawing.Color]::FromArgb(246, 248, 251)

# 顶部标题与操作栏
$topPanel = New-Object System.Windows.Forms.Panel
$topPanel.Dock = [System.Windows.Forms.DockStyle]::Top
$topPanel.Height = 112
$topPanel.BackColor = [System.Drawing.Color]::White
$topPanel.Padding = New-Object System.Windows.Forms.Padding(16, 12, 16, 8)
$form.Controls.Add($topPanel)

$lblTitle = New-Object System.Windows.Forms.Label
$lblTitle.Text = "Project JARVIS 本地开发控制台"
$lblTitle.Font = New-Object System.Drawing.Font("Microsoft YaHei UI", 13, [System.Drawing.FontStyle]::Bold)
$lblTitle.ForeColor = [System.Drawing.Color]::FromArgb(24, 38, 60)
$lblTitle.Location = New-Object System.Drawing.Point(16, 10)
$lblTitle.AutoSize = $true
$topPanel.Controls.Add($lblTitle)

$lblPathInfo = New-Object System.Windows.Forms.Label
$lblPathInfo.Text = "项目目录: $rootDir    |    Web 地址: http://127.0.0.1:5173"
$lblPathInfo.ForeColor = [System.Drawing.Color]::FromArgb(95, 108, 125)
$lblPathInfo.Location = New-Object System.Drawing.Point(18, 38)
$lblPathInfo.AutoSize = $true
$topPanel.Controls.Add($lblPathInfo)

$btnStart = New-Object System.Windows.Forms.Button
$btnStart.Text = "启动项目"
$btnStart.Location = New-Object System.Drawing.Point(16, 66)
$btnStart.Size = New-Object System.Drawing.Size(108, 32)
$btnStart.BackColor = [System.Drawing.Color]::FromArgb(25, 118, 210)
$btnStart.ForeColor = [System.Drawing.Color]::White
$btnStart.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnStart.FlatAppearance.BorderSize = 0
$topPanel.Controls.Add($btnStart)

$btnStop = New-Object System.Windows.Forms.Button
$btnStop.Text = "停止项目"
$btnStop.Location = New-Object System.Drawing.Point(134, 66)
$btnStop.Size = New-Object System.Drawing.Size(108, 32)
$btnStop.BackColor = [System.Drawing.Color]::FromArgb(211, 47, 47)
$btnStop.ForeColor = [System.Drawing.Color]::White
$btnStop.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnStop.FlatAppearance.BorderSize = 0
$topPanel.Controls.Add($btnStop)

$btnRefresh = New-Object System.Windows.Forms.Button
$btnRefresh.Text = "刷新状态"
$btnRefresh.Location = New-Object System.Drawing.Point(252, 66)
$btnRefresh.Size = New-Object System.Drawing.Size(96, 32)
$btnRefresh.BackColor = [System.Drawing.Color]::FromArgb(240, 243, 248)
$btnRefresh.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$topPanel.Controls.Add($btnRefresh)

$btnOpenWeb = New-Object System.Windows.Forms.Button
$btnOpenWeb.Text = "打开 JARVIS 网页"
$btnOpenWeb.Location = New-Object System.Drawing.Point(362, 66)
$btnOpenWeb.Size = New-Object System.Drawing.Size(136, 32)
$btnOpenWeb.BackColor = [System.Drawing.Color]::FromArgb(240, 243, 248)
$btnOpenWeb.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$topPanel.Controls.Add($btnOpenWeb)

$btnOpenRoot = New-Object System.Windows.Forms.Button
$btnOpenRoot.Text = "打开项目目录"
$btnOpenRoot.Location = New-Object System.Drawing.Point(508, 66)
$btnOpenRoot.Size = New-Object System.Drawing.Size(112, 32)
$btnOpenRoot.BackColor = [System.Drawing.Color]::FromArgb(240, 243, 248)
$btnOpenRoot.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$topPanel.Controls.Add($btnOpenRoot)

$chkOpenBrowser = New-Object System.Windows.Forms.CheckBox
$chkOpenBrowser.Text = "启动后自动打开网页"
$chkOpenBrowser.Checked = $true
$chkOpenBrowser.AutoSize = $true
$chkOpenBrowser.Location = New-Object System.Drawing.Point(638, 72)
$topPanel.Controls.Add($chkOpenBrowser)

$chkAutoRefresh = New-Object System.Windows.Forms.CheckBox
$chkAutoRefresh.Text = "自动刷新 (2秒)"
$chkAutoRefresh.Checked = $true
$chkAutoRefresh.AutoSize = $true
$chkAutoRefresh.Location = New-Object System.Drawing.Point(800, 72)
$topPanel.Controls.Add($chkAutoRefresh)

# 主内容区容器
$mainPanel = New-Object System.Windows.Forms.Panel
$mainPanel.Dock = [System.Windows.Forms.DockStyle]::Fill
$mainPanel.Padding = New-Object System.Windows.Forms.Padding(16, 10, 16, 12)
$form.Controls.Add($mainPanel)
$mainPanel.BringToFront()

# 服务状态组
$grpStatus = New-Object System.Windows.Forms.GroupBox
$grpStatus.Text = "服务运行状态"
$grpStatus.Dock = [System.Windows.Forms.DockStyle]::Top
$grpStatus.Height = 200
$grpStatus.BackColor = [System.Drawing.Color]::White
$mainPanel.Controls.Add($grpStatus)

$lvServices = New-Object System.Windows.Forms.ListView
$lvServices.View = [System.Windows.Forms.View]::Details
$lvServices.FullRowSelect = $true
$lvServices.GridLines = $true
$lvServices.MultiSelect = $false
$lvServices.Location = New-Object System.Drawing.Point(12, 24)
$lvServices.Size = New-Object System.Drawing.Size(896, 118)
$lvServices.Anchor = "Top,Left,Right"
[void]$lvServices.Columns.Add("服务名称", 175)
[void]$lvServices.Columns.Add("端口", 68)
[void]$lvServices.Columns.Add("运行状态", 98)
[void]$lvServices.Columns.Add("PID", 78)
[void]$lvServices.Columns.Add("状态详情", 235)
[void]$lvServices.Columns.Add("日志/异常提示", 230)
$grpStatus.Controls.Add($lvServices)

$lblMysql = New-Object System.Windows.Forms.Label
$lblMysql.Text = "基础依赖 MySQL84: 检测中..."
$lblMysql.Location = New-Object System.Drawing.Point(14, 150)
$lblMysql.Size = New-Object System.Drawing.Size(340, 22)
$lblMysql.ForeColor = [System.Drawing.Color]::FromArgb(70, 80, 95)
$grpStatus.Controls.Add($lblMysql)

$lblLastChecked = New-Object System.Windows.Forms.Label
$lblLastChecked.Text = "最近刷新: --"
$lblLastChecked.Location = New-Object System.Drawing.Point(680, 150)
$lblLastChecked.Size = New-Object System.Drawing.Size(228, 22)
$lblLastChecked.TextAlign = [System.Drawing.ContentAlignment]::MiddleRight
$lblLastChecked.Anchor = "Top,Right"
$lblLastChecked.ForeColor = [System.Drawing.Color]::FromArgb(95, 108, 125)
$grpStatus.Controls.Add($lblLastChecked)

$lblActionState = New-Object System.Windows.Forms.Label
$lblActionState.Text = "就绪：点击【启动项目】或【刷新状态】查看实时情况。"
$lblActionState.Location = New-Object System.Drawing.Point(14, 174)
$lblActionState.Size = New-Object System.Drawing.Size(894, 22)
$lblActionState.Anchor = "Top,Left,Right"
$lblActionState.ForeColor = [System.Drawing.Color]::FromArgb(30, 80, 140)
$grpStatus.Controls.Add($lblActionState)

# 日志与故障排查区
$grpLogs = New-Object System.Windows.Forms.GroupBox
$grpLogs.Text = "日志查看与故障排查"
$grpLogs.Dock = [System.Windows.Forms.DockStyle]::Fill
$grpLogs.BackColor = [System.Drawing.Color]::White
$mainPanel.Controls.Add($grpLogs)
$grpLogs.BringToFront()

$logToolbar = New-Object System.Windows.Forms.Panel
$logToolbar.Dock = [System.Windows.Forms.DockStyle]::Top
$logToolbar.Height = 44
$grpLogs.Controls.Add($logToolbar)

$lblSelectLog = New-Object System.Windows.Forms.Label
$lblSelectLog.Text = "日志文件:"
$lblSelectLog.Location = New-Object System.Drawing.Point(12, 13)
$lblSelectLog.AutoSize = $true
$logToolbar.Controls.Add($lblSelectLog)

$cmbLogFile = New-Object System.Windows.Forms.ComboBox
$cmbLogFile.DropDownStyle = [System.Windows.Forms.ComboBoxStyle]::DropDownList
$cmbLogFile.Location = New-Object System.Drawing.Point(82, 9)
$cmbLogFile.Size = New-Object System.Drawing.Size(340, 26)
$logToolbar.Controls.Add($cmbLogFile)

$logCatalog = @(
    @{ Label = "控制台操作日志 (logs\console-ops.log)"; Path = (Join-Path $logsDir "console-ops.log") },
    @{ Label = "AI Service 标准输出 (logs\ai-service.out.log)"; Path = (Join-Path $logsDir "ai-service.out.log") },
    @{ Label = "AI Service 错误日志 (logs\ai-service.err.log)"; Path = (Join-Path $logsDir "ai-service.err.log") },
    @{ Label = "Spring Boot 标准输出 (logs\server.out.log)"; Path = (Join-Path $logsDir "server.out.log") },
    @{ Label = "Spring Boot 错误日志 (logs\server.err.log)"; Path = (Join-Path $logsDir "server.err.log") },
    @{ Label = "Web 前端标准输出 (logs\web.out.log)"; Path = (Join-Path $logsDir "web.out.log") },
    @{ Label = "Web 前端错误日志 (logs\web.err.log)"; Path = (Join-Path $logsDir "web.err.log") }
)
foreach ($entry in $logCatalog) {
    [void]$cmbLogFile.Items.Add($entry.Label)
}
$cmbLogFile.SelectedIndex = 0

$btnRefreshLog = New-Object System.Windows.Forms.Button
$btnRefreshLog.Text = "刷新日志"
$btnRefreshLog.Location = New-Object System.Drawing.Point(434, 8)
$btnRefreshLog.Size = New-Object System.Drawing.Size(88, 28)
$btnRefreshLog.BackColor = [System.Drawing.Color]::FromArgb(240, 243, 248)
$btnRefreshLog.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$logToolbar.Controls.Add($btnRefreshLog)

$btnOpenLogNotepad = New-Object System.Windows.Forms.Button
$btnOpenLogNotepad.Text = "用记事本打开"
$btnOpenLogNotepad.Location = New-Object System.Drawing.Point(530, 8)
$btnOpenLogNotepad.Size = New-Object System.Drawing.Size(108, 28)
$btnOpenLogNotepad.BackColor = [System.Drawing.Color]::FromArgb(240, 243, 248)
$btnOpenLogNotepad.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$logToolbar.Controls.Add($btnOpenLogNotepad)

$btnOpenLogsDir = New-Object System.Windows.Forms.Button
$btnOpenLogsDir.Text = "打开 logs 目录"
$btnOpenLogsDir.Location = New-Object System.Drawing.Point(646, 8)
$btnOpenLogsDir.Size = New-Object System.Drawing.Size(112, 28)
$btnOpenLogsDir.BackColor = [System.Drawing.Color]::FromArgb(240, 243, 248)
$btnOpenLogsDir.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$logToolbar.Controls.Add($btnOpenLogsDir)

$txtLogPreview = New-Object System.Windows.Forms.TextBox
$txtLogPreview.Multiline = $true
$txtLogPreview.ReadOnly = $true
$txtLogPreview.ScrollBars = [System.Windows.Forms.ScrollBars]::Both
$txtLogPreview.WordWrap = $false
$txtLogPreview.Font = New-Object System.Drawing.Font("Consolas", 9.5)
$txtLogPreview.BackColor = [System.Drawing.Color]::FromArgb(24, 28, 34)
$txtLogPreview.ForeColor = [System.Drawing.Color]::FromArgb(228, 234, 242)
$txtLogPreview.Dock = [System.Windows.Forms.DockStyle]::Fill
$grpLogs.Controls.Add($txtLogPreview)
$txtLogPreview.BringToFront()

function Get-SelectedLogPath {
    $idx = $cmbLogFile.SelectedIndex
    if ($idx -lt 0 -or $idx -ge $logCatalog.Count) {
        return $consoleLogPath
    }
    return $logCatalog[$idx].Path
}

function Update-LogPreview {
    $path = Get-SelectedLogPath
    $nextText = ""
    if (-not (Test-Path $path)) {
        $nextText = "(当前尚无日志文件：$path)"
    } else {
        $content = Get-JarvisLogTail -FilePath $path -Lines 80
        if ([string]::IsNullOrWhiteSpace($content)) {
            $nextText = "(日志文件为空：$path)"
        } else {
            $nextText = $content -replace "`r?`n", "`r`n"
        }
    }
    if ($txtLogPreview.Text -ne $nextText) {
        $txtLogPreview.Text = $nextText
        $txtLogPreview.SelectionStart = $txtLogPreview.Text.Length
        $txtLogPreview.ScrollToCaret()
    }
}

function Update-ConsoleView {
    if ($script:IsRefreshing) { return }
    $script:IsRefreshing = $true
    try {
        # 1. 检查异步动作进程是否完成
        if ($script:CurrentActionProcess) {
            if ($script:CurrentActionProcess.HasExited) {
                $exitCode = $script:CurrentActionProcess.ExitCode
                $doneType = $script:CurrentActionType
                $script:CurrentActionProcess.Dispose()
                $script:CurrentActionProcess = $null
                $script:CurrentActionType = ""
                $btnStart.Enabled = $true
                $btnStop.Enabled = $true

                if ($doneType -eq "start") {
                    if ($exitCode -eq 0) {
                        $script:LastStartError = ""
                        $lblActionState.Text = "启动完成：请确认下方所有服务状态为【正常运行】。"
                        $lblActionState.ForeColor = [System.Drawing.Color]::FromArgb(22, 128, 57)
                    } else {
                        $tailErr = (Get-JarvisLogTail -FilePath $consoleLogPath -Lines 8)
                        $errMatch = ($tailErr -split "`r?`n" | Where-Object { $_ -match '\[ERROR\]|启动失败|被外部进程占用' } | Select-Object -Last 1)
                        if (-not $errMatch) {
                            $errMatch = "启动流程异常退出 (ExitCode=$exitCode)，请查看 logs\console-ops.log 与对应服务错误日志。"
                        }
                        $script:LastStartError = $errMatch
                        $lblActionState.Text = "启动异常：$errMatch"
                        $lblActionState.ForeColor = [System.Drawing.Color]::FromArgb(196, 30, 30)
                    }
                } elseif ($doneType -eq "stop") {
                    if ($exitCode -eq 0) {
                        $lblActionState.Text = "停止完成：JARVIS 相关服务已安全停止。"
                        $lblActionState.ForeColor = [System.Drawing.Color]::FromArgb(22, 128, 57)
                    } else {
                        $lblActionState.Text = "停止过程出现警告或异常 (ExitCode=$exitCode)，请查看控制台操作日志。"
                        $lblActionState.ForeColor = [System.Drawing.Color]::FromArgb(196, 30, 30)
                    }
                }
            }
        }

        $isStartingNow = ($script:CurrentActionProcess -ne $null) -and ($script:CurrentActionType -eq "start") -and (-not $script:CurrentActionProcess.HasExited)
        $snapshot = Get-JarvisServiceSnapshot -RootDir $rootDir -IsStarting:$isStartingNow -StartTriggeredAt $script:StartTriggeredAt -LastStartError $script:LastStartError

        $lvServices.BeginUpdate()
        $lvServices.Items.Clear()
        $abnormalNotes = @()
        foreach ($svc in $snapshot.Services) {
            $item = New-Object System.Windows.Forms.ListViewItem($svc.Name)
            [void]$item.SubItems.Add([string]$svc.Port)
            [void]$item.SubItems.Add([string]$svc.Status)
            $pidDisplay = if ($svc.Pid) { [string]$svc.Pid } else { "-" }
            [void]$item.SubItems.Add($pidDisplay)
            [void]$item.SubItems.Add([string]$svc.Detail)
            $hint = if ($svc.FailureReason) {
                $abnormalNotes += "$($svc.Name): $($svc.FailureReason) (日志: $($svc.ErrLog))"
                "$($svc.FailureReason) | $($svc.ErrLog)"
            } else {
                $svc.OutLog
            }
            [void]$item.SubItems.Add([string]$hint)

            switch ($svc.Status) {
                "正常运行" { $item.ForeColor = [System.Drawing.Color]::FromArgb(20, 122, 52) }
                "启动中"   { $item.ForeColor = [System.Drawing.Color]::FromArgb(180, 100, 0) }
                "启动异常" { $item.ForeColor = [System.Drawing.Color]::FromArgb(196, 30, 30) }
                default    { $item.ForeColor = [System.Drawing.Color]::FromArgb(100, 110, 125) }
            }
            [void]$lvServices.Items.Add($item)
        }
        $lvServices.EndUpdate()

        $lblMysql.Text = "基础依赖 MySQL84: $($snapshot.MysqlStatus)（停止项目不会关闭 MySQL）"
        $lblLastChecked.Text = "最近刷新: $($snapshot.CheckedAt)"

        if ((-not $script:CurrentActionProcess) -and ($abnormalNotes.Count -gt 0)) {
            $lblActionState.Text = "发现异常: " + ($abnormalNotes[0])
            $lblActionState.ForeColor = [System.Drawing.Color]::FromArgb(196, 30, 30)
        }

        Update-LogPreview
    } finally {
        $script:IsRefreshing = $false
    }
}

# 绑定事件
$btnStart.Add_Click({
    $paramsMap = @{
        WaitReady = $true
        TimeoutSeconds = 90
    }
    if ($chkOpenBrowser.Checked) {
        $paramsMap["OpenBrowser"] = $true
    }
    Start-BackgroundScriptAction -ActionType "start" -ScriptPath $startScriptPath -ScriptParams $paramsMap
})

$btnStop.Add_Click({
    Start-BackgroundScriptAction -ActionType "stop" -ScriptPath $stopScriptPath -ScriptParams @{}
})

$btnRefresh.Add_Click({
    Update-ConsoleView
})

$btnOpenWeb.Add_Click({
    try {
        Start-Process "http://127.0.0.1:5173" | Out-Null
    } catch {
        [System.Windows.Forms.MessageBox]::Show("无法打开浏览器：$($_.Exception.Message)", "错误", "OK", "Error") | Out-Null
    }
})

$btnOpenRoot.Add_Click({
    Start-Process "explorer.exe" "`"$rootDir`"" | Out-Null
})

$btnRefreshLog.Add_Click({
    Update-LogPreview
})

$cmbLogFile.Add_SelectedIndexChanged({
    Update-LogPreview
})

$btnOpenLogNotepad.Add_Click({
    $path = Get-SelectedLogPath
    if (Test-Path $path) {
        Start-Process "notepad.exe" "`"$path`"" | Out-Null
    } else {
        [System.Windows.Forms.MessageBox]::Show("日志文件尚未生成：$path", "提示", "OK", "Information") | Out-Null
    }
})

$btnOpenLogsDir.Add_Click({
    Start-Process "explorer.exe" "`"$logsDir`"" | Out-Null
})

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 2000
$timer.Add_Tick({
    if ($chkAutoRefresh.Checked -or ($script:CurrentActionProcess -ne $null)) {
        Update-ConsoleView
    }
})

$chkAutoRefresh.Add_CheckedChanged({
    if ($chkAutoRefresh.Checked) {
        $timer.Start()
    } else {
        if (-not $script:CurrentActionProcess) {
            $timer.Stop()
        }
    }
})

$form.Add_Shown({
    Update-ConsoleView
    $timer.Start()
})

$form.Add_FormClosing({
    $timer.Stop()
    $timer.Dispose()
    if ($script:CurrentActionProcess) {
        try { $script:CurrentActionProcess.Dispose() } catch {}
    }
})

try {
    [void][System.Windows.Forms.Application]::Run($form)
} finally {
    if ($appMutex) {
        if ($ownsMutex) {
            try { $appMutex.ReleaseMutex() | Out-Null } catch {}
        }
        $appMutex.Dispose()
    }
}
