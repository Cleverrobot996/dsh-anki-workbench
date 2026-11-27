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

$text = [string]$payload.text
$wanted = [string]$payload.voice
$rate = [int]$payload.rate
if ($null -eq $payload.rate) { $rate = 0 }
$volume = [int]$payload.volume
if ($null -eq $payload.volume) { $volume = 100 }
$outWav = [string]$payload.outWav

try {
  if ([string]::IsNullOrWhiteSpace($text)) { throw 'empty text' }
  if ([string]::IsNullOrWhiteSpace($outWav)) { throw 'missing outWav' }

  $voiceUsed = ''
  $engine = ''
  $saved = $false

  # OneCore voices are only reachable through WinRT. Try it first when the
  # requested voice is one of the Windows voices (display name or id).
  if ($wanted -ne '') {
    try {
      Add-Type -AssemblyName System.Runtime.WindowsRuntime
      $null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media, ContentType = WindowsRuntime]
      $synth = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
      $target = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices |
        Where-Object { $_.DisplayName -eq $wanted -or $_.Id -eq $wanted } |
        Select-Object -First 1
      if ($null -ne $target) {
        $synth.Voice = $target
        $language = [string]$target.Language
        if ([string]::IsNullOrWhiteSpace($language)) { $language = 'zh-CN' }
        $percent = $rate * 10
        $safeVolume = [Math]::Max(0, [Math]::Min(100, $volume))
        $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='" + $language + "'><prosody rate='" + $percent + "%' volume='" + $safeVolume + "'>" + (Escape-Xml $text) + '</prosody></speak>'
        $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
            $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
          })[0]
        $operation = $synth.SynthesizeSsmlToStreamAsync($ssml)
        $task = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($operation))
        $null = $task.Wait(120000)
        if (-not $task.IsCompleted) { throw 'speech synthesis timed out' }
        $stream = $task.Result
        $inputStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
        $fileStream = [System.IO.File]::Create($outWav)
        try {
          $inputStream.CopyTo($fileStream)
        } finally {
          $fileStream.Dispose()
          $inputStream.Dispose()
        }
        $synth.Dispose()
        $voiceUsed = [string]$target.DisplayName
        $engine = 'onecore'
        $saved = $true
      }
    } catch {
      # Fall through to SAPI below.
    }
  }

  if (-not $saved) {
    Add-Type -AssemblyName System.Speech
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    try {
      $installed = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name })
      if ($wanted -ne '') {
        if ($installed -notcontains $wanted) {
          throw ("voice not installed: " + $wanted + "; available: " + ($installed -join ' | '))
        }
        $synth.SelectVoice($wanted)
      }
      $synth.Rate = $rate
      $synth.Volume = [Math]::Max(0, [Math]::Min(100, $volume))
      $voiceUsed = $synth.Voice.Name
      $synth.SetOutputToWaveFile([string]$outWav)
      $synth.Speak($text)
      $synth.SetOutputToNull()
      $engine = 'sapi'
    } finally {
      $synth.Dispose()
    }
  }

  if (-not (Test-Path -LiteralPath $outWav)) {
    throw 'speech synthesis produced no wav file'
  }
  $size = (Get-Item -LiteralPath $outWav).Length
  if ($size -le 0) {
    throw 'speech synthesis produced an empty wav file'
  }
  Write-Result ([ordered]@{ ok = $true; wav = $outWav; voice = $voiceUsed; engine = $engine; size = $size })
} catch {
  Write-Result ([ordered]@{ ok = $false; error = $_.Exception.Message })
  exit 1
}
