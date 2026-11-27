param([Parameter(Mandatory = $true)][string]$PayloadPath)
$ErrorActionPreference = 'Stop'

$payload = Get-Content -LiteralPath $PayloadPath -Raw -Encoding UTF8 | ConvertFrom-Json

function Write-Result($value) {
  $json = $value | ConvertTo-Json -Compress -Depth 8
  [System.IO.File]::WriteAllText([string]$payload.resultPath, $json, [System.Text.UTF8Encoding]::new($false))
}

function Escape-Xml([string]$text) {
  return ($text -replace '&', '&amp;' -replace '<', '&lt;' -replace '>', '&gt;' -replace '"', '&quot;' -replace "'", '&apos;')
}

function Quote-Arg([string]$value) {
  return '"' + ($value -replace '"', '\"') + '"'
}

$text = [string]$payload.text
$voicePath = [string]$payload.voicePath
$lunaDir = [string]$payload.lunaDir
$helper = [string]$payload.helper
$license = [string]$payload.license
$outWav = [string]$payload.outWav
$rate = 0
if ($null -ne $payload.rate) { $rate = [int]$payload.rate }
$dllDir = 'C:\Windows\SystemApps\MicrosoftWindows.Client.Core_cw5n1h2txyewy\SpeechSynthesizer'

try {
  if ([string]::IsNullOrWhiteSpace($text)) { throw 'empty text' }
  if ([string]::IsNullOrWhiteSpace($voicePath) -or -not (Test-Path -LiteralPath $voicePath)) { throw 'natural voice package not found' }
  if ([string]::IsNullOrWhiteSpace($helper) -or -not (Test-Path -LiteralPath $helper)) { throw 'LunaSubprocess64.exe not found' }
  if ([string]::IsNullOrWhiteSpace($outWav)) { throw 'missing outWav' }
  $outDir = [System.IO.Path]::GetDirectoryName($outWav)
  if (-not [string]::IsNullOrWhiteSpace($outDir)) { [void][System.IO.Directory]::CreateDirectory($outDir) }

  $speech = $text.Substring(0, [Math]::Min($text.Length, 4000)).Trim()
  $percent = if ($rate -gt 0) { $rate * 10 } else { $rate * 5 }
  $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><prosody rate='$percent%'>" + (Escape-Xml $speech) + '</prosody></speak>'

  $pipeName = '\\.\Pipe\' + [guid]::NewGuid().ToString()
  $eventName = [guid]::NewGuid().ToString()
  $mapName = [guid]::NewGuid().ToString()

  $arguments = @(
    (Quote-Arg 'msnaturalvoice'),
    (Quote-Arg $pipeName),
    (Quote-Arg $eventName),
    (Quote-Arg $mapName),
    (Quote-Arg $voicePath),
    (Quote-Arg $dllDir),
    (Quote-Arg $license)
  ) -join ' '

  $startInfo = New-Object System.Diagnostics.ProcessStartInfo
  $startInfo.FileName = $helper
  $startInfo.Arguments = $arguments
  $startInfo.WorkingDirectory = $lunaDir
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $process = [System.Diagnostics.Process]::Start($startInfo)

  $client = $null
  $mapped = $null
  $view = $null
  try {
    $client = New-Object System.IO.Pipes.NamedPipeClientStream('.', $pipeName.Substring(9), [System.IO.Pipes.PipeDirection]::InOut)
    $connected = $false
    for ($i = 0; $i -lt 50; $i++) {
      try {
        $client.Connect(200)
        $connected = $true
        break
      } catch {
        Start-Sleep -Milliseconds 100
      }
    }
    if (-not $connected) { throw 'natural voice helper did not open its pipe' }

    $bytes = [System.Text.Encoding]::Unicode.GetBytes($ssml)
    $client.Write($bytes, 0, $bytes.Length)
    $client.Flush()

    $sizeBytes = New-Object byte[] 4
    $read = 0
    while ($read -lt 4) {
      $got = $client.Read($sizeBytes, $read, 4 - $read)
      if ($got -le 0) { break }
      $read += $got
    }
    if ($read -lt 4) { throw 'natural voice helper returned no response' }
    $size = [System.BitConverter]::ToInt32($sizeBytes, 0)

    $mapped = [System.IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting($mapName)
    $view = $mapped.CreateViewAccessor()
    if ($size -lt 0) {
      $length = -$size
      $errorBytes = New-Object byte[] $length
      $view.ReadArray(0, $errorBytes, 0, $length)
      $detail = [System.Text.Encoding]::UTF8.GetString($errorBytes)
      throw ('natural voice synthesis failed: ' + $detail)
    }
    if ($size -le 0) { throw 'natural voice helper returned empty audio' }
    $audio = New-Object byte[] $size
    $view.ReadArray(0, $audio, 0, $size)
    [System.IO.File]::WriteAllBytes($outWav, $audio)
    Write-Result ([ordered]@{ ok = $true; wav = $outWav; voice = [System.IO.Path]::GetFileName($voicePath); engine = 'natural'; size = $size })
  } finally {
    if ($null -ne $view) { $view.Dispose() }
    if ($null -ne $mapped) { $mapped.Dispose() }
    if ($null -ne $client) { $client.Dispose() }
    try { if (-not $process.HasExited) { $process.Kill() } } catch { }
  }
} catch {
  Write-Result ([ordered]@{ ok = $false; error = $_.Exception.Message })
  exit 1
}
