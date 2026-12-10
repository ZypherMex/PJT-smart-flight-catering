# Smart Flight Catering: Architecture Diagrams and Flow Charts

Figures for the project documentation. Each one has a short explanation you can use under it. For the full written detail see [ARCHITECTURE.md](ARCHITECTURE.md).

## Figure 1: System architecture

```mermaid
flowchart TB
    USERS["Web browsers on the same Wi-Fi<br/>Passenger phone, Cabin crew tablet, Admin laptop"]

    subgraph Server["Node.js server"]
        API["Express REST API"]
        LOGIC["Business logic<br/>controllers and models"]
        RT["Socket.IO<br/>live updates"]
        SVC["Services<br/>AI, images, reports, QR"]
    end

    DB[("SQLite database")]
    FILES[/"Dish photos on disk"/]
    AI["Google Gemini API<br/>(optional)"]

    USERS -->|HTTP requests| API
    API --> LOGIC
    LOGIC --> RT
    LOGIC --> SVC
    RT -.->|live events| USERS
    LOGIC --> DB
    SVC --> FILES
    SVC -->|HTTPS| AI
```

Figure 1 shows the overall architecture of the system. It runs on a single laptop as one Node.js server, and passengers, cabin crew and administrators only need a web browser on the same Wi-Fi network. Requests go to the Express REST API, the business logic processes them and saves the data in a SQLite database, and Socket.IO then pushes live updates to open screens. Supporting services handle dish photos, reports, QR codes and the optional Gemini AI meal suggestions.

## Figure 2: Backend layers

```mermaid
flowchart TB
    REQ["Browser request"] --> MW["Middleware<br/>compression, JSON parsing, rate limits, crew login check"]
    MW --> R["Routes<br/>match the URL"]
    R --> CT["Controllers<br/>read the request, send the response"]
    CT --> M["Models<br/>business rules and SQL"]
    M --> DB[("SQLite")]
    CT --> S["Services<br/>AI, images, Excel/PDF, network"]
    CT --> RT["Realtime<br/>notify screens"]
```

Figure 2 shows how the server code is organised into layers. A request first passes through middleware, which handles tasks such as rate limiting and checking the crew login. Routes match the web address to a controller, the controller reads the request and prepares the response, and the models apply the business rules and talk to the database. Giving each layer one job makes the code easier to maintain and test.

## Figure 3: Passenger ordering flow

```mermaid
flowchart TD
    Start([Passenger scans QR code]) --> Seat["Choose a seat"]
    Seat --> Free{Seat free?}
    Free -->|No, another device has it| Seat
    Free -->|Yes| Locked{Menu locked<br/>by admin?}
    Locked -->|Yes| Wait["Show 'Menu available soon'"]
    Wait -->|Admin unlocks| Cond
    Locked -->|No| Cond["Select health conditions<br/>(up to 3)"]
    Cond --> Menu["Show menu for the cabin class and flight<br/>unsafe dishes blocked, sold-out dishes disabled"]
    Menu --> Over{Order despite<br/>health warnings?}
    Over -->|Yes| Warn["Unsafe dishes show a warning<br/>but can be chosen"]
    Over -->|No| Pick
    Warn --> Pick["Choose dishes, with optional AI suggestions<br/>(within the cabin's meal limit)"]
    Pick --> Place["Place order"]
    Place --> OK{Server accepts?}
    OK -->|No| Menu
    OK -->|Yes| Track([Track order status live])
```

Figure 3 shows the passenger's journey from scanning the QR code to tracking an order. The passenger chooses a seat, which is then reserved for their device, and once the menu is open selects up to three health conditions. Unsafe dishes are blocked unless the passenger chooses to order despite the warnings. They pick dishes within their cabin's meal limit, with optional AI suggestions, then place the order and follow its status live.

## Figure 4: How the server checks an order

```mermaid
flowchart TD
    In([Order received]) --> L{Menu locked?}
    L -->|Yes| E1[/"Reject: 403 menu not open"/]
    L -->|No| S{Seat exists and<br/>input valid?}
    S -->|No| E2[/"Reject: 404 or 400"/]
    S -->|Yes| T{Seat held by<br/>another device?}
    T -->|Yes| E3[/"Reject: 403"/]
    T -->|No| X{Seat has an<br/>unfinished order?}
    X -->|Yes| PE{Still pending?}
    PE -->|No| E4[/"Reject: 409 too late to edit"/]
    PE -->|Yes| D
    X -->|No| D{Dishes on this menu<br/>and being served?}
    D -->|No| E5[/"Reject: 400"/]
    D -->|Yes| H{Any dish sold out, or unsafe<br/>without the override?}
    H -->|Yes| E6[/"Reject: 422 with reason"/]
    H -->|No| LIM{Within cabin<br/>meal limit?}
    LIM -->|No| E7[/"Reject: 400 too many meals"/]
    LIM -->|Yes| Save["Save order"]
    Save --> Notify["Notify crew and that seat"]
    Notify --> Done([Success])
```

Figure 4 shows the checks the server makes before accepting an order. The menu must be open, the seat must not belong to another device, and an existing order can only be changed while it is still pending. Every dish must be on the menu, in stock and safe for the passenger, unless they chose to override health warnings, and the order must be within the cabin's meal limit. The stock check and saving happen in one database transaction, so two passengers cannot both take the last portion.

## Figure 5: Order status lifecycle

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Pending: passenger orders
    Pending --> Pending: passenger edits
    Pending --> Preparing: crew starts
    Preparing --> Prepared: food ready
    Prepared --> Delivered: served
    Delivered --> Completed: finished
    Completed --> [*]: seat can order again
```

Figure 5 shows the five stages of an order: Pending, Preparing, Prepared, Delivered and Completed. The passenger can edit the order only while it is Pending. The cabin crew move it forward as the meal is made and served, and can move it back to fix a mistake. Once it is Completed, the seat can place a new order.

## Figure 6: Live order sequence

```mermaid
sequenceDiagram
    actor P as Passenger
    participant S as Server
    participant D as Database
    actor C as Cabin crew
    P->>S: Place order
    S->>D: Check rules and save
    D-->>S: Saved
    S-->>P: Confirmation and secret edit token
    S-->>C: New order appears on dashboard
    C->>S: Change status to Preparing
    S->>D: Update status
    S-->>P: Status updates on phone
    S-->>C: Dashboard updates
```

Figure 6 shows the messages exchanged when an order is placed. The server checks and saves the order, returns a confirmation with a secret token that lets only that device edit it, and shows the order on the crew dashboard. When the crew change the status, the passenger's phone updates without being refreshed.

## Figure 7: AI meal recommendation flow

```mermaid
flowchart TD
    A([Passenger taps 'Suggest meals']) --> B{AI key set up?}
    B -->|No| C[/"Show: suggestions not available"/]
    B -->|Yes| D["Build list of dishes that are<br/>available and safe for this passenger"]
    D --> E["Send list and conditions to Gemini"]
    E --> F{Reply readable?<br/>up to 2 attempts}
    F -->|No| G[/"Show error"/]
    F -->|Yes| H["Discard any dish not on the list"]
    H --> I([Show suggestions])
```

Figure 7 shows how AI meal suggestions work. If an AI key is set up, the server builds a list of dishes that are available and safe for the passenger and sends it to Google Gemini. Any suggested dish that is not on that list is discarded, so the AI cannot recommend something unavailable or blocked. If no key is set up, the rest of the system works as normal.

## Figure 8: Crew and admin flow

```mermaid
flowchart TD
    A([Open home page]) --> B["Choose Cabin Crew"]
    B --> C["Enter passkey"]
    C --> D{Correct?}
    D -->|No| C
    D -->|Yes| E{What to do?}
    E --> F["Order dashboard<br/>search, filter, change status"]
    E --> G["Seat map<br/>view each seat"]
    E --> H["QR page<br/>print the passenger code"]
    E --> I["Admin"]
    I --> J["Manage meals, photos, stock"]
    I --> K["Manage health rules"]
    I --> L["Set flight length and meals served,<br/>lock menu"]
    I --> M["Reports, Excel and PDF export"]
```

Figure 8 shows what staff can do after entering the passkey. Cabin crew can manage live orders, view the seat map and print the passenger QR code. The admin area is used to manage meals and health rules, set the flight length and which meals are served, lock or unlock the menu, and export reports.

## Figure 9: Database design (ER diagram)

```mermaid
erDiagram
    seats ||--o| orders : has
    seats ||--o| seat_claims : "held by"
    seats ||--o| seat_preferences : has
    seats ||--o{ seat_conditions : declares
    health_conditions ||--o{ seat_conditions : "used in"
    health_conditions ||--o{ condition_restrictions : forbids
    restriction_tags ||--o{ condition_restrictions : "forbidden by"
    restriction_tags ||--o{ menu_item_tags : labels
    menu_items ||--o{ menu_item_tags : carries
    menu_sections ||--o{ menu_items : contains
    orders ||--|{ order_items : includes
    menu_items ||--o{ order_items : "ordered as"
    orders ||--o{ order_conditions : records

    seats {
        text seat_id PK
        text class_type
    }
    orders {
        int id PK
        text seat_id FK
        text status
        text haul_length
        int health_override
    }
    order_items {
        int order_id PK
        int menu_item_id PK
        text category
    }
    menu_items {
        int id PK
        text name
        text category
        int stock_qty
    }
    health_conditions {
        text id PK
        text label
    }
    flight_settings {
        int id PK
        text haul_length
        int menu_locked
        text meal_services
    }
```

Figure 9 shows the main database tables and how they are linked. Each seat can have one order containing several dishes, and a seat claim records which device holds a seat before it orders. Dishes carry ingredient tags, and health conditions list the tags they forbid, which is how unsafe dishes are blocked. The `flight_settings` table is a single row holding the flight length, the meals served and whether the menu is locked.
