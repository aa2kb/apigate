# Database schema

Generated from `backend/db/schema.ts` by `pnpm run db:diagram`. Do not edit by hand.
Clerk handles sign-in and sessions; users links each Clerk user (clerk_user_id) to our id. Teams, members and invitations are ours.

```mermaid
erDiagram
    teams ||--o{ api_discovery : "team_id"
    users ||--o{ api_tokens : "user_id"
    teams ||--o{ audit_events : "team_id"
    users ||--o{ audit_events : "actor_user_id (optional)"
    connections ||--o{ connection_states : "connection_id"
    users ||--o{ connection_states : "user_id"
    connections ||--o{ connection_tokens : "connection_id"
    teams ||--o{ connections : "team_id"
    users ||--o{ connections : "created_by"
    gateways ||--o{ gateway_access : "gateway_id"
    gateway_keys ||--o{ gateway_access : "key_id"
    gateways ||--o{ gateway_endpoints : "gateway_id"
    integrations ||--o{ gateway_endpoints : "endpoint_id"
    teams ||--o{ gateway_keys : "team_id"
    integrations ||--o{ gateway_keys : "integration_id (optional)"
    users ||--o{ gateway_keys : "created_by"
    teams ||--o{ gateways : "team_id"
    users ||--o{ gateways : "created_by (optional)"
    identity_rules ||--o{ identity_hints : "endpoint_id"
    integrations ||--o{ identity_rules : "endpoint_id"
    teams ||--o{ identity_rules : "team_id"
    teams ||--o{ identity_settings : "team_id"
    teams ||--o{ integrations : "team_id"
    users ||--o{ integrations : "created_by"
    connections ||--o{ integrations : "connection_id (optional)"
    integrations ||--o{ oauth_states : "integration_id"
    users ||--o{ oauth_states : "user_id"
    integrations ||--o{ oauth_tokens : "integration_id"
    teams ||--o{ path_groups : "team_id"
    users ||--o{ path_groups : "created_by"
    teams ||--o{ profile_fields : "team_id"
    integrations ||--o{ profile_fields : "endpoint_id"
    teams ||--o{ team_branding : "team_id"
    teams ||--o{ team_domains : "team_id"
    gateways ||--o{ team_domains : "gateway_id (optional)"
    teams ||--o{ team_invitations : "team_id"
    users ||--o{ team_invitations : "invited_by"
    teams ||--o{ team_members : "team_id"
    users ||--o{ team_members : "user_id"
    users ||--o{ team_members : "invited_by (optional)"
    users ||--o{ teams : "created_by"
    teams ||--o{ user_requests : "team_id"
    integrations ||--o{ user_requests : "endpoint_id"

    api_discovery {
        text team_id PK, FK
        integer revision
        text state
    }
    api_tokens {
        text id PK
        text user_id FK
        text name
        text prefix
        text token_hash UK
        integer created_at
        integer expires_at "nullable"
        integer last_used_at "nullable"
    }
    audit_events {
        text id PK
        text team_id FK
        text actor_user_id FK "nullable"
        text source
        text action
        text integration_id "nullable"
        text target_id "nullable"
        text metadata "nullable"
        integer created_at
    }
    connection_states {
        text id PK
        text connection_id FK
        text user_id FK
        integer expires_at
        integer used_at "nullable"
        text result "nullable"
        text error "nullable"
    }
    connection_tokens {
        text connection_id PK, FK
        text access_token_enc
        text refresh_token_enc "nullable"
        text token_type
        integer access_expires_at
        integer refreshed_at
        integer refresh_failures
        text last_error "nullable"
        integer key_version
    }
    connections {
        text id PK
        text team_id FK
        text provider
        text name
        text status
        text client_id "nullable"
        text client_secret_enc "nullable"
        text provider_config "nullable"
        text account_user_id "nullable"
        text account_name "nullable"
        text account_email "nullable"
        text created_by FK
        integer created_at
        integer updated_at
        integer connected_at "nullable"
        integer last_used_at "nullable"
    }
    gateway_access {
        text gateway_id PK, FK
        text key_id PK, FK
    }
    gateway_endpoints {
        text gateway_id PK, FK
        text endpoint_id PK, FK
    }
    gateway_keys {
        text id PK
        text team_id FK
        text integration_id FK "nullable"
        text name
        text prefix
        text key_hash UK
        text key_enc "nullable"
        text created_by FK
        integer created_at
        integer expires_at "nullable"
        integer last_used_at "nullable"
        integer revoked_at "nullable"
    }
    gateway_receipts {
        text id PK
        integer received
    }
    gateways {
        text id PK
        text team_id FK
        text slug UK
        integer slug_changed_at "nullable"
        text created_by FK "nullable"
        text name
        integer created_at
    }
    identity_hints {
        text endpoint_id PK, FK
        integer revision PK
        text path PK
        integer count
        integer seen
    }
    identity_rules {
        text endpoint_id PK, FK
        text team_id FK
        integer revision
        text config
        text history
        integer reviewed
        text status
    }
    identity_settings {
        text team_id PK, FK
        integer days
        integer reviewed
    }
    integrations {
        text id PK
        text team_id FK
        text provider
        text name
        text status
        text client_id "nullable"
        text client_secret_enc "nullable"
        text provider_config "nullable"
        text account_user_id "nullable"
        text account_name "nullable"
        text account_email "nullable"
        text created_by FK
        integer created_at
        integer updated_at
        integer connected_at "nullable"
        integer last_used_at "nullable"
        text upstream_url "nullable"
        text connection_id FK "nullable"
        text route_method
        text route_path "nullable"
        integer timeout_seconds
        integer rate_limit_per_minute
        text allowed_origins
        integer log_requests
        text transform
    }
    oauth_states {
        text id PK
        text integration_id FK
        text user_id FK
        integer expires_at
        integer used_at "nullable"
        text result "nullable"
        text error "nullable"
    }
    oauth_tokens {
        text integration_id PK, FK
        text access_token_enc
        text refresh_token_enc "nullable"
        text token_type
        integer access_expires_at
        integer refreshed_at
        integer refresh_failures
        text last_error "nullable"
        integer key_version
    }
    path_groups {
        text id PK
        text team_id FK
        text name
        text method
        text kind
        text pattern
        integer applies_from
        text created_by FK
        integer created_at
    }
    profile_fields {
        text team_id PK, FK
        text profile_id PK
        text endpoint_id PK, FK
        text field PK
        text source
        text value_enc
        integer at
    }
    team_branding {
        text team_id PK, FK
        text public_id UK
        integer custom_colors
        integer public_header
        text accent_color
        text header_background
        text header_text
        text logo_file UK "nullable"
    }
    team_domains {
        text id PK
        text team_id FK
        text gateway_id FK "nullable"
        text hostname UK
        text cf_hostname_id "nullable"
        text status
        text ssl_status "nullable"
        text errors "nullable"
        integer is_primary
        integer created_at
        integer updated_at
        integer checked_at "nullable"
    }
    team_invitations {
        text id PK
        text team_id FK
        text email
        text role
        text invited_by FK
        text status
        integer created_at
        integer expires_at
        integer responded_at "nullable"
    }
    team_members {
        text team_id PK, FK
        text user_id PK, FK
        text role
        integer joined_at
        text invited_by FK "nullable"
    }
    teams {
        text id PK
        text name
        text slug UK
        integer is_personal
        text created_by FK, UK
        integer created_at
        integer updated_at
    }
    user_requests {
        text team_id FK
        text profile_id
        text request_id PK
        text endpoint_id FK
        text gateway_id
        integer at
        text route
        integer status
        integer ms
    }
    users {
        text id PK
        text clerk_user_id UK "nullable"
        text email UK
        text first_name
        text last_name
        text image_url "nullable"
        integer created_at
        integer updated_at
        integer last_seen_at "nullable"
    }
```
