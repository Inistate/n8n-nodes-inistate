# Changelog

All notable changes are recorded here. This project follows Semantic Versioning.

## [Unreleased]

### Fixed

- API-key credential reads (Get, Get Many, Get History, Get Form, and the selectors) now go to `/v1`, as the
  OAuth2 credential's do, so fields set to "Mask for AI" or "No AI access" come back with their real values
  within the key owner's rights. `/api/mcp` is Inistate's AI channel and masks them for every caller (SS06598).
  Writes are unchanged.

### Added

- **Use Custom Server** on the OAuth2 credential: when on, it shows an editable MCP Server URL and API
  Base URL, so OAuth2 can connect to an Inistate server other than production, as the API-key Base
  URL already can. Off by default; with it off, node requests always go to production.
- Table fields (line items) on Create, Update, and Perform Activity, with API-key and OAuth
  credentials. A table appears as one field of JSON rows whose label lists its columns; rows are
  matched to columns by display name or field name, read envelopes are unwrapped, numbers and
  yes/no values are typed, empty cells and rows are dropped, and an unknown column stops the item.
  Before this, API-key forms dropped table fields and OAuth forms offered them as plain text.
- Read operations on the Inistate action node, backed by the Inistate MCP API surface:
  - **Get** (`POST /api/mcp/entry`) returns one entry with its field values, current state, and
    `availableActivities` (`standard`, `custom`, and `stateFlow.currentState`/`transitions`).
  - **Get Many** (`POST /api/mcp/list`) queries a module or a named listing with Return All /
    Limit paging and options for state, assignee, creator, document ID, created and updated date
    ranges, wildcard search, sorting, a field projection, and a nested `and`/`or` filter object.
  - **Get History** (`POST /api/mcp/history`) returns the audit trail of an entry, including
    comments and the actor behind each row, with Return All / Limit paging.
  - **Get Form** (`POST /api/mcp/form`) describes an activity's fields, types, options, defaults,
    and `confidence_threshold`, optionally against an existing entry.
- Listing and State selectors for Get Many, and a Get Form activity selector that offers the
  standard activity forms alongside the module's custom activities.
- Read operations accept the document ID or the numeric entry ID that trigger payloads carry, so a
  workflow can resume straight from `header.documentId` or `header.id`.
- Approval workflow templates in `examples/`, each checked by `test/Examples.test.cjs`:
  - **Approve Inistate entries by email**: Send and Wait approval email, with the entry re-read
    before the answer is performed.
  - **Wait for an approval in Inistate**: a sub-workflow that files a request and pauses until
    it is approved or rejected in Inistate.
  - **Daily digest of stale approvals**: Get Many by state and `Updated Before`.

### Changed

- The action node can now emit any number of output items per input item; collection reads produce
  one item per record, while every write operation still produces exactly one. Output items remain
  paired with their input item.
- Read requests are sent without the `medium: n8n` write marker.
- **Delete** now outputs `{ "deleted": true }` instead of the raw API response body. Workflows
  that read Delete's output should switch to that field.

### Known limitations

- Read responses are keyed by field display name, whereas the write operations submit internal
  field names. Map between the two rather than piping a read result straight into a write.
- Get Many does not report per-entry `availableActivities`; the list endpoint does not return
  them.

## [0.2.0] - 2026-09-01

### Changed

- **Breaking:** the credential's **Environment** dropdown is replaced by a free-form **Base URL**
  field, still shown only for `@inistate.com` and `@gneysoftware.com` usernames. Non-internal
  hosts are rejected for other usernames, and a custom URL must use `https://`.
- Credentials saved with the old `environment` value now resolve to `https://api.inistate.com`;
  internal users must re-enter their host in **Base URL**.

## [0.1.0] - 2026-08-27

### Added

- API-key credentials with `/api/profile` credential testing.
- Inistate action node with Create, Update, Perform Activity, Change State, and Assign.
- Dynamic form mapping with recursive nested-section/tab traversal and supported field types.
- Workspace, Module, Activity, Field, State, and User selectors.
- Inistate Trigger with Entry Created, Entry Updated, and filtered Activity Performed events.
- Shared webhook registration, delivery, and removal lifecycle using `medium: n8n` and
  `channel: n8n`.
- GitHub Actions npm publishing workflow with OIDC/provenance permissions.
- Contract, multi-item, selector, error, form-mapping, and webhook-lifecycle tests.

### Fixed

- Accept automation-hook registration IDs returned as a direct string as well as an object
  `id` value.

### Known limitations

- P0 is fixed to a single internal API host.
- Full production coverage for every possible API field type is not yet recorded.
