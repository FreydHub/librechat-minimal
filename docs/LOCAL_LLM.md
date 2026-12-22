# Бесплатная локальная LLM

Для стенда используется **Ollama на хосте** и **qwen3:4b-instruct** (около 2.5 GB весов). API-ключ и облачный аккаунт не нужны. Локальная Ollama предоставляет OpenAI-совместимый endpoint; [официальная документация](https://docs.ollama.com/api/openai-compatibility), [модель](https://ollama.com/library/qwen3:4b-instruct).

## Подготовка провайдера (один раз)

Установите Ollama с [официального сайта](https://ollama.com/download) или распакуйте официальный portable архив для Windows. Загрузите модель:

```bash
ollama pull qwen3:4b-instruct
```

Обычно установленная Ollama запускается сама. Для portable запуска в PowerShell:

```powershell
$env:OLLAMA_HOST = '0.0.0.0:11434'
$env:OLLAMA_NO_CLOUD = '1'
$env:OLLAMA_CONTEXT_LENGTH = '8192'
ollama serve
```

`0.0.0.0` нужен для доступа из Docker Desktop. Не открывайте порт 11434 в интернет; локальный Ollama API не имеет встроенной аутентификации. Ограничивайте его хостовым firewall. В стенде Native Ollama — внешний провайдер, поэтому `docker ps` по-прежнему содержит два контейнера.

## Параметры LibreChat

Вопросы setup.sh уже предлагают эти значения:

| Поле | Значение |
|---|---|
| URL из контейнера | `http://host.docker.internal:11434/v1` |
| API-ключ | `ollama` (произвольная непустая заглушка) |
| Model ID | `qwen3:4b-instruct` |

`localhost` внутри api означает сам контейнер, поэтому не используйте его вместо host.docker.internal. В Linux Compose добавляет host-gateway; Ollama должна слушать доступный Docker адресу интерфейс.

## Проверка

```bash
curl http://localhost:11434/v1/models
docker compose exec api node -e "fetch('http://host.docker.internal:11434/v1/models').then(r=>r.json()).then(console.log)"
```

Затем отправьте сообщение из LibreChat и дождитесь русского названия в истории. Открытая страница `/health` проверяет api, но сама по себе не доказывает доступность модели. При ошибках проверьте процесс Ollama, наличие модели, firewall, память и точное имя модели.

## Runtime на этом компьютере

При развёртывании portable Ollama 0.40.25 и веса qwen3:4b-instruct размещены в `%LOCALAPPDATA%\LibreChatMinimal\ollama` и `%LOCALAPPDATA%\LibreChatMinimal\models`. Они находятся вне Git и временной папки проекта. После перезагрузки Windows запустите из папки проекта в обычном Windows PowerShell (5.1) или PowerShell 7:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local-llm.ps1
```

Скрипт сохранён в UTF-8 с BOM для совместимости с Windows PowerShell 5.1. Он запускает процесс скрыто с рабочим каталогом в `%LOCALAPPDATA%\LibreChatMinimal` и проверяет готовность API; повторный вызов не создаёт вторую копию. Логи и PID находятся там же. Runtime не удерживает каталог проекта при его переносе. Windows-служба и автозагрузка не создавались. На другом компьютере сначала установите Ollama и скачайте модель, как описано выше.

Для другого OpenAI-совместимого endpoint запустите setup.sh снова и введите URL/ключ/model ID. Параметр `think: false` в YAML относится к Ollama/Qwen; при несовместимом провайдере удалите его и перезапустите api.
