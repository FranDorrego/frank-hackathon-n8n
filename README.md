# Frank Hackathon — Claims Assistant (n8n flows and docs)

n8n workflows of an AI claims-intake assistant built for the **FRANK Hackathon (Software
Engineer track)** by Franco Dorrego. Independent project — not a FRANK product; all data is
fictitious.

Live: https://frank.arducloud.com · Back end and agent harness:
[`frank-hackathon-back`](https://github.com/FranDorrego/frank-hackathon-back) · Front end:
[`frank-hackathon-front`](https://github.com/FranDorrego/frank-hackathon-front).

## Role of n8n in the architecture

The agent loop lives in Django (testable, versioned, evaluated in code). n8n does what it is good
at: **channel intake, asynchronous post-case work and notifications**.

```
Django ── case.created / case.escalated ──▶ FH 02 webhook ──▶ POST /api/internal/cases/{id}/build-rag
                                                          └──▶ POST /api/internal/cases/{id}/notified ──▶ advisor notification
Any channel ──▶ FH 01 webhook ──▶ POST /api/internal/channel/in ──▶ agent reply
WhatsApp    ──▶ FH 04 (inactive) ──▶ same channel contract
```

| Workflow | File | State |
|---|---|---|
| FH 01 - Channel in (generic) | `workflows/01-channel-in.json` | publish after the credential is set |
| FH 02 - Case created | `workflows/02-case-created.json` | publish after the credential is set |
| FH 03 - Notify advisor | `workflows/03-notify-advisor.json` | email node disabled (cut for time) |
| FH 04 - WhatsApp (inactive) | `workflows/04-whatsapp.json` | prepared, not published |

`workflows/src/*.ts` holds the n8n Workflow SDK code each workflow was created from.
Full details, the backend contract and setup steps: [`docs/workflows.md`](docs/workflows.md).

## Security

All calls between Django and n8n carry the `X-FH-Secret` header. In n8n it lives in a Header Auth
credential named `FH shared secret`; in Django it is the `N8N_SHARED_SECRET` deploy secret. No
secret is stored in this repository.

## Resilience

If n8n is down or the webhook is not published, Django builds the case RAG itself in a
background thread, so the demo never depends on n8n.

## Known limits

- Advisor email notification is not sent (no SMTP configured); the message is built and logged.
- WhatsApp is prepared but inactive (no provider connected; its webhook auth must be adapted to
  the provider before publishing).
