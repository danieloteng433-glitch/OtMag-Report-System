$ErrorActionPreference = "Stop"

$scriptRoot = if ($PSScriptRoot) { $PSScriptRoot } elseif ($MyInvocation.MyCommand.Path) { Split-Path -Parent $MyInvocation.MyCommand.Path } elseif ($env:OTMAG_SCRIPT_DIR) { $env:OTMAG_SCRIPT_DIR.TrimEnd('\\', '/') } else { (Get-Location).Path }
$localAppDataDir = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } elseif ($env:APPDATA) { $env:APPDATA } else { [Environment]::GetFolderPath("LocalApplicationData") }
$roamingAppDataDir = if ($env:APPDATA) { $env:APPDATA } else { [Environment]::GetFolderPath("ApplicationData") }

function Join-SafePath {
    param([string]$BaseDir, [string]$ChildPath)
    if ([string]::IsNullOrEmpty($BaseDir) -or [string]::IsNullOrEmpty($ChildPath)) { return $null }
    return (Join-Path $BaseDir $ChildPath)
}

function Unblock-OtMagFile {
    param([string]$FilePath)
    if ([string]::IsNullOrEmpty($FilePath) -or (-not (Test-Path -LiteralPath $FilePath -PathType Leaf))) { return }
    try {
        if (Get-Command Unblock-File -ErrorAction SilentlyContinue) {
            Unblock-File -LiteralPath $FilePath -ErrorAction SilentlyContinue
        }
    } catch {
    }
}

$sourceFile = Join-SafePath $scriptRoot "Untitled-3.html"
if (-not (Test-Path -LiteralPath $sourceFile -PathType Leaf)) {
    throw "Untitled-3.html must be in the same folder as this installer."
}

$userHomeDir = $null
if ($env:USERNAME -and (Test-Path -LiteralPath ("C:\Users\" + $env:USERNAME) -PathType Container)) {
    $userHomeDir = "C:\Users\" + $env:USERNAME
} elseif ($env:USERPROFILE -and $env:USERPROFILE -like "C:\Users\*" -and (Test-Path -LiteralPath $env:USERPROFILE -PathType Container)) {
    $userHomeDir = $env:USERPROFILE
} elseif ($env:USERPROFILE -and (Test-Path -LiteralPath $env:USERPROFILE -PathType Container)) {
    $userHomeDir = $env:USERPROFILE
} elseif ($env:HOMEDRIVE -and $env:HOMEPATH -and (Test-Path -LiteralPath ($env:HOMEDRIVE + $env:HOMEPATH) -PathType Container)) {
    $userHomeDir = $env:HOMEDRIVE + $env:HOMEPATH
} else {
    $desktopFallback = [Environment]::GetFolderPath("Desktop")
    if ($desktopFallback) {
        $parentFallback = Split-Path -Parent $desktopFallback
        if ($parentFallback -and (Test-Path -LiteralPath $parentFallback -PathType Container)) {
            $userHomeDir = $parentFallback
        }
    }
}
if (-not $userHomeDir) {
    if (Test-Path -LiteralPath "C:\Users" -PathType Container) {
        $userNamePart = if ($env:USERNAME) { $env:USERNAME } else { "User" }
        $userHomeDir = Join-Path "C:\Users" $userNamePart
        New-Item -ItemType Directory -Path $userHomeDir -Force | Out-Null
    } else {
        $userHomeDir = $localAppDataDir
    }
}

$installDirectory = Join-SafePath $userHomeDir "Class Report Card Studio"
New-Item -ItemType Directory -Path $installDirectory -Force | Out-Null

try {
    Get-Process -Name "OtMag REPORT CARD SYSTEM" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 300
} catch {
}

$deviceStateFile = Join-SafePath $installDirectory "otmag-device-state.json"
$deviceStateBackupFile = Join-SafePath $installDirectory "otmag-device-state.json.bak"
$legacyImportFile = Join-SafePath $installDirectory "otmag-legacy-import.json"
$installedInitialDataFile = Join-SafePath $installDirectory "otmag-initial-data.json"
$profileDirectory = Join-SafePath $installDirectory "AppProfile"
$bundledDataFile = Join-SafePath $scriptRoot "otmag-initial-data.json"

function Get-OtMagJsonRichnessEstimate {
    param([string]$FilePath)
    if ([string]::IsNullOrEmpty($FilePath) -or (-not (Test-Path -LiteralPath $FilePath -PathType Leaf))) { return 0 }
    try {
        $text = [System.IO.File]::ReadAllText($FilePath, [System.Text.Encoding]::UTF8)
        if ([string]::IsNullOrEmpty($text)) { return 0 }
        $score = 0
        $namedMatches = [regex]::Matches($text, '"name"\s*:\s*"(?![\s"]*")[^"]+"')
        $score += ($namedMatches.Count * 100)
        $scoreMatches = [regex]::Matches($text, '"(?:cat1|cat2|groupWork|projectWork|examination)"\s*:\s*"(?![\s"]*")[^"]+"')
        $score += ($scoreMatches.Count * 5)
        if ($text -match '"schoolName"\s*:\s*"(?![\s"]*")[^"]+"') { $score += 50 }
        if ($text -match '"teacherName"\s*:\s*"(?![\s"]*")[^"]+"') { $score += 20 }
        if ($text -match '"headmasterName"\s*:\s*"(?![\s"]*")[^"]+"') { $score += 20 }
        if ($text -match '"logo"\s*:\s*"data:image/') { $score += 40 }
        if ($text -match '"signature"\s*:\s*"data:image/') { $score += 40 }
        if ($text -match '"lessonNoteGenerated"\s*:\s*true') { $score += 30 }
        $dirMatches = [regex]::Matches($text, '"fullName"\s*:\s*"(?![\s"]*")[^"]+"')
        $score += ($dirMatches.Count * 10)
        $subStrandMatches = [regex]::Matches($text, '"subStrand"\s*:\s*"(?![\s"]*")[^"]+"')
        $score += $subStrandMatches.Count
        return $score
    } catch {
        return 0
    }
}

function Get-OtMagJsonExportedAt {
    param([string]$FilePath)
    if ([string]::IsNullOrEmpty($FilePath) -or (-not (Test-Path -LiteralPath $FilePath -PathType Leaf))) { return [DateTimeOffset]::MinValue }
    try {
        $text = [System.IO.File]::ReadAllText($FilePath, [System.Text.Encoding]::UTF8)
        if ($text -match '"exportedAt"\s*:\s*"([^"]+)"') {
            $dt = [DateTimeOffset]::MinValue
            if ([DateTimeOffset]::TryParse($matches[1], [ref]$dt)) { return $dt }
        }
    } catch {
    }
    return [DateTimeOffset]::MinValue
}

function Copy-OtMagSharedDir {
    param([string]$SourceDir, [string]$TargetDir)
    if (-not (Test-Path -LiteralPath $SourceDir -PathType Container)) { return }
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
    Get-ChildItem -LiteralPath $SourceDir -Force -ErrorAction SilentlyContinue | ForEach-Object {
        if ($_.Name -eq "LOCK") { return }
        $destPath = Join-Path $TargetDir $_.Name
        if ($_.PSIsContainer) {
            Copy-OtMagSharedDir -SourceDir $_.FullName -TargetDir $destPath
        } else {
            try {
                $fsIn = [System.IO.File]::Open($_.FullName, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, ([System.IO.FileShare]::ReadWrite -bor [System.IO.FileShare]::Delete))
                try {
                    $fsOut = [System.IO.File]::Create($destPath)
                    try {
                        $copyBuf = New-Object byte[] 65536
                        while (($bytesRead = $fsIn.Read($copyBuf, 0, $copyBuf.Length)) -gt 0) {
                            $fsOut.Write($copyBuf, 0, $bytesRead)
                        }
                    } finally {
                        $fsOut.Dispose()
                    }
                } finally {
                    $fsIn.Dispose()
                }
            } catch {
            }
        }
    }
}

$preservedExistingFiles = $false
$migratedLegacyData = $false
$stamp = (Get-Date).ToString("yyyyMMdd-HHmmss")
$backupRootDir = Join-SafePath $installDirectory "Backups"

$existingDataFiles = @($deviceStateFile, $deviceStateBackupFile, $legacyImportFile, $installedInitialDataFile) | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) }
if ($existingDataFiles.Count -gt 0 -or (Test-Path -LiteralPath $profileDirectory -PathType Container)) {
    $preservedExistingFiles = $true
}

if ($existingDataFiles.Count -gt 0) {
    try {
        $preUpdateBackupDir = Join-SafePath $backupRootDir ("pre-update-" + $stamp)
        New-Item -ItemType Directory -Path $preUpdateBackupDir -Force | Out-Null
        foreach ($dataFile in $existingDataFiles) {
            $destBackup = Join-Path $preUpdateBackupDir ([System.IO.Path]::GetFileName($dataFile))
            Copy-Item -LiteralPath $dataFile -Destination $destBackup -Force -ErrorAction SilentlyContinue
        }
    } catch {
    }
}

$legacyProfileDirectories = @()
$legacyInstallCandidates = @(
    (Join-SafePath $localAppDataDir "Class Report Card Studio"),
    (Join-SafePath $roamingAppDataDir "Class Report Card Studio"),
    (Join-SafePath $userHomeDir "OtMag REPORT CARD SYSTEM"),
    "C:\Class Report Card Studio"
)
$normInstallDir = $installDirectory.TrimEnd('\')
$migIdx = 0
foreach ($oldDir in $legacyInstallCandidates) {
    if (-not $oldDir -or (-not (Test-Path -LiteralPath $oldDir -PathType Container))) { continue }
    if ([string]::Compare($oldDir.TrimEnd('\'), $normInstallDir, $true) -eq 0) { continue }
    $migIdx++

    $oldBackupsDir = Join-SafePath $oldDir "Backups"
    if ($oldBackupsDir -and (Test-Path -LiteralPath $oldBackupsDir -PathType Container)) {
        try {
            New-Item -ItemType Directory -Path $backupRootDir -Force | Out-Null
            Get-ChildItem -LiteralPath $oldBackupsDir -ErrorAction SilentlyContinue | Where-Object { $_.PSIsContainer } | ForEach-Object {
                $targetSub = Join-Path $backupRootDir $_.Name
                if (-not (Test-Path -LiteralPath $targetSub -PathType Container)) {
                    Copy-OtMagSharedDir -SourceDir $_.FullName -TargetDir $targetSub
                }
            }
        } catch {
        }
    }

    $oldSnapDir = Join-SafePath $backupRootDir ("pre-update-" + $stamp + "-migrated-" + $migIdx)
    foreach ($dataName in @("otmag-device-state.json", "otmag-device-state.json.bak", "otmag-legacy-import.json", "otmag-initial-data.json")) {
        $srcData = Join-SafePath $oldDir $dataName
        if (-not $srcData -or (-not (Test-Path -LiteralPath $srcData -PathType Leaf))) { continue }
        $preservedExistingFiles = $true
        try {
            New-Item -ItemType Directory -Path $oldSnapDir -Force | Out-Null
            Copy-Item -LiteralPath $srcData -Destination (Join-Path $oldSnapDir $dataName) -Force -ErrorAction SilentlyContinue
        } catch {
        }
        $dstData = Join-SafePath $installDirectory $dataName
        if (-not (Test-Path -LiteralPath $dstData -PathType Leaf)) {
            Copy-Item -LiteralPath $srcData -Destination $dstData -Force -ErrorAction SilentlyContinue
            Unblock-OtMagFile -FilePath $dstData
            $migratedLegacyData = $true
        } elseif ($dataName -ne "otmag-device-state.json.bak") {
            $srcRich = Get-OtMagJsonRichnessEstimate -FilePath $srcData
            $dstRich = Get-OtMagJsonRichnessEstimate -FilePath $dstData
            if ($srcRich -gt $dstRich) {
                Copy-Item -LiteralPath $srcData -Destination $dstData -Force -ErrorAction SilentlyContinue
                Unblock-OtMagFile -FilePath $dstData
                $migratedLegacyData = $true
            }
        }
    }

    $oldProfile = Join-SafePath $oldDir "AppProfile"
    if ($oldProfile -and (Test-Path -LiteralPath $oldProfile -PathType Container)) {
        $legacyProfileDirectories += $oldProfile
        $preservedExistingFiles = $true
        $targetHasDefault = Test-Path -LiteralPath (Join-SafePath $profileDirectory "Default") -PathType Container
        if ((-not (Test-Path -LiteralPath $profileDirectory -PathType Container)) -or (-not $targetHasDefault)) {
            Copy-OtMagSharedDir -SourceDir $oldProfile -TargetDir $profileDirectory
            $migratedLegacyData = $true
        }
    }
}

if (Test-Path -LiteralPath $bundledDataFile -PathType Leaf) {
    $shouldWriteInitial = $false
    if (-not (Test-Path -LiteralPath $installedInitialDataFile -PathType Leaf)) {
        $shouldWriteInitial = $true
    } else {
        $existingInitScore = Get-OtMagJsonRichnessEstimate -FilePath $installedInitialDataFile
        $bundledInitScore = Get-OtMagJsonRichnessEstimate -FilePath $bundledDataFile
        $existingInitTime = Get-OtMagJsonExportedAt -FilePath $installedInitialDataFile
        $bundledInitTime = Get-OtMagJsonExportedAt -FilePath $bundledDataFile
        if (($bundledInitTime -gt $existingInitTime) -or ($bundledInitScore -gt $existingInitScore)) {
            $shouldWriteInitial = $true
        }
    }
    if ($shouldWriteInitial) {
        Copy-Item -LiteralPath $bundledDataFile -Destination $installedInitialDataFile -Force
        Unblock-OtMagFile -FilePath $installedInitialDataFile
    }
}

$legacyImportFile = Join-SafePath $installDirectory "otmag-legacy-import.json"
$bridgeHtmlPath = Join-SafePath $installDirectory "otmag-migrate-bridge.html"
$capturedStudentsCount = 0
$capturedPreviousData = $false

$pf86Dir = ${env:ProgramFiles(x86)}
$pfDir = $env:ProgramFiles
$pf64Dir = $env:ProgramW6432

try {
    $migrationHosts = @(
        (Join-SafePath $pf86Dir "Microsoft\Edge\Application\msedge.exe"),
        (Join-SafePath $pfDir "Microsoft\Edge\Application\msedge.exe"),
        (Join-SafePath $pf64Dir "Microsoft\Edge\Application\msedge.exe"),
        (Join-SafePath $localAppDataDir "Microsoft\Edge\Application\msedge.exe"),
        (Join-SafePath $pfDir "Google\Chrome\Application\chrome.exe"),
        (Join-SafePath $pf86Dir "Google\Chrome\Application\chrome.exe"),
        (Join-SafePath $pf64Dir "Google\Chrome\Application\chrome.exe"),
        (Join-SafePath $localAppDataDir "Google\Chrome\Application\chrome.exe"),
        (Join-SafePath $pfDir "BraveSoftware\Brave-Browser\Application\brave.exe"),
        (Join-SafePath $pf86Dir "BraveSoftware\Brave-Browser\Application\brave.exe"),
        (Join-SafePath $localAppDataDir "BraveSoftware\Brave-Browser\Application\brave.exe")
    )
    $migHostExe = $migrationHosts | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -First 1

    function Test-OtMagProfileHasData {
        param([string]$ProfilePath)
        $dirs = @(
            (Join-SafePath $ProfilePath "IndexedDB\file__0.indexeddb.leveldb"),
            (Join-SafePath $ProfilePath "Local Storage\leveldb")
        )
        $m1 = [System.Text.Encoding]::ASCII.GetBytes('class-report-card-studio')
        $m2 = [System.Text.Encoding]::ASCII.GetBytes('ClassReportCardStudio')
        $m3 = [System.Text.Encoding]::Unicode.GetBytes('class-report-card-studio')
        foreach ($d in $dirs) {
            if (-not $d -or (-not (Test-Path -LiteralPath $d -PathType Container))) { continue }
            $files = Get-ChildItem -LiteralPath $d -ErrorAction SilentlyContinue | Where-Object { (-not $_.PSIsContainer) -and (@('.ldb', '.log') -contains $_.Extension.ToLowerInvariant()) }
            foreach ($f in $files) {
                if ($f.Length -le 0 -or $f.Length -gt 67108864) { continue }
                try {
                    $fs = [System.IO.File]::Open($f.FullName, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, ([System.IO.FileShare]::ReadWrite -bor [System.IO.FileShare]::Delete))
                    try {
                        $buf = New-Object byte[] ([int]$f.Length)
                        $read = 0
                        while ($read -lt $buf.Length) {
                            $n = $fs.Read($buf, $read, $buf.Length - $read)
                            if ($n -le 0) { break }
                            $read += $n
                        }
                        foreach ($pat in @($m1, $m2, $m3)) {
                            $pLen = $pat.Length
                            if ($read -lt $pLen) { continue }
                            $idx = [System.Array]::IndexOf($buf, $pat[0], 0, $read - $pLen + 1)
                            while ($idx -ge 0) {
                                $ok = $true
                                for ($k = 1; $k -lt $pLen; $k++) {
                                    if ($buf[$idx + $k] -ne $pat[$k]) { $ok = $false; break }
                                }
                                if ($ok) { return $true }
                                if ($idx -ge ($read - $pLen)) { $idx = -1 } else {
                                    $idx = [System.Array]::IndexOf($buf, $pat[0], $idx + 1, $read - $pLen - $idx)
                                }
                            }
                        }
                    } finally {
                        $fs.Dispose()
                    }
                } catch {
                }
            }
        }
        return $false
    }

    function Start-DetachedHiddenProcess {
        param([string]$FilePath, [string]$Arguments)
        try {
            if (-not ('OtMagWinProc.Launcher' -as [type])) {
                $csSrc = @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
namespace OtMagWinProc {
    public static class Launcher {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct STARTUPINFO { public int cb; public string lpReserved; public string lpDesktop; public string lpTitle; public int dwX; public int dwY; public int dwXSize; public int dwYSize; public int dwXCountChars; public int dwYCountChars; public int dwFillAttribute; public int dwFlags; public short wShowWindow; public short cbReserved2; public IntPtr lpReserved2; public IntPtr hStdInput; public IntPtr hStdOutput; public IntPtr hStdError; }
        [StructLayout(LayoutKind.Sequential)]
        public struct PROCESS_INFORMATION { public IntPtr hProcess; public IntPtr hThread; public int dwProcessId; public int dwThreadId; }
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool CreateProcess(string lpApplicationName, string lpCommandLine, IntPtr lpProcessAttributes, IntPtr lpThreadAttributes, bool bInheritHandles, uint dwCreationFlags, IntPtr lpEnvironment, string lpCurrentDirectory, ref STARTUPINFO lpStartupInfo, out PROCESS_INFORMATION lpProcessInformation);
        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr hObject);
        public static int Spawn(string exe, string args) {
            STARTUPINFO si = new STARTUPINFO();
            si.cb = Marshal.SizeOf(typeof(STARTUPINFO));
            si.dwFlags = 1;
            si.wShowWindow = 0;
            PROCESS_INFORMATION pi;
            uint flags = 0x08000000u | 0x00000008u;
            string cmd = "\"" + exe + "\" " + args;
            if (!CreateProcess(exe, cmd, IntPtr.Zero, IntPtr.Zero, false, flags, IntPtr.Zero, null, ref si, out pi)) return 0;
            CloseHandle(pi.hThread);
            CloseHandle(pi.hProcess);
            return pi.dwProcessId;
        }
    }
}
'@
                Add-Type -TypeDefinition $csSrc -Language CSharp -ErrorAction Stop | Out-Null
            }
            $spawnedPid = [OtMagWinProc.Launcher]::Spawn($FilePath, $Arguments)
            if ($spawnedPid -gt 0) {
                return (Get-Process -Id $spawnedPid -ErrorAction SilentlyContinue)
            }
        } catch {
        }
        return $null
    }

    $userDataRoots = @(
        (Join-SafePath $localAppDataDir "Microsoft\Edge\User Data"),
        (Join-SafePath $localAppDataDir "Google\Chrome\User Data"),
        (Join-SafePath $localAppDataDir "BraveSoftware\Brave-Browser\User Data")
    )
    if (Test-Path -LiteralPath $profileDirectory -PathType Container) {
        $userDataRoots += $profileDirectory
    }
    foreach ($legacyProf in $legacyProfileDirectories) {
        if ($legacyProf -and (Test-Path -LiteralPath $legacyProf -PathType Container)) {
            $userDataRoots += $legacyProf
        }
    }
    $candidateProfiles = @()
    foreach ($rootDir in $userDataRoots) {
        if (-not $rootDir -or (-not (Test-Path -LiteralPath $rootDir -PathType Container))) { continue }
        Get-ChildItem -LiteralPath $rootDir -ErrorAction SilentlyContinue | Where-Object { $_.PSIsContainer } | ForEach-Object {
            if ($_.Name -eq "Default" -or $_.Name -like "Profile *") {
                if (Test-OtMagProfileHasData -ProfilePath $_.FullName) {
                    $candidateProfiles += $_.FullName
                }
            }
        }
    }

    if ($migHostExe -and $candidateProfiles.Count -gt 0) {
        $bridgeHtmlContent = @'
<!doctype html>
<html>
<head><meta charset="utf-8"><title>OtMag Data Bridge</title></head>
<body>
<script>
(async function () {
  var params = new URLSearchParams(window.location.search);
  var port = params.get("port");
  if (!port) return;

  var result = { idbState: null, lsState: null, scoreVault: null, idbVault: null, schoolName: "", theme: "" };
  try { result.lsState = localStorage.getItem("class-report-card-studio-v1"); } catch (e) {}
  try { result.scoreVault = localStorage.getItem("otmag-score-vault-v1"); } catch (e) {}
  try { result.schoolName = localStorage.getItem("class-report-card-studio-school-name-v1") || ""; } catch (e) {}
  try { result.theme = localStorage.getItem("class-report-card-studio-theme-v1") || ""; } catch (e) {}

  try {
    var idbRes = await new Promise(function (resolve) {
      if (!window.indexedDB) { resolve(null); return; }
      var req = indexedDB.open("ClassReportCardStudio", 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains("app")) {
          req.result.createObjectStore("app", { keyPath: "id" });
        }
      };
      req.onsuccess = function () {
        try {
          var db = req.result;
          if (!db.objectStoreNames.contains("app")) {
            db.close();
            resolve(null);
            return;
          }
          var tx = db.transaction("app", "readonly");
          var store = tx.objectStore("app");
          var g = store.get("state");
          var gv = store.get("scoreVault");
          var done = 0;
          function finishRead() {
            done += 1;
            if (done >= 2) {
              try { db.close(); } catch (e) {}
              resolve({ state: g.result ? g.result.value : null, vault: gv.result ? gv.result.value : null });
            }
          }
          g.onsuccess = finishRead;
          g.onerror = finishRead;
          gv.onsuccess = finishRead;
          gv.onerror = finishRead;
        } catch (e) {
          resolve(null);
        }
      };
      req.onerror = function () { resolve(null); };
    });
    if (idbRes) {
      result.idbState = idbRes.state;
      result.idbVault = idbRes.vault;
    }
  } catch (e) {}

  function countRosterScores(list) {
    if (!Array.isArray(list)) return 0;
    var filled = 0;
    for (var i = 0; i < list.length; i++) {
      var stu = list[i];
      if (!stu || !stu.scores || typeof stu.scores !== "object") continue;
      var subjKeys = Object.keys(stu.scores);
      for (var j = 0; j < subjKeys.length; j++) {
        var cell = stu.scores[subjKeys[j]];
        if (!cell || typeof cell !== "object") continue;
        var cellKeys = Object.keys(cell);
        for (var k = 0; k < cellKeys.length; k++) {
          if (String(cell[cellKeys[k]] || "").trim() !== "") filled += 1;
        }
      }
    }
    return filled;
  }

  function scoreState(raw) {
    if (!raw) return { score: 0, students: 0 };
    var obj = raw;
    if (typeof raw === "string") {
      try { obj = JSON.parse(raw); } catch (e) { return { score: 0, students: 0 }; }
    }
    if (!obj || typeof obj !== "object") return { score: 0, students: 0 };
    var data = obj.data && typeof obj.data === "object" ? obj.data : obj;
    var count = Array.isArray(data.students) ? data.students.length : 0;
    var rosters = data.classTermRosters && typeof data.classTermRosters === "object" ? data.classTermRosters : {};
    var maxRoster = count;
    var enteredScores = countRosterScores(data.students);
    Object.keys(rosters).forEach(function (k) {
      if (Array.isArray(rosters[k])) {
        if (rosters[k].length > maxRoster) maxRoster = rosters[k].length;
        enteredScores += countRosterScores(rosters[k]);
      }
    });
    var s = data.settings && typeof data.settings === "object" ? data.settings : {};
    var score = (maxRoster * 100) + (enteredScores * 5);
    if (s.schoolName && String(s.schoolName).trim()) score += 50;
    if (s.logo) score += 40;
    if (s.signature) score += 40;
    if (s.teacherName && String(s.teacherName).trim()) score += 20;
    if (s.headmasterName && String(s.headmasterName).trim()) score += 20;
    if (data.lessonNoteGenerated) score += 30;
    if (data.teachingNoteGenerated) score += 30;
    return { score: score, students: maxRoster };
  }

  function scoreVaultObj(rawVault) {
    if (!rawVault) return 0;
    var v = rawVault;
    if (typeof rawVault === "string") {
      try { v = JSON.parse(rawVault); } catch (e) { return 0; }
    }
    if (!v || typeof v !== "object" || !v.rosters || typeof v.rosters !== "object") return 0;
    var total = 0;
    Object.keys(v.rosters).forEach(function (rk) {
      total += countRosterScores(v.rosters[rk]);
    });
    return total * 5;
  }

  var idbInfo = scoreState(result.idbState);
  var lsInfo = scoreState(result.lsState);
  var vaultBonus = Math.max(scoreVaultObj(result.scoreVault), scoreVaultObj(result.idbVault));
  var bestScore = Math.max(idbInfo.score, lsInfo.score) + vaultBonus;
  if (bestScore === 0 && result.schoolName && result.schoolName.trim()) {
    bestScore = 50;
  }
  var bestStudents = Math.max(idbInfo.students, lsInfo.students);

  try {
    await fetch(
      "http://127.0.0.1:" + port + "/captured?score=" + bestScore + "&students=" + bestStudents,
      {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify(result)
      }
    );
  } catch (e) {}
})();
</script>
</body>
</html>

'@
        [System.IO.File]::WriteAllText($bridgeHtmlPath, $bridgeHtmlContent, [System.Text.Encoding]::UTF8)
        $bridgeUri = ([System.Uri]$bridgeHtmlPath).AbsoluteUri

        $migListener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
        $migListener.Start()
        $migPort = ([System.Net.IPEndPoint]$migListener.LocalEndpoint).Port

        $bestScore = 0
        $bestStudents = 0
        [byte[]]$bestBytes = $null
        $profIdx = 0

        try {
            foreach ($profPath in $candidateProfiles) {
                $profIdx++
                $stageRoot = Join-Path $env:TEMP ("otmag-mig-" + $PID + "-" + $profIdx)
                $stageProfileName = "OtMagMig"
                $stageProfileDir = Join-Path $stageRoot $stageProfileName
                $migOutLog = Join-Path $stageRoot "mig-stdout.log"
                $migErrLog = Join-Path $stageRoot "mig-stderr.log"
                try {
                    New-Item -ItemType Directory -Path $stageProfileDir -Force | Out-Null
                    $srcIdb = Join-Path $profPath "IndexedDB\file__0.indexeddb.leveldb"
                    $srcBlob = Join-Path $profPath "IndexedDB\file__0.indexeddb.blob"
                    $srcLs = Join-Path $profPath "Local Storage\leveldb"
                    if (Test-Path -LiteralPath $srcIdb) { Copy-OtMagSharedDir -SourceDir $srcIdb -TargetDir (Join-Path $stageProfileDir "IndexedDB\file__0.indexeddb.leveldb") }
                    if (Test-Path -LiteralPath $srcBlob) { Copy-OtMagSharedDir -SourceDir $srcBlob -TargetDir (Join-Path $stageProfileDir "IndexedDB\file__0.indexeddb.blob") }
                    if (Test-Path -LiteralPath $srcLs) { Copy-OtMagSharedDir -SourceDir $srcLs -TargetDir (Join-Path $stageProfileDir "Local Storage\leveldb") }

                    foreach ($hlFlag in @("--headless=new", "--headless")) {
                        $hlArgs = "$hlFlag --disable-gpu --disable-extensions --disable-component-extensions-with-background-pages --disable-background-networking --disable-sync --disable-breakpad --disable-default-apps --disable-features=msEdgePluginBrowser,EdgeShoppingAssistant,msEdgeSidebarV2,HardwareMediaKeyHandling --silent-launch --mute-audio --disable-logging --log-level=3 --no-first-run --no-default-browser-check --allow-file-access-from-files --user-data-dir=`"$stageRoot`" --profile-directory=`"$stageProfileName`" `"${bridgeUri}?port=${migPort}`""
                        $proc = Start-DetachedHiddenProcess -FilePath $migHostExe -Arguments $hlArgs
                        if (-not $proc) {
                            $proc = Start-Process -FilePath $migHostExe -ArgumentList $hlArgs -WindowStyle Hidden -RedirectStandardOutput $migOutLog -RedirectStandardError $migErrLog -PassThru
                        }
                        $receivedThisPass = $false
                        $deadline = [DateTime]::UtcNow.AddMilliseconds(6000)
                        while ([DateTime]::UtcNow -lt $deadline) {
                            if ($migListener.Pending()) {
                                $tcp = $migListener.AcceptTcpClient()
                                try {
                                    $tcp.ReceiveTimeout = 5000
                                    $ns = $tcp.GetStream()
                                    $hBuf = New-Object byte[] 16384
                                    $hRead = 0
                                    $hEnd = -1
                                    while ($hRead -lt $hBuf.Length) {
                                        $n = $ns.Read($hBuf, $hRead, $hBuf.Length - $hRead)
                                        if ($n -le 0) { break }
                                        $hRead += $n
                                        $txt = [System.Text.Encoding]::ASCII.GetString($hBuf, 0, $hRead)
                                        $hEnd = $txt.IndexOf("`r`n`r`n")
                                        if ($hEnd -ge 0) { break }
                                    }
                                    if ($hEnd -ge 0) {
                                        $hdrText = [System.Text.Encoding]::ASCII.GetString($hBuf, 0, $hEnd)
                                        if ($hdrText -match "^OPTIONS\s+") {
                                            $optResp = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 204 No Content`r`nAccess-Control-Allow-Origin: *`r`nAccess-Control-Allow-Methods: POST, OPTIONS`r`nAccess-Control-Allow-Headers: Content-Type`r`nContent-Length: 0`r`nConnection: close`r`n`r`n")
                                            $ns.Write($optResp, 0, $optResp.Length)
                                            $ns.Flush()
                                            continue
                                        }
                                        $cLenLong = 0L
                                        $maxMigBytes = 67108864L
                                        if ($hdrText -match "(?im)^Content-Length:\s*(\d+)") { [void][long]::TryParse($matches[1], [ref]$cLenLong) }
                                        if ($cLenLong -lt 0 -or $cLenLong -gt $maxMigBytes) {
                                            $badResp = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 413 Payload Too Large`r`nAccess-Control-Allow-Origin: *`r`nContent-Length: 0`r`nConnection: close`r`n`r`n")
                                            $ns.Write($badResp, 0, $badResp.Length)
                                            $ns.Flush()
                                            continue
                                        }
                                        $cLen = [int]$cLenLong
                                        $scoreVal = 0
                                        $stuVal = 0
                                        if ($hdrText -match "score=(\d+)") { [void][int]::TryParse($matches[1], [ref]$scoreVal) }
                                        if ($hdrText -match "students=(\d+)") { [void][int]::TryParse($matches[1], [ref]$stuVal) }
                                        $bodyBuf = New-Object byte[] $cLen
                                        $off = 0
                                        if ($cLen -gt 0) {
                                            $bStart = $hEnd + 4
                                            $copied = [Math]::Min($cLen, $hRead - $bStart)
                                            if ($copied -gt 0) { [Buffer]::BlockCopy($hBuf, $bStart, $bodyBuf, 0, $copied) }
                                            $off = $copied
                                            while ($off -lt $cLen) {
                                                $n = $ns.Read($bodyBuf, $off, $cLen - $off)
                                                if ($n -le 0) { break }
                                                $off += $n
                                            }
                                        }
                                        $completeBody = ($off -eq $cLen)
                                        $resp = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nAccess-Control-Allow-Origin: *`r`nContent-Length: 2`r`nConnection: close`r`n`r`nok")
                                        $ns.Write($resp, 0, $resp.Length)
                                        $ns.Flush()
                                        $receivedThisPass = $true
                                        if ($completeBody -and $scoreVal -gt $bestScore -and $bodyBuf.Length -gt 2) {
                                            $bestScore = $scoreVal
                                            $bestStudents = $stuVal
                                            $bestBytes = $bodyBuf
                                        }
                                    }
                                } finally {
                                    $tcp.Close()
                                }
                                break
                            }
                            Start-Sleep -Milliseconds 60
                        }
                        try {
                            if ($proc -and (-not $proc.HasExited)) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
                            if ($proc) { $proc.WaitForExit(1500) | Out-Null }
                        } catch {
                        }
                        if ($receivedThisPass) { break }
                    }
                } finally {
                    if (Test-Path -LiteralPath $stageRoot) { Remove-Item -LiteralPath $stageRoot -Recurse -Force -ErrorAction SilentlyContinue }
                }
            }
            if ($bestScore -gt 0 -and $bestBytes) {
                $existingLegacyScore = Get-OtMagJsonRichnessEstimate -FilePath $legacyImportFile
                if ((-not (Test-Path -LiteralPath $legacyImportFile -PathType Leaf)) -or ($bestScore -gt $existingLegacyScore)) {
                    [System.IO.File]::WriteAllBytes($legacyImportFile, $bestBytes)
                    $capturedStudentsCount = $bestStudents
                    $capturedPreviousData = $true
                }
            }
        } finally {
            try { $migListener.Stop() } catch {}
            if (Test-Path -LiteralPath $bridgeHtmlPath) { Remove-Item -LiteralPath $bridgeHtmlPath -Force -ErrorAction SilentlyContinue }
        }
    }
} catch {
}

$installedFile = Join-Path $installDirectory "Class Report Card Studio.html"
Copy-Item -LiteralPath $sourceFile -Destination $installedFile -Force
Unblock-OtMagFile -FilePath $installedFile
$profileDirectory = Join-Path $installDirectory "AppProfile"
New-Item -ItemType Directory -Path $profileDirectory -Force | Out-Null

# Allow pop-ups strictly for the local desktop app origins and Firebase auth bridge
# inside the isolated AppProfile so Google Cloud Sync can open its sign-in window.
function Enable-OtMagAppProfilePopups {
    param([string]$ProfileRootDir)
    if ([string]::IsNullOrEmpty($ProfileRootDir)) { return }
    try {
        $defaultProfDir = Join-Path $ProfileRootDir "Default"
        New-Item -ItemType Directory -Path $defaultProfDir -Force | Out-Null
        $prefsPath = Join-Path $defaultProfDir "Preferences"
        $prefsObj = $null
        if (Test-Path -LiteralPath $prefsPath -PathType Leaf) {
            try {
                $rawPrefs = [System.IO.File]::ReadAllText($prefsPath, [System.Text.Encoding]::UTF8)
                if (-not [string]::IsNullOrWhiteSpace($rawPrefs)) {
                    $prefsObj = $rawPrefs | ConvertFrom-Json -ErrorAction Stop
                }
            } catch {
                $prefsObj = $null
            }
        }
        if ($null -eq $prefsObj) {
            $prefsObj = New-Object PSObject
        }
        if (-not ($prefsObj.PSObject.Properties.Name -contains "profile") -or $null -eq $prefsObj.profile) {
            Add-Member -InputObject $prefsObj -MemberType NoteProperty -Name "profile" -Value (New-Object PSObject) -Force
        }
        if (-not ($prefsObj.profile.PSObject.Properties.Name -contains "content_settings") -or $null -eq $prefsObj.profile.content_settings) {
            Add-Member -InputObject $prefsObj.profile -MemberType NoteProperty -Name "content_settings" -Value (New-Object PSObject) -Force
        }
        if (-not ($prefsObj.profile.content_settings.PSObject.Properties.Name -contains "exceptions") -or $null -eq $prefsObj.profile.content_settings.exceptions) {
            Add-Member -InputObject $prefsObj.profile.content_settings -MemberType NoteProperty -Name "exceptions" -Value (New-Object PSObject) -Force
        }
        if (-not ($prefsObj.profile.content_settings.exceptions.PSObject.Properties.Name -contains "popups") -or $null -eq $prefsObj.profile.content_settings.exceptions.popups) {
            Add-Member -InputObject $prefsObj.profile.content_settings.exceptions -MemberType NoteProperty -Name "popups" -Value (New-Object PSObject) -Force
        }
        $popupsMap = $prefsObj.profile.content_settings.exceptions.popups
        $allowPatterns = New-Object System.Collections.Generic.List[string]
        $allowPatterns.Add("http://[*.]localhost,*")
        $allowPatterns.Add("http://localhost,*")
        $allowPatterns.Add("http://127.0.0.1,*")
        $allowPatterns.Add("https://[*.]run.app,*")
        $allowPatterns.Add("https://[*.]vercel.app,*")
        $allowPatterns.Add("https://[*.]web.app,*")
        $allowPatterns.Add("https://[*.]firebaseapp.com,*")
        $allowPatterns.Add("https://accounts.google.com,*")
        $allowPatterns.Add("https://[*.]googleapis.com,*")
        $allowPatterns.Add("https://[*.]googleusercontent.com,*")
        for ($portNum = 45821; $portNum -le 45860; $portNum++) {
            $allowPatterns.Add("http://localhost:" + $portNum + ",*")
            $allowPatterns.Add("http://127.0.0.1:" + $portNum + ",*")
        }
        foreach ($pattern in $allowPatterns) {
            $allowEntry = New-Object PSObject
            Add-Member -InputObject $allowEntry -MemberType NoteProperty -Name "setting" -Value 1 -Force
            Add-Member -InputObject $popupsMap -MemberType NoteProperty -Name $pattern -Value $allowEntry -Force
        }
        $jsonOut = $prefsObj | ConvertTo-Json -Depth 32 -Compress
        if (-not [string]::IsNullOrWhiteSpace($jsonOut)) {
            [System.IO.File]::WriteAllText($prefsPath, $jsonOut, (New-Object System.Text.UTF8Encoding($false)))
        }
    } catch {
        # Fallback for older Windows PowerShell 2.0 without ConvertFrom-Json/ConvertTo-Json
        try {
            $defaultProfDir = Join-Path $ProfileRootDir "Default"
            New-Item -ItemType Directory -Path $defaultProfDir -Force | Out-Null
            $prefsPath = Join-Path $defaultProfDir "Preferences"
            if (-not (Test-Path -LiteralPath $prefsPath -PathType Leaf)) {
                $entries = @()
                $entries += '"http://[*.]localhost,*":{"setting":1}'
                $entries += '"http://localhost,*":{"setting":1}'
                $entries += '"http://127.0.0.1,*":{"setting":1}'
                $entries += '"https://[*.]run.app,*":{"setting":1}'
                $entries += '"https://[*.]firebaseapp.com,*":{"setting":1}'
                $entries += '"https://accounts.google.com,*":{"setting":1}'
                for ($portNum = 45821; $portNum -le 45860; $portNum++) {
                    $entries += ('"http://localhost:' + $portNum + ',*":{"setting":1}')
                    $entries += ('"http://127.0.0.1:' + $portNum + ',*":{"setting":1}')
                }
                $fallbackJson = '{"profile":{"content_settings":{"exceptions":{"popups":{' + ($entries -join ',') + '}}}}}'
                [System.IO.File]::WriteAllText($prefsPath, $fallbackJson, (New-Object System.Text.UTF8Encoding($false)))
            }
        } catch {
        }
    }
}
Enable-OtMagAppProfilePopups -ProfileRootDir $profileDirectory

$icoPath = Join-Path $installDirectory "OtMagReportCard.ico"
$hasDesktopIcon = $false
$icoBase64 = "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"
if ($icoBase64) {
    try {
        [System.IO.File]::WriteAllBytes($icoPath, [System.Convert]::FromBase64String($icoBase64))
        $hasDesktopIcon = Test-Path -LiteralPath $icoPath -PathType Leaf
    } catch {
        $hasDesktopIcon = $false
    }
}

$exePath = Join-Path $installDirectory "OtMag REPORT CARD SYSTEM.exe"
$standaloneBuilt = $false
$csharpHostCode = @'
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using Microsoft.Win32;

[assembly: AssemblyTitle("OtMag REPORT CARD SYSTEM")]
[assembly: AssemblyProduct("OtMag REPORT CARD SYSTEM")]

namespace OtMagDesktopHost
{
    internal static class Program
    {
        private static byte[] _htmlBytes = new byte[0];
        private static byte[] _icoBytes = new byte[0];
        private static string _deviceStateFile = "";
        private static string _legacyImportFile = "";
        private static string _initialDataFile = "";
        private static string _backupRootDir = "";
        private static readonly object _stateFileLock = new object();
        private static long _lastPingTicks;
        private static long _byeTicks;
        private static int _pingSeen;

        [STAThread]
        private static int Main(string[] args)
        {
            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            string htmlPath = Path.Combine(appDir, "Class Report Card Studio.html");
            string icoPath = Path.Combine(appDir, "OtMagReportCard.ico");
            string portFile = Path.Combine(appDir, "server-port.txt");
            string profileDir = Path.Combine(appDir, "AppProfile");
            _deviceStateFile = Path.Combine(appDir, "otmag-device-state.json");
            _legacyImportFile = Path.Combine(appDir, "otmag-legacy-import.json");
            _initialDataFile = Path.Combine(appDir, "otmag-initial-data.json");
            _backupRootDir = Path.Combine(appDir, "Backups");

            if (!File.Exists(htmlPath))
            {
                return 1;
            }

            bool createdNew;
            using (Mutex mutex = new Mutex(true, "Local\\OtMagReportCardStudioServer", out createdNew))
            {
                if (!createdNew)
                {
                    for (int retry = 0; retry < 4; retry++)
                    {
                        int existingPort = ReadPort(portFile);
                        if (existingPort > 0 && IsLocalPortOpen(existingPort, 300))
                        {
                            LaunchWindow("http://localhost:" + existingPort + "/", profileDir);
                            return 0;
                        }
                        Thread.Sleep(250);
                    }
                }

                string rawHtml = File.ReadAllText(htmlPath, Encoding.UTF8);
                string injected = InjectDesktopFlag(rawHtml);
                _htmlBytes = Encoding.UTF8.GetBytes(injected);

                if (File.Exists(icoPath))
                {
                    try { _icoBytes = File.ReadAllBytes(icoPath); }
                    catch { _icoBytes = new byte[0]; }
                }

                try { Directory.CreateDirectory(profileDir); } catch { }

                TcpListener listener = null;
                TcpListener listenerV6 = null;
                int boundPort = 0;
                for (int p = 45821; p <= 45860; p++)
                {
                    try
                    {
                        TcpListener candidate = new TcpListener(IPAddress.Loopback, p);
                        candidate.Start();
                        listener = candidate;
                        boundPort = p;
                        // Also bind IPv6 loopback [::1] so Windows resolves http://localhost:<port>/ instantly
                        try
                        {
                            TcpListener candidateV6 = new TcpListener(IPAddress.IPv6Loopback, p);
                            candidateV6.Start();
                            listenerV6 = candidateV6;
                        }
                        catch
                        {
                            listenerV6 = null;
                        }
                        break;
                    }
                    catch
                    {
                    }
                }

                if (listener == null)
                {
                    LaunchWindow(new Uri(htmlPath).AbsoluteUri, profileDir);
                    return 0;
                }

                try { File.WriteAllText(portFile, boundPort.ToString(), Encoding.ASCII); }
                catch { }

                long nowTicks = DateTime.UtcNow.Ticks;
                Interlocked.Exchange(ref _lastPingTicks, nowTicks);
                Interlocked.Exchange(ref _byeTicks, 0);
                Interlocked.Exchange(ref _pingSeen, 0);

                Thread acceptThread = new Thread(delegate()
                {
                    AcceptLoop(listener);
                });
                acceptThread.IsBackground = true;
                acceptThread.Start();

                if (listenerV6 != null)
                {
                    TcpListener capturedV6 = listenerV6;
                    Thread acceptThreadV6 = new Thread(delegate()
                    {
                        AcceptLoop(capturedV6);
                    });
                    acceptThreadV6.IsBackground = true;
                    acceptThreadV6.Start();
                }

                // Use localhost (not 127.0.0.1) so Firebase Authentication authorized domain check passes
                string appUrl = "http://localhost:" + boundPort + "/";
                LaunchWindow(appUrl, profileDir);

                long startupTicks = DateTime.UtcNow.Ticks;
                while (true)
                {
                    Thread.Sleep(500);
                    long currentTicks = DateTime.UtcNow.Ticks;
                    bool hasSeenPing = Thread.VolatileRead(ref _pingSeen) == 1;
                    long lastPing = Interlocked.Read(ref _lastPingTicks);
                    long bye = Interlocked.Read(ref _byeTicks);

                    if (!hasSeenPing)
                    {
                        if ((currentTicks - startupTicks) > TimeSpan.FromSeconds(90).Ticks)
                        {
                            break;
                        }
                        continue;
                    }

                    if (bye > lastPing && (currentTicks - bye) > TimeSpan.FromSeconds(15).Ticks)
                    {
                        break;
                    }

                    if ((currentTicks - lastPing) > TimeSpan.FromSeconds(300).Ticks)
                    {
                        break;
                    }
                }

                try { listener.Stop(); } catch { }
                if (listenerV6 != null) { try { listenerV6.Stop(); } catch { } }
                return 0;
            }
        }

        private static string InjectDesktopFlag(string html)
        {
            const string flagTag = "<script>window.__OTMAG_LOCAL_DESKTOP__=true;</script>";
            int headClose = html.IndexOf("</head>", StringComparison.OrdinalIgnoreCase);
            if (headClose >= 0)
            {
                return html.Insert(headClose, "  " + flagTag + "\n  ");
            }
            return flagTag + html;
        }

        private static int ReadPort(string portFile)
        {
            try
            {
                if (!File.Exists(portFile)) return 0;
                int p;
                if (int.TryParse(File.ReadAllText(portFile, Encoding.ASCII).Trim(), out p) && p >= 1024 && p <= 65535)
                {
                    return p;
                }
            }
            catch
            {
            }
            return 0;
        }

        private static bool IsLocalPortOpen(int port, int timeoutMs)
        {
            try
            {
                using (TcpClient probe = new TcpClient())
                {
                    IAsyncResult ar = probe.BeginConnect(IPAddress.Loopback, port, null, null);
                    if (ar.AsyncWaitHandle.WaitOne(timeoutMs, false))
                    {
                        probe.EndConnect(ar);
                        return true;
                    }
                }
            }
            catch
            {
            }
            return false;
        }

        private static byte[] ExtractPngFromIco(byte[] icoBytes)
        {
            if (icoBytes == null || icoBytes.Length < 16) return new byte[0];
            for (int i = 0; i <= icoBytes.Length - 8; i++)
            {
                if (icoBytes[i] == 0x89 && icoBytes[i + 1] == 0x50 && icoBytes[i + 2] == 0x4E && icoBytes[i + 3] == 0x47 && icoBytes[i + 4] == 0x0D && icoBytes[i + 5] == 0x0A && icoBytes[i + 6] == 0x1A && icoBytes[i + 7] == 0x0A)
                {
                    int len = icoBytes.Length - i;
                    byte[] png = new byte[len];
                    Buffer.BlockCopy(icoBytes, i, png, 0, len);
                    return png;
                }
            }
            return new byte[0];
        }

        private static void AcceptLoop(TcpListener listener)
        {
            while (true)
            {
                TcpClient client = null;
                try
                {
                    client = listener.AcceptTcpClient();
                }
                catch
                {
                    break;
                }
                TcpClient captured = client;
                ThreadPool.QueueUserWorkItem(delegate(object state)
                {
                    HandleClient(captured);
                });
            }
        }

        private static int FindHeaderEnd(byte[] buf, int len)
        {
            for (int i = 0; i <= len - 4; i++)
            {
                if (buf[i] == 13 && buf[i + 1] == 10 && buf[i + 2] == 13 && buf[i + 3] == 10)
                {
                    return i;
                }
            }
            return -1;
        }

        private static int ParseContentLength(string headersText)
        {
            string[] lines = headersText.Split(new string[] { "\r\n" }, StringSplitOptions.None);
            for (int i = 1; i < lines.Length; i++)
            {
                int colon = lines[i].IndexOf(':');
                if (colon <= 0) continue;
                string name = lines[i].Substring(0, colon).Trim();
                if (string.Equals(name, "Content-Length", StringComparison.OrdinalIgnoreCase))
                {
                    int val;
                    if (int.TryParse(lines[i].Substring(colon + 1).Trim(), out val) && val >= 0)
                    {
                        return val;
                    }
                }
            }
            return 0;
        }

        private static string ReadRawJsonObjectOrNull(string path)
        {
            try
            {
                if (string.IsNullOrEmpty(path) || !File.Exists(path)) return "null";
                FileInfo fi = new FileInfo(path);
                if (fi.Length <= 2 || fi.Length > 24 * 1024 * 1024) return "null";
                string text = File.ReadAllText(path, Encoding.UTF8).Trim();
                if (text.StartsWith("{") && text.EndsWith("}"))
                {
                    return text;
                }
            }
            catch
            {
            }
            return "null";
        }

        private static string ReadBackupStatesJsonArray()
        {
            System.Collections.Generic.List<string> items = new System.Collections.Generic.List<string>();
            try
            {
                string bakJson = ReadRawJsonObjectOrNull(_deviceStateFile + ".bak");
                if (bakJson != "null")
                {
                    items.Add(bakJson);
                }
                if (!string.IsNullOrEmpty(_backupRootDir) && Directory.Exists(_backupRootDir))
                {
                    string[] dirs = Directory.GetDirectories(_backupRootDir, "pre-update-*");
                    Array.Sort(dirs, StringComparer.OrdinalIgnoreCase);
                    Array.Reverse(dirs);
                    int dirLimit = Math.Min(4, dirs.Length);
                    string[] candidateNames = new string[] {
                        "otmag-device-state.json",
                        "otmag-legacy-import.json",
                        "otmag-initial-data.json"
                    };
                    for (int i = 0; i < dirLimit; i++)
                    {
                        for (int j = 0; j < candidateNames.Length; j++)
                        {
                            string fPath = Path.Combine(dirs[i], candidateNames[j]);
                            string jsonObj = ReadRawJsonObjectOrNull(fPath);
                            if (jsonObj != "null")
                            {
                                items.Add(jsonObj);
                            }
                        }
                    }
                }
            }
            catch
            {
            }
            if (items.Count == 0) return "[]";
            return "[" + string.Join(",", items.ToArray()) + "]";
        }

        private static void HandleClient(TcpClient client)
        {
            try
            {
                client.ReceiveTimeout = 10000;
                client.SendTimeout = 15000;
                using (client)
                using (NetworkStream stream = client.GetStream())
                {
                    byte[] headerBuf = new byte[32768];
                    int totalRead = 0;
                    int headerEnd = -1;
                    while (totalRead < headerBuf.Length)
                    {
                        int n = stream.Read(headerBuf, totalRead, headerBuf.Length - totalRead);
                        if (n <= 0) break;
                        totalRead += n;
                        headerEnd = FindHeaderEnd(headerBuf, totalRead);
                        if (headerEnd >= 0) break;
                    }

                    if (totalRead <= 0 || headerEnd < 0) return;

                    string headerText = Encoding.ASCII.GetString(headerBuf, 0, headerEnd);
                    int lineEnd = headerText.IndexOf("\r\n", StringComparison.Ordinal);
                    string requestLine = lineEnd > 0 ? headerText.Substring(0, lineEnd) : headerText;
                    string[] parts = requestLine.Split(' ');
                    string method = parts.Length > 0 ? parts[0].ToUpperInvariant() : "GET";
                    string rawPath = parts.Length > 1 ? parts[1] : "/";
                    int qIdx = rawPath.IndexOf('?');
                    string pathOnly = qIdx >= 0 ? rawPath.Substring(0, qIdx) : rawPath;

                    int contentLength = ParseContentLength(headerText);
                    byte[] bodyBytes = new byte[0];
                    bool bodyComplete = (contentLength == 0);
                    if (contentLength > 0 && contentLength <= 64 * 1024 * 1024)
                    {
                        bodyBytes = new byte[contentLength];
                        int bodyStart = headerEnd + 4;
                        int alreadyRead = Math.Min(contentLength, totalRead - bodyStart);
                        if (alreadyRead > 0)
                        {
                            Buffer.BlockCopy(headerBuf, bodyStart, bodyBytes, 0, alreadyRead);
                        }
                        int bodyOffset = alreadyRead;
                        while (bodyOffset < contentLength)
                        {
                            int n = stream.Read(bodyBytes, bodyOffset, contentLength - bodyOffset);
                            if (n <= 0) break;
                            bodyOffset += n;
                        }
                        bodyComplete = (bodyOffset == contentLength);
                    }

                    if (method == "OPTIONS")
                    {
                        WriteResponse(stream, "204 No Content", "text/plain", new byte[0], true);
                        return;
                    }

                    if (pathOnly == "/__otmag_ping")
                    {
                        Interlocked.Exchange(ref _lastPingTicks, DateTime.UtcNow.Ticks);
                        Interlocked.Exchange(ref _byeTicks, 0);
                        Interlocked.Exchange(ref _pingSeen, 1);
                        byte[] ok = Encoding.ASCII.GetBytes("ok");
                        WriteResponse(stream, "200 OK", "text/plain; charset=utf-8", ok, method == "HEAD");
                        return;
                    }

                    if (pathOnly == "/__otmag_bye")
                    {
                        Interlocked.Exchange(ref _byeTicks, DateTime.UtcNow.Ticks);
                        WriteResponse(stream, "204 No Content", "text/plain", new byte[0], true);
                        return;
                    }

                    if (pathOnly == "/__otmag_save_state" && method == "POST")
                    {
                        Interlocked.Exchange(ref _lastPingTicks, DateTime.UtcNow.Ticks);
                        bool validJsonStart = false;
                        if (bodyComplete && bodyBytes.Length >= 2)
                        {
                            for (int bi = 0; bi < bodyBytes.Length; bi++)
                            {
                                byte b = bodyBytes[bi];
                                if (b == 0x20 || b == 0x09 || b == 0x0D || b == 0x0A || b == 0xEF || b == 0xBB || b == 0xBF) continue;
                                validJsonStart = (b == 0x7B);
                                break;
                            }
                        }
                        if (!bodyComplete || !validJsonStart)
                        {
                            byte[] badPayload = Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"incomplete_or_invalid_json\"}");
                            WriteResponse(stream, "400 Bad Request", "application/json; charset=utf-8", badPayload, false);
                            return;
                        }
                        if (bodyBytes.Length >= 2)
                        {
                            lock (_stateFileLock)
                            {
                                string tmpPath = _deviceStateFile + ".tmp";
                                File.WriteAllBytes(tmpPath, bodyBytes);
                                if (File.Exists(_deviceStateFile))
                                {
                                    try
                                    {
                                        File.Replace(tmpPath, _deviceStateFile, _deviceStateFile + ".bak", true);
                                    }
                                    catch
                                    {
                                        File.Copy(tmpPath, _deviceStateFile, true);
                                        try { File.Delete(tmpPath); } catch { }
                                    }
                                }
                                else
                                {
                                    File.Move(tmpPath, _deviceStateFile);
                                }
                            }
                        }
                        byte[] savedOk = Encoding.UTF8.GetBytes("{\"ok\":true}");
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", savedOk, false);
                        return;
                    }

                    if (pathOnly == "/__otmag_legacy_state")
                    {
                        Interlocked.Exchange(ref _lastPingTicks, DateTime.UtcNow.Ticks);
                        string payload;
                        lock (_stateFileLock)
                        {
                            string devJson = ReadRawJsonObjectOrNull(_deviceStateFile);
                            string legJson = ReadRawJsonObjectOrNull(_legacyImportFile);
                            string initJson = ReadRawJsonObjectOrNull(_initialDataFile);
                            string backupsJson = ReadBackupStatesJsonArray();
                            payload = string.Format(
                                "{{\"deviceState\":{0},\"legacyImport\":{1},\"initialData\":{2},\"backupStates\":{3}}}",
                                devJson,
                                legJson,
                                initJson,
                                backupsJson
                            );
                        }
                        byte[] jsonBytes = Encoding.UTF8.GetBytes(payload);
                        WriteResponse(stream, "200 OK", "application/json; charset=utf-8", jsonBytes, method == "HEAD");
                        return;
                    }

                    if (pathOnly == "/favicon.ico")
                    {
                        if (_icoBytes.Length > 0)
                        {
                            WriteResponse(stream, "200 OK", "image/x-icon", _icoBytes, method == "HEAD");
                        }
                        else
                        {
                            WriteResponse(stream, "404 Not Found", "text/plain", new byte[0], true);
                        }
                        return;
                    }

                    if (pathOnly == "/pwa-192x192.png")
                    {
                        byte[] pngBytes = ExtractPngFromIco(_icoBytes);
                        if (pngBytes.Length > 0)
                        {
                            WriteResponse(stream, "200 OK", "image/png", pngBytes, method == "HEAD");
                        }
                        else
                        {
                            WriteResponse(stream, "404 Not Found", "text/plain", new byte[0], true);
                        }
                        return;
                    }

                    if (pathOnly.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
                    {
                        byte[] apiErr = Encoding.UTF8.GetBytes("{\"error\":\"Offline desktop mode: Portal API requires an online Portal server.\"}");
                        WriteResponse(stream, "404 Not Found", "application/json; charset=utf-8", apiErr, method == "HEAD");
                        return;
                    }

                    string lowerPath = pathOnly.ToLowerInvariant();
                    bool isStaticAsset = lowerPath == "/sw.js" || lowerPath.EndsWith(".js") || lowerPath.EndsWith(".mjs") || lowerPath.EndsWith(".css") || lowerPath.EndsWith(".json") || lowerPath.EndsWith(".wasm") || lowerPath.EndsWith(".onnx") || lowerPath.EndsWith(".png") || lowerPath.EndsWith(".jpg") || lowerPath.EndsWith(".jpeg") || lowerPath.EndsWith(".svg") || lowerPath.EndsWith(".ico") || lowerPath.EndsWith(".map") || lowerPath.EndsWith(".txt") || lowerPath.EndsWith(".webmanifest");
                    if (isStaticAsset)
                    {
                        WriteResponse(stream, "404 Not Found", "text/plain; charset=utf-8", new byte[0], true);
                        return;
                    }

                    Interlocked.Exchange(ref _lastPingTicks, DateTime.UtcNow.Ticks);
                    WriteResponse(stream, "200 OK", "text/html; charset=utf-8", _htmlBytes, method == "HEAD");
                }
            }
            catch
            {
            }
        }

        private static void WriteResponse(NetworkStream stream, string status, string contentType, byte[] body, bool headersOnly)
        {
            string headers = string.Format(
                "HTTP/1.1 {0}\r\nContent-Type: {1}\r\nContent-Length: {2}\r\nCache-Control: no-store, no-cache\r\nConnection: close\r\n\r\n",
                status,
                contentType,
                body.Length
            );
            byte[] headerBytes = Encoding.ASCII.GetBytes(headers);
            stream.Write(headerBytes, 0, headerBytes.Length);
            if (!headersOnly && body.Length > 0)
            {
                stream.Write(body, 0, body.Length);
            }
            stream.Flush();
        }

        private static void LaunchWindow(string url, string profileDir)
        {
            string hostExe = FindStandaloneWindowHost();
            if (!string.IsNullOrEmpty(hostExe))
            {
                try
                {
                    if (IsChromiumHost(hostExe))
                    {
                        string args = string.Format(
                            "--app=\"{0}\" --user-data-dir=\"{1}\" --window-size=1280,820 --no-first-run --no-default-browser-check --disable-logging --log-level=3 --disable-extensions --disable-background-timer-throttling --disable-renderer-backgrounding --disable-default-apps --disable-popup-blocking --disable-features=msEdgePluginBrowser,EdgeShoppingAssistant,msEdgeSidebarV2,HardwareMediaKeyHandling",
                            url,
                            profileDir
                        );
                        Process.Start(new ProcessStartInfo(hostExe, args)
                        {
                            UseShellExecute = false,
                            CreateNoWindow = true
                        });
                        return;
                    }
                    Process.Start(new ProcessStartInfo(hostExe, "\"" + url + "\"")
                    {
                        UseShellExecute = false
                    });
                    return;
                }
                catch
                {
                }
            }

            Process.Start(new ProcessStartInfo(url)
            {
                UseShellExecute = true
            });
        }

        private static bool IsChromiumHost(string exePath)
        {
            string name = Path.GetFileName(exePath).ToLowerInvariant();
            return name == "msedge.exe" || name == "chrome.exe" || name == "brave.exe" || name == "vivaldi.exe" || name == "opera.exe";
        }

        private static string CombineIfPresent(string baseDir, string relPath)
        {
            if (string.IsNullOrEmpty(baseDir) || string.IsNullOrEmpty(relPath)) return null;
            return Path.Combine(baseDir, relPath);
        }

        private static string FindStandaloneWindowHost()
        {
            string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)");
            string pf64 = Environment.GetEnvironmentVariable("ProgramW6432");
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string local = Environment.GetEnvironmentVariable("LOCALAPPDATA");
            if (string.IsNullOrEmpty(local))
            {
                local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            }

            string[] candidates = new string[]
            {
                CombineIfPresent(pf86, "Microsoft\\Edge\\Application\\msedge.exe"),
                CombineIfPresent(pf, "Microsoft\\Edge\\Application\\msedge.exe"),
                CombineIfPresent(pf64, "Microsoft\\Edge\\Application\\msedge.exe"),
                CombineIfPresent(local, "Microsoft\\Edge\\Application\\msedge.exe"),
                CombineIfPresent(pf, "Google\\Chrome\\Application\\chrome.exe"),
                CombineIfPresent(pf86, "Google\\Chrome\\Application\\chrome.exe"),
                CombineIfPresent(pf64, "Google\\Chrome\\Application\\chrome.exe"),
                CombineIfPresent(local, "Google\\Chrome\\Application\\chrome.exe"),
                CombineIfPresent(pf, "BraveSoftware\\Brave-Browser\\Application\\brave.exe"),
                CombineIfPresent(pf86, "BraveSoftware\\Brave-Browser\\Application\\brave.exe"),
                CombineIfPresent(local, "BraveSoftware\\Brave-Browser\\Application\\brave.exe"),
                CombineIfPresent(local, "Vivaldi\\Application\\vivaldi.exe"),
                CombineIfPresent(pf, "Vivaldi\\Application\\vivaldi.exe"),
                CombineIfPresent(pf, "Opera\\opera.exe"),
                CombineIfPresent(local, "Programs\\Opera\\opera.exe"),
                CombineIfPresent(pf, "Mozilla Firefox\\firefox.exe"),
                CombineIfPresent(pf86, "Mozilla Firefox\\firefox.exe"),
                CombineIfPresent(pf64, "Mozilla Firefox\\firefox.exe")
            };

            for (int i = 0; i < candidates.Length; i++)
            {
                if (!string.IsNullOrEmpty(candidates[i]) && File.Exists(candidates[i]))
                {
                    return candidates[i];
                }
            }

            string[] regExeNames = new string[] { "msedge.exe", "chrome.exe", "brave.exe", "vivaldi.exe", "opera.exe", "firefox.exe" };
            for (int i = 0; i < regExeNames.Length; i++)
            {
                string fromReg = LookupAppPath(regExeNames[i]);
                if (!string.IsNullOrEmpty(fromReg) && File.Exists(fromReg))
                {
                    return fromReg;
                }
            }
            return null;
        }

        private static string LookupAppPath(string exeName)
        {
            RegistryKey[] roots = new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser };
            string[] subKeys = new string[]
            {
                "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\" + exeName,
                "SOFTWARE\\Wow6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths\\" + exeName
            };
            for (int i = 0; i < roots.Length; i++)
            {
                for (int j = 0; j < subKeys.Length; j++)
                {
                    try
                    {
                        using (RegistryKey key = roots[i].OpenSubKey(subKeys[j]))
                        {
                            if (key != null)
                            {
                                object val = key.GetValue("");
                                if (val != null)
                                {
                                    string s = val.ToString().Trim().Trim('"');
                                    if (!string.IsNullOrEmpty(s)) return s;
                                }
                            }
                        }
                    }
                    catch
                    {
                    }
                }
            }
            return null;
        }
    }
}

'@

if (Test-Path -LiteralPath $exePath -PathType Leaf) {
    for ($attempt = 0; $attempt -lt 6; $attempt++) {
        try {
            Remove-Item -LiteralPath $exePath -Force -ErrorAction Stop
            break
        } catch {
            Start-Sleep -Milliseconds 250
        }
    }
}

try {
    $codeProvider = New-Object Microsoft.CSharp.CSharpCodeProvider
    $compilerParams = New-Object System.CodeDom.Compiler.CompilerParameters
    $compilerParams.GenerateExecutable = $true
    $compilerParams.OutputAssembly = $exePath
    $compilerParams.ReferencedAssemblies.Add("System.dll") | Out-Null
    if ($hasDesktopIcon) {
        $compilerParams.CompilerOptions = "/target:winexe /optimize+ /win32icon:`"$icoPath`""
    } else {
        $compilerParams.CompilerOptions = "/target:winexe /optimize+"
    }
    $compileResult = $codeProvider.CompileAssemblyFromSource($compilerParams, $csharpHostCode)
    if ((-not $compileResult.Errors.HasErrors) -and (Test-Path -LiteralPath $exePath -PathType Leaf)) {
        $standaloneBuilt = $true
        Unblock-OtMagFile -FilePath $exePath
    }
} catch {
    $standaloneBuilt = $false
}

if (-not $standaloneBuilt) {
    $cscCandidates = @(
        (Join-Path $env:SystemRoot "Microsoft.NET\Framework64\v4.0.30319\csc.exe"),
        (Join-Path $env:SystemRoot "Microsoft.NET\Framework\v4.0.30319\csc.exe"),
        (Join-Path $env:SystemRoot "Microsoft.NET\Framework64\v3.5\csc.exe"),
        (Join-Path $env:SystemRoot "Microsoft.NET\Framework\v3.5\csc.exe")
    )
    $cscExe = $cscCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -First 1
    if ($cscExe) {
        $tempCsPath = Join-Path $env:TEMP ("otmag-host-" + $PID + ".cs")
        try {
            [System.IO.File]::WriteAllText($tempCsPath, $csharpHostCode, [System.Text.Encoding]::UTF8)
            $cscArgs = @("/nologo", "/target:winexe", "/optimize+", "/r:System.dll", "/out:$exePath")
            if ($hasDesktopIcon) { $cscArgs += "/win32icon:$icoPath" }
            $cscArgs += $tempCsPath
            $cscOutput = & $cscExe @cscArgs 2>&1
            if (($LASTEXITCODE -eq 0) -and (Test-Path -LiteralPath $exePath -PathType Leaf)) {
                $standaloneBuilt = $true
                Unblock-OtMagFile -FilePath $exePath
            } elseif ($cscOutput) {
                Write-Warning ("csc.exe fallback exited with code " + $LASTEXITCODE + ": " + (($cscOutput | Out-String).Trim()))
            }
        } catch {
            $standaloneBuilt = $false
        } finally {
            if (Test-Path -LiteralPath $tempCsPath) { Remove-Item -LiteralPath $tempCsPath -Force -ErrorAction SilentlyContinue }
        }
    }
}

$vbsPath = Join-Path $installDirectory "Launch-OtMag.vbs"
$vbsContent = @'
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
appDir = fso.GetParentFolderName(WScript.ScriptFullName)
htmlFile = fso.BuildPath(appDir, "Class Report Card Studio.html")
profileDir = fso.BuildPath(appDir, "AppProfile")
If Not fso.FolderExists(profileDir) Then
  On Error Resume Next
  fso.CreateFolder(profileDir)
  On Error GoTo 0
End If
Dim candidates(10)
pf86 = sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%")
pf = sh.ExpandEnvironmentStrings("%ProgramFiles%")
localApp = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%")
candidates(0) = pf86 & "\Microsoft\Edge\Application\msedge.exe"
candidates(1) = pf & "\Microsoft\Edge\Application\msedge.exe"
candidates(2) = localApp & "\Microsoft\Edge\Application\msedge.exe"
candidates(3) = pf & "\Google\Chrome\Application\chrome.exe"
candidates(4) = pf86 & "\Google\Chrome\Application\chrome.exe"
candidates(5) = localApp & "\Google\Chrome\Application\chrome.exe"
candidates(6) = pf & "\BraveSoftware\Brave-Browser\Application\brave.exe"
candidates(7) = localApp & "\BraveSoftware\Brave-Browser\Application\brave.exe"
candidates(8) = localApp & "\Vivaldi\Application\vivaldi.exe"
candidates(9) = pf & "\Mozilla Firefox\firefox.exe"
candidates(10) = pf86 & "\Mozilla Firefox\firefox.exe"
fileUri = "file:///" & Replace(htmlFile, "\", "/")
launched = False
For i = 0 To UBound(candidates)
  c = candidates(i)
  If InStr(c, "%") = 0 And fso.FileExists(c) Then
    If InStr(LCase(c), "firefox.exe") > 0 Then
      sh.Run """" & c & """ """ & fileUri & """", 1, False
    Else
      sh.Run """" & c & """ --app=""" & fileUri & """ --user-data-dir=""" & profileDir & """ --window-size=1280,820 --no-first-run --no-default-browser-check --disable-popup-blocking", 1, False
    End If
    launched = True
    Exit For
  End If
Next
If Not launched Then
  sh.Run """" & htmlFile & """", 1, False
End If
'@
try {
    [System.IO.File]::WriteAllText($vbsPath, $vbsContent, [System.Text.Encoding]::ASCII)
} catch {
}

$shortcutTarget = $installedFile
$shortcutArgs = ""
if ($standaloneBuilt) {
    $shortcutTarget = $exePath
    $shortcutArgs = ""
} else {
    $fallbackHosts = @(
        (Join-SafePath $pf86Dir "Microsoft\Edge\Application\msedge.exe"),
        (Join-SafePath $pfDir "Microsoft\Edge\Application\msedge.exe"),
        (Join-SafePath $localAppDataDir "Microsoft\Edge\Application\msedge.exe"),
        (Join-SafePath $pfDir "Google\Chrome\Application\chrome.exe"),
        (Join-SafePath $pf86Dir "Google\Chrome\Application\chrome.exe"),
        (Join-SafePath $localAppDataDir "Google\Chrome\Application\chrome.exe"),
        (Join-SafePath $pfDir "BraveSoftware\Brave-Browser\Application\brave.exe"),
        (Join-SafePath $localAppDataDir "BraveSoftware\Brave-Browser\Application\brave.exe")
    )
    $foundFallback = $false
    foreach ($candidateHost in $fallbackHosts) {
        if ($candidateHost -and (Test-Path -LiteralPath $candidateHost -PathType Leaf)) {
            $installedUri = ([System.Uri]$installedFile).AbsoluteUri
            $shortcutTarget = $candidateHost
            $shortcutArgs = "--app=`"$installedUri`" --user-data-dir=`"$profileDirectory`" --window-size=1280,820 --no-first-run --disable-popup-blocking"
            $foundFallback = $true
            break
        }
    }
    if ((-not $foundFallback) -and (Test-Path -LiteralPath $vbsPath -PathType Leaf)) {
        $wscriptExe = Join-Path $env:SystemRoot "System32\wscript.exe"
        if (Test-Path -LiteralPath $wscriptExe -PathType Leaf) {
            $shortcutTarget = $wscriptExe
            $shortcutArgs = "//nologo `"$vbsPath`""
        }
    }
}

$shell = New-Object -ComObject WScript.Shell
$desktopPath = [Environment]::GetFolderPath("Desktop")
$legacyDesktopShortcut = Join-Path $desktopPath "Class Report Card Studio.lnk"
if (Test-Path -LiteralPath $legacyDesktopShortcut -PathType Leaf) {
    Remove-Item -LiteralPath $legacyDesktopShortcut -Force
}
$oldOtMagDesktopShortcut = Join-Path $desktopPath "OtMag.lnk"
if (Test-Path -LiteralPath $oldOtMagDesktopShortcut -PathType Leaf) {
    Remove-Item -LiteralPath $oldOtMagDesktopShortcut -Force
}
$desktopShortcut = $shell.CreateShortcut((Join-Path $desktopPath "OtMag REPORT CARD SYSTEM.lnk"))
$desktopShortcut.TargetPath = $shortcutTarget
$desktopShortcut.Arguments = $shortcutArgs
$desktopShortcut.WorkingDirectory = $installDirectory
if ($hasDesktopIcon) {
    $desktopShortcut.IconLocation = "$icoPath,0"
}
$desktopShortcut.Description = "Open OtMag REPORT CARD SYSTEM standalone desktop app (works offline and online)"
$desktopShortcut.Save()

$programsDirectory = [Environment]::GetFolderPath("Programs")
$legacyStartMenuDirectory = Join-Path $programsDirectory "Class Report Card Studio"
$legacyStartShortcut = Join-Path $legacyStartMenuDirectory "Class Report Card Studio.lnk"
if (Test-Path -LiteralPath $legacyStartShortcut -PathType Leaf) {
    Remove-Item -LiteralPath $legacyStartShortcut -Force
}
if (Test-Path -LiteralPath $legacyStartMenuDirectory -PathType Container) {
    $legacyStartMenuItems = @(Get-ChildItem -LiteralPath $legacyStartMenuDirectory -Force -ErrorAction SilentlyContinue)
    if ($legacyStartMenuItems.Count -eq 0) {
        Remove-Item -LiteralPath $legacyStartMenuDirectory
    }
}
$oldOtMagStartMenuDirectory = Join-Path $programsDirectory "OtMag"
$oldOtMagStartShortcut = Join-Path $oldOtMagStartMenuDirectory "OtMag.lnk"
if (Test-Path -LiteralPath $oldOtMagStartShortcut -PathType Leaf) {
    Remove-Item -LiteralPath $oldOtMagStartShortcut -Force
}
if (Test-Path -LiteralPath $oldOtMagStartMenuDirectory -PathType Container) {
    $oldOtMagStartMenuItems = @(Get-ChildItem -LiteralPath $oldOtMagStartMenuDirectory -Force -ErrorAction SilentlyContinue)
    if ($oldOtMagStartMenuItems.Count -eq 0) {
        Remove-Item -LiteralPath $oldOtMagStartMenuDirectory
    }
}
$startMenuDirectory = Join-Path $programsDirectory "OtMag REPORT CARD SYSTEM"
New-Item -ItemType Directory -Path $startMenuDirectory -Force | Out-Null
$startShortcut = $shell.CreateShortcut((Join-Path $startMenuDirectory "OtMag REPORT CARD SYSTEM.lnk"))
$startShortcut.TargetPath = $shortcutTarget
$startShortcut.Arguments = $shortcutArgs
$startShortcut.WorkingDirectory = $installDirectory
if ($hasDesktopIcon) {
    $startShortcut.IconLocation = "$icoPath,0"
}
$startShortcut.Description = "Open OtMag REPORT CARD SYSTEM standalone desktop app (works offline and online)"
$startShortcut.Save()

try {
    Start-Process -FilePath "ie4uinit.exe" -ArgumentList "-show" -WindowStyle Hidden -ErrorAction SilentlyContinue
} catch {
}
try {
    Start-Process -FilePath "ie4uinit.exe" -ArgumentList "-ClearIconCache" -WindowStyle Hidden -ErrorAction SilentlyContinue
} catch {
}

Write-Host ""
Write-Host "OtMag REPORT CARD SYSTEM was installed as a standalone desktop app." -ForegroundColor Green
Write-Host ("Install folder: " + $installDirectory) -ForegroundColor White
Write-Host "Use the desktop or Start Menu shortcut (with the OtMag desktop icon) to open it in its own window."
Write-Host "Works both offline (100% local) and online (AI lesson notes, TLMs & Google Cloud Sync) without depending on your regular browser."
Write-Host "Configured desktop app profile to allow Google Cloud Sync sign-in pop-ups for localhost and Google Auth." -ForegroundColor Cyan
if (-not $standaloneBuilt) {
    Write-Host "Note: Standalone server launcher could not compile (.NET csc unavailable). Offline features work, but Google Cloud Sync requires http://localhost." -ForegroundColor Yellow
} else {
    Write-Host "Cloud Sync tip: If Google sign-in says unauthorized-domain, add localhost under Firebase Console > Authentication > Settings > Authorized domains (project brave-snowfall-k6t0w)." -ForegroundColor Yellow
}
if ($preservedExistingFiles) {
    Write-Host "Preserved all existing saved user files and entered student data from your previous installation." -ForegroundColor Cyan
}
if ($migratedLegacyData) {
    Write-Host "Migrated existing files into your C:\Users installation folder so nothing was lost." -ForegroundColor Cyan
}
if ($capturedPreviousData) {
    Write-Host ("Captured previous app data (" + $capturedStudentsCount + " student(s)) so it is ready in your standalone app.") -ForegroundColor Cyan
}
