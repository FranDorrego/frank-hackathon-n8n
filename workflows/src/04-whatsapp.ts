import { workflow, node, trigger, sticky, newCredential, expr } from '@n8n/workflow-sdk';

const whatsappWebhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2.2,
  config: {
    name: 'WhatsApp message in',
    parameters: {
      httpMethod: 'POST',
      path: 'fh-whatsapp',
      authentication: 'headerAuth',
      responseMode: 'onReceived',
      options: {
        responseData: '{"ok":true}'
      }
    },
    credentials: { httpHeaderAuth: newCredential('FH shared secret') },
    position: [240, 300]
  },
  output: [{ headers: {}, params: {}, query: {}, body: { from: '+351900000000', body: 'Hola, tuve un choque leve', attachments: [] } }]
});

const normalizeWhatsapp = node({
  type: 'n8n-nodes-base.set',
  version: 3.4,
  config: {
    name: 'Normalize WhatsApp payload',
    parameters: {
      mode: 'manual',
      includeOtherFields: false,
      assignments: {
        assignments: [
          { id: 'channel', name: 'channel', value: 'whatsapp', type: 'string' },
          { id: 'phone', name: 'phone', value: expr('{{ $json.body?.from ?? $json.from ?? "" }}'), type: 'string' },
          { id: 'text', name: 'text', value: expr('{{ $json.body?.body ?? $json.body?.text ?? $json.text ?? "" }}'), type: 'string' },
          { id: 'attachments', name: 'attachments', value: expr('{{ $json.body?.attachments ?? $json.attachments ?? [] }}'), type: 'array' }
        ]
      },
      options: {}
    },
    position: [480, 300]
  },
  output: [{ channel: 'whatsapp', phone: '+351900000000', text: 'Hola, tuve un choque leve', attachments: [] }]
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
      jsonBody: expr('{{ JSON.stringify({ channel: $json.channel, phone: $json.phone, text: $json.text, attachments: $json.attachments }) }}'),
      options: { timeout: 120000 }
    },
    credentials: { httpHeaderAuth: newCredential('FH shared secret') },
    position: [720, 300]
  },
  output: [{ reply: 'Gracias, ya registramos tu caso.', events: [], case_reference: 'FH-0001' }]
});

const buildReply = node({
  type: 'n8n-nodes-base.set',
  version: 3.4,
  config: {
    name: 'Build WhatsApp reply',
    parameters: {
      mode: 'manual',
      includeOtherFields: false,
      assignments: {
        assignments: [
          { id: 'to', name: 'to', value: expr("{{ $('Normalize WhatsApp payload').item.json.phone }}"), type: 'string' },
          { id: 'reply', name: 'reply', value: expr('{{ $json.reply ?? "" }}'), type: 'string' },
          { id: 'case_reference', name: 'case_reference', value: expr('{{ $json.case_reference ?? "" }}'), type: 'string' }
        ]
      },
      options: {}
    },
    position: [960, 300]
  },
  output: [{ to: '+351900000000', reply: 'Gracias, ya registramos tu caso.', case_reference: 'FH-0001' }]
});

const sendWhatsapp = node({
  type: 'n8n-nodes-base.noOp',
  version: 1,
  config: {
    name: 'Send WhatsApp reply (provider not connected)',
    disabled: true,
    position: [1200, 300]
  },
  output: [{}]
});

const note = sticky(
  '## FH 04 - WhatsApp (inactive)\nPrepared, NOT published: normalises a WhatsApp-style payload {from, body/text, attachments} to {channel:"whatsapp", phone, text, attachments}, forwards it to /api/internal/channel/in and builds {to, reply}.\nWhatsApp provider not connected: the last node is a disabled placeholder for the outbound send. All data is fictitious demo data.',
  [whatsappWebhook, normalizeWhatsapp, forwardToBackend, buildReply, sendWhatsapp],
  { color: 3 }
);

export default workflow('fh-04-whatsapp', 'FH 04 - WhatsApp (inactive)')
  .add(whatsappWebhook)
  .to(normalizeWhatsapp)
  .to(forwardToBackend)
  .to(buildReply)
  .to(sendWhatsapp)
  .add(note);
