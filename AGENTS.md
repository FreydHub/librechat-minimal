# Карта проекта для ИИ-агентов

## Назначение и стек

Это deployment-репозиторий `librechat-minimal`, не форк монорепозитория LibreChat. Стек: LibreChat **v0.8.9**, upstream commit **d4e85d2205c78413ee27d631d7e3b7313556f21d**, React frontend / Node.js API в одном образе; MongoDB **7**. Только два Docker Compose сервиса, `api` и `mongodb`. LLM — внешний OpenAI-совместимый endpoint. При локальном тесте Ollama работает процессом на хосте, без третьего контейнера.

Прочитайте [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/LOCALIZATION.md](docs/LOCALIZATION.md) и [docs/SCALING.md](docs/SCALING.md). Они достаточны для объяснения архитектуры и включения вкладки агентов.

## Карта файлов

| Путь | Назначение / правила |
|---|---|
| `docker-compose.yml` | Только api + mongodb, healthchecks, bind mounts, порт 3080 |
| `Dockerfile` | Тонкий слой локализации над release-образом LibreChat; версия фиксирована |
| `librechat.yaml` | UI, права USER, OpenAI endpoint, русские названия, запрет файлов |
| `setup.sh` | Проверки зависимостей, создание .env, OpenSSL, идемпотентный запуск |
| `.env.example` | Полный шаблон, без действующих секретов |
| `.env` | Локальные секреты; не читать в отчёты, не добавлять в Git |
| `LOCAL_ACCESS.md` | Локальный пароль оператора после приёмки; не читать в отчёты и не публиковать |
| `scripts/ru-default.js` | Русский до запуска React только при отсутствии выбора языка |
| `scripts/title-ru.cjs` | Проверка русских заголовков, одна попытка перевода и fallback |
| `scripts/localize.cjs` | Проверяемый патч HTML и русского Vite-чанка при Docker build |
| `localization/ru.json` | Дополнения к upstream-словарю видимых экранов |
| `localization/minimal.css` | Скрывает лишние controls, не имеющие YAML-переключателя в release |
| `tests/`, `playwright.config.cjs` | Проверки языка, UI, LLM и перезапуска |
| `docs/` | Архитектура, локализация, расширение, LLM, приёмка |
| `data-node/`, `uploads/`, `logs/` | Данные MongoDB, вложения, логи; никогда не удалять для «починки» |
| `tmp/`, `test-results/` | Игнорируемые временные файлы и результаты тестов |

## Изменения и проверка

- После правки **librechat.yaml**: `docker compose restart api`. Пересборка не требуется. Откройте новую сессию / войдите заново для обновления прав.
- После изменения **.env**: `docker compose up -d --force-recreate api`; `restart` не перечитывает env_file.
- После правки Dockerfile, `scripts/ru-default.js`, `scripts/localize.cjs`, `scripts/title-ru.cjs`, `localization/ru.json`, `localization/minimal.css`: `docker compose up -d --build api`.
- Не добавлять Meilisearch, Postgres/pgvector, RAG API и Redis в базовый Compose. Будущие расширения описаны в SCALING.md.
- Не вращать секреты при перезапуске. Не выводить `docker compose config` без `--quiet`: результат содержит секреты.
- Проверка конфигурации: `bash -n setup.sh`, `docker compose config --quiet`, `npm test`; после изменения поведения запускать `npm run test:e2e` на стенде с доступной LLM.
- Сохранять файл setup.sh исполняемым (Git mode 100755) и окончания строк LF.

## Переменные .env

| Имя | Назначение |
|---|---|
| `COMPOSE_PROJECT_NAME` | Имя Compose-проекта, по умолчанию librechat-minimal |
| `BIND_ADDRESS` | Публикация API на хосте, по умолчанию 127.0.0.1 |
| `PORT` | Порт хоста, по умолчанию 3080; в контейнере всегда 3080 |
| `DOMAIN_CLIENT`, `DOMAIN_SERVER` | Публичные URL frontend/API, по умолчанию http://localhost:3080 |
| `LLM_BASE_URL` | OpenAI-совместимый URL с `/v1`; адрес должен быть доступен из api |
| `LLM_API_KEY` | Ключ провайдера; для локальной Ollama строка `ollama` — заглушка |
| `LLM_MODEL` | Точный model ID для ответов и заголовков |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Секреты access/refresh JWT, openssl rand -hex 32 |
| `CREDS_KEY`, `CREDS_IV` | Ключ/IV шифрования учётных данных, 32/16 случайных байт |
| `ALLOW_REGISTRATION` | Разрешение самостоятельной регистрации, для стенда true |
| `ALLOW_EMAIL_LOGIN` | Локальный вход по email/паролю, true |
| `ALLOW_SOCIAL_LOGIN`, `ALLOW_SOCIAL_REGISTRATION` | Социальный вход/регистрация, false |
| `SETUP_NONINTERACTIVE` | Только для setup.sh: 1 отключает вопросы, значения берутся из env / .env |

В Compose заданы `MONGO_URI=mongodb://mongodb:27017/LibreChat`, `ENDPOINTS=custom`, `SEARCH=false`, `USE_REDIS=false`, `USE_REDIS_STREAMS=false`, пустой `RAG_API_URL`. Они не нужны в .env.

`LIBRECHAT_LOG_DIR=/app/logs` направляет файловые логи в bind mount. `SCHEDULES_SINGLE_PROCESS=true` описывает единственный API-процесс; сами schedules запрещены в YAML. `STATIC_CACHE_MAX_AGE=0` и `STATIC_CACHE_S_MAX_AGE=0` обеспечивают перепроверку патченных ресурсов. `NODE_OPTIONS=--require=/app/title-ru.cjs` и `ENFORCE_RUSSIAN_TITLES=true` включают проверку названий. setup.sh обновляет только model ID в помеченных строках YAML и пересоздаёт api.

## Как включить вкладку агентов

Следуйте [docs/SCALING.md](docs/SCALING.md): разрешите `interface.agents` (use/create), при необходимости `interface.marketplace.use`, добавьте `agents` в `ENDPOINTS` **в docker-compose.yml**, настройте `endpoints.agents.allowedProviders` и провайдер, затем пересоздайте api. Одного UI-флага недостаточно: endpoint и права должны быть разрешены. Агенты сами по себе не требуют Postgres/RAG/Redis.
