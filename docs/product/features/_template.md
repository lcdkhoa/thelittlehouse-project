# F-NNN <Title>

Domain: <Domain name>
Status: as-is (verified YYYY-MM-DD)

## Summary

2–5 sentences describing what the feature does today (as-is).

## Roles

| Role          | Access                                       |
| ------------- | -------------------------------------------- |
| student       | see S-NNN-1 (or `not applicable — <reason>`) |
| teacher-owner | see S-NNN-2                                  |
| co-teacher    | see S-NNN-3 (or `not applicable — <reason>`) |
| admin         | see S-NNN-2                                  |

## Rules

- **BR-NNN-1:** One sentence per business rule.
  Evidence:
  - decision: D-000
  - code: path/to/file.ts#symbolName

## Scenarios

### S-NNN-1 <Title>

Role: student, teacher-owner
Given <precondition>
When <action>
Then <observable outcome>
Evidence:

- test: path/to/file.test.ts › [<describe title> › ]<exact it/test title fragment>
- code: path/to/file.ts#symbolName

## Endpoints

| Method & Path         | Purpose           |
| --------------------- | ----------------- |
| GET /api/example/{id} | Short description |

## UI surfaces

- **Role:** Where and what the role sees (`None — API only.` if none).
  Evidence:
  - code: path/to/Component.tsx#ComponentName

## Data

- `ModelName`

## Open questions

None.
