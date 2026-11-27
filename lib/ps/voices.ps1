param([Parameter(Mandatory = $true)][string]$PayloadPath)
$ErrorActionPreference = 'Stop'

$payload = Get-Content -LiteralPath $PayloadPath -Raw -Encoding UTF8 | ConvertFrom-Json

function Write-Result($value) {
  $json = $value | ConvertTo-Json -Compress -Depth 8
  [System.IO.File]::WriteAllText([string]$payload.resultPath, $json, [System.Text.UTF8Encoding]::new($false))
}

function Normalize-Name([string]$name) {
  return (($name -replace '\s+', ' ').Trim().ToLowerInvariant())
}

try {
  $voices = New-Object System.Collections.ArrayList
  $seen = @{}

  function Add-Voice([string]$name, [string]$id, [string]$locale, [string]$gender, [string]$age, [string]$source, [string]$description) {
    if ([string]::IsNullOrWhiteSpace($name)) { return }
    $key = Normalize-Name $name
    if ($seen.ContainsKey($key)) { return }
    $seen[$key] = $true
    [void]$voices.Add([ordered]@{
      name        = $name
      displayName = $name
      id          = $id
      locale      = $locale
      culture     = $locale
      gender      = $gender
      age         = $age
      source      = $source
      description = $description
    })
  }

  # Windows OneCore voices (what Windows itself shows in Speech settings).
  try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media, ContentType = WindowsRuntime]
    foreach ($voice in [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices) {
      Add-Voice ([string]$voice.DisplayName) ([string]$voice.Id) ([string]$voice.Language) ([string]$voice.Gender) '' 'onecore' ''
    }
  } catch {
    # WinRT synthesis may be unavailable; SAPI still works.
  }

  # Classic SAPI (Desktop) voices.
  Add-Type -AssemblyName System.Speech
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  try {
    foreach ($installed in $synth.GetInstalledVoices()) {
      if (-not $installed.Enabled) { continue }
      $info = $installed.VoiceInfo
      Add-Voice $info.Name ([string]$info.Id) ([string]$info.Culture.Name) ([string]$info.Gender) ([string]$info.Age) 'sapi' ([string]$info.Description)
    }
  } finally {
    $synth.Dispose()
  }

  # Registry fallback for OneCore tokens that WinRT did not list.
  try {
    $oneCore = 'HKLM:\SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens'
    if (Test-Path $oneCore) {
      foreach ($key in Get-ChildItem $oneCore) {
        $props = Get-ItemProperty $key.PSPath
        $name = [string]$props.'(default)'
        if ([string]::IsNullOrWhiteSpace($name)) { $name = $key.PSChildName }
        $base = ($name -split ' - ')[0].Trim()
        $locale = ''
        if ($key.PSChildName -match '_([a-z]{2})([A-Z]{2})_') {
          $locale = $matches[1] + '-' + $matches[2]
        }
        Add-Voice $base $key.PSChildName $locale '' '' 'onecore-registry' ''
      }
    }
  } catch {
    # Registry is best-effort.
  }

  $sorted = @($voices | Sort-Object -Property @{ Expression = { if ([string]$_.locale -like 'zh*') { 0 } else { 1 } } }, name)
  Write-Result ([ordered]@{ ok = $true; voices = $sorted })
} catch {
  Write-Result ([ordered]@{ ok = $false; error = $_.Exception.Message })
  exit 1
}
