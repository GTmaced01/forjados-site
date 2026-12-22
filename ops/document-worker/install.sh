#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
if ! docker info --format '{{json .SecurityOptions}}' | grep -q rootless; then
  echo "Execute como o usuario do Docker rootless do FORJADOS, sem sudo." >&2
  exit 1
fi
name=forjados-document-review
if docker container inspect "$name" >/dev/null 2>&1; then
  label="$(docker inspect --format '{{index .Config.Labels "org.forjados.component"}}' "$name")"
  if [ "$label" != document-review ]; then echo "Nome de container ocupado; instalacao interrompida." >&2; exit 1; fi
fi
if [ -t 0 ]; then
  echo "No painel admin, abra Conferencia de documentos > Gerar chave de pareamento."
  IFS= read -r -s -p "Cole a chave de 64 caracteres (nao sera exibida): " token
  echo
else
  IFS= read -r token || { echo "Chave nao recebida." >&2; exit 1; }
fi
token="${token%$'\r'}"
if [[ ! "$token" =~ ^[a-f0-9]{64}$ ]]; then echo "Chave invalida; nenhuma alteracao na credencial." >&2; exit 1; fi
docker build -t forjados-document-review:1 .
umask 077
config="$HOME/.config/forjados/document-review"
mkdir -p "$config"
chmod 700 "$config"
printf '%s\n' "$token" > "$config/worker-key"
unset token
chmod 600 "$config/worker-key"
if docker container inspect "$name" >/dev/null 2>&1; then docker rm -f "$name" >/dev/null; fi
docker run -d --name "$name" --label org.forjados.component=document-review --restart unless-stopped \
  --read-only --cap-drop ALL --security-opt no-new-privileges=true --pids-limit 64 \
  --memory 768m --cpus 1.5 --tmpfs /tmp:rw,noexec,nosuid,size=96m \
  --mount "type=bind,source=$config/worker-key,target=/run/secrets/document-key,readonly" \
  --log-opt max-size=1m --log-opt max-file=2 forjados-document-review:1 >/dev/null
echo "Analisador instalado. Atualize o painel; ative a analise somente apos aparecer conectado."
docker ps --filter "name=$name" --format '{{.Names}} {{.Status}}'
