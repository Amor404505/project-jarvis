# Project JARVIS 开发控制台公共辅助函数（Windows PowerShell 5.1）
# 仅负责本地开发运维状态检测、安全归属判定与日志读取，不涉及业务代码或数据库结构。

function Get-JarvisPortListeningPid {
    param([int]$Port)
    try {
        $listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
        $hasPort = $false
        foreach ($ep in $listeners) {
            if ($ep.Port -eq $Port) {
                $hasPort = $true
                break
            }
        }
        if (-not $hasPort) {
            return $null
        }
    } catch {}

    try {
        $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($conns) {
            foreach ($c in $conns) {
                if ($c.OwningProcess -and [int]$c.OwningProcess -gt 0) {
                    return [int]$c.OwningProcess
                }
            }
        }
    } catch {}

    try {
        $lines = netstat -ano | Select-String "LISTENING" | Select-String ":$Port\s"
        foreach ($line in $lines) {
            $parts = ($line.ToString().Trim() -split "\s+")
            if ($parts.Length -ge 5) {
                $pidVal = 0
                if ([int]::TryParse($parts[$parts.Length - 1], [ref]$pidVal) -and $pidVal -gt 0) {
                    return $pidVal
                }
            }
        }
    } catch {}

    return $null
}

function Test-IsJarvisOwnedProcess {
    param(
        [int]$ProcessId,
        [string]$RootDir
    )
    if ($ProcessId -le 0) { return $false }
    try {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction SilentlyContinue
        if (-not $proc) { return $false }
        $cmd = [string]$proc.CommandLine
        $exe = [string]$proc.ExecutablePath
        $normRoot = ([System.IO.Path]::GetFullPath($RootDir)).TrimEnd('\').ToLowerInvariant()
        $cmdLower = $cmd.ToLowerInvariant()
        $exeLower = $exe.ToLowerInvariant()

        if ($cmdLower.Contains($normRoot) -or $exeLower.Contains($normRoot)) {
            return $true
        }
        if ($cmdLower.Contains("com.jarvis.core.jarvisapplication") -or $cmdLower.Contains("jarvis-server")) {
            return $true
        }
        return $false
    } catch {
        return $false
    }
}

function Test-ProcessAlive {
    param([int]$ProcessId)
    if ($ProcessId -le 0) { return $false }
    try {
        $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
        return ($null -ne $p -and -not $p.HasExited)
    } catch {
        return $false
    }
}

function Read-JarvisPidMap {
    param([string]$RootDir)
    $pidFile = Join-Path $RootDir "logs\dev-pids.json"
    $map = @{ ai = 0; server = 0; web = 0 }
    if (Test-Path $pidFile) {
        try {
            $raw = Get-Content $pidFile -Raw -Encoding UTF8 | ConvertFrom-Json
            foreach ($k in @("ai", "server", "web")) {
                if ($raw.PSObject.Properties.Name -contains $k) {
                    $v = 0
                    if ([int]::TryParse([string]$raw.$k, [ref]$v)) {
                        $map[$k] = $v
                    }
                }
            }
        } catch {}
    }
    return $map
}

function Save-JarvisPidMap {
    param(
        [string]$RootDir,
        [hashtable]$PidMap
    )
    $logDir = Join-Path $RootDir "logs"
    New-Item -ItemType Directory -Force -Path $logDir | Out-Null
    $pidFile = Join-Path $logDir "dev-pids.json"
    $PidMap | ConvertTo-Json | Set-Content -Path $pidFile -Encoding UTF8
}

function Invoke-JarvisHttpProbe {
    param(
        [string]$Url,
        [int]$TimeoutMs = 1200
    )
    try {
        $req = [System.Net.HttpWebRequest]::Create($Url)
        $req.Method = "GET"
        $req.Timeout = $TimeoutMs
        $req.ReadWriteTimeout = $TimeoutMs
        $req.Proxy = $null
        $resp = $req.GetResponse()
        try {
            $code = [int]$resp.StatusCode
            $reader = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
            try {
                $body = $reader.ReadToEnd()
            } finally {
                $reader.Dispose()
            }
            return @{ Ok = ($code -ge 200 -and $code -lt 300); StatusCode = $code; Body = $body; Error = "" }
        } finally {
            $resp.Close()
        }
    } catch {
        return @{ Ok = $false; StatusCode = 0; Body = ""; Error = $_.Exception.Message }
    }
}

function Get-JarvisLogTail {
    param(
        [string]$FilePath,
        [int]$Lines = 30
    )
    if (-not (Test-Path $FilePath)) {
        return ""
    }
    try {
        $content = Get-Content -Path $FilePath -Tail $Lines -Encoding UTF8 -ErrorAction SilentlyContinue
        if ($null -eq $content) { return "" }
        return ($content -join "`r`n")
    } catch {
        return ""
    }
}

function Get-JarvisServiceSnapshot {
    param(
        [string]$RootDir,
        [bool]$IsStarting = $false,
        [Nullable[datetime]]$StartTriggeredAt = $null,
        [string]$LastStartError = ""
    )
    $logDir = Join-Path $RootDir "logs"
    $pidMap = Read-JarvisPidMap -RootDir $RootDir
    $inStartupWindow = $IsStarting -or ($null -ne $StartTriggeredAt -and $StartTriggeredAt -ne [datetime]::MinValue -and ((Get-Date) - $StartTriggeredAt).TotalSeconds -lt 45)

    $defs = @(
        @{
            Key = "ai"
            Name = "AI Service (FastAPI)"
            Port = 8001
            ProbeUrl = "http://127.0.0.1:8001/health"
            OutLog = Join-Path $logDir "ai-service.out.log"
            ErrLog = Join-Path $logDir "ai-service.err.log"
        },
        @{
            Key = "server"
            Name = "Spring Boot 主后端"
            Port = 8080
            ProbeUrl = "http://127.0.0.1:8080/api/health"
            OutLog = Join-Path $logDir "server.out.log"
            ErrLog = Join-Path $logDir "server.err.log"
        },
        @{
            Key = "web"
            Name = "Web 前端 (Vite)"
            Port = 5173
            ProbeUrl = "http://127.0.0.1:5173/"
            OutLog = Join-Path $logDir "web.out.log"
            ErrLog = Join-Path $logDir "web.err.log"
        }
    )

    $items = @()
    foreach ($d in $defs) {
        $key = $d.Key
        $port = [int]$d.Port
        $recordedPid = [int]$pidMap[$key]
        $recordedAlive = Test-ProcessAlive -ProcessId $recordedPid
        $listenPid = Get-JarvisPortListeningPid -Port $port
        $portOwned = if ($null -ne $listenPid) { Test-IsJarvisOwnedProcess -ProcessId $listenPid -RootDir $RootDir } else { $false }
        $displayPid = if ($null -ne $listenPid) { "$listenPid" } elseif ($recordedAlive) { "$recordedPid" } else { "-" }

        $probe = if ($null -ne $listenPid -and ($portOwned -or $recordedAlive)) {
            Invoke-JarvisHttpProbe -Url $d.ProbeUrl -TimeoutMs 1200
        } else {
            @{ Ok = $false; StatusCode = 0; Body = ""; Error = "" }
        }
        $status = "已停止"
        $detail = "未检测到监听端口与活跃进程"
        $failureReason = ""

        if ($null -ne $listenPid -and -not $portOwned -and -not $recordedAlive) {
            $status = "启动异常"
            $detail = "端口 $port 被外部进程占用 (PID $listenPid)"
            $failureReason = "端口 $port 正被项目外部进程 PID=$listenPid 占用（控制台绝不误杀外部程序）。请先关闭占用程序后再启动。"
        } elseif ($probe.Ok) {
            $status = "正常运行"
            $detail = "HTTP $($probe.StatusCode) 就绪"
            if ($key -eq "ai" -and $probe.Body) {
                try {
                    $j = $probe.Body | ConvertFrom-Json
                    if ($j.active_provider) {
                        $detail = "就绪 ($($j.active_provider)/$($j.active_model))"
                    }
                } catch {}
            } elseif ($key -eq "server" -and $probe.Body) {
                try {
                    $j = $probe.Body | ConvertFrom-Json
                    if ($j.aiService -and $j.aiService.status) {
                        $detail = "就绪 (aiService: $($j.aiService.status))"
                    }
                } catch {}
            } elseif ($key -eq "web") {
                $detail = "HTTP 200 可访问 (http://127.0.0.1:5173)"
            }
        } elseif ($recordedAlive -or ($null -ne $listenPid -and $portOwned) -or $IsStarting) {
            $status = "启动中"
            if ($null -ne $listenPid) {
                $detail = "端口 $port 已监听，等待健康接口就绪..."
            } elseif ($recordedAlive) {
                $detail = "进程 (PID $recordedPid) 正在初始化..."
            } else {
                $detail = "正在执行环境检查与进程拉起..."
            }
        } elseif ($recordedPid -gt 0 -and -not $recordedAlive) {
            $status = "启动异常"
            $errTail = Get-JarvisLogTail -FilePath $d.ErrLog -Lines 8
            if (-not $errTail) { $errTail = Get-JarvisLogTail -FilePath $d.OutLog -Lines 8 }
            $detail = "进程 (原 PID $recordedPid) 已意外退出"
            $failureReason = if ($errTail) { "进程已退出，日志摘要：`r`n$errTail" } else { "进程已退出，请查看日志：$($d.ErrLog)" }
        } elseif ($inStartupWindow -and $LastStartError) {
            $status = "启动异常"
            $detail = "启动过程报错"
            $failureReason = $LastStartError
        }

        $items += [PSCustomObject]@{
            Key = $key
            Name = $d.Name
            Port = $port
            Status = $status
            Pid = $displayPid
            Detail = $detail
            OutLog = $d.OutLog
            ErrLog = $d.ErrLog
            FailureReason = $failureReason
        }
    }

    $mysqlStatus = "未安装/未检测到"
    try {
        $mysqlSvc = Get-Service -Name "MySQL84" -ErrorAction SilentlyContinue
        if ($mysqlSvc) {
            $mysqlStatus = if ($mysqlSvc.Status -eq "Running") { "运行中 (只读监控)" } else { "$($mysqlSvc.Status)" }
        }
    } catch {}

    return [PSCustomObject]@{
        Services = $items
        MysqlStatus = $mysqlStatus
        CheckedAt = (Get-Date).ToString("HH:mm:ss")
    }
}
