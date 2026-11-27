import { workflow, node, trigger, sticky, newCredential, expr } from '@n8n/workflow-sdk';

const caseWebhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2.2,
  config: {
    name: 'Case event from backend',
    parameters: {
      httpMethod: 'POST',
      path: 'fh-case-created',
      authentication: 'headerAuth',
      responseMode: 'onReceived',
      options: {
        responseData: '{"ok":true}',
        responseCode: { values: { responseCode: 200 } }
      }
    },
    credentials: { httpHeaderAuth: newCredential('FH shared secret') },
    position: [240, 300]
  },
  output: [{ headers: {}, params: {}, query: {}, body: { event: 'case.created', case_id: 42, reference: 'FH-0042', status: 'open', urgency: 'high', type: 'auto', client_first_name: 'Ana', advisor_email: 'advisor@example.com', panel_url: 'https://frank.arducloud.com/panel/cases/42', summary: 'Fictitious demo claim: minor car collision.' } }]
});

const normalizeEvent = node({
  type: 'n8n-nodes-base.set',
  version: 3.4,
  config: {
    name: 'Normalize case event',
    parameters: {
      mode: 'manual',
      includeOtherFields: false,
      assignments: {
        assignments: [
          { id: 'event', name: 'event', value: expr('{{ $json.body?.event ?? $json.event ?? "case.created" }}'), type: 'string' },
          { id: 'case_id', name: 'case_id', value: expr('{{ $json.body?.case_id ?? $json.case_id }}'), type: 'string' },
          { id: 'reference', name: 'reference', value: expr('{{ $json.body?.reference ?? $json.reference ?? "" }}'), type: 'string' },
          { id: 'status', name: 'status', value: expr('{{ $json.body?.status ?? $json.status ?? "" }}'), type: 'string' },
          { id: 'urgency', name: 'urgency', value: expr('{{ $json.body?.urgency ?? $json.urgency ?? "" }}'), type: 'string' },
          { id: 'type', name: 'type', value: expr('{{ $json.body?.type ?? $json.type ?? "" }}'), type: 'string' },
          { id: 'client_first_name', name: 'client_first_name', value: expr('{{ $json.body?.client_first_name ?? $json.client_first_name ?? "" }}'), type: 'string' },
          { id: 'advisor_email', name: 'advisor_email', value: expr('{{ $json.body?.advisor_email ?? $json.advisor_email ?? "" }}'), type: 'string' },
          { id: 'panel_url', name: 'panel_url', value: expr('{{ $json.body?.panel_url ?? $json.panel_url ?? "" }}'), type: 'string' },
          { id: 'summary', name: 'summary', value: expr('{{ $json.body?.summary ?? $json.summary ?? "" }}'), type: 'string' }
        ]
      },
      options: {}
    },
    position: [480, 300]
  },
  output: [{ event: 'case.created', case_id: '42', reference: 'FH-0042', status: 'open', urgency: 'high', type: 'auto', client_first_name: 'Ana', advisor_email: 'advisor@example.com', panel_url: 'https://frank.arducloud.com/panel/cases/42', summary: 'Fictitious demo claim: minor car collision.' }]
});

const buildRag = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.2,
  config: {
    name: 'Build case RAG',
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 5000,
    parameters: {
      method: 'POST',
      url: expr('https://frank.arducloud.com/api/internal/cases/{{ $json.case_id }}/build-rag'),
      authentication: 'genericCredentialType',
      genericAuthType: 'httpHeaderAuth',
      options: { timeout: 240000 }
    },
    credentials: { httpHeaderAuth: newCredential('FH shared secret') },
    position: [720, 300]
  },
  output: [{ case_id: 42, rag_status: 'ready', reference: 'FH-0042' }]
});

const markNotified = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.2,
  config: {
    name: 'Mark case notified',
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 3000,
    parameters: {
      method: 'POST',
      url: expr("https://frank.arducloud.com/api/internal/cases/{{ $('Normalize case event').item.json.case_id }}/notified"),
      authentication: 'genericCredentialType',
      genericAuthType: 'httpHeaderAuth',
      options: { timeout: 30000 }
    },
    credentials: { httpHeaderAuth: newCredential('FH shared secret') },
    position: [960, 300]
  },
  output: [{ ok: true }]
});

const notifyAdvisor = node({
  type: 'n8n-nodes-base.set',
  version: 3.4,
  config: {
    name: 'Notify advisor (email disabled)',
    parameters: {
      mode: 'manual',
      includeOtherFields: false,
      assignments: {
        assignments: [
          { id: 'to', name: 'to', value: expr("{{ $('Normalize case event').item.json.advisor_email }}"), type: 'string' },
          { id: 'subject', name: 'subject', value: expr("[{{ $('Normalize case event').item.json.urgency }}] Case {{ $('Normalize case event').item.json.reference }} ({{ $('Normalize case event').item.json.event }})"), type: 'string' },
          { id: 'message', name: 'message', value: expr("Case {{ $('Normalize case event').item.json.reference }}\nUrgency: {{ $('Normalize case event').item.json.urgency }}\nSummary: {{ $('Normalize case event').item.json.summary }}\nOpen in panel: {{ $('Normalize case event').item.json.panel_url }}"), type: 'string' },
          { id: 'rag_status', name: 'rag_status', value: expr("{{ $('Build case RAG').item.json.rag_status ?? '' }}"), type: 'string' },
          { id: 'email_sent', name: 'email_sent', value: false, type: 'boolean' }
        ]
      },
      options: {}
    },
    position: [1200, 300]
  },
  output: [{ to: 'advisor@example.com', subject: '[high] Case FH-0042 (case.created)', message: 'Case FH-0042...', rag_status: 'ready', email_sent: false }]
});

const note = sticky(
  '## FH 02 - Case created\nCalled by Django on case.created / case.escalated (answers 200 {ok:true} at once), then builds the case RAG, marks the case notified and prepares the advisor notification text.\nEmail sending was cut for time: the last node only builds the message (see FH 03). All data is fictitious demo data.',
  [caseWebhook, normalizeEvent, buildRag, markNotified, notifyAdvisor],
  { color: 5 }
);

export default workflow('fh-02-case-created', 'FH 02 - Case created')
  .add(caseWebhook)
  .to(normalizeEvent)
  .to(buildRag)
  .to(markNotified)
  .to(notifyAdvisor)
  .add(note);
