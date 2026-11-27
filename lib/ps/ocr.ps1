param([Parameter(Mandatory = $true)][string]$PayloadPath)
$ErrorActionPreference = 'Stop'

$payload = Get-Content -LiteralPath $PayloadPath -Raw -Encoding UTF8 | ConvertFrom-Json

function Write-Result($value) {
  $json = $value | ConvertTo-Json -Compress -Depth 8
  [System.IO.File]::WriteAllText([string]$payload.resultPath, $json, [System.Text.UTF8Encoding]::new($false))
}

# Windows.Media.Ocr is a WinRT API: PowerShell 5.1 plus the WinRT Await bridge.
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]

  function Await($operation, $resultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($resultType)
    $netTask = $asTask.Invoke($null, @($operation))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
  }

  [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
  [Windows.Storage.FileAccessMode, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
  [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
  [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime] | Out-Null
  [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime] | Out-Null

  $imagePath = [string]$payload.imagePath
  if (-not (Test-Path -LiteralPath $imagePath)) { throw "image not found: $imagePath" }

  $engine = $null
  $usedLanguage = ''
  $wanted = @()
  if ([string]$payload.language -ne '') { $wanted += [string]$payload.language }
  $wanted += @('zh-Hans-CN', 'zh-Hans', 'en-US')

  foreach ($candidate in $wanted) {
    try {
      $language = New-Object Windows.Globalization.Language($candidate)
      $candidateEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($language)
      if ($null -ne $candidateEngine) {
        $engine = $candidateEngine
        $usedLanguage = $candidate
        break
      }
    } catch {
      continue
    }
  }
  if ($null -eq $engine) {
    throw 'no Windows OCR language is available (tried: ' + ($wanted -join ', ') + ')'
  }

  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($imagePath)) ([Windows.Storage.StorageFile])
  $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  try {
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $lines = @($result.Lines | ForEach-Object { $_.Text })
  } finally {
    $stream.Dispose()
  }

  Write-Result ([ordered]@{ ok = $true; lines = @($lines); text = ($lines -join "`n"); language = $usedLanguage })
} catch {
  Write-Result ([ordered]@{ ok = $false; error = $_.Exception.Message })
  exit 1
}
