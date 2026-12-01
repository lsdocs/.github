# win-dev-cmd: runs the newest Visual Studio's vcvarsall.bat and exports
# what it changes in the environment to the job (GITHUB_ENV, GITHUB_PATH).
# Inputs (environment): INPUT_ARCH, INPUT_TOOLSET, INPUT_SDK.
$ErrorActionPreference = 'Stop'

$arch = $env:INPUT_ARCH
if (-not $arch) {
    switch ($env:RUNNER_ARCH) {
        'X64' { $arch = 'x64' }
        'ARM64' { $arch = 'arm64' }
        'X86' { $arch = 'x86' }
        default { throw "win-dev-cmd: unknown runner architecture '$env:RUNNER_ARCH'; set the arch input" }
    }
}

# vswhere ships with the Visual Studio Installer, at a fixed path.
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (-not (Test-Path $vswhere)) { throw "win-dev-cmd: no vswhere at $vswhere" }
# Any edition, Build Tools included; prereleases too, so a runner image
# that has only a preview still works.
$installs = & $vswhere -products * -prerelease -sort -format json | ConvertFrom-Json
$vcvarsall = $null
foreach ($install in $installs) {
    $candidate = Join-Path $install.installationPath 'VC\Auxiliary\Build\vcvarsall.bat'
    if (Test-Path $candidate) {
        $vcvarsall = $candidate
        Write-Host "Visual Studio: $($install.displayName) ($($install.installationVersion)) at $($install.installationPath)"
        break
    }
}
if (-not $vcvarsall) { throw 'win-dev-cmd: no Visual Studio with the C++ tools (vcvarsall.bat) found' }

$vcvarsArgs = @($arch)
if ($env:INPUT_SDK) { $vcvarsArgs += $env:INPUT_SDK }
if ($env:INPUT_TOOLSET) { $vcvarsArgs += "-vcvars_ver=$($env:INPUT_TOOLSET)" }

# The environment before and after, as cmd sees it (`set`), from a
# temporary batch file (no command-line quoting through PowerShell), in
# UTF-8. vcvarsall.bat exits 0 on some errors but prints `[ERROR:...]`:
# both are checked.
$env:VSCMD_SKIP_SENDTELEMETRY = '1'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$marker = '----- win-dev-cmd environment -----'
$batch = Join-Path $env:RUNNER_TEMP "win-dev-cmd-$([guid]::NewGuid().ToString('N')).cmd"
$vcvarsLine = 'call "' + $vcvarsall + '" ' + ($vcvarsArgs -join ' ')
Set-Content -LiteralPath $batch -Encoding ascii -Value @(
    '@echo off'
    'chcp 65001 >nul'
    'set'
    "echo $marker"
    $vcvarsLine
    'if errorlevel 1 exit /b 1'
    "echo $marker"
    'set'
)
$output = @(cmd.exe /d /c $batch)
$code = $LASTEXITCODE
Remove-Item -LiteralPath $batch
$first = [Array]::IndexOf($output, $marker)
$second = if ($first -ge 0) { [Array]::IndexOf($output, $marker, $first + 1) } else { -1 }
if ($code -ne 0 -or $second -lt 0 -or ($output | Select-String -SimpleMatch '[ERROR:')) {
    $output | Write-Host
    throw "win-dev-cmd: vcvarsall.bat $($vcvarsArgs -join ' ') failed (exit $code)"
}
$before = $output[0..($first - 1)]
$after = if ($second + 1 -lt $output.Length) { $output[($second + 1)..($output.Length - 1)] } else { @() }

function ConvertTo-EnvTable($lines) {
    # Names are case-insensitive on Windows.
    $table = [System.Collections.Generic.Dictionary[string, string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($line in $lines) {
        $eq = $line.IndexOf('=')
        # Skip cmd's hidden =C:-style entries (a name starting with '=').
        if ($eq -gt 0) { $table[$line.Substring(0, $eq)] = $line.Substring($eq + 1) }
    }
    return $table
}
$old = ConvertTo-EnvTable $before
$new = ConvertTo-EnvTable $after

$count = 0
foreach ($name in $new.Keys) {
    if ($name -eq 'PATH') { continue }
    $value = $new[$name]
    if ($old.ContainsKey($name) -and $old[$name] -ceq $value) { continue }
    # The delimiter form, safe for any value.
    $delimiter = "EOF_$([guid]::NewGuid().ToString('N'))"
    Add-Content -LiteralPath $env:GITHUB_ENV -Encoding utf8 -Value "$name<<$delimiter`n$value`n$delimiter"
    $count++
}

# PATH: the entries vcvarsall.bat added, in its order. The runner puts each
# GITHUB_PATH line before the ones read earlier, so they go in reversed.
$oldPath = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
foreach ($p in ($old['PATH'] -split ';')) { if ($p) { [void]$oldPath.Add($p.TrimEnd('\')) } }
$added = [System.Collections.Generic.List[string]]::new()
foreach ($p in ($new['PATH'] -split ';')) {
    if ($p -and -not $oldPath.Contains($p.TrimEnd('\')) -and -not $added.Contains($p)) { $added.Add($p) }
}
$added.Reverse()
foreach ($p in $added) { Add-Content -LiteralPath $env:GITHUB_PATH -Encoding utf8 -Value $p }

Write-Host "win-dev-cmd: vcvarsall.bat $($vcvarsArgs -join ' '): $count variables, $($added.Count) PATH entries"
