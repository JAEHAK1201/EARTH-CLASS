# 학습지 원본(HWP/HWPX/DOCX/PPTX/PDF)을 PDF로 바꿔 materials/pdf/ 에 넣습니다.
# 사용법: powershell -File tools\convert-worksheet.ps1 -Src "원본 경로" -Id "plate-1"
#   -> materials/pdf/plate-1.pdf 가 생깁니다. 그다음 materials/list.js 에 카드 정보를 적어 주세요.
# 이 컴퓨터에 설치된 한글(한컴오피스)과 MS 오피스를 사용합니다.
param(
  [Parameter(Mandatory = $true)][string]$Src,
  [Parameter(Mandatory = $true)][string]$Id
)
$ErrorActionPreference = 'Stop'
if ($Id -notmatch '^[a-z0-9][a-z0-9-]*$') { throw "Id는 영어 소문자·숫자·하이픈만 써 주세요: $Id" }
$src = (Resolve-Path -LiteralPath $Src).Path
$outDir = Join-Path $PSScriptRoot '..\materials\pdf'
New-Item -ItemType Directory -Force $outDir | Out-Null
$out = Join-Path (Resolve-Path $outDir).Path "$Id.pdf"
$ext = [IO.Path]::GetExtension($src).ToLower()

switch ($ext) {
  { $_ -in '.hwp', '.hwpx' } {
    $hwp = New-Object -ComObject HWPFrame.HwpObject
    try {
      $hwp.XHwpWindows.Item(0).Visible = $false
      $fmt = if ($ext -eq '.hwpx') { 'HWPX' } else { 'HWP' }
      if (-not $hwp.Open($src, $fmt, 'forceopen:true')) { throw "한글 파일을 열지 못했어요: $src" }
      if (-not $hwp.SaveAs($out, 'PDF', '')) { throw 'PDF로 저장하지 못했어요' }
      $hwp.Clear(1)
    } finally { $hwp.Quit() }
  }
  { $_ -in '.doc', '.docx' } {
    $word = New-Object -ComObject Word.Application
    try {
      $doc = $word.Documents.Open($src, $false, $true)
      $doc.ExportAsFixedFormat($out, 17) # 17 = PDF
      $doc.Close($false)
    } finally { $word.Quit() }
  }
  { $_ -in '.ppt', '.pptx' } {
    $pp = New-Object -ComObject PowerPoint.Application
    try {
      $pres = $pp.Presentations.Open($src, $true, $false, $false)
      $pres.SaveAs($out, 32) # 32 = PDF
      $pres.Close()
    } finally { $pp.Quit() }
  }
  '.pdf' { Copy-Item -LiteralPath $src -Destination $out -Force }
  default { throw "지원하지 않는 형식이에요: $ext" }
}
$size = (Get-Item $out).Length
"완료: $out ($([math]::Round($size / 1KB)) KB)"
