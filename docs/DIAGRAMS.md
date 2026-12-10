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
    AI["Claude AI API<br/>(optional)"]

    USERS -->|HTTP requests| API
    API --> LOGIC
    LOGIC --> RT
    LOGIC --> SVC
    RT -.->|live events| USERS
    LOGIC --> DB
    SVC --> FILES
    SVC -->|HTTPS| AI
```

Figure 1 shows the overall architecture of the system. It runs on a single laptop as one Node.js server, and passengers, cabin crew and administrators only need a web browser on the same Wi-Fi network. Requests go to the Express REST API, the business logic processes them and saves the data in a SQLite database, and Socket.IO then pushes live updates to open screens. Supporting services handle dish photos, reports, QR codes and the optional Claude AI meal suggestions.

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
    Start([Passenger scans QR code]) --> Seat["Choose a seat<br/>(seat map or type the number)"]
    Seat --> Valid{Seat exists?}
    Valid -->|No| Seat
    Valid -->|Yes| Locked{Menu locked<br/>by admin?}
    Locked -->|Yes| Wait["Show 'Menu available soon'"]
    Wait -->|Admin unlocks| Cond
    Locked -->|No| Cond["Select health conditions<br/>(up to 5)"]
    Cond --> Menu["Show menu for cabin class and flight length<br/>unsafe and sold-out dishes are blocked"]
    Menu --> Help{Want AI suggestions?}
    Help -->|Yes| Sug["Show up to 3 suggested dishes"]
    Sug --> Pick
    Help -->|No| Pick["Choose dishes<br/>(one per category)"]
    Pick --> Place["Place order"]
    Place --> OK{Server accepts?}
    OK -->|No| Menu
    OK -->|Yes| Track([Track order status live])
```

Figure 3 shows the passenger's journey from scanning the QR code to tracking an order. The passenger chooses a seat and, once the administrator has opened the menu, selects any health conditions. The menu shown matches the seat's cabin class and the flight length, and dishes that are unsafe or sold out are blocked. The passenger can ask for AI suggestions or choose directly, then places the order and follows its status live.

## Figure 4: How the server checks an order

```mermaid
flowchart TD
    In([Order received]) --> L{Menu locked?}
    L -->|Yes| E1[/"Reject: 403 menu not open"/]
    L -->|No| S{Seat exists and<br/>input valid?}
    S -->|No| E2[/"Reject: 404 or 400"/]
    S -->|Yes| X{Seat has an<br/>unfinished order?}
    X -->|Yes| T{Same device?}
    T -->|No| E3[/"Reject: 403"/]
    T -->|Yes| PE{Still pending?}
    PE -->|No| E4[/"Reject: 409 too late to edit"/]
    PE -->|Yes| D
    X -->|No| D{Dishes belong to this<br/>class and flight?}
    D -->|No| E5[/"Reject: 400"/]
    D -->|Yes| H{Any dish sold out or<br/>unsafe for health?}
    H -->|Yes| E6[/"Reject: 422 with reason"/]
    H -->|No| Save["Save order"]
    Save --> Notify["Notify crew and that seat"]
    Notify --> Done([Success])
```

Figure 4 shows the checks the server makes before accepting an order. It confirms that the menu is open and the seat is valid, that only the original device can edit an unfinished order while it is still pending, and that every dish is on the correct menu, in stock and safe for the passenger's health conditions. If a check fails, the order is rejected with an error. The stock check and saving happen in one database transaction, so two passengers cannot both take the last portion.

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
    D --> E["Send list and conditions to Claude"]
    E --> F{Reply readable?<br/>up to 2 attempts}
    F -->|No| G[/"Show error"/]
    F -->|Yes| H["Discard any dish not on the list"]
    H --> I([Show up to 3 suggestions])
```

Figure 7 shows how AI meal suggestions work. If an AI key is set up, the server builds a list of dishes that are available and safe for the passenger and sends it to Claude. Any suggested dish that is not on that list is discarded, so the AI cannot recommend something unavailable or blocked. If no key is set up, the rest of the system works as normal.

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
    I --> L["Set flight length, lock menu"]
    I --> M["Reports, Excel and PDF export"]
```

Figure 8 shows what staff can do after entering the passkey. Cabin crew can manage live orders, view the seat map and print the passenger QR code. The admin area is used to manage meals and health rules, set the flight length, lock or unlock the menu, and export reports.

## Figure 9: Database design (ER diagram)

```mermaid
erDiagram
    seats ||--o| orders : has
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
    }
    order_items {
        int order_id PK
        text category PK
        int menu_item_id FK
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
    }
```

Figure 9 shows the main database tables and how they are linked. Each seat can have one order, and each order contains at most one dish per category. Dishes carry ingredient tags, and health conditions list the tags they forbid, which is how unsafe dishes are blocked. The `flight_settings` table is a single row holding the flight length and whether the menu is locked.
