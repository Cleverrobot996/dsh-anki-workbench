param([Parameter(Mandatory = $true)][string]$PayloadPath)
$ErrorActionPreference = 'Stop'

$payload = Get-Content -LiteralPath $PayloadPath -Raw -Encoding UTF8 | ConvertFrom-Json

function Write-Result($value) {
  $json = $value | ConvertTo-Json -Compress -Depth 10
  [System.IO.File]::WriteAllText([string]$payload.resultPath, $json, [System.Text.UTF8Encoding]::new($false))
}

function Find-LunaDir([string]$explicit) {
  $candidates = New-Object System.Collections.ArrayList
  if (-not [string]::IsNullOrWhiteSpace($explicit)) { [void]$candidates.Add($explicit.Trim()) }
  if (-not [string]::IsNullOrWhiteSpace($env:LUNA_DIR)) { [void]$candidates.Add($env:LUNA_DIR.Trim()) }
  $homeDir = [string]$env:USERPROFILE
  foreach ($base in @(
      (Join-Path $homeDir 'Desktop'),
      (Join-Path $homeDir 'Downloads'),
      (Join-Path $homeDir 'Documents'),
      'C:\Tools',
      'D:\Tools'
    )) {
    if (-not (Test-Path -LiteralPath $base)) { continue }
    try {
      foreach ($dir in Get-ChildItem -LiteralPath $base -Directory -Filter 'LunaTranslator*' -ErrorAction SilentlyContinue) {
        [void]$candidates.Add($dir.FullName)
      }
      foreach ($parent in Get-ChildItem -LiteralPath $base -Directory -ErrorAction SilentlyContinue) {
        foreach ($dir in Get-ChildItem -LiteralPath $parent.FullName -Directory -Filter 'LunaTranslator*' -ErrorAction SilentlyContinue) {
          [void]$candidates.Add($dir.FullName)
        }
      }
    } catch {
      # Best effort only.
    }
  }
  foreach ($candidate in $candidates) {
    if (Test-Path -LiteralPath (Join-Path $candidate 'files\LunaSubprocess64.exe')) { return $candidate }
  }
  return ''
}

function Read-License([string]$lunaDir) {
  if ([string]::IsNullOrWhiteSpace($lunaDir)) { return '' }
  $configPath = Join-Path $lunaDir 'userconfig\config.json'
  if (-not (Test-Path -LiteralPath $configPath)) { return '' }
  try {
    $config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $prop = $config.PSObject.Properties['MicrosoftWindows.Voice.License']
    if ($null -ne $prop) { return [string]$prop.Value }
  } catch {
    # An unreadable config simply means "no license".
  }
  return ''
}

try {
  $lunaDir = Find-LunaDir ([string]$payload.lunaDir)
  $helper = ''
  $license = ''
  if ($lunaDir -ne '') {
    $helper = Join-Path $lunaDir 'files\LunaSubprocess64.exe'
    $license = Read-License $lunaDir
  }

  $voices = New-Object System.Collections.ArrayList
  $seen = @{}
  try {
    $packages = @(Get-AppxPackage -Name 'MicrosoftWindows.Voice.*' -ErrorAction Stop)
  } catch {
    $packages = @()
  }
  foreach ($package in $packages) {
    $dir = [string]$package.InstallLocation
    if ([string]::IsNullOrWhiteSpace($dir) -or -not (Test-Path -LiteralPath (Join-Path $dir 'Tokens.xml'))) { continue }
    try {
      [xml]$tokens = Get-Content -LiteralPath (Join-Path $dir 'Tokens.xml') -Raw -Encoding UTF8
      foreach ($token in @($tokens.SelectNodes('//Token'))) {
        $nameNode = $token.SelectSingleNode("Attribute[@name='Name']")
        if ($null -eq $nameNode) { continue }
        $name = [string]$nameNode.value
        if ([string]::IsNullOrWhiteSpace($name)) { continue }
        $key = $name.Trim().ToLowerInvariant()
        if ($seen.ContainsKey($key)) { continue }
        $seen[$key] = $true
        $languageNode = $token.SelectSingleNode("Attribute[@name='Language']")
        $licenseNode = $token.SelectSingleNode("Attribute[@name='LicenseVersion']")
        $language = if ($null -ne $languageNode) { [string]$languageNode.value } else { '' }
        $licenseVersion = if ($null -ne $licenseNode) { [string]$licenseNode.value } else { '0' }
        [void]$voices.Add([ordered]@{
            id             = 'natural:' + [System.IO.Path]::GetFileName($dir)
            name           = $name
            displayName    = $name
            locale         = $language
            culture        = $language
            gender         = ''
            age            = ''
            source         = 'natural'
            description    = 'Windows 自然语音（Luna 调用）'
            path           = $dir
            licenseVersion = $licenseVersion
          })
      }
    } catch {
      # Skip a broken package but keep scanning.
    }
  }

  $sorted = @($voices | Sort-Object -Property @{ Expression = { if ([string]$_.locale -like 'zh*') { 0 } else { 1 } } }, name)
  $errorText = ''
  if ($helper -eq '' -or -not (Test-Path -LiteralPath $helper)) {
    $errorText = '未找到 LunaTranslator（files\LunaSubprocess64.exe）。可在设置里填写 LunaTranslator 目录。'
  } elseif ([string]::IsNullOrWhiteSpace($license)) {
    $errorText = 'LunaTranslator 配置里没有 MicrosoftWindows.Voice.License，自然语音不可用。'
  } elseif ($sorted.Count -eq 0) {
    $errorText = '没有安装 Windows 自然语音包。请在“辅助功能 → 讲述人 → 添加自然语音”中安装。'
  }
  Write-Result ([ordered]@{
      ok        = $true
      lunaDir   = $lunaDir
      helper    = $helper
      license   = $license
      available = ($errorText -eq '')
      error     = $errorText
      voices    = $sorted
    })
} catch {
  Write-Result ([ordered]@{ ok = $false; error = $_.Exception.Message })
  exit 1
}
