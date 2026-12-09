# Workflows

Flowcharts of how the app behaves, written in Mermaid. They render on GitHub and in the VS Code Markdown preview (with the "Markdown Preview Mermaid Support" extension).

Colour key: green = start/end, blue = process step, yellow = decision, red = rejected, orange = needs crew action.

## 1. Passenger meal ordering

```mermaid
flowchart TD
    S([Start]) --> A[Passenger scans the QR code]
    A --> B[Pick seat on the seat map]
    B --> C[Declare health conditions<br/>max 5, Wine and Halal can't be combined]
    C --> D{Menu locked<br/>by crew?}
    D -- Yes --> L[Menu not open yet<br/>403 menu_locked]:::bad
    L --> D
    D -- No --> E[Portal menu shown<br/>by cabin class and flight length]
    E --> F{Want a suggestion?}
    F -- Yes --> G[AI meal recommendation<br/>503 if no Gemini key]
    G --> H
    F -- No --> H[Choose dishes]
    H --> I{Dish sold out<br/>or conflicts with health?}
    I -- Yes --> J[422 problems list<br/>choose another dish]:::bad
    J --> H
    I -- No --> K{Within cabin meal limits?}
    K -- No --> M[400 order_limit<br/>remove a dish]:::bad
    M --> H
    K -- Yes --> N[Order saved<br/>201 plus device edit token]
    N --> O{Change order?}
    O -- "Yes, still pending" --> H
    O -- "Yes, already preparing" --> P[409 can no longer be changed]:::bad
    O -- No --> Q([End: wait for delivery])

    classDef bad fill:#ff6b8a,stroke:#333,color:#000
    style S fill:#1e8a1e,color:#fff
    style Q fill:#1e8a1e,color:#fff
    style D fill:#fff04d,stroke:#333,color:#000
    style F fill:#fff04d,stroke:#333,color:#000
    style I fill:#fff04d,stroke:#333,color:#000
    style K fill:#fff04d,stroke:#333,color:#000
    style O fill:#fff04d,stroke:#333,color:#000
    style A fill:#a8ecff,stroke:#333,color:#000
    style B fill:#a8ecff,stroke:#333,color:#000
    style C fill:#a8ecff,stroke:#333,color:#000
    style E fill:#a8ecff,stroke:#333,color:#000
    style G fill:#a8ecff,stroke:#333,color:#000
    style H fill:#a8ecff,stroke:#333,color:#000
    style N fill:#a8ecff,stroke:#333,color:#000
```

Cabin meal limits (from `API/models/orderRules.js`):

| Cabin | Meals per order |
|---|---|
| First | up to 5 |
| Business | 1 (short haul) or 2 (medium and long haul); two appetisers count as one meal |
| Economy | 1, plus up to 2 appetisers |

Snacks and drinks are free extras in every cabin.

## 2. Order lifecycle (crew)

```mermaid
flowchart TD
    S([Order placed]) --> P[pending]
    P --> R[preparing]
    R --> D[prepared]
    D --> V[delivered]
    V --> C[completed]
    C --> F([Seat free: a new order replaces the old one])
    P -. "crew deletes" .-> X([Order removed])

    style S fill:#1e8a1e,color:#fff
    style F fill:#1e8a1e,color:#fff
    style X fill:#ff6b8a,stroke:#333,color:#000
    style P fill:#a8ecff,stroke:#333,color:#000
    style R fill:#a8ecff,stroke:#333,color:#000
    style D fill:#a8ecff,stroke:#333,color:#000
    style V fill:#a8ecff,stroke:#333,color:#000
    style C fill:#a8ecff,stroke:#333,color:#000
```

Status changes are made with `PATCH /api/orders/:id/status`. Each change is pushed live to open crew screens over Socket.IO.

## 3. Crew sign-in and request authorisation

```mermaid
flowchart TD
    S([Start]) --> A[Crew enters passkey]
    A --> B{Passkey correct?}
    B -- No --> C[401 Incorrect passkey<br/>limit: 10 tries per minute]:::bad
    C --> A
    B -- Yes --> D[Token issued<br/>valid 12 hours, held in server memory]
    D --> E[Request sent with Bearer token]
    E --> F{Token valid?}
    F -- No --> G[401 Cabin crew sign-in required]:::bad
    G --> A
    F -- Yes --> H[Crew or admin action runs]
    H --> I([End])

    classDef bad fill:#ff6b8a,stroke:#333,color:#000
    style S fill:#1e8a1e,color:#fff
    style I fill:#1e8a1e,color:#fff
    style B fill:#fff04d,stroke:#333,color:#000
    style F fill:#fff04d,stroke:#333,color:#000
    style A fill:#a8ecff,stroke:#333,color:#000
    style D fill:#a8ecff,stroke:#333,color:#000
    style E fill:#a8ecff,stroke:#333,color:#000
    style H fill:#a8ecff,stroke:#333,color:#000
```

Restarting the server clears all tokens, so every crew device must sign in again.

## 4. Admin menu management

```mermaid
flowchart TD
    S([Start]) --> A[Crew signs in]
    A --> B{What to change?}
    B -- Meals --> C[Add, edit, delete a meal<br/>set stock, tags, photo]
    B -- Health rules --> D[Add, edit, delete a condition<br/>choose which tags it forbids]
    B -- Flight --> E[Set flight length, lock the menu,<br/>choose meal services]
    C --> F[Menu changed event sent]
    D --> F
    E --> F
    F --> G[Open passenger pages refresh their menu]
    G --> H([End])

    style S fill:#1e8a1e,color:#fff
    style H fill:#1e8a1e,color:#fff
    style B fill:#fff04d,stroke:#333,color:#000
    style A fill:#a8ecff,stroke:#333,color:#000
    style C fill:#a8ecff,stroke:#333,color:#000
    style D fill:#a8ecff,stroke:#333,color:#000
    style E fill:#a8ecff,stroke:#333,color:#000
    style F fill:#a8ecff,stroke:#333,color:#000
    style G fill:#a8ecff,stroke:#333,color:#000
```
