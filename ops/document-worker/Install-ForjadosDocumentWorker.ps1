param(
  [ValidatePattern('^[0-9.]+$')][string]$Server = '192.168.100.9',
  [ValidatePattern('^[a-zA-Z0-9_-]+$')][string]$User = 'medeiros-server',
  [string]$KeyPath = (Join-Path $HOME '.ssh\forjados_medeiros_ed25519')
)
$ErrorActionPreference='Stop'
if (-not (Test-Path -LiteralPath $KeyPath)) { throw 'Chave SSH do FORJADOS nao encontrada.' }
$opts=@('-o','StrictHostKeyChecking=yes','-o','UpdateHostKeys=no','-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','ConnectTimeout=8','-i',$KeyPath)
$target="$User@$Server"
ssh @opts $target 'umask 077; mkdir -p "$HOME/forjados-document-worker"'
if ($LASTEXITCODE -ne 0) { throw 'Nao foi possivel acessar o servidor.' }
$files=@('Dockerfile','worker.py','install.sh') | ForEach-Object { Join-Path $PSScriptRoot $_ }
scp @opts @files ("${target}:~/forjados-document-worker/")
if ($LASTEXITCODE -ne 0) { throw 'Falha ao copiar arquivos.' }
ssh -t @opts $target 'cd "$HOME/forjados-document-worker" && tr -d "\r" < install.sh > install-lf.sh && bash install-lf.sh'
if ($LASTEXITCODE -ne 0) { throw 'Instalacao nao concluida.' }
