import { workflow, node, trigger, sticky, newCredential, expr } from '@n8n/workflow-sdk';

const channelWebhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2.2,
  config: {
    name: 'Channel message in',
    parameters: {
      httpMethod: 'POST',
      path: 'fh-channel-in',
      authentication: 'headerAuth',
      responseMode: 'responseNode',
      options: {}
    },
    credentials: { httpHeaderAuth: newCredential('FH shared secret') },
    position: [240, 300]
  },
  output: [{ headers: {}, params: {}, query: {}, body: { channel: 'web', phone: '+351900000000', text: 'Hola, tuve un choque leve', attachments: [] } }]
});

const forwardToBackend = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.2,
  config: {
    name: 'Forward to backend channel/in',
    parameters: {
      method: 'POST',
      url: 'https://frank.arducloud.com/api/internal/channel/in',
      authentication: 'genericCredentialType',
      genericAuthType: 'httpHeaderAuth',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: expr('{{ JSON.stringify({ channel: $json.body?.channel ?? "generic", phone: $json.body?.phone ?? "", text: $json.body?.text ?? "", attachments: $json.body?.attachments ?? [] }) }}'),
      options: { timeout: 120000 }
    },
    credentials: { httpHeaderAuth: newCredential('FH shared secret') },
    position: [540, 300]
  },
  output: [{ reply: 'Gracias, ya registramos tu caso.', events: [], case_reference: 'FH-0001' }]
});

const respondWithBackend = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1.5,
  config: {
    name: 'Return backend reply',
    parameters: {
      respondWith: 'firstIncomingItem',
      options: {}
    },
    position: [840, 300]
  }
});

const note = sticky(
  '## FH 01 - Channel in (generic)\nGeneric channel entry point: receives {channel, phone, text, attachments}, forwards it to the Django backend (/api/internal/channel/in) and returns {reply, events, case_reference}.\nAuth: Header Auth credential "FH shared secret" (X-FH-Secret). All data is fictitious demo data.',
  [channelWebhook, forwardToBackend, respondWithBackend],
  { color: 5 }
);

export default workflow('fh-01-channel-in', 'FH 01 - Channel in (generic)')
  .add(channelWebhook)
  .to(forwardToBackend)
  .to(respondWithBackend)
  .add(note);
