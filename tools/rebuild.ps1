param([switch]$ReuseVectors)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
if (Test-Path -LiteralPath '京津冀.bjmap') { throw 'Move the existing .bjmap out of the project first.' }
New-Item -ItemType Directory -Force -Path build, DEM | Out-Null
$env:PYTHONDONTWRITEBYTECODE='1'
function Invoke-BuildStep([string]$program,[string[]]$arguments) {
    & $program @arguments
    if ($LASTEXITCODE -ne 0) { throw "$program $arguments returned $LASTEXITCODE" }
}
$env:OPENBLAS_NUM_THREADS='1'
if (!$ReuseVectors) {
    Invoke-BuildStep python @('tools/osm.py')
    Invoke-BuildStep node @('--expose-gc','--max-old-space-size=2304','tools/vectors.mjs')
}
Invoke-BuildStep python @('tools/links.py')
Invoke-BuildStep python @('tools/elevation.py')
Invoke-BuildStep python @('tools/terrain.py')
Invoke-BuildStep node @('tools/pack.mjs')
Invoke-BuildStep python @('tools/portals.py')
Copy-Item -LiteralPath '京津冀.bjmap' -Destination 'build/input.bjmap' -Force
Invoke-BuildStep python @('tools/compact.py','build/input.bjmap')
Invoke-BuildStep python @('tools/engine.py')
Invoke-BuildStep .\tools\windows.cmd @()
Invoke-BuildStep node @('check/reader.mjs')
