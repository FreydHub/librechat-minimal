# Архитектура

## Поток запросов

```mermaid
flowchart LR
  Browser[Браузер: русский React UI] -->|HTTP 127.0.0.1:3080| API[api: LibreChat v0.8.9]
  API -->|mongodb:27017| DB[mongodb: mongo 7]
  API -->|OpenAI /v1/chat/completions| LLM[Внешняя LLM / Ollama на хосте]
  DB --- DATA[./data-node]
  API --- UPLOADS[./uploads]
  API --- LOGS[./logs]
```

Compose содержит ровно два сервиса. В api находятся HTTP API, аутентификация, React static files и клиент LLM. Ollama в локальном тесте — внешний процесс Windows, не сервис Compose. Meilisearch, Postgres, pgvector, RAG API и Redis отсутствуют; поиск и Redis отключены явно.

## Данные

| Хранилище | Данные | Переживает restart / down + up |
|---|---|---|
| `./data-node` → `/data/db` | Пользователи, чаты, сообщения, роли, сессии MongoDB | Да |
| `./uploads` → `/app/uploads` | Вложения (загрузка в минимальном режиме запрещена) | Да |
| `./logs` → `/app/logs` | Файловые логи LibreChat | Да |
| `.env` → environment api | JWT и ключ шифрования; ключ LLM | Да, файл хранится на хосте |
| Browser cookie + localStorage | Язык, UI-предпочтения | В этом профиле браузера |

Внутренняя Docker-сеть создаётся автоматически. MongoDB доступна только в ней; порт 27017 на хост не публикуется. Аутентификация MongoDB отключена для изолированного локального стенда. Для недоверенной инфраструктуры добавьте отдельные credentials MongoDB и ограничение доступа до публикации.

## Запуск

`setup.sh` проверяет Docker и OpenSSL, копирует шаблон .env, создаёт отсутствующие JWT/CREDS через OpenSSL, принимает параметры LLM, создаёт bind-каталоги и вызывает `docker compose up -d --build --wait`. Healthy MongoDB предшествует запуску api; готовность api проверяется по `/health`.

Повторный setup не меняет уже заполненные секреты. Изменения YAML требуют restart api; изменения env_file требуют recreate; изменение слоя локализации — rebuild. Версия LibreChat закреплена тегом v0.8.9; digest, полученный при испытании, записывается в отчёте. `mongo:7` соответствует ТЗ, но плавающий major-тег может обновлять patch-версию при pull.

## Границы поставки

Локальный HTTP стенд и тестовый LLM endpoint. HTTPS, SSO, мониторинг, SMTP, внешняя публикация и резервирование не входят в базовый Compose. Контейнерные stdout-логи ротируются по 10 MB × 3. Файловые логи и MongoDB требуют контроля объёма на хосте.
