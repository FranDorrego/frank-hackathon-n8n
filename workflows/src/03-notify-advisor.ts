import { workflow, node, trigger, sticky, expr } from '@n8n/workflow-sdk';

const subflowTrigger = trigger({
  type: 'n8n-nodes-base.executeWorkflowTrigger',
  version: 1.3,
  config: {
    name: 'When called by another workflow',
    parameters: {
      inputSource: 'workflowInputs',
      workflowInputs: {
        values: [
          { name: 'reference', type: 'string' },
          { name: 'urgency', type: 'string' },
          { name: 'summary', type: 'string' },
          { name: 'panel_url', type: 'string' },
          { name: 'advisor_email', type: 'string' }
        ]
      }
    },
    position: [240, 300]
  },
  output: [{ reference: 'FH-0042', urgency: 'high', summary: 'Fictitious demo claim: minor car collision.', panel_url: 'https://frank.arducloud.com/panel/cases/42', advisor_email: 'advisor@example.com' }]
});

const buildMessage = node({
  type: 'n8n-nodes-base.set',
  version: 3.4,
  config: {
    name: 'Build advisor message',
    parameters: {
      mode: 'manual',
      includeOtherFields: false,
      assignments: {
        assignments: [
          { id: 'to', name: 'to', value: expr('{{ $json.advisor_email }}'), type: 'string' },
          { id: 'subject', name: 'subject', value: expr('[{{ $json.urgency }}] New case {{ $json.reference }}'), type: 'string' },
          { id: 'message', name: 'message', value: expr('Case {{ $json.reference }}\nUrgency: {{ $json.urgency }}\nSummary: {{ $json.summary }}\nOpen in panel: {{ $json.panel_url }}'), type: 'string' }
        ]
      },
      options: {}
    },
    position: [480, 300]
  },
  output: [{ to: 'advisor@example.com', subject: '[high] New case FH-0042', message: 'Case FH-0042...' }]
});

const sendEmail = node({
  type: 'n8n-nodes-base.emailSend',
  version: 2.1,
  config: {
    name: 'Send email to advisor (disabled, SMTP not configured)',
    disabled: true,
    parameters: {
      operation: 'send',
      fromEmail: 'no-reply@example.com',
      toEmail: expr('{{ $json.to }}'),
      subject: expr('{{ $json.subject }}'),
      emailFormat: 'text',
      text: expr('{{ $json.message }}'),
      options: {}
    },
    position: [720, 300]
  },
  output: [{}]
});

const note = sticky(
  '## FH 03 - Notify advisor\nSub-workflow: receives {reference, urgency, summary, panel_url, advisor_email} and builds the advisor notification.\nThe Send Email node is DISABLED on purpose: email/SMTP is not configured (cut for time). All data is fictitious demo data.',
  [subflowTrigger, buildMessage, sendEmail],
  { color: 5 }
);

export default workflow('fh-03-notify-advisor', 'FH 03 - Notify advisor')
  .add(subflowTrigger)
  .to(buildMessage)
  .to(sendEmail)
  .add(note);
