# chatbus

Бэкенд для реалтайм-чата и пуш-уведомлений, который масштабируется горизонтально. WebSocket-шлюз на Fastify, между нодами события разлетаются через Kafka, присутствие и rate limiting живут в Redis, история сообщений — в Postgres через Prisma.

## Зачем

Один Node-процесс держит десятки тысяч WebSocket-соединений, но рано или поздно упирается в CPU и память. Вертикально расти дорого и страшно: одна нода падает — падают все. chatbus решает задачу иначе: соединения размазываются по нескольким одинаковым нодам за балансировщиком, а чтобы сообщение из комнаты дошло до всех участников, на какой бы ноде они ни сидели, каждая нода подписана на общий топик Kafka.

Ключевая идея: у каждой ноды свой consumer group (`chatbus-node-<NODE_ID>`), поэтому Kafka доставляет каждое событие **каждой** ноде. Нода смотрит в свой локальный реестр комнат и раздаёт событие только тем сокетам, которые подключены именно к ней. Никакого sticky-routing, никакой координации между нодами.

## Схема fan-out

```mermaid
flowchart TB
    C1[Клиент 1] --> LB[nginx, least_conn]
    C2[Клиент 2] --> LB
    C3[Клиент 3] --> LB
    LB --> A[нода a]
    LB --> B[нода b]
    LB --> C[нода c]
    A -- "publish key=roomId" --> K[(Kafka: chatbus.events)]
    K -- "consumer group chatbus-node-a" --> A
    K -- "consumer group chatbus-node-b" --> B
    K -- "consumer group chatbus-node-c" --> C
    A --- R[(Redis: presence, seq)]
    B --- R
    C --- R
    A --- P[(Postgres: история)]
    B --- P
    C --- P
```

Путь одного сообщения: клиент шлёт `send` → нода валидирует, выдаёт `seq`, отвечает `ack`, кладёт запись в write-behind очередь для Postgres и публикует событие в Kafka → все ноды получают событие и раздают его локальным участникам комнаты, кроме отправителя.

## Протокол

Все кадры — JSON поверх WebSocket, схемы описаны в zod (`src/ws/protocol.ts`).

Клиент → сервер:

| Кадр | Поля | Что делает |
|---|---|---|
| `join` | `room` | Вход в комнату, в ответ придут `joined` и `presence` |
| `leave` | `room` | Выход из комнаты |
| `send` | `room`, `cid`, `body` | Отправка сообщения, `cid` — клиентский id для сопоставления с `ack` |
| `typing` | `room` | Индикатор набора текста |

Сервер → клиент:

| Кадр | Поля | Что делает |
|---|---|---|
| `ack` | `room`, `cid`, `seq` | Подтверждение: сообщение принято и получило номер `seq` |
| `message` | `room`, `seq`, `author`, `body`, `sentAt` | Сообщение от другого участника |
| `joined` / `left` | `room` | Подтверждение входа и выхода |
| `presence` | `room`, `users` | Снимок присутствия при входе |
| `presence_diff` | `room`, `joined`, `left` | Кто пришёл и кто ушёл |
| `typing` | `room`, `author` | Кто-то печатает |
| `error` | `code`, `reason` | `bad_message`, `not_joined`, `already_joined`, `rate_limited`, `internal` |

REST:

| Метод | Путь | Что делает |
|---|---|---|
| `POST` | `/auth/token` | Демо-логин: `{"username": "ann"}` → JWT на 12 часов |
| `GET` | `/rooms/:id/history?limit=50&before=<seq>` | История комнаты с пагинацией по `seq` |
| `GET` | `/health` | Статус ноды, число соединений и комнат |

## Быстрый старт

Кластер из трёх нод за nginx:

```bash
docker compose up --build
```

Дальше два терминала, два пользователя — балансировщик разведёт их по разным нодам, а сообщения всё равно дойдут:

```bash
CHATBUS_URL=http://localhost:8080 npm run client -- ann lobby
```

```bash
CHATBUS_URL=http://localhost:8080 npm run client -- bob lobby
```

Пишете в одном окне — видите в другом. `/typing` шлёт индикатор набора, `/quit` закрывает соединение.

Локально без docker сервер поднимается одной командой и работает целиком в памяти:

```bash
npm install
npm run dev
npm run client -- ann lobby
```

## Деградация без внешних зависимостей

Каждая внешняя система опциональна, конфиг решает всё:

| Переменная | Есть | Нет |
|---|---|---|
| `KAFKA_BROKERS` | fan-out между нодами через Kafka | InMemoryBus, события ходят внутри одной ноды |
| `REDIS_URL` | общее присутствие и сквозные `seq` через Redis | локальное присутствие и счётчики в памяти ноды |
| `DATABASE_URL` | история в Postgres батчами | кольцевой буфер в памяти, последние 500 сообщений на комнату |

Так что для разработки и тестов не нужно поднимать ни одного контейнера, а в проде каждая зависимость включается независимо.

Остальные переменные: `NODE_ID`, `HOST`, `PORT`, `JWT_SECRET`, `HEARTBEAT_INTERVAL_MS`, `RATE_LIMIT_BURST`, `RATE_LIMIT_PER_SEC`, `HISTORY_FLUSH_MS`, `HISTORY_BATCH_SIZE`. Все проверяются zod-схемой на старте (`src/config.ts`).

## Как устроено внутри

- `src/ws/connection.ts` — жизненный цикл соединения: JWT при апгрейде, ping/pong с выкашиванием мёртвых сокетов, очередь отправки на соединение.
- `src/bus/` — абстракция шины: `KafkaBus` для кластера, `InMemoryBus` для тестов и одиночного режима.
- `src/rooms/` — реестр комнат ноды и выдача `seq`.
- `src/presence/` — присутствие: Redis sorted sets с TTL по heartbeat или локальная карта.
- `src/history/` — write-behind очередь: вставки в Postgres батчами, чтение с пагинацией.
- `src/ratelimit.ts` — token bucket на соединение.

## Тесты

```bash
npm test
npm run build
```

Юнит-тесты покрывают протокол, fan-out через InMemoryBus, rate limiter, presence без Redis и батчинг истории с моком стора. CI гоняет то же самое на каждый push.

## Лицензия

MIT, Anton Borisov, 2026.
