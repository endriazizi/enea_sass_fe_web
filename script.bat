@echo off
setlocal enabledelayedexpansion

REM ===============================================================
REM  Export SRC Tree + Code (Markdown)
REM  OS: Windows (CMD). Richiede PowerShell (già in Win 10/11).
REM
REM  Funzioni:
REM   - Tree completo della cartella SRC
REM   - Dump di TUTTI i file in SRC con percorso + contenuto
REM   - Inclusione file extra (es. package.json;angular.json)
REM   - Esclusione per pattern (wildcard: *.spec.ts;**\__snapshots__\**;*.map)
REM   - Parametri CLI + variabili d’ambiente
REM ===============================================================

REM ======== DEFAULTS ========
if not defined ROOT set "ROOT=%CD%"
if not defined SRC set "SRC=%ROOT%\src"
for /f %%I in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd_HHmmss"') do set "TS=%%I"
if not defined OUT set "OUT=%ROOT%\exports\src-export-%TS%.md"
if not defined INCLUDE_FILES set "INCLUDE_FILES="
if not defined EXCLUDE_PATTERNS set "EXCLUDE_PATTERNS="
if not defined CODEPAGE set "CODEPAGE=utf8"
if not defined DEBUG set "DEBUG=0"
if not defined DRYRUN set "DRYRUN=0"

REM ======== PARSING PARAMETRI CLI ========
REM Accetta /KEY=VAL o --key=val (case-insensitive sui nomi comuni)
for %%A in (%*) do (
  set "arg=%%~A"
  REM Normalizza prefisso: / o --
  if /I "!arg:~0,2!"=="--" set "arg=!arg:~2!"
  if /I "!arg:~0,1!"=="/"  set "arg=!arg:~1!"
  REM Se non contiene "=", salta
  echo "!arg!" | find "=" >NUL || (REM niente '=' -> ignora & goto :continueArg)
  for /f "tokens=1,2 delims==" %%K in ("!arg!") do (
    set "KEY=%%~K"
    set "VAL=%%~L"
    REM Normalizza KEY in maiuscolo per i match principali
    set "KEYU=!KEY!"
    for %%Z in (root src out include exclude codepage debug dryrun) do (
      if /I "!KEY!"=="%%Z" set "KEYU=%%Z"
    )
    if /I "!KEYU!"=="root"      set "ROOT=!VAL!"
    if /I "!KEYU!"=="src"       set "SRC=!VAL!"
    if /I "!KEYU!"=="out"       set "OUT=!VAL!"
    if /I "!KEYU!"=="include"   set "INCLUDE_FILES=!VAL!"
    if /I "!KEYU!"=="exclude"   set "EXCLUDE_PATTERNS=!VAL!"
    if /I "!KEYU!"=="codepage"  set "CODEPAGE=!VAL!"
    if /I "!KEYU!"=="debug"     set "DEBUG=!VAL!"
    if /I "!KEYU!"=="dryrun"    set "DRYRUN=!VAL!"
  )
  :continueArg
)

REM ======== CODEPAGE ========
if /I "%CODEPAGE%"=="utf8" (
  chcp 65001 >NUL
) else (
  REM fallback tipico in italiano (OEM 850)
  chcp 850 >NUL
)

REM ======== LOG INIZIALE ========
echo [INFO] ROOT              = %ROOT%
echo [INFO] SRC               = %SRC%
echo [INFO] OUT               = %OUT%
echo [INFO] INCLUDE_FILES     = %INCLUDE_FILES%
echo [INFO] EXCLUDE_PATTERNS  = %EXCLUDE_PATTERNS%
echo [INFO] CODEPAGE          = %CODEPAGE%
echo [INFO] DEBUG             = %DEBUG%
echo [INFO] DRYRUN            = %DRYRUN%

REM ======== CHECK SRC ========
if not exist "%SRC%" (
  echo [ERRORE] Cartella SRC non trovata: "%SRC%"
  echo          Imposta /SRC=... o lancia dalla root del progetto.
  exit /b 1
)

REM ======== PREP OUT DIR ========
for %%D in ("%OUT%") do set "OUT_DIR=%%~dpD"
if not exist "%OUT_DIR%" (
  if "%DRYRUN%"=="1" (
    echo [DRYRUN] mkdir "%OUT_DIR%"
  ) else (
    mkdir "%OUT_DIR%"
  )
)

REM ======== COSTRUISCO SCRIPT POWERSHELL TEMP ========
for /f %%I in ('powershell -NoProfile -Command "$([System.IO.Path]::GetTempFileName())"') do set "TMPRAW=%%I"
set "PS1=%TMPRAW:.tmp=.ps1%"
if exist "%PS1%" del /q "%PS1%" >NUL 2>&1

(
  echo $ErrorActionPreference = 'Stop'
  echo $DebugMode = "%DEBUG%" -eq "1"
  echo $DryRun    = "%DRYRUN%" -eq "1"
  echo $root      = Resolve-Path -LiteralPath "%ROOT%"
  echo $srcPath   = Resolve-Path -LiteralPath "%SRC%"
  echo $outFile   = "%OUT%"
  echo $include   = "%INCLUDE_FILES%"
  echo $exclude   = "%EXCLUDE_PATTERNS%"
  echo $now       = Get-Date
  echo
  echo if($DebugMode^) { Write-Host "[DEBUG] root=" $root "; srcPath=" $srcPath "; outFile=" $outFile "; include=" $include "; exclude=" $exclude }
  echo
  echo function Get-FenceByExt^[^[string]$ext^]^{ 
  echo ^  switch ($ext.ToLower()^) {
  echo ^    ".ts"   { "ts"; break }
  echo ^    ".tsx"  { "ts"; break }
  echo ^    ".js"   { "js"; break }
  echo ^    ".jsx"  { "js"; break }
  echo ^    ".html" { "html"; break }
  echo ^    ".scss" { "scss"; break }
  echo ^    ".sass" { "scss"; break }
  echo ^    ".css"  { "css"; break }
  echo ^    ".json" { "json"; break }
  echo ^    ".md"   { "md"; break }
  echo ^    ".yml"  { "yaml"; break }
  echo ^    ".yaml" { "yaml"; break }
  echo ^    ".sql"  { "sql"; break }
  echo ^    ".xml"  { "xml"; break }
  echo ^    default { "txt" }
  echo ^  }
  echo ^}
  echo
  echo if($DryRun^) { Write-Host "[DRYRUN] Non scrivero' su file. Mostro azioni." -ForegroundColor Yellow }
  echo
  echo if(-not $DryRun^) {
  echo ^  "# 🧾 EXPORT SRC" ^| Out-File -FilePath $outFile -Encoding utf8
  echo ^  "Generato: $now" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^  "" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^  "## 📁 Tree di $($srcPath.ProviderPath)" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^  '```text' ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo }
  echo
  echo $treeCmd = "cmd /c `"chcp 65001 ^>NUL ^& tree /F `"$($srcPath.ProviderPath)`"`""
  echo if($DebugMode^) { Write-Host "[DEBUG] Eseguo: " $treeCmd }
  echo $treeOut = ^& cmd /c "chcp 65001 ^>NUL ^& tree /F `"$($srcPath.ProviderPath)`""
  echo if($DryRun^) {
  echo ^  Write-Host "[DRYRUN] TREE su " $srcPath
  echo } else {
  echo ^  $treeOut ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^  '```' ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^  "" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^  "## 📦 File e contenuti (src)" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^  "" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo }
  echo
  echo $srcFull = $srcPath.ProviderPath
  echo $files = Get-ChildItem -Path $srcPath -Recurse -File ^| Sort-Object FullName
  echo
  echo # Applica esclusioni se presenti
  echo if($exclude -and $exclude.Trim() -ne "") {
  echo ^  $patterns = $exclude -split ';'
  echo ^  if($DebugMode^) { Write-Host "[DEBUG] EXCLUDE patterns:" ($patterns -join ", ") }
  echo ^  $files = $files ^| Where-Object {
  echo ^    $rel = $_.FullName.Substring($srcFull.Length)
  echo ^    if($rel.StartsWith("\")^) { $rel = $rel.Substring(1) }
  echo ^    $hit = $false
  echo ^    foreach($p in $patterns^) {
  echo ^      if($rel -like $p^) { $hit = $true; break }
  echo ^    }
  echo ^    -not $hit
  echo ^  }
  echo }
  echo
  echo foreach($f in $files^) {
  echo ^  $full = $f.FullName
  echo ^  $rel  = $full.Substring($srcFull.Length)
  echo ^  if($rel.StartsWith("\")^) { $rel = $rel.Substring(1) }
  echo ^  $fence = Get-FenceByExt $f.Extension
  echo ^  if($DryRun^) {
  echo ^    Write-Host "[DRYRUN] Dump: src\$rel"
  echo ^  } else {
  echo ^    "### FILE: src\$rel" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^    "```$fence" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^    try {
  echo ^      Get-Content -LiteralPath $full -Raw -Encoding utf8 ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^    } catch {
  echo ^      Get-Content -LiteralPath $full -Raw ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^    }
  echo ^    "```" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^    "" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^  }
  echo }
  echo
  echo # File extra opzionali
  echo if($include -and $include.Trim() -ne "") {
  echo ^  if(-not $DryRun^) {
  echo ^    "" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^    "## ➕ File extra" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^    "" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^  }
  echo ^  $inc = $include -split ';'
  echo ^  foreach($i in $inc^) {
  echo ^    $p = $i.Trim('" ^t')
  echo ^    if(-not [System.IO.Path]::IsPathRooted($p^)) { $p = Join-Path -Path $root -ChildPath $p }
  echo ^    if(Test-Path -LiteralPath $p^) {
  echo ^      $ext   = [System.IO.Path]::GetExtension($p)
  echo ^      $fence = Get-FenceByExt $ext
  echo ^      $disp  = (Resolve-Path -LiteralPath $p).ProviderPath
  echo ^      if($DryRun^) {
  echo ^        Write-Host "[DRYRUN] Extra: $disp"
  echo ^      } else {
  echo ^        "### FILE: $disp" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^        "```$fence" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^        try {
  echo ^          Get-Content -LiteralPath $p -Raw -Encoding utf8 ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^        } catch {
  echo ^          Get-Content -LiteralPath $p -Raw ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^        }
  echo ^        "```" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^        "" ^| Out-File -FilePath $outFile -Append -Encoding utf8
  echo ^      }
  echo ^    } else {
  echo ^      if(-not $DryRun^) { "⚠️ File non trovato: $p" ^| Out-File -FilePath $outFile -Append -Encoding utf8 }
  echo ^      if($DebugMode^) { Write-Host "[DEBUG] Extra NON trovato: $p" -ForegroundColor Yellow }
  echo ^    }
  echo ^  }
  echo }
  echo
  echo if(-not $DryRun^) { Write-Host ("✅ Fatto! File creato: `"{0}`"" -f $outFile) -ForegroundColor Green }
) > "%PS1%"

if "%DEBUG%"=="1" echo [DEBUG] Script temporaneo: %PS1%

REM ======== ESECUZIONE PS ========
if "%DRYRUN%"=="1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%"
)

set "ERR=%ERRORLEVEL%"
del /q "%PS1%" >NUL 2>&1

if not "%ERR%"=="0" (
  echo [ERRORE] Uscita con codice %ERR%
  exit /b %ERR%
)

if not "%DRYRUN%"=="1" echo ✅ Fatto! File creato: "%OUT%"
endlocal
exit /b 0
