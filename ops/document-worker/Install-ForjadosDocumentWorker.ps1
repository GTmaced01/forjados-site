param(
  [ValidatePattern('^[0-9.]+$')][string]$Server = '192.168.100.9',
  [ValidatePattern('^[a-zA-Z0-9_-]+$')][string]$User = 'medeiros-server',
  [string]$KeyPath = (Join-Path $HOME '.ssh\forjados_medeiros_ed25519')
)
$ErrorActionPreference='Stop'
if (-not (Test-Path -LiteralPath $KeyPath)) { throw 'Chave SSH do FORJADOS nao encontrada.' }
$opts=@('-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no','-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','ConnectTimeout=8','-i',$KeyPath)
$target="$User@$Server"
ssh -T @opts $target 'umask 077; mkdir -p ~/forjados-document-worker'
if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel acessar o servidor.' }
$names=@('Dockerfile','worker.py','install.sh')
$stage=Join-Path ([IO.Path]::GetTempPath()) ('forjados-doc-'+[Guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory -Path $stage
try {
  $hashes=@{}
  $files=@(foreach ($name in $names) {
    $source=Join-Path $PSScriptRoot $name
    $destination=Join-Path $stage $name
    $text=[IO.File]::ReadAllText($source).Replace("`r`n","`n").Replace("`r","`n")
    [IO.File]::WriteAllText($destination,$text,[Text.UTF8Encoding]::new($false))
    $hashes[$name]=(Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash
    $destination
  })
  scp @opts @files ("${target}:~/forjados-document-worker/")
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao copiar arquivos.' }
  $remoteHashes=@(ssh -T @opts $target 'cd ~/forjados-document-worker && sha256sum Dockerfile worker.py install.sh && bash -n install.sh')
  if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel verificar os arquivos no servidor.' }
  foreach ($name in $names) {
    $hash=$hashes[$name]
    $pattern='^'+$hash+'\s+\*?'+[regex]::Escape($name)+'$'
    if (-not ($remoteHashes | Where-Object { $_.Trim() -match $pattern })) { throw "Falha na verificacao de integridade: $name." }
  }
  Write-Host 'Arquivos verificados no servidor (SHA-256 e sintaxe Bash).'
} finally {
  foreach ($name in $names) {
    $file=Join-Path $stage $name
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
  }
  Remove-Item -LiteralPath $stage -Force
}
$secureToken=Read-Host 'Cole a chave de pareamento de 64 caracteres (oculta)' -AsSecureString
$bstr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
try {
  $token=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  if ($token -cnotmatch '^[a-f0-9]{64}$') { throw 'Chave invalida. Nenhuma credencial foi enviada.' }
  $token | ssh -T @opts $target 'cd ~/forjados-document-worker && bash ./install.sh'
  if ($LASTEXITCODE -ne 0) { throw 'Instalacao nao concluida.' }
} finally {
  $token=$null
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  $secureToken.Dispose()
}
