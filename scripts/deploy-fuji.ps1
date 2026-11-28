# Deploy TaxiLedger to Avalanche Fuji. Requires .env with DEPLOYER_PRIVATE_KEY (test wallet only).
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot\..

if (-not (Test-Path .env)) {
    Write-Error "Missing .env — copy .env.example to .env and set DEPLOYER_PRIVATE_KEY (no 0x prefix is OK for forge)."
}

Get-Content .env | ForEach-Object {
    if ($_ -match '^\s*([^#=]+)=(.*)$') {
        $name = $matches[1].Trim()
        $val = $matches[2].Trim().Trim('"').Trim("'")
        Set-Item -Path "Env:$name" -Value $val
    }
}

$rpc = if ($env:FUJI_RPC_URL) { $env:FUJI_RPC_URL } else { "https://api.avax-test.network/ext/bc/C/rpc" }

if (-not $env:DEPLOYER_PRIVATE_KEY) {
    Write-Error "DEPLOYER_PRIVATE_KEY missing in .env"
}
$key = $env:DEPLOYER_PRIVATE_KEY.Trim().TrimStart("0x")

Write-Host "Deploying to Fuji ($rpc)..."
forge script script/Deploy.s.sol:Deploy `
    --rpc-url $rpc `
    --private-key $key `
    --broadcast `
    -vvv

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "Check broadcast/run-latest.json for the contract address, or Snowtrace for your deployer wallet."
}