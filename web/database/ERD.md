# AI Smart Board database

```mermaid
erDiagram
    USERS ||--o{ LOGIN_SESSIONS : signs_in
    USERS ||--o{ LECTURES : owns
    LECTURES ||--o{ LECTURE_PAGES : contains
    LECTURES ||--o{ UPLOADED_FILES : references
    LECTURES ||--o{ RECORDINGS : captures
    USERS {
        int id PK
        string email UK
        string name
        string password_hash
        datetime created_at
    }
    LOGIN_SESSIONS {
        string token_hash PK
        int user_id FK
        datetime expires_at
    }
    LOGIN_LIMITS {
        string bucket PK
        datetime window_until
        int attempts
    }
    LECTURES {
        string id PK
        int user_id FK
        string title
        string subject
        int revision
        datetime created_at
        datetime updated_at
    }
    LECTURE_PAGES {
        string lecture_id PK, FK
        string page_id PK
        int position
        string title
        string document_json
    }
    UPLOADED_FILES {
        string id PK
        string lecture_id FK
        string original_name
        string media_type
        string stored_name UK
        bigint byte_count
        datetime created_at
    }
    RECORDINGS {
        string id PK
        string lecture_id FK
        string state
        string source_name
        string video_name
        string transcript
        datetime created_at
    }
```

A file, recording or page belongs to the same instructor as its lecture. The standalone login-limit table groups attempts by hashed client address or account key. Timestamps use UTC.
