# Smoke: driver Make Contribution + association reverse/correct hooks
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

$required = @(
  'html/make-contribution.html',
  'js/make-contribution.js',
  'js/pending-requests.js'
)

foreach ($p in $required) {
  if (-not (Test-Path (Join-Path $root $p))) { throw "Missing $p" }
}

$makeJs = Get-Content 'js/make-contribution.js' -Raw
$pendingJs = Get-Content 'js/pending-requests.js' -Raw
$assocJs = Get-Content 'association/js/app.js' -Raw
$chainJs = Get-Content 'js/chain-read.js' -Raw

if ($chainJs -notmatch 'loadRegisteredMembers') { throw 'chain-read must load members from events' }
if ($chainJs -notmatch 'parseMemberStruct') { throw 'chain-read must normalize member tuples' }

if ($makeJs -notmatch 'addPendingRequest') { throw 'make-contribution.js must queue pending requests' }
if ($makeJs -notmatch 'sendAvaxToAssociation') { throw 'make-contribution.js must support AVAX payment' }
if ($pendingJs -notmatch 'setRecordDraft') { throw 'pending-requests.js must set record draft' }
if ($assocJs -notmatch 'pendingRequestsPanel') { throw 'association app must show pending driver requests' }
if ($assocJs -notmatch 'open-reverse') { throw 'association app must support reversal UI' }
if ($assocJs -notmatch 'open-correct') { throw 'association app must support correction UI' }
if ($assocJs -notmatch 'reverseOnChain') { throw 'association app must call reverseContribution on chain' }
if ($assocJs -notmatch 'correctOnChain') { throw 'association app must call recordCorrection on chain' }

$html = Get-Content 'html/index.html' -Raw
if ($html -notmatch 'make-contribution.html') { throw 'driver dashboard must link Make Contribution' }

Write-Host 'smoke-features.ps1: PASS'
forge test -q
if ($LASTEXITCODE -ne 0) { throw 'forge test failed' }
Write-Host 'forge test: PASS'