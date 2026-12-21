# LibreChat Minimal

Корпоративный чат на LibreChat **v0.8.9**. В Docker запускаются только `api` и `mongodb` (`mongo:7`). По умолчанию интерфейс русский. LLM подключается через OpenAI-совместимый API; бесплатный локальный вариант — Ollama на хосте.

Для технической проверки: [отчёт по всем критериям](docs/ACCEPTANCE.md), [пошаговая демонстрация](docs/DEMO.md), [архитектура](docs/ARCHITECTURE.md) и [протоколы со снимками](docs/evidence/). Рабочие данные, пароли и локальные секреты в репозиторий не входят.

## Быстрый старт

Нужны Docker Engine / Docker Desktop с Compose v2 (`up --wait`), Bash, OpenSSL, интернет для первой загрузки образов и работающий LLM endpoint. Для Windows используйте **Git Bash** и Linux containers в Docker Desktop.

```bash
git clone https://github.com/FreydHub/librechat-minimal.git
cd librechat-minimal
./setup.sh
```

Введите URL, API-ключ и имя модели. Enter оставляет локальные значения: `http://host.docker.internal:11434/v1`, ключ-заглушка `ollama`, модель `qwen3:4b-instruct`. Настоящий ключ для локальной Ollama не требуется. Запуск LLM описан в [docs/LOCAL_LLM.md](docs/LOCAL_LLM.md).

Откройте **http://localhost:3080**, зарегистрируйте локального пользователя, выберите модель и отправьте сообщение. Повторный запуск `./setup.sh` сохраняет секреты, пользователей и историю. Первый запуск с загрузкой образов может занять больше трёх минут; при готовых образах требуется только время запуска сервисов.

В Windows файл **LibreChat.url** открывает запущенный портал в браузере двойным щелчком.

Для автоматизации без редактирования файлов:

```bash
SETUP_NONINTERACTIVE=1 LLM_BASE_URL=http://host.docker.internal:11434/v1 \
  LLM_API_KEY=ollama LLM_MODEL=qwen3:4b-instruct ./setup.sh
```

## Управление

| Операция | Команда |
|---|---|
| Запустить | `./setup.sh` |
| Статус | `docker compose ps` |
| Перезапустить | `docker compose restart` |
| Логи | `docker compose logs -f --tail=100 api` |
| Остановить | `docker compose down` |
| После изменения YAML | `docker compose restart api` |
| После изменения `.env` | `docker compose up -d --force-recreate api` |
| После изменения локализации | `docker compose up -d --build api` |

Бэкап и восстановление (Bash, бинарный поток не пропускать через Windows PowerShell 5):

```bash
mkdir -p backups
docker compose stop api
docker compose exec -T mongodb mongodump --db LibreChat --archive --gzip > "backups/mongo-$(date +%Y%m%d-%H%M%S).gz"
docker compose start api
# Остановить записи в БД перед согласованным восстановлением:
docker compose stop api
docker compose exec -T mongodb mongorestore --archive --gzip --drop < backups/ИМЯ-БЭКАПА.gz
docker compose start api
```

Храните вместе с бэкапом БД защищённую копию `.env` и `uploads/`. `CREDS_KEY`/`CREDS_IV` нужны для расшифровки сохранённых учётных данных. Не меняйте их при обычном перезапуске.

## Проверки и документация

```bash
npm ci
npm test
npx playwright install chromium
npm run test:e2e
```

E2E создаёт отдельную тестовую учётную запись в запущенном стенде и проверяет настоящий LLM, русские заголовки и сохранность после перезапуска. Доступ к Docker нужен для проверки перезапуска. Вывод и снимки сохраняются в `test-results/` (не входят в Git).

Проверка документации локальной LLM: `npm run test:docs`. Она получает только AGENTS.md, ARCHITECTURE.md и SCALING.md; результат сохраняется в `tmp/agent-check.json`.

- [AGENTS.md](AGENTS.md) — входная точка для кодинг-агента, карта файлов и переменных.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — сервисы, данные, границы стенда.
- [docs/LOCALIZATION.md](docs/LOCALIZATION.md) — исследование исходников и русификация.
- [docs/SCALING.md](docs/SCALING.md) — включение агентов, MCP и RAG.
- [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) — технический отчёт с результатами приёмки.
- [docs/DEMO.md](docs/DEMO.md) — пошаговый сценарий показа всех критериев.

Порт опубликован только на loopback, MongoDB не публикуется на хост. Для корпоративного доступа нужны HTTPS, ограничение регистрации и отдельная политика бэкапов; внешний reverse proxy не входит в минимальный двухконтейнерный стенд.
