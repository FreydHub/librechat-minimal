# Подключение локальной модели

Ollama предоставляет OpenAI-совместимый API и работает на хосте отдельно от Docker Compose. В конфигурации LibreChat остаются два сервиса: `api` и `mongodb`. Можно выбрать модель под доступную RAM/VRAM; ниже используется `qwen3:4b-instruct` как пример и модель для сквозных тестов.

Для локального запуска модели облачный API-ключ не нужен. Скачивание Ollama и весов выполняется отдельно при подготовке окружения. Официальные инструкции: [Windows](https://docs.ollama.com/windows), [macOS](https://docs.ollama.com/macos), [Linux](https://docs.ollama.com/linux), [OpenAI-совместимый API](https://docs.ollama.com/api/openai-compatibility).

## 1. Установите и настройте Ollama

Установите Ollama для своей системы с [официального сайта](https://ollama.com/download). Убедитесь, что команда `ollama` доступна в терминале.

Контейнер должен обращаться к API хоста. Для стандартного адреса из этого репозитория настройте `OLLAMA_HOST=0.0.0.0:11434` и ограничьте доступ к порту хостовым firewall: локальный Ollama API не проверяет ключ-заглушку. `OLLAMA_NO_CLOUD=1` включает работу с локальными моделями без облачных функций. В примерах задан контекст 8192 токена, достаточный для входных документов проверки `test:docs`; учитывайте его при выборе объёма памяти. Способы настройки переменных описаны в [Ollama FAQ](https://docs.ollama.com/faq#how-do-i-configure-ollama-server).

### Windows

Для установленного приложения задайте переменные пользователя в PowerShell:

```powershell
[Environment]::SetEnvironmentVariable('OLLAMA_HOST', '0.0.0.0:11434', 'User')
[Environment]::SetEnvironmentVariable('OLLAMA_NO_CLOUD', '1', 'User')
[Environment]::SetEnvironmentVariable('OLLAMA_CONTEXT_LENGTH', '8192', 'User')
```

Завершите Ollama через значок в трее и запустите приложение заново, чтобы сервер получил новые переменные. Откройте новый терминал для дальнейших команд.

### macOS

Для приложения Ollama выполните в терминале:

```bash
launchctl setenv OLLAMA_HOST "0.0.0.0:11434"
launchctl setenv OLLAMA_NO_CLOUD "1"
launchctl setenv OLLAMA_CONTEXT_LENGTH "8192"
```

Перезапустите приложение Ollama. После перезапуска пользовательской сессии проверяйте, что требуемые переменные по-прежнему применены.

### Linux

Если Ollama установлена как systemd-служба, откройте её override:

```bash
sudo systemctl edit ollama.service
```

Добавьте:

```ini
[Service]
Environment="OLLAMA_HOST=0.0.0.0:11434"
Environment="OLLAMA_NO_CLOUD=1"
Environment="OLLAMA_CONTEXT_LENGTH=8192"
```

Примените изменения:

```bash
sudo systemctl daemon-reload
sudo systemctl restart ollama.service
```

При другом способе запуска передайте эти переменные процессу `ollama serve` через свою среду запуска.

## 2. Загрузите модель

При работающем Ollama API выполните:

```bash
ollama pull qwen3:4b-instruct
ollama list
```

Убедитесь, что точный model ID есть в списке. Доступная память, размер контекста и число одновременных запросов влияют на скорость и требования к ресурсам. При выборе другой модели укажите её ID при настройке LibreChat.

## 3. Подключите LibreChat

Из каталога репозитория запустите `./setup.sh` в Bash и укажите:

| Параметр | Значение для Ollama на хосте |
|---|---|
| URL из контейнера | `http://host.docker.internal:11434/v1` |
| API-ключ | `ollama` — непустая заглушка |
| Model ID | `qwen3:4b-instruct` или другая скачанная модель |

`localhost` внутри `api` относится к самому контейнеру. Имя `host.docker.internal` указывает на хост; для Docker Engine в Linux Compose добавляет запись `host-gateway`. Сервер Ollama должен слушать доступный Docker интерфейс, а firewall — разрешать нужные подключения.

Если Docker daemon работает на другой машине, адрес хоста и Ollama нужно выбирать относительно этой машины. Для удалённого LLM-провайдера укажите его URL с `/v1`, ключ и модель; локальная Ollama при этом не требуется.

В YAML по умолчанию задано `addParams.think: false` для локального примера. Если выбранный провайдер не принимает этот параметр, удалите его и выполните `docker compose restart api`.

## 4. Проверьте подключение

На хосте модель должна отображаться в `ollama list`. Доступность API из контейнера можно проверить командой из каталога проекта:

```bash
docker compose exec -T api node -e "fetch('http://host.docker.internal:11434/v1/models').then(r=>r.json()).then(console.log)"
```

Затем отправьте сообщение из LibreChat и дождитесь ответа и русского названия в истории. `/health` проверяет готовность приложения; доступность и работу модели подтверждает запрос к ней.

| Симптом | Что проверить |
|---|---|
| Connection refused / timeout | Запущена ли Ollama, адрес прослушивания, URL из контейнера и firewall |
| Модель не найдена | `ollama list` и точное совпадение `LLM_MODEL` |
| Долгий первый ответ | Загрузку весов в память, доступную RAM/VRAM и размер контекста |
| Порт 11434 занят | Уже работающий экземпляр Ollama; используйте один сервер на выбранном порту |
| После перезапуска пропала связь | Запуск приложения или службы и применённые переменные окружения |

## Необязательный portable-запуск в Windows

Для запуска без установленного приложения можно использовать standalone-архив из [документации Ollama для Windows](https://docs.ollama.com/windows#standalone-cli). Распакуйте весь архив с библиотеками в выбранный каталог. В репозитории есть помощник `scripts/start-local-llm.ps1`, совместимый с Windows PowerShell 5.1 и PowerShell 7.

Его значения по умолчанию:

| Назначение | Каталог |
|---|---|
| Исполняемый файл | `%LOCALAPPDATA%\LibreChatMinimal\ollama\ollama.exe` |
| Веса моделей | `%LOCALAPPDATA%\LibreChatMinimal\models` |
| Логи и PID | `%LOCALAPPDATA%\LibreChatMinimal` |

После размещения runtime выполните из каталога репозитория в PowerShell:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local-llm.ps1
& "$env:LOCALAPPDATA\LibreChatMinimal\ollama\ollama.exe" pull qwen3:4b-instruct
```

Для собственных каталогов укажите полные пути через `-OllamaPath` и `-ModelDirectory`. Помощник запускает сервер скрыто, задаёт `OLLAMA_HOST`, `OLLAMA_NO_CLOUD`, контекст 8192 и один параллельный запрос. При уже доступном API он использует текущий сервер. Он рассчитан на ручной запуск; постоянную службу или автозапуск настраивайте средствами своей системы.
