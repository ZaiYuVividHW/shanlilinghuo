@echo off
cd /d "%~dp0.."
setlocal
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist build mkdir build
"%CSC%" /nologo /optimize+ /out:build\Icons.exe tools\Icons.cs || exit /b 1
build\Icons.exe || exit /b 1
"%CSC%" /nologo /codepage:65001 /optimize+ /target:winexe /win32icon:icons\A.ico /out:YanShan.exe tools\Viewer.cs || exit /b 1
