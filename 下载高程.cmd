@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
echo.
echo   山里灵活  0.7.1  京津冀高程下载
echo   每次只下 1 张，校验后间隔 5 秒。Ctrl+C 暂停，重开续传。
echo.
echo   1   仅补原试包缺的 6 张陆地图
echo   2   检查并补齐 39 张原图
echo   3   离线检查原试包缺的 6 张陆地图
echo   4   离线检查全部原图
echo   0   退出
echo.
set "DEM_MODE=%~1"
if /I "%DEM_MODE%"=="status" goto show
if /I "%DEM_MODE%"=="statusall" goto showall
choice /c 12340 /n /m "请选择 1 / 2 / 3 / 4 / 0: "
if errorlevel 5 exit /b 0
if errorlevel 4 goto showall
if errorlevel 3 goto show
if errorlevel 2 goto full
if errorlevel 1 goto missing
exit /b 0
:showall
set "DEM_ARGS=--all --status"
goto run
:show
set "DEM_ARGS=--status"
goto run
:full
set "DEM_ARGS=--all"
goto run
:missing
set "DEM_ARGS="
:run
powershell.exe -NoLogo -NoProfile -Command ^
  "$ErrorActionPreference='Stop'; $ProgressPreference='Continue';" ^
  "python.exe -u tools\download.py --events %DEM_ARGS% | ForEach-Object {" ^
  "$r=ConvertFrom-Json -InputObject $_; $msg=$r.message; $title='图幅 '+$r.tile;" ^
  "$closed=$r.kind -in @('done','skip','pending','missing','summary');" ^
  "$n=if($closed){$r.i}else{[Math]::Max(0,($r.i-1))};" ^
  "if($r.total -gt 0){Write-Progress -Id 1 -Activity '京津冀高程队列' -Status ('已处理 '+$n+' / '+$r.total+'    '+$r.tile) -PercentComplete ([Math]::Floor(100.0*$n/$r.total))};" ^
  "if($closed){Write-Progress -Id 2 -ParentId 1 -Activity $title -Completed}" ^
  "elseif($r.kind -in @('progress','wait')){Write-Progress -Id 2 -ParentId 1 -Activity $title -Status $msg -PercentComplete $r.percent}" ^
  "else{Write-Progress -Id 2 -ParentId 1 -Activity $title -Status $msg -PercentComplete -1};" ^
  "if($r.kind -eq 'progress'){return}; if($r.kind -eq 'wait' -and $r.percent -ne 0){return};" ^
  "$color=switch($r.kind){'error'{'Red'} 'done'{'Green'} 'skip'{'Green'} 'missing'{'Yellow'} 'pending'{'Yellow'} 'wait'{'Gray'} default{'Cyan'}};" ^
  "Write-Host $msg -ForegroundColor $color};" ^
  "$rc=$LASTEXITCODE;Write-Progress -Id 2 -ParentId 1 -Activity '图幅' -Completed;Write-Progress -Id 1 -Activity '京津冀高程队列' -Completed;exit $rc"
set "code=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %code%
