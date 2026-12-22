#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
umask 077
die() { printf 'Ошибка: %s\n' "$*" >&2; exit 1; }
for tool in docker openssl; do command -v "$tool" >/dev/null || die "Не найден $tool. Установите Docker Compose и OpenSSL."; done
docker compose version >/dev/null 2>&1 || die 'Нужен Docker Compose v2 с поддержкой up --wait.'
docker info >/dev/null 2>&1 || die 'Docker Engine недоступен. Запустите Docker Desktop / Docker Engine.'
[[ -f .env ]] || cp .env.example .env
chmod 600 .env

# Parse generated dotenv assignments as data; never execute/source the file.
read_env() {
  local line value
  while IFS= read -r line || [[ -n "$line" ]]; do
    line=${line%$'\r'}
    [[ "$line" == "$1="* ]] || continue
    value=${line#*=}
    if [[ "$value" == \'*\' ]]; then
      value=${value:1:${#value}-2}
      value=${value//\\\'/\'}
    fi
    printf '%s' "$value"
    return
  done < "${2:-.env}"
}
set_env() {
  local name=$1 value=$2 line found=0 temporary
  [[ "$value" != *$'\n'* && "$value" != *$'\r'* ]] || die "Перенос строки в $name недопустим."
  value=${value//\'/\\\'}
  temporary=$(mktemp .env.XXXXXX)
  while IFS= read -r line || [[ -n "$line" ]]; do
    line=${line%$'\r'}
    if [[ "$line" == "$name="* ]]; then
      if [[ "$found" == 0 ]]; then printf "%s='%s'\n" "$name" "$value"; fi
      found=1
    else printf '%s\n' "$line"; fi
  done < .env > "$temporary"
  if [[ "$found" == 0 ]]; then printf "%s='%s'\n" "$name" "$value" >> "$temporary"; fi
  mv -f -- "$temporary" .env
}
for name in JWT_SECRET JWT_REFRESH_SECRET CREDS_KEY CREDS_IV; do
  value=$(read_env "$name")
  bytes=32; [[ "$name" != CREDS_IV ]] || bytes=16
  if [[ -z "$value" ]]; then value=$(openssl rand -hex "$bytes"); fi
  [[ "$value" =~ ^[[:xdigit:]]+$ && ${#value} -eq $((bytes * 2)) ]] || die "У $name неверный формат: нужно $((bytes * 2)) hex-символов."
  set_env "$name" "$value"
done

base_url=${LLM_BASE_URL:-$(read_env LLM_BASE_URL)}
api_key=${LLM_API_KEY:-$(read_env LLM_API_KEY)}
model=${LLM_MODEL:-$(read_env LLM_MODEL)}
if [[ "${SETUP_NONINTERACTIVE:-0}" != 1 && -t 0 ]]; then
  printf 'OpenAI-совместимый URL [%s]: ' "$base_url"
  IFS= read -r answer || true; base_url=${answer:-$base_url}
  printf 'API-ключ (ввод скрыт; Enter сохраняет текущий, для Ollama ключ не нужен): '
  IFS= read -rs answer || true; printf '\n'; api_key=${answer:-$api_key}
  printf 'Модель [%s]: ' "$model"
  IFS= read -r answer || true; model=${answer:-$model}
fi
[[ "$base_url" =~ ^https?://[^[:space:]]+$ ]] || die 'LLM_BASE_URL должен быть HTTP(S) URL без пробелов.'
[[ -n "$api_key" && -n "$model" ]] || die 'Укажите LLM_API_KEY и LLM_MODEL; для локальной Ollama используйте ключ-заглушку ollama.'
[[ "$model" =~ ^[a-zA-Z0-9._:/@+-]+$ ]] || die 'Имя модели должно содержать только буквы, цифры и . _ : / @ + -.'
set_env LLM_BASE_URL "${base_url%/}"
set_env LLM_API_KEY "$api_key"
set_env LLM_MODEL "$model"
# This release does not expand env placeholders in the static model list.
# Render only marked, non-secret model fields and preserve operator YAML edits.
model_yaml=$(mktemp .librechat.XXXXXX)
awk -v model="$model" '
  /# setup:model-list/ { print "        default: [\"" model "\"] # setup:model-list"; next }
  /# setup:title-model/ { print "      titleModel: \"" model "\" # setup:title-model"; next }
  { print }
' librechat.yaml > "$model_yaml"
chmod 644 "$model_yaml"
mv -f -- "$model_yaml" librechat.yaml
previous_port=$(read_env PORT)
port=${PORT:-$previous_port}
[[ "$port" =~ ^[0-9]{1,5}$ ]] && (( 10#$port >= 1 && 10#$port <= 65535 )) || die 'PORT должен быть числом от 1 до 65535.'
set_env PORT "$port"
project=${COMPOSE_PROJECT_NAME:-$(read_env COMPOSE_PROJECT_NAME)}
if [[ -z "$project" ]]; then
  project=$(basename "$PWD" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9_-' '-' | sed 's/^[^a-z0-9]*//;s/-*$//')
  project=${project:-librechat-minimal}
fi
[[ "$project" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || die 'COMPOSE_PROJECT_NAME: используйте строчные латинские буквы, цифры, дефис и подчёркивание.'
set_env COMPOSE_PROJECT_NAME "$project"
app_title=${APP_TITLE:-$(read_env APP_TITLE)}
set_env APP_TITLE "${app_title:-ИИ-помощник}"
for name in BIND_ADDRESS DOMAIN_CLIENT DOMAIN_SERVER; do
  value=${!name:-$(read_env "$name")}
  if [[ "$name" == DOMAIN_* && -z "${!name:-}" && "$value" == "http://localhost:${previous_port:-3080}" ]]; then value="http://localhost:$port"; fi
  [[ -n "$value" ]] || die "Пустая переменная $name."
  set_env "$name" "$value"
done

# A checkout must never silently adopt another directory's Compose project.
normalize_path() {
  local directory=${1//\\//}
  if command -v cygpath >/dev/null 2>&1; then directory=$(cygpath -am -- "$directory" | tr '[:upper:]' '[:lower:]'); fi
  printf '%s' "${directory%/}"
}
current_directory=$(normalize_path "$PWD")
while IFS= read -r existing_directory; do
  [[ -z "$existing_directory" ]] && continue
  [[ "$(normalize_path "$existing_directory")" == "$current_directory" ]] || die "Compose-проект $project уже используется другим каталогом. Задайте другое COMPOSE_PROJECT_NAME."
done < <(docker ps -a --filter "label=com.docker.compose.project=$project" --format '{{.Label "com.docker.compose.project.working_dir"}}')
while IFS= read -r port_owner; do
  [[ -z "$port_owner" || "$port_owner" == "$project" ]] || die "Порт $port уже занят другим Docker-проектом. Задайте свободный PORT."
done < <(docker ps --filter "publish=$port" --format '{{.Label "com.docker.compose.project"}}')

mkdir -p data-node uploads logs
# The upstream runtime uses uid 1000. Bind mounts on Linux need matching owners;
# Docker Desktop manages permissions itself. Do not chmod user data recursively.
if [[ "$(uname -s)" == Linux ]]; then
  if [[ "$(id -u)" == 0 ]]; then chown 1000:1000 uploads logs
  elif [[ "$(id -u)" != 1000 ]]; then
    die 'Для Linux с UID не 1000 запустите setup.sh через sudo для назначения владельца uploads/ и logs/.'
  fi
fi
docker compose config --quiet
expected_api=$(awk '$1 == "FROM" && $2 ~ /^ghcr.io\/librechat-ai\/librechat-api:/ { print $2 }' Dockerfile)
expected_mongodb=$(awk '$1 == "image:" && $2 ~ /^mongo:/ { print $2 }' docker-compose.yml)
[[ -n "$expected_api" && -n "$expected_mongodb" ]] || die 'Не удалось определить закреплённые версии образов.'
if [[ -f .librechat.state ]]; then
  previous_api=$(read_env LIBRECHAT_IMAGE .librechat.state)
  previous_mongodb=$(read_env MONGODB_IMAGE .librechat.state)
  [[ -n "$previous_api" && -n "$previous_mongodb" ]] || die 'Повреждён файл .librechat.state. Проверьте версии и резервные копии перед восстановлением.'
  if [[ "$previous_api" != "$expected_api" || "$previous_mongodb" != "$expected_mongodb" ]]; then
    [[ "${ALLOW_VERSION_CHANGE:-0}" == 1 ]] || die 'Версии LibreChat или MongoDB изменились. Подготовьте резервную копию и следуйте docs/UPGRADING.md; для запланированного обновления используйте ALLOW_VERSION_CHANGE=1.'
  fi
fi
printf 'Сборка и запуск api + mongodb. При первом запуске загрузка образов займёт несколько минут.\n'
docker compose up -d --build --force-recreate --wait --wait-timeout 240 api
printf 'LIBRECHAT_IMAGE=%s\nMONGODB_IMAGE=%s\n' "$expected_api" "$expected_mongodb" > .librechat.state
printf '\nLibreChat готов: %s\n' "$(read_env DOMAIN_CLIENT)"
printf 'LLM endpoint: %s; модель: %s\n' "$base_url" "$model"
printf 'Для локальной LLM запустите Ollama отдельно; инструкции: docs/LOCAL_LLM.md.\n'
