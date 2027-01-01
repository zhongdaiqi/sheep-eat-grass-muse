# CI: 还原 base64 素材到 assets/resources
$src = "cocos/assets-base64"
$dst = "cocos/assets/resources"
Get-ChildItem $src -Recurse -Filter *.b64 | ForEach-Object {
  $rel = $_.FullName.Substring((Resolve-Path $src).Path.Length + 1) -replace '\.b64$',''
  $out = Join-Path $dst $rel
  New-Item -ItemType Directory -Force -Path (Split-Path $out) | Out-Null
  $b64 = (Get-Content $_.FullName -Raw) -replace '\s',''
  [IO.File]::WriteAllBytes((Join-Path (Get-Location) $out), [Convert]::FromBase64String($b64))
  Write-Host "decoded $rel"
}
