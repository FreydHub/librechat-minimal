# Руководство по работе с репозиторием

## Назначение и стек

`librechat-minimal` содержит конфигурацию развёртывания LibreChat **v0.8.9**, upstream commit **d4e85d2205c78413ee27d631d7e3b7313556f21d**. React frontend собирается из этих исходников и поставляется вместе с Node.js API; MongoDB **7.0.50** хранит пользователей и диалоги. Версии и digest закреплены в `deployment.lock.json`. В базовом Docker Compose два сервиса: `api` и `mongodb`.

LLM подключается как внешний OpenAI-совместимый endpoint. Это может быть удалённый сервис или Ollama, установленная на хосте. Выбор провайдера, каталога проекта и операционной системы определяется окружением развёртывания.

Перед изменениями прочитайте [README.md](README.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/LOCALIZATION.md](docs/LOCALIZATION.md) и [docs/SCALING.md](docs/SCALING.md). Для локальной модели дополнительно используйте [docs/LOCAL_LLM.md](docs/LOCAL_LLM.md).

## Карта файлов

| Путь | Назначение |
|---|---|
| `docker-compose.yml` | Сервисы, сеть, healthchecks, bind mounts и публикация HTTP-порта |
| `Dockerfile` | Сборка frontend из закреплённых исходников и runtime того же release |
| `deployment.lock.json` | Версии, commit, checksum исходников и digest образов |
| `frontend-profile.json` | Политика языка, проектов, инструментов и настроек |
| `librechat.yaml` | Минимальный интерфейс, начальные права USER, LLM endpoint и запрет загрузок |
| `setup.sh` | Проверка зависимостей, создание `.env`, генерация секретов и запуск |
| `.env.example` | Шаблон параметров с пустыми секретами |
| `scripts/ru-default.js` | Политика языка до запуска React, включая сохранённый en в русском профиле |
| `scripts/prepare-frontend.cjs` | Проверка словаря и преобразование исходников перед штатной сборкой |
| `scripts/title-ru.cjs` | Проверка русского заголовка, одна повторная генерация и fallback |
| `scripts/start-local-llm.ps1` | Необязательный помощник для portable Ollama в Windows; пути задаются параметрами |
| `scripts/check-docs.cjs` | Проверка ответа локальной LLM по трём файлам документации |
| `localization/` | Полные EN/RU-словари release, точный список технических исключений и upstream-лицензия |
| `tests/`, `playwright.config.cjs` | Модульные и сквозные проверки |
| `docs/` | Архитектура, локализация, LLM и расширение конфигурации |
| `docs/evidence/` | Протоколы отдельных проверок; результаты относятся к указанным условиям |
| `data-node/`, `uploads/`, `logs/` | Рабочие данные, создаваемые при запуске и исключённые из Git |
| `backups/`, `tmp/`, `test-results/` | Локальные резервные копии и результаты проверок, исключённые из Git |

Все относительные пути отсчитываются от каталога репозитория. Пользователи, модели и локальные файлы доступа создаются при настройке конкретной установки.

## Правила изменений

- Сохраняйте в базовом Compose два сервиса. Meilisearch, Postgres/pgvector, RAG API и Redis подключаются отдельно по [SCALING.md](docs/SCALING.md).
- После изменения `librechat.yaml` выполните `docker compose restart api`. После изменения прав выйдите из приложения и войдите снова.
- После изменения `.env` выполните `docker compose up -d --force-recreate api`: значения `env_file` применяются при создании контейнера.
- После изменения Dockerfile, профиля, скриптов локализации или `localization/` выполните `docker compose up -d --build api`.
- `setup.sh` записывает model ID в две помеченные строки YAML и пересоздаёт `api`. Сохраняйте маркеры `setup:model-list` и `setup:title-model`.
- Сверяйте поля YAML с закреплённой версией LibreChat. При обновлении синхронно меняйте lock, Dockerfile, Compose и снимки словарей; повторно проверяйте преобразования исходников, SDK заголовков и сквозные сценарии. Изменения структуры исходников должны останавливать сборку. Минифицированные чанки не редактируются; Vite формирует новые хэши ресурсов.
- Для операций с контейнерами используйте `docker compose exec`, а не глобальные имена. Не добавляйте `container_name`: разные каталоги должны иметь независимые проекты, порты и данные.
- `.librechat.state` хранит версии работающей установки. Смена образов через setup требует запланированного обновления по [UPGRADING.md](docs/UPGRADING.md), резервной копии и `ALLOW_VERSION_CHANGE=1`.
- Сохраняйте LF и исполняемый Git mode `100755` для `setup.sh`. PowerShell-скрипт хранится в UTF-8 с BOM для Windows PowerShell 5.1.

## Секреты и рабочие данные

Сохраняйте `.env`, ключи API, файлы с паролями, базу, вложения, логи и резервные копии вне Git. Локальный `LOCAL_ACCESS.md`, если он создан оператором, содержит учётные данные: не выводите его содержимое в отчёты и не публикуйте.

Существующие JWT/CREDS сохраняются при повторном setup. Ротация ключей требует отдельной процедуры и проверки доступа к сохранённым данным. Для проверки Compose используйте `docker compose config --quiet`: полный вывод может содержать секреты.

Перед миграциями и удалением данных подготовьте резервные копии MongoDB, `.env` и `uploads/`. Рабочие каталоги `data-node/`, `uploads/` и `logs/` нельзя удалять для устранения ошибок запуска.

## Переменные конфигурации

| Имя | Назначение |
|---|---|
| `COMPOSE_PROJECT_NAME` | Имя Compose-проекта, выводится из имени каталога, сохраняется в .env |
| `APP_TITLE` | Название приложения, по умолчанию `ИИ-помощник` |
| `BIND_ADDRESS` | Адрес публикации HTTP-порта, по умолчанию `127.0.0.1` |
| `PORT` | Порт хоста, по умолчанию `3080`; внутри контейнера используется `3080` |
| `DOMAIN_CLIENT`, `DOMAIN_SERVER` | URL frontend/API, по умолчанию `http://localhost:3080` |
| `LLM_BASE_URL` | OpenAI-совместимый URL с `/v1`, доступный из `api` |
| `LLM_API_KEY` | Ключ провайдера; для локальной Ollama — непустая заглушка `ollama` |
| `LLM_MODEL` | Точный model ID для ответов и заголовков |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Секреты access/refresh JWT, по 32 случайных байта в hex |
| `CREDS_KEY`, `CREDS_IV` | Ключ и IV шифрования учётных данных, 32 и 16 случайных байт в hex |
| `ALLOW_REGISTRATION` | Самостоятельная регистрация; начальное значение `true` |
| `ALLOW_EMAIL_LOGIN` | Локальный вход по email и паролю; начальное значение `true` |
| `ALLOW_SOCIAL_LOGIN`, `ALLOW_SOCIAL_REGISTRATION` | Социальный вход и регистрация; начальное значение `false` |
| `SETUP_NONINTERACTIVE` | Параметр `setup.sh`: значение `1` отключает вопросы в терминале |
| `ALLOW_VERSION_CHANGE` | Параметр `setup.sh`: значение `1` разрешает заранее подготовленную смену образов |

В Compose заданы `MONGO_URI=mongodb://mongodb:27017/LibreChat`, `ENDPOINTS=custom`, `SEARCH=false`, `USE_REDIS=false`, `USE_REDIS_STREAMS=false` и пустой `RAG_API_URL`. Меняйте их в Compose при соответствующем расширении системы.

`LIBRECHAT_LOG_DIR=/app/logs` направляет файловые логи в bind mount. `SCHEDULES_SINGLE_PROCESS=true` описывает один процесс API; schedules отключены в YAML. `STATIC_CACHE_MAX_AGE=0` и `STATIC_CACHE_S_MAX_AGE=0` обеспечивают перепроверку ресурсов. `NODE_OPTIONS=--require=/app/title-ru.cjs` и `ENFORCE_RUSSIAN_TITLES=true` включают проверку названий. Пути `/app` — внутренний контракт образа, относительные bind mounts — пути выбранного клона на хосте.

## Проверки

Базовая проверка конфигурации и модульные тесты:

```bash
bash -n setup.sh
docker compose config --quiet
npm ci
npm test
```

Для тестов нужны Node.js 22+, npm, Bash и OpenSSL CLI. `docker compose config --quiet` требует созданного `.env`. Сквозные тесты запускайте после изменений поведения на отдельной установке с Docker, Chromium и моделью `qwen3:4b-instruct`: `npm run test:e2e`. Они создают пользователя, проверяют USER/ADMIN и мобильный экран, перезапускают контейнеры своего проекта. Временная роль тестового администратора возвращается на USER. Требования и настройка адреса описаны в README. CI проверяет модули Windows/Linux и чистое Linux-развёртывание без зависимости от LLM.

После изменения AGENTS.md, ARCHITECTURE.md или SCALING.md выполните `npm run test:docs` с доступной локальной LLM. Если обновляете опубликованный протокол `docs/evidence/agent-check.json`, сохраните актуальные хэши входных файлов и проверьте смысл ответа.

## Включение агентов

По [docs/SCALING.md](docs/SCALING.md) разрешите `interface.agents.use/create`, при необходимости `interface.marketplace.use`, добавьте `agents` в `ENDPOINTS` **в docker-compose.yml** и настройте `endpoints.agents.allowedProviders: [Corporate]` с сохранением провайдера `Corporate`. Затем выполните `docker compose up -d --force-recreate api` и войдите в приложение заново. Для базового использования агентов дополнительные Postgres, RAG API и Redis не требуются.
