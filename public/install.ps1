# Sets up InsightFlow on Windows, or updates it:   irm __SITE__/install.ps1 | iex
# Everything goes in one folder, .insightflow in your user folder. No administrator rights needed.
# Your own files go in the folder you choose, and this script never touches them.
& {
  $ErrorActionPreference = 'Stop'
  $progress = $global:ProgressPreference
  $global:ProgressPreference = 'SilentlyContinue'    # the progress bar makes downloads many times slower
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $base = if ($env:INSIGHTFLOW_HOME) { $env:INSIGHTFLOW_HOME } else { Join-Path $HOME '.insightflow' }
  $source = if ($env:INSIGHTFLOW_SOURCE) { $env:INSIGHTFLOW_SOURCE } else { '__SOURCE__/archive/refs/heads/main.zip' }
  $app = Join-Path $base 'app'
  $new = Join-Path $base 'app.new'
  $nodeDir = Join-Path $base 'node'
  $temp = Join-Path $base 'download'

  function Test-Node($exe) {
    try { $v = & $exe -p 'process.versions.node'; return [version]$v -ge [version]'24.12.0' } catch { return $false }
  }
  function Get-Download($from, $to) {
    if (Test-Path -LiteralPath $from) { Copy-Item -LiteralPath $from $to } else { Invoke-WebRequest -UseBasicParsing $from -OutFile $to }
  }
  function Remove-Folder($dir) { if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force } }

  Write-Host ''
  Write-Host '  InsightFlow' -ForegroundColor DarkYellow
  try {
    $running = $null
    try { $running = Invoke-RestMethod 'http://127.0.0.1:8790/api/ping' -TimeoutSec 2 } catch { }
    if ($running -and $running.app -eq 'InsightFlow') { throw 'InsightFlow is already running. Go back to the page and press Test connection. To update it instead, close its window first.' }

    New-Item -ItemType Directory -Force $base | Out-Null
    Remove-Folder $temp; Remove-Folder $new
    New-Item -ItemType Directory $temp | Out-Null

    # 1. Node.js: the one on this computer if it is new enough, otherwise a private copy from nodejs.org
    if (-not (Test-Node (Join-Path $nodeDir 'node.exe'))) {
      $own = Get-Command node.exe -ErrorAction SilentlyContinue
      if ($own -and (Test-Node $own.Source)) { Remove-Folder $nodeDir }
      else {
        Write-Host '  Downloading Node.js (about 35 MB)...'
        $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
        $from = 'https://nodejs.org/dist/latest-v24.x'
        $sums = (Invoke-WebRequest -UseBasicParsing "$from/SHASUMS256.txt").Content
        if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) }
        if ($sums -notmatch "(?m)^([0-9a-f]{64})\s+(node-v[\d.]+-win-$arch\.zip)") { throw 'Node.js could not be found on nodejs.org.' }
        $sum = $Matches[1]; $file = $Matches[2]
        $zip = Join-Path $temp 'node.zip'
        Get-Download "$from/$file" $zip
        if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $sum) { throw 'The Node.js download was damaged. Please run the command again.' }
        Expand-Archive $zip (Join-Path $temp 'node')
        Remove-Folder $nodeDir
        Move-Item -LiteralPath (Get-ChildItem (Join-Path $temp 'node') -Directory)[0].FullName $nodeDir
      }
    }
    if (Test-Path (Join-Path $nodeDir 'node.exe')) { $env:PATH = "$nodeDir;$env:PATH" }

    # 2. InsightFlow itself
    Write-Host '  Downloading InsightFlow...'
    $zip = Join-Path $temp 'app.zip'
    Get-Download $source $zip
    Expand-Archive $zip (Join-Path $temp 'app')
    Move-Item -LiteralPath (Get-ChildItem (Join-Path $temp 'app') -Directory)[0].FullName $new
    Write-Host '  Installing (this takes a minute)...'
    Push-Location $new
    try { & npm.cmd ci --omit=dev --ignore-scripts --no-fund --no-audit --loglevel=error --no-update-notifier | Out-Null; if ($LASTEXITCODE) { throw 'Installing failed. Check your internet connection and run the command again.' } }
    finally { Pop-Location }
    Remove-Folder $app
    Move-Item -LiteralPath $new $app
    Remove-Folder $temp

    # 3. The command that starts it next time
    $start = "@echo off`r`nif exist ""%~dp0node\node.exe"" set ""PATH=%~dp0node;%PATH%""`r`nnode ""%~dp0app\start.js"" %*`r`n"
    [IO.File]::WriteAllText((Join-Path $base 'start.cmd'), $start)
    Write-Host '  Installed.' -ForegroundColor Green
    $global:ProgressPreference = $progress
    & (Join-Path $base 'start.cmd') --setup
  }
  catch { Write-Host "`n  $($_.Exception.Message)`n" -ForegroundColor Red }
  finally { $global:ProgressPreference = $progress }
}
