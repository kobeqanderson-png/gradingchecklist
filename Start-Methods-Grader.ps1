$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $here
$node = Get-Command node -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Host "Node.js was not found on PATH."
    Write-Host "Install Node.js from https://nodejs.org and then run this script again."
    Pause
    exit 1
}
Write-Host "Starting PSYC.314 Methods Grader..."
Write-Host "Open http://localhost:8765 in your browser."
Start-Process "http://localhost:8765"
& $node server.js
