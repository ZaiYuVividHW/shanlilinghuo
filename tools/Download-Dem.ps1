[CmdletBinding()]
param(
    [ValidateSet('Menu','Status','Missing','All','StatusAll')]
    [string]$Mode = 'Menu'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'Continue'
$worker = Join-Path $PSScriptRoot 'download.py'
$python = (Get-Command python.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
Write-Host ''
Write-Host '  山里灵活    京津冀高程下载' -ForegroundColor Cyan
Write-Host '  每次只下载一张，校验后间隔 5 秒。Ctrl+C 暂停，重开续传。'
Write-Host ''
if ($Mode -eq 'Menu') {
    Write-Host '  1    仅补原试包缺的 6 张陆地图'
    Write-Host '  2    补齐全部 30 米原图'
    Write-Host '  3    离线检查原试包缺的 6 张陆地图'
    Write-Host '  4    离线检查全部原图'
    Write-Host '  0    退出'
    do {
        $choice = Read-Host '请选择，直接回车只查缺图'
    } while ($choice -notin @('', '0','1','2','3','4'))
    switch ($choice) {
        '0' {exit 0}
        '1' {$Mode='Missing'}
        '2' {$Mode='All'}
        '4' {$Mode='StatusAll'}
        default {$Mode='Status'}
    }
}
$workerArgs = @('-u', $worker, '--events')
if ($Mode -in @('All','StatusAll')) {$workerArgs += '--all'}
if ($Mode -in @('Status','StatusAll')) {
    $workerArgs += '--status'
    Write-Host '  仅检查本地文件，不会联网。' -ForegroundColor Cyan
}
$activity = '京津冀高程队列'
$exitCode = 1
try {
    & $python @workerArgs | ForEach-Object {
        $entry = ConvertFrom-Json -InputObject $_
        $msg = $entry.message
        $closed = $entry.kind -in @('done','skip','missing','pending','summary')
        $count = if ($closed) {[int]$entry.i} else {[Math]::Max(0,([int]$entry.i - 1))}
        if ($entry.total -gt 0) {
            $overall = [int][Math]::Floor(100.0 * $count / $entry.total)
            Write-Progress -Id 1 -Activity $activity -Status "已处理 $count / $($entry.total)  ·  $($entry.tile)" -PercentComplete $overall
        }
        $title = "图幅  $($entry.tile)"
        if ($closed) {
            Write-Progress -Id 2 -ParentId 1 -Activity $title -Completed
        } elseif ($entry.kind -ne 'error') {
            $desc = if ($entry.kind -eq 'connect') {'正在连接数据源'} else {$msg}
            $pc = if ($entry.kind -in @('progress','wait')) {[int]$entry.percent} else {-1}
            Write-Progress -Id 2 -ParentId 1 -Activity $title -Status $desc -PercentComplete $pc
        }
        switch ($entry.kind) {
            'start'   {Write-Host $msg -ForegroundColor Cyan}
            'wait'    {if ($entry.percent -eq 0) {Write-Host $msg -ForegroundColor DarkGray}}
            'connect' {Write-Host "  $($msg.Split('·')[0])"}
            'done'    {Write-Host "  $msg" -ForegroundColor Green}
            'skip'    {Write-Host "  $msg" -ForegroundColor Green}
            'missing' {Write-Host "  $msg" -ForegroundColor Yellow}
            'pending' {Write-Host "  $msg" -ForegroundColor Yellow}
            'summary' {Write-Host ''; Write-Host $msg -ForegroundColor Cyan}
            'error'   {Write-Host $msg -ForegroundColor Red}
        }
    }
    $exitCode = $LASTEXITCODE
} finally {
    Write-Progress -Id 2 -ParentId 1 -Activity '图幅' -Completed
    Write-Progress -Id 1 -Activity $activity -Completed
}
if ($Mode -in @('All','Missing')) {
    Write-Host '文件与下载记录位于 项目的 DEM 目录。下载不会改变正在使用的地图。'
}
exit $exitCode
