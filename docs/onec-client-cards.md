# Интеграция 1С: рабочие листы

Документ описывает актуальный API `/v2`: получение новых записей, подтверждение импорта, обновление статусов, а также получение изменений и удалений.

## Содержание

- [1. Основы интеграции](#basics)
  - [1.1. Как устроен обмен](#exchange-model)
  - [1.2. Подключение и коды](#connection-and-codes)
    - [Адрес и авторизация](#authentication)
    - [Сопоставление организации и подразделения](#code-mapping)
    - [Получение списка менеджеров](#manager-list)
- [2. Получение данных из портала](#reading-portal-data)
  - [2.1. Новые рабочие листы](#new-worksheets)
    - [Запрос](#new-feed-request)
    - [Порядок опроса](#polling-order)
    - [Поля ответа](#feed-envelope)
  - [2.2. Примеры ответов GET](#feed-examples)
    - [Одна организация и одно подразделение](#example-one-division)
    - [Одна организация и два подразделения](#example-two-departments)
    - [Две организации и два подразделения](#example-two-organizations)
  - [2.3. Поля интеграционной записи](#feed-fields)
    - [Основные поля](#core-fields)
    - [Потребности](#need-fields)
    - [Текущие автомобили клиента](#current-car-fields)
    - [Коммерческое предложение](#commercial-offer-fields)
- [3. Отправка данных из 1С в портал](#writing-portal-data)
  - [3.1. Подтверждение и статусы](#status-updates)
  - [3.2. Добавление потребности](#add-need)
    - [Автоматический выбор марки](#infer-brand)
    - [Явный выбор марки](#explicit-brand)
- [4. Синхронизация изменений и удалений](#change-feed)
  - [Первый запуск](#initial-cursor)
  - [Последующие запросы](#changes-polling)
- [5. Ошибки и повтор запросов](#errors-and-retries)
- [6. Администрирование и безопасность](#administration-security)

<a id="basics"></a>
## 1. Основы интеграции

<a id="exchange-model"></a>
### 1.1. Как устроен обмен

В админке менеджер заполняет один рабочий лист клиента. Для 1С он разделяется на интеграционные записи по уникальной паре кодов:

```text
organization_code + department_code
```

- Одна пара кодов — одна интеграционная запись и один `id`.
- Потребности и коммерческое предложение включаются только в запись соответствующей пары кодов.
- Если несколько марок используют одинаковую пару кодов, они объединяются в одну запись.
- Если код организации или подразделения различается, создаётся отдельная запись.
- Статус передаётся и хранится отдельно для каждой интеграционной записи.

В ответе `GET /client-cards` нет `manager_worksheet_id`: 1С обрабатывает каждую запись по её `id` и использует `source_key` для идемпотентного создания или обновления. Связь дочерних интеграционных записей с одной карточкой портала 1С поддерживать не требуется.

<a id="connection-and-codes"></a>
### 1.2. Подключение и коды

<a id="authentication"></a>
#### Адрес и авторизация

Базовый адрес:

```text
https://debryansk-auto.ru/api/integrations/1c/v2
```

Каждый запрос передаёт:

```http
Authorization: Bearer <ONEC_CLIENT_CARDS_TOKEN>
Accept: application/json
```

Для запросов с JSON-телом добавьте:

```http
Content-Type: application/json
```

`ONEC_CLIENT_CARDS_TOKEN` — секрет интеграции. Храните его в защищённой конфигурации 1С. Не помещайте токен в URL, журналы или исходный код.

<a id="code-mapping"></a>
#### Сопоставление организации и подразделения

Коды настраиваются в админке **Интеграция с 1С** (`/admin/onec-integration`).

- Организация определяется локацией дилерского центра.
- Подразделение определяется кодом марки.
- Оба кода должны быть подтверждены; временные коды `TMP1C-` не передаются.
- Марки с одинаковыми кодами организации и подразделения попадают в одну интеграционную запись.
- В 1С используйте `organization_code` и `department_code` из ответа; не вычисляйте коды по названию марки.

Коды организаций:

| Код | Организация / локации |
|---|---|
| `00001` | Дебрянск Авто — Литейная и Советская |
| `ЦБ000005` | БНМ-1 — Супонево |
| `ЦБ000004` | МБ Брянск — Московский |

Коды подразделений:

| Марка | Код подразделения |
|---|---|
| Авто с пробегом | `ЦБ000008` |
| OMODA | `ЦБ000009` |
| Tenet | `ЦБ000010` |
| JETOUR, SOUEAST | `ЦБ000012` |
| JAECOO, Jeland | `ЦБ000013` |
| Haval Pro | `ЦБ000014` |
| Haval City | `ЦБ000015` |
| Tenet Plus | `ЦБ000018` |

Если сопоставление для части марок не готово, готовые записи продолжают передаваться. Число карточек, ожидающих настройки кодов, указано в `data.pending_count`.

<a id="manager-list"></a>
#### Получение списка менеджеров портала

Чтобы сопоставлять менеджера портала с записями в 1С, запросите список активных менеджеров:

```http
GET /managers
```

Полный пример:

```bash
curl 'https://debryansk-auto.ru/api/integrations/1c/v2/managers' \
  --header "Authorization: Bearer $ONEC_CLIENT_CARDS_TOKEN" \
  --header 'Accept: application/json'
```

Успешный ответ содержит только ID и ФИО. Менеджеры отсортированы по ФИО; неактивные учётные записи и служебная запись администратора не возвращаются.
Значения в примере условные.

```json
{
  "ok": true,
  "data": [
    {
      "id": 1001,
      "full_name": "Иван Иванов"
    },
    {
      "id": 1002,
      "full_name": "Пётр Петров"
    }
  ]
}
```

| Поле | Тип | Значение |
|---|---|---|
| `data[].id` | integer | ID менеджера в портале |
| `data[].full_name` | string | ФИО менеджера |

Вызов использует тот же `ONEC_CLIENT_CARDS_TOKEN`, что и остальные методы версии `/v2`. При ошибке авторизации возвращается `401 unauthorized`; если токен не настроен на сервере — `503 integration_not_configured`.

<a id="reading-portal-data"></a>
## 2. Получение данных из портала

<a id="new-worksheets"></a>
### 2.1. Новые рабочие листы

<a id="new-feed-request"></a>
#### Запрос

```http
GET /client-cards?limit=100
```

Полный пример:

```bash
curl --get 'https://debryansk-auto.ru/api/integrations/1c/v2/client-cards' \
  --header "Authorization: Bearer $ONEC_CLIENT_CARDS_TOKEN" \
  --header 'Accept: application/json' \
  --data-urlencode 'limit=100'
```

`limit` — от `1` до `100`, по умолчанию `100`. В начале каждого нового цикла опроса не передавайте `after_id`. Сервер вернёт активные интеграционные записи, у которых ещё нет статуса 1С.

<a id="polling-order"></a>
#### Порядок опроса

1. Начните новый цикл с `GET /client-cards` без `after_id`.
2. Обработайте каждый элемент `data.items[]` по его `id`; используйте `source_key` как ключ идемпотентности.
3. Если `data.has_more` равно `true`, запросите следующую страницу этого же цикла с `after_id=data.next_cursor`.
4. Когда страницы закончились, при следующем цикле снова начните без `after_id`.
5. После успешного создания записи в 1С отправьте для её `id` статус `Создан` (см. раздел 3.1).

Не сохраняйте `next_cursor` между циклами опроса. Это только указатель на следующую страницу текущего цикла. Любой непустой статус 1С исключает запись из ленты новых.

<a id="feed-envelope"></a>
#### Поля ответа

| Поле | Значение |
|---|---|
| `ok` | `true`, если запрос выполнен |
| `data.items[]` | Интеграционные записи для 1С |
| `data.next_cursor` | ID последней записи страницы |
| `data.has_more` | `true`, если в текущем цикле есть следующая страница |
| `data.pending_count` | Число рабочих листов, ожидающих сопоставления кодов |

<a id="feed-examples"></a>
### 2.2. Примеры ответов `GET`

Во всех примерах значения `id`, `source_key`, клиента и даты условные. Ответы показаны фрагментами `data.items[]`; реальный GET возвращает общую страницу, а не отдельные страницы для организации или листа. В каждом элементе ниже отсутствует `manager_worksheet_id`.

<a id="example-one-division"></a>
#### Одна организация и одно подразделение

Одна запись содержит потребность и предложение для организации `ЦБ000004` и подразделения Haval Pro `ЦБ000014`.

```json
{
  "ok": true,
  "data": {
    "items": [
      {
        "id": 101,
        "source_key": "example:division:haval-pro",
        "created_at": "2026-11-29T10:00:00.000Z",
        "visit_date": "2026-12-15T00:00:00.000Z",
        "manager_id": 50,
        "manager_name": "Иванов Иван",
        "organization_code": "ЦБ000004",
        "department_code": "ЦБ000014",
        "brand_names": ["Haval Pro"],
        "client_name": "Иван Петров",
        "client_phone": "+7 (900) 1234567",
        "client_gender": "male",
        "needs": [
          {
            "brand": "Haval Pro",
            "model": "H7",
            "undecided": false,
            "budget_range": "2–3 млн",
            "budget_min": 2000000,
            "budget_max": 3000000,
            "planned_purchase_date": "2026-12-15T00:00:00.000Z",
            "organization_code": "ЦБ000004",
            "department_code": "ЦБ000014"
          }
        ],
        "current_cars": [],
        "commercial_offer": {
          "brand": "Haval Pro",
          "model": "H7",
          "car_vin": "XZGFF07A3TA711943",
          "car": {
            "vin": "XZGFF07A3TA711943",
            "brand": "Haval Pro",
            "model": "H7",
            "year": 2026,
            "modification": "2.0 AMT (231 л.с.) 4WD",
            "complectation": "Техно +",
            "color": "gray",
            "price": 4199000
          },
          "organization_code": "ЦБ000004",
          "department_code": "ЦБ000014"
        },
        "payment_method": "Кредит",
        "comment": null
      }
    ],
    "next_cursor": 101,
    "has_more": false,
    "pending_count": 0
  }
}
```

<a id="example-two-departments"></a>
#### Одна организация и два подразделения

Код организации у обеих записей `00001`; подразделения Tenet и Tenet Plus разные. Поэтому в `items` находятся две записи с разными `id`.

```json
{
  "ok": true,
  "data": {
    "items": [
      {
        "id": 201,
        "source_key": "example:division:tenet",
        "created_at": "2026-11-29T10:00:00.000Z",
        "visit_date": "2026-12-15T00:00:00.000Z",
        "manager_id": 50,
        "manager_name": "Иванов Иван",
        "organization_code": "00001",
        "department_code": "ЦБ000010",
        "brand_names": ["Tenet"],
        "client_name": "Иван Петров",
        "client_phone": "+7 (900) 1234567",
        "client_gender": "male",
        "needs": [
          {
            "brand": "Tenet",
            "model": "A8",
            "undecided": false,
            "budget_range": "2–3 млн",
            "budget_min": 2000000,
            "budget_max": 3000000,
            "planned_purchase_date": "2026-12-15T00:00:00.000Z",
            "organization_code": "00001",
            "department_code": "ЦБ000010"
          }
        ],
        "current_cars": [],
        "commercial_offer": null,
        "payment_method": "Кредит",
        "comment": null
      },
      {
        "id": 202,
        "source_key": "example:division:tenet-plus",
        "created_at": "2026-11-29T10:00:00.000Z",
        "visit_date": "2026-12-15T00:00:00.000Z",
        "manager_id": 50,
        "manager_name": "Иванов Иван",
        "organization_code": "00001",
        "department_code": "ЦБ000018",
        "brand_names": ["Tenet Plus"],
        "client_name": "Иван Петров",
        "client_phone": "+7 (900) 1234567",
        "client_gender": "male",
        "needs": [
          {
            "brand": "Tenet Plus",
            "model": "L6",
            "undecided": false,
            "budget_range": "2–3 млн",
            "budget_min": 2000000,
            "budget_max": 3000000,
            "planned_purchase_date": "2026-12-15T00:00:00.000Z",
            "organization_code": "00001",
            "department_code": "ЦБ000018"
          }
        ],
        "current_cars": [],
        "commercial_offer": null,
        "payment_method": "Кредит",
        "comment": null
      }
    ],
    "next_cursor": 202,
    "has_more": false,
    "pending_count": 0
  }
}
```

<a id="example-two-organizations"></a>
#### Две организации и два подразделения

Первая запись — организация `00001` и Haval City `ЦБ000015`; вторая — организация `ЦБ000005` и JAECOO `ЦБ000013`. Это отдельные интеграционные записи, даже если данные клиента и его текущие автомобили общие.

```json
{
  "ok": true,
  "data": {
    "items": [
      {
        "id": 301,
        "source_key": "example:division:haval-city",
        "created_at": "2026-11-29T10:00:00.000Z",
        "visit_date": "2026-12-15T00:00:00.000Z",
        "manager_id": 50,
        "manager_name": "Иванов Иван",
        "organization_code": "00001",
        "department_code": "ЦБ000015",
        "brand_names": ["Haval City"],
        "client_name": "Иван Петров",
        "client_phone": "+7 (900) 1234567",
        "client_gender": "male",
        "needs": [],
        "current_cars": [
          {
            "brand": "Audi",
            "model": "A3",
            "year": 2018,
            "mileage": 30000,
            "generation": "III (8V) Рестайлинг",
            "body_type": "Хетчбэк",
            "owners_count": "2",
            "trade_in_plan": "Да"
          }
        ],
        "commercial_offer": {
          "brand": "Haval City",
          "model": "M6",
          "car_vin": "EC2EF4A52TA032471",
          "car": {
            "vin": "EC2EF4A52TA032471",
            "brand": "Haval City",
            "model": "M6",
            "year": 2026,
            "modification": "1.5 MT (143 л.с.)",
            "complectation": "Оптимум (2026)",
            "color": "white",
            "price": 2099000
          },
          "organization_code": "00001",
          "department_code": "ЦБ000015"
        },
        "payment_method": "Кредит",
        "comment": null
      },
      {
        "id": 302,
        "source_key": "example:division:jaecoo",
        "created_at": "2026-11-29T10:00:00.000Z",
        "visit_date": "2026-12-15T00:00:00.000Z",
        "manager_id": 50,
        "manager_name": "Иванов Иван",
        "organization_code": "ЦБ000005",
        "department_code": "ЦБ000013",
        "brand_names": ["JAECOO"],
        "client_name": "Иван Петров",
        "client_phone": "+7 (900) 1234567",
        "client_gender": "male",
        "needs": [
          {
            "brand": "Jaecoo",
            "model": "J7",
            "undecided": false,
            "budget_range": "2–3 млн",
            "budget_min": 2000000,
            "budget_max": 3000000,
            "planned_purchase_date": null,
            "organization_code": "ЦБ000005",
            "department_code": "ЦБ000013"
          }
        ],
        "current_cars": [
          {
            "brand": "Audi",
            "model": "A3",
            "year": 2018,
            "mileage": 30000,
            "generation": "III (8V) Рестайлинг",
            "body_type": "Хетчбэк",
            "owners_count": "2",
            "trade_in_plan": "Да"
          }
        ],
        "commercial_offer": null,
        "payment_method": "Кредит",
        "comment": null
      }
    ],
    "next_cursor": 302,
    "has_more": false,
    "pending_count": 0
  }
}
```

В реальном ответе `id` и `source_key` назначает сервер; приведённые значения служат только для чтения примеров. Не извлекайте связь между элементами из `source_key`.

<a id="feed-fields"></a>
### 2.3. Поля интеграционной записи

<a id="core-fields"></a>
#### Основные поля

| Поле | Тип | Значение |
|---|---|---|
| `id` | integer | Уникальный ID интеграционной записи; передаётся в URL обратного `PATCH` |
| `source_key` | string | Стабильный ключ для идемпотентного upsert; используйте целиком, не разбирайте |
| `created_at` | datetime | Дата создания в ISO 8601 UTC |
| `visit_date` | ISO 8601 UTC/null | Дата визита в ДЦ из анкеты; необязательная календарная дата передаётся как `YYYY-MM-DDT00:00:00.000Z` |
| `manager_id` | integer | ID менеджера портала |
| `manager_name` | string/null | Имя менеджера портала |
| `organization_code` | string | Код организации |
| `department_code` | string | Код подразделения |
| `brand_names` | string[] | Марки, объединённые по этой паре кодов |
| `client_name` | string | Имя клиента |
| `client_phone` | string | Телефон клиента в формате `+7 (900) 0000000` |
| `client_gender` | `male`, `female` или `null` | Пол, если указан |
| `payment_method` | string/null | `Кредит`, `Лизинг`, `Наличные / Безнал` или `null` |
| `comment` | string/null | Комментарий менеджера |

<a id="need-fields"></a>
#### Потребности `needs[]`

Массив содержит только потребности для `organization_code` и `department_code` данной записи.

| Поле | Тип | Значение |
|---|---|---|
| `brand` | string/null | Марка |
| `model` | string/null | Модель или `null`, если она не выбрана |
| `undecided` | boolean | Клиент ещё не определился |
| `budget_range` | string/null | `Не указан`, `до 2 млн`, `2–3 млн`, `3–5 млн`, `5+ млн` или `null` |
| `budget_min` | integer/null | Нижняя граница в рублях. JSON-число без разделителей разрядов; `null`, если бюджет не указан |
| `budget_max` | integer/null | Верхняя граница в рублях. JSON-число без разделителей разрядов; `null` для `5+ млн` и неуказанного бюджета |
| `planned_purchase_date` | ISO 8601 UTC/null | Планируемая дата покупки; дата из календаря передаётся как `YYYY-MM-DDT00:00:00.000Z`, необязательное поле |
| `organization_code` | string/null | Код организации потребности |
| `department_code` | string/null | Код подразделения потребности |

`budget_range` сохраняет выбранный в форме текстовый диапазон, а `budget_min` и `budget_max` передают его границы числами:

| `budget_range` | `budget_min` | `budget_max` |
|---|---:|---:|
| `Не указан` | `null` | `null` |
| `до 2 млн` | `0` | `2000000` |
| `2–3 млн` | `2000000` | `3000000` |
| `3–5 млн` | `3000000` | `5000000` |
| `5+ млн` | `5000000` | `null` |

Значения передаются как JSON numbers, не как отформатированные строки: например, `2000000`, а не `"2 000 000"`.

<a id="current-car-fields"></a>
#### Текущие автомобили `current_cars[]`

Это автомобили клиента, не складские машины. Массив общий для рабочего листа и поэтому может повторяться в нескольких интеграционных записях.

| Поле | Тип | Значение |
|---|---|---|
| `brand` | string | Марка |
| `model` | string | Модель |
| `year` | integer | Год выпуска |
| `mileage` | integer | Пробег в километрах |
| `generation` | string/null | Поколение |
| `body_type` | string/null | Тип кузова |
| `owners_count` | string/null | Количество владельцев, например `1`, `2`, `3`, `4+` |
| `trade_in_plan` | string/null | `Да`, `Нет`, `Пока не решил` или `null` |

Внутренние ID автомобилей клиента в 1С не передаются.

<a id="commercial-offer-fields"></a>
#### Коммерческое предложение `commercial_offer`

Предложение есть только в записи, кодовая пара которой соответствует выбранному автомобилю. В остальных записях `commercial_offer` равен `null`.

| Поле | Тип | Значение |
|---|---|---|
| `brand` | string/null | Марка предложения |
| `model` | string/null | Модель предложения |
| `car_vin` | string/null | VIN выбранного автомобиля, если он есть |
| `car` | object/null | Снимок складского автомобиля |
| `organization_code` | string/null | Код организации предложения |
| `department_code` | string/null | Код подразделения предложения |

В `car` передаются `vin`, `brand`, `model`, `year`, `modification`, `complectation`, `color`, `price`. Числовой внутренний ID складского автомобиля в контракт не входит.

<a id="writing-portal-data"></a>
## 3. Отправка данных из 1С в портал

<a id="status-updates"></a>
### 3.1. Подтверждение получения и статусы

После успешного создания документа в 1С подтвердите получение записи:

```http
PATCH /client-cards/{id}/onec-data
```

`{id}` — значение `items[].id` из ленты новых записей. Отправьте отдельный `PATCH` для каждого подразделения:

```http
PATCH /api/integrations/1c/v2/client-cards/201/onec-data
Authorization: Bearer <ONEC_CLIENT_CARDS_TOKEN>
Content-Type: application/json
```

```json
{
  "worksheet_status": "Создан",
  "status_changed_at": "2026-11-29T10:05:00.000Z"
}
```

При каждой смене статуса включайте `status_changed_at` — дату и время установки статуса в 1С. Формат — ISO 8601 UTC с суффиксом `Z`, например `2026-11-29T10:05:00.000Z`. Не передавайте локальное время без часового пояса. Это время бизнес-события в 1С, а не время получения запроса сервером.

Когда статус листа — `В работе`, 1С может передавать фактические даты промежуточных этапов в том же `PATCH`: визит в дилерский центр, тест-драйв и заключение контракта. Для всех трёх полей используется формат ISO 8601 UTC с суффиксом `Z`.

```json
{
  "worksheet_status": "В работе",
  "status_changed_at": "2026-11-29T11:05:00.000Z",
  "dealer_visit_at": "2026-11-29T12:00:00.000Z",
  "test_drive_at": "2026-11-29T12:30:00.000Z",
  "contract_at": "2026-11-29T13:15:00.000Z"
}
```

`dealer_visit_at`, `test_drive_at` и `contract_at` — даты соответствующих этапов по данным 1С. Их можно передавать отдельно или вместе; пропущенное поле не меняется, `null` очищает сохранённую дату. Это даты фактических этапов, а не `visit_date` из новой записи: `visit_date` — запланированная дата визита, которую менеджер указал в рабочем листе.

Доступные значения `worksheet_status`:

| Значение | Значение для процесса |
|---|---|
| `Создан` | Запись получена; менеджер ещё не взял её в работу |
| `В работе` | Менеджер работает с записью |
| `Проверка перед закрытием` | Проверка перед архивом |
| `Архив` | Отказ от покупки |
| `Завершен` | Продажа успешно завершена |

Для статуса `Архив` передайте непустую причину в том же запросе:

```json
{
  "worksheet_status": "Архив",
  "status_changed_at": "2026-11-29T10:05:00.000Z",
  "archive_reason": "Клиент отказался от покупки"
}
```

Дополнительные поля:

| Поле | Тип | Ограничение |
|---|---|---|
| `dealer_manager` | string/null | Имя менеджера ДЦ, максимум 160 символов |
| `status_changed_at` | ISO 8601 UTC string/null | Время последней смены статуса в 1С. Отправляйте вместе с `worksheet_status`; поле можно опустить, если статус не менялся |
| `dealer_visit_at` | ISO 8601 UTC string/null | Дата этапа «Визит в ДЦ» |
| `test_drive_at` | ISO 8601 UTC string/null | Дата этапа «Тест-драйв» |
| `contract_at` | ISO 8601 UTC string/null | Дата этапа «Контракт» |
| `archive_reason` | string/null | Причина архива, максимум 1000 символов |

В теле нужно передать хотя бы одно поле: `dealer_manager`, `worksheet_status`, `status_changed_at`, `dealer_visit_at`, `test_drive_at`, `contract_at` или `archive_reason`. Неуказанные поля не меняются; `null` или пустая строка очищает соответствующее поле. Очистка `worksheet_status` возвращает активную запись в ленту новых.

Успешный ответ:

```json
{
  "ok": true,
  "data": {
    "worksheet_id": 201,
    "manager_worksheet_id": 88,
    "dealer_manager": null,
    "worksheet_status": "Создан",
    "status_changed_at": "2026-11-29T10:05:00.000Z",
    "dealer_visit_at": null,
    "test_drive_at": null,
    "contract_at": null,
    "archive_reason": null,
    "received_at": "2026-11-29T10:05:01.000Z"
  }
}
```

`manager_worksheet_id` в этом подтверждении — служебные данные портала; отправлять его в `PATCH` не нужно, 1С может его игнорировать. `HTTP 200` подтверждает, что сервер сохранил переданные данные, но не подтверждает отдельный бизнес-результат создания документа в самой 1С.

<a id="add-need"></a>
### 3.2. Добавление новой потребности из 1С

Если клиент после создания рабочего листа выбрал другой бренд, добавьте потребность к той же карточке клиента. Для связи используйте `id` существующего активного интеграционного листа 1С, а не внутренний ID карточки менеджера.

```http
POST /client-cards/{id}/needs
Authorization: Bearer <ONEC_CLIENT_CARDS_TOKEN>
Content-Type: application/json
```

Передайте точное название бренда и подтверждённую пару кодов организации и подразделения:

Обязательны только `organization_code` и `department_code`. Если пара однозначно соответствует одной марке, сервер определит её автоматически. Для общих пар без `brand_name` сервер выбирает марку по правилам ниже:

| Код подразделения | Марка по умолчанию |
|---|---|
| `ЦБ000012` | JETOUR |
| `ЦБ000013` | Jeland |

Чтобы вместо марки по умолчанию добавить SOUEAST или JAECOO, передайте соответствующее название в `brand_name`. Для любой другой неоднозначной пары кодов также укажите `brand_name`; иначе сервер вернёт `400 brand_name_required`.

<a id="infer-brand"></a>
#### Автоматический выбор марки

Для Tenet достаточно передать коды:

```bash
curl --request POST \
  'https://debryansk-auto.ru/api/integrations/1c/v2/client-cards/201/needs' \
  --header "Authorization: Bearer $ONEC_CLIENT_CARDS_TOKEN" \
  --header 'Content-Type: application/json' \
  --header 'Accept: application/json' \
  --data '{
    "organization_code": "00001",
    "department_code": "ЦБ000010"
  }'
```

<a id="explicit-brand"></a>
#### Явный выбор марки

Если клиент выбрал SOUEAST, укажите марку явно. Если `brand_name` пропустить, для пары `00001` + `ЦБ000012` будет добавлена потребность JETOUR.

```bash
curl --request POST \
  'https://debryansk-auto.ru/api/integrations/1c/v2/client-cards/201/needs' \
  --header "Authorization: Bearer $ONEC_CLIENT_CARDS_TOKEN" \
  --header 'Content-Type: application/json' \
  --header 'Accept: application/json' \
  --data '{
    "brand_name": "SOUEAST",
    "organization_code": "00001",
    "department_code": "ЦБ000012"
  }'
```

`brand_name` — точное название бренда из настроек портала, если его передают. Пара кодов должна совпадать с подтверждённой настройкой марки; временные коды `TMP1C-` не принимаются.

Новая потребность добавляется в карточку клиента в админке без выбранной модели, с бюджетом `Не указан` и без планируемой даты покупки. Менеджер сможет заполнить остальные данные позже. Сервер создаёт или находит интеграционный лист для новой пары кодов и возвращает его ID:

```json
{
  "ok": true,
  "data": {
    "worksheet_id": 203,
    "source_key": "opaque-server-generated-key",
    "brand_name": "Tenet",
    "organization_code": "00001",
    "department_code": "ЦБ000010",
    "need_added": true
  }
}
```

| Поле ответа | Значение |
|---|---|
| `data.worksheet_id` | ID целевого интеграционного листа для дальнейшего обмена статусами |
| `data.source_key` | Непрозрачный ключ записи для upsert в потоке изменений |
| `data.brand_name` | Каноническое название добавленной марки; возвращается и при автоматическом определении |
| `data.organization_code` | Подтверждённый код организации |
| `data.department_code` | Подтверждённый код подразделения |
| `data.need_added` | `true`, если потребность была добавлена; `false`, если она уже существовала |

Ответ при повторе того же запроса или если потребность уже существует:

```json
{
  "ok": true,
  "data": {
    "worksheet_id": 203,
    "source_key": "opaque-server-generated-key",
    "brand_name": "Tenet",
    "organization_code": "00001",
    "department_code": "ЦБ000010",
    "need_added": false
  }
}
```

Повтор не создаёт дубль и возвращает тот же `worksheet_id`. Если для клиента уже существует активный лист с этой парой кодов, он используется повторно; отдельный ID появляется только для новой пары кодов.

Лист, созданный этим POST, не попадёт в `GET /client-cards` как новый и не создаст начальное событие `upsert` в `GET /client-cards/changes`: 1С уже создала его и получила ID в ответе POST. Дождитесь, пока 1С отправит статус этого листа обычным запросом `PATCH /client-cards/{id}/onec-data`. Используйте для этого возвращённый `worksheet_id`. Последующие изменения листа со стороны портала по-прежнему могут передаваться через ленту изменений.

Ошибки метода:

| HTTP | Код | Причина |
|---:|---|---|
| `400` | `invalid_need` | Не передан обязательный код либо тело запроса некорректно |
| `400` | `invalid_brand_mapping` | Пара не совпадает с подтверждённой настройкой или не найдена |
| `400` | `brand_name_required` | Неоднозначная пара не имеет настроенной марки по умолчанию, а `brand_name` не передан |
| `401` | `unauthorized` | Токен отсутствует или недействителен |
| `404` | `worksheet_not_found` | Исходный лист не найден или уже неактивен |
| `409` | `need_limit_reached` | В карточке уже есть максимальные 20 потребностей |
| `503` | `integration_not_configured` | На сервере не настроен токен интеграции |

<a id="change-feed"></a>
## 4. Синхронизация изменений и удалений

Этот поток нужен, чтобы 1С получила правки и удаления после первоначального импорта.

<a id="initial-cursor"></a>
### Первый запуск

Если старые изменения до подключения передавать не нужно, получите начальную отметку:

```http
GET /api/integrations/1c/v2/client-cards/changes/initial-cursor
```

Сохраните `data.after_change_id` и начинайте опрос с него. Чтобы обработать историю изменений с самого начала, используйте `after_change_id=0`.

<a id="changes-polling"></a>
### Последующие запросы

```http
GET /api/integrations/1c/v2/client-cards/changes?after_change_id=<последний_успешный_ID>&limit=100
```

Обрабатывайте события по порядку. Сохраняйте `data.next_cursor` только после успешной обработки всей страницы. При ошибке повторяйте запрос с прежним `after_change_id`.

| Поле события | Значение |
|---|---|
| `change_id` | ID события и курсор потока изменений |
| `action` | `upsert` — создать/обновить; `delete` — удалить запись из 1С |
| `worksheet_id` | ID интеграционной записи |
| `manager_worksheet_id` | Служебный ID родительского листа портала; 1С может его игнорировать |
| `source_key` | Ключ записи для upsert или удаления |
| `changed_at` | Время события, ISO 8601 UTC |
| `item` | Полная запись для `upsert`; `null` для `delete` |

При `upsert` выполняйте создание или обновление по `source_key`, не создавайте дубль. При `delete` удалите или пометьте удалённой соответствующую запись 1С по `source_key`. Если в подразделении остались потребности, событие `upsert` содержит актуальный состав записи.

Новая запись может попасть и в ленту новых, и в поток изменений. В обоих случаях используйте один и тот же `source_key` для защиты от дублей.

<a id="errors-and-retries"></a>
## 5. Ошибки и повтор запросов

Ошибочный ответ имеет вид:

```json
{
  "ok": false,
  "error": "unauthorized"
}
```

| HTTP | Код | Что проверить |
|---:|---|---|
| `400` | `invalid_query` | `limit`, `after_id` или `after_change_id` |
| `400` | `invalid_worksheet_id` | Положительный `id` интеграционной записи в URL |
| `400` | `invalid_need` | В POST переданы обязательные поля `brand_name`, `organization_code` и `department_code` |
| `400` | `invalid_brand_mapping` | Бренд не найден или коды не совпадают с подтверждённым сопоставлением |
| `400` | `invalid_update` | Тело `PATCH`: допустимые поля, хотя бы одно поле или некорректная дата в `status_changed_at`, `dealer_visit_at`, `test_drive_at` или `contract_at` (ожидается ISO 8601 UTC с `Z`) |
| `400` | `archive_reason_required` | Для статуса `Архив` нужна непустая `archive_reason` |
| `401` | `unauthorized` | Bearer-токен |
| `404` | `worksheet_not_found` | Существует ли активная интеграционная запись с указанным `id` |
| `409` | `need_limit_reached` | В карточке уже достигнут лимит в 20 потребностей |
| `503` | `integration_not_configured` | Администратору нужно проверить настройку токена на сервере |
| `500` | `internal_error` | Повторить запрос; новую ленту начать без `after_id`, поток изменений повторить с прежним `after_change_id` |

Не переходите к следующей странице и не сохраняйте курсор изменений, если текущая страница не обработана полностью.

<a id="administration-security"></a>
## 6. Администрирование и безопасность

- Настройки кодов, журнал обмена и состояние интеграции находятся в `/admin/onec-integration`.
- Значение токена в админке не показывается.
- Журнал хранит технические события обмена 90 дней. Токен и данные клиента не записываются; для аудита сохраняются имена полей запроса и только разрешённые значения статуса, дат, бренда и кодов организации/подразделения.
- OpenAPI-описание актуальных методов и полей находится в [`lib/api-spec/openapi.yaml`](../lib/api-spec/openapi.yaml).
