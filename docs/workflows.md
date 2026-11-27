# n8n workflows - Frank Hackathon (Assistente de Sinistros)

n8n instance: https://n8n-458.arducloud.com
Backend (Django): https://frank.arducloud.com/api

All data used in these workflows (sample payloads, phone numbers, emails, case references) is
fictitious demo data.

| # | Workflow name                  | Trigger                         | Published? |
|---|--------------------------------|---------------------------------|------------|
| 1 | FH 01 - Channel in (generic)   | Webhook POST `fh-channel-in`    | No (needs credential first) |
| 2 | FH 02 - Case created           | Webhook POST `fh-case-created`  | No (needs credential first) |
| 3 | FH 03 - Notify advisor         | Execute Workflow Trigger        | No (sub-workflow; email intentionally disabled) |
| 4 | FH 04 - WhatsApp (inactive)    | Webhook POST `fh-whatsapp`      | No, intentionally inactive |

Files:

- `workflows/*.json` - exported workflows, ready for *Import from File* in n8n
  (node ids, webhook ids and credential ids stripped; credentials are referenced only by name).
- `workflows/src/*.ts` - the n8n Workflow SDK code used to create each workflow through the n8n MCP
  (`create_workflow_from_code`).

## What each workflow does

### FH 01 - Channel in (generic)

Generic channel entry point (web chat, tests, any future channel).

1. **Channel message in** - Webhook `POST /webhook/fh-channel-in`, Header Auth (`X-FH-Secret`),
   responds through the Respond to Webhook node.
2. **Forward to backend channel/in** - `POST /api/internal/channel/in` with
   `{channel, phone, text, attachments}` (taken from the request body; `channel` defaults to `generic`).
3. **Return backend reply** - returns the backend JSON `{reply, events, case_reference}` to the caller.

### FH 02 - Case created

Called by Django whenever a case is created or escalated.

1. **Case event from backend** - Webhook `POST /webhook/fh-case-created`, Header Auth, answers
   **immediately** with `200 {"ok":true}` so Django is never blocked.
2. **Normalize case event** - flattens the body into
   `event, case_id, reference, status, urgency, type, client_first_name, advisor_email, panel_url, summary`.
3. **Build case RAG** - `POST /api/internal/cases/{case_id}/build-rag`; timeout 240 s,
   retry on fail (3 tries = 1 + 2 retries, 5 s apart). Returns `{case_id, rag_status, reference}`.
4. **Mark case notified** - `POST /api/internal/cases/{case_id}/notified` (retry on fail, 3 tries).
5. **Notify advisor (email disabled)** - Set node that builds `{to, subject, message, rag_status, email_sent:false}`
   with reference, urgency, summary and panel URL. **No email is sent**: the email notification was cut
   for time. To enable it later, replace this node with an *Execute Workflow* node calling FH 03, or
   add a Send Email node here.

### FH 03 - Notify advisor

Standalone sub-workflow (Execute Workflow Trigger) with inputs
`reference, urgency, summary, panel_url, advisor_email`.

1. **Build advisor message** - builds `{to, subject, message}`.
2. **Send email to advisor (disabled, SMTP not configured)** - Send Email node, **disabled** on purpose.
   It has no SMTP credential. To use it: create an SMTP credential, select it on the node, set a real
   `fromEmail`, enable the node, and call this workflow from FH 02.

FH 02 does not call FH 03 yet (kept simple for the demo).

### FH 04 - WhatsApp (inactive)

Prepared for a WhatsApp provider, **not published and must stay inactive** until a provider is connected.

1. **WhatsApp message in** - Webhook `POST /webhook/fh-whatsapp`, Header Auth, answers `200 {"ok":true}`.
2. **Normalize WhatsApp payload** - maps `{from, body | text, attachments}` to
   `{channel:"whatsapp", phone, text, attachments}`.
3. **Forward to backend channel/in** - same call as FH 01.
4. **Build WhatsApp reply** - produces `{to: phone, reply, case_reference}`.
5. **Send WhatsApp reply (provider not connected)** - disabled No-op placeholder where the outbound
   send node (Twilio, Meta Cloud API, ...) would go.

Note: most WhatsApp providers cannot send a custom `X-FH-Secret` header. When a provider is connected,
switch the webhook authentication to what the provider supports (e.g. signature verification) before
publishing.

## Backend contract

All calls in both directions carry the header `X-FH-Secret: <shared secret>`.

Django -> n8n

```
POST https://n8n-458.arducloud.com/webhook/fh-case-created
X-FH-Secret: <shared secret>
{
  "event": "case.created" | "case.escalated",
  "case_id": 42,
  "reference": "FH-0042",
  "status": "...",
  "urgency": "...",
  "type": "...",
  "client_first_name": "...",
  "advisor_email": "...",
  "panel_url": "...",
  "summary": "..."
}
-> 200 {"ok": true}   (immediately)
```

n8n -> Django

```
POST https://frank.arducloud.com/api/internal/cases/{case_id}/build-rag
  -> {case_id, rag_status, reference}
POST https://frank.arducloud.com/api/internal/cases/{case_id}/notified
POST https://frank.arducloud.com/api/internal/channel/in
  body {channel, phone, text, attachments[]}
  -> {reply, events, case_reference}
```

Channel callers -> n8n

```
POST https://n8n-458.arducloud.com/webhook/fh-channel-in
X-FH-Secret: <shared secret>
{channel, phone, text, attachments[]}
-> {reply, events, case_reference}
```

## Creating the "FH shared secret" credential

The secret value is never stored in this repository or in the workflow files.

1. In n8n go to **Overview -> Credentials -> Create credential** (or the *+* menu).
2. Choose type **Header Auth**.
3. Name it exactly **`FH shared secret`**.
4. Header **Name**: `X-FH-Secret`. **Value**: the same shared secret configured in the Django backend
   environment.
5. Save.

Then select that credential on every node that uses it:

- FH 01: *Channel message in* (Webhook, Credential for Header Auth) and *Forward to backend channel/in*
  (HTTP Request, Authentication = Generic -> Header Auth).
- FH 02: *Case event from backend*, *Build case RAG*, *Mark case notified*.
- FH 04: *WhatsApp message in*, *Forward to backend channel/in*.

The same credential works for both directions: on Webhook nodes n8n checks that incoming requests carry
`X-FH-Secret`, and on HTTP Request nodes it adds the header to outgoing calls.

## Importing and publishing

The workflows already exist on the instance (created via MCP). To recreate them elsewhere:

1. **Workflows -> Import from File** and pick `workflows/0X-*.json`.
2. Open every node listed above and select the `FH shared secret` credential (imports reference it by
   name only, so n8n may ask you to pick it).
3. Save.

Publish (activate) only:

- **FH 01 - Channel in (generic)**
- **FH 02 - Case created**

Leave unpublished on purpose:

- **FH 03 - Notify advisor** - sub-workflow, email disabled (no SMTP) and not called by FH 02 yet.
  If you wire it into FH 02 later, publish it too (recent n8n versions run the published version of a
  sub-workflow).
- **FH 04 - WhatsApp (inactive)** - WhatsApp provider not connected.

Production webhook URLs once published:

- https://n8n-458.arducloud.com/webhook/fh-channel-in
- https://n8n-458.arducloud.com/webhook/fh-case-created
