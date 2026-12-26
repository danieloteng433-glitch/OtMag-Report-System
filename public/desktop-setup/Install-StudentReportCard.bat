@echo off
setlocal
pushd "%~dp0" >nul 2>&1
set "SCRIPT_DIR=%~dp0"
set "OTMAG_SCRIPT_DIR=%SCRIPT_DIR%"
set "OTMAG_PS_SCRIPT=%SCRIPT_DIR%Install-StudentReportCard.ps1"
if not exist "%OTMAG_PS_SCRIPT%" (
  echo Install-StudentReportCard.ps1 was not found in "%SCRIPT_DIR%".
  popd >nul 2>&1
  pause
  exit /b 1
)
set "PS_EXE="
if exist "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" (
  set "PS_EXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
) else (
  for %%P in (powershell.exe pwsh.exe) do (
    if not defined PS_EXE (
      where %%P >nul 2>&1 && set "PS_EXE=%%P"
    )
  )
)
if not defined PS_EXE (
  echo Windows PowerShell was not found on this computer.
  echo Please install Windows PowerShell / WMF and run this installer again.
  popd >nul 2>&1
  pause
  exit /b 1
)
"%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -Command "if (Get-Command Unblock-File -ErrorAction SilentlyContinue) { Get-ChildItem -LiteralPath $env:OTMAG_SCRIPT_DIR -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue }" >nul 2>&1
"%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -File "%OTMAG_PS_SCRIPT%"
if errorlevel 1 (
  echo.
  echo Retrying installer in direct script mode...
  "%PS_EXE%" -NoProfile -ExecutionPolicy Unrestricted -Command "& ([ScriptBlock]::Create([System.IO.File]::ReadAllText($env:OTMAG_PS_SCRIPT, [System.Text.Encoding]::UTF8)))"
)
if errorlevel 1 (
  echo.
  echo Installation did not complete. Check the message above.
  popd >nul 2>&1
  pause
  exit /b 1
)
popd >nul 2>&1
echo.
pause
