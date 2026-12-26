import { readFileSync } from 'node:fs';
import { env } from '../../config/env.js';
const banner = readFileSync(
  new URL('../../services/fields.jpg', import.meta.url),
);
const bannerId = 'fields@agridesk';
const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
const hindi = {
  Booking: 'बुकिंग',
  Service: 'सेवा',
  Machine: 'मशीन',
  Operator: 'ऑपरेटर',
  Start: 'शुरू',
  End: 'समाप्त',
  'Requested time': 'माँगा गया समय',
  'Previous time': 'पिछला समय',
  Field: 'खेत',
  Village: 'गाँव',
  Reason: 'कारण',
  Estimate: 'अनुमानित राशि',
  Quantity: 'मात्रा',
  Measured: 'नाप',
  Rate: 'दर',
  Discount: 'छूट',
  'Other charges': 'अन्य शुल्क',
  Invoice: 'बिल',
  Total: 'कुल',
  Paid: 'जमा',
  Received: 'प्राप्त राशि',
  Method: 'भुगतान का तरीका',
  Reference: 'संदर्भ',
  Balance: 'बाकी राशि',
  'Pay by': 'भुगतान की तारीख',
};
const buttons = {
  'invoice.issued': ['View and pay your bill', 'बिल देखें और भुगतान करें'],
  'payment.reminder': ['View and pay your bill', 'बिल देखें और भुगतान करें'],
  'payment.received': ['View your bill', 'अपना बिल देखें'],
  'job.confirm': ['Check and confirm', 'देखें और पुष्टि करें'],
  'request.link': ['Choose field and confirm', 'खेत चुनें और पुष्टि करें'],
};
/** The finished email for one queue row, as plain text and as HTML. */
export function render(delivery, contact) {
  const { payload = {}, subject, event, secret } = delivery;
  const inHindi = payload.language === 'Hindi';
  const facts = (payload.facts || []).map(([label, value]) => [
    inHindi ? hindi[label] || label : label,
    value,
  ]);
  const path = secret || payload.path;
  const url = path && env.CLIENT_ORIGIN + path;
  const button =
    buttons[event]?.[inHindi ? 1 : 0] || (inHindi ? 'खोलें' : 'Open AgriDesk');
  const help = [contact.name, contact.phone].filter(Boolean).join(' · ');
  const signature = inHindi ? `सहायता के लिए: ${help}` : `Questions: ${help}`;
  const rows = facts
    .map(
      ([label, value]) =>
        `<tr><td style="padding:9px 12px 9px 0;border-bottom:1px solid #e6ece1;font-size:14px;line-height:20px;color:#586d5f;vertical-align:top;white-space:nowrap">${escape(label)}</td><td style="padding:9px 0;border-bottom:1px solid #e6ece1;font-size:14px;line-height:20px;color:#163f2c;font-weight:bold">${escape(value)}</td></tr>`,
    )
    .join('');
  return {
    subject,
    text: [
      payload.body,
      payload.hindi,
      facts.map(([label, value]) => `${label}: ${value}`).join('\n'),
      url && `${button}: ${url}`,
      signature,
    ]
      .filter(Boolean)
      .join('\n\n'),
    attachments: [{ filename: 'fields.jpg', content: banner, cid: bannerId }],
    html: `<!doctype html>
<html lang="${inHindi ? 'hi' : 'en'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(subject)}</title>
  <style>
    @media only screen and (max-width: 480px) {
      .page { padding: 12px 8px !important; }
      .content { padding: 24px 18px !important; }
      h1 { font-size: 22px !important; }
    }
  </style>
</head>
<body style="margin:0;background:#f1f4ed;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f1f4ed">
    <tr><td class="page" align="center" style="padding:36px 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:540px;border:1px solid #dfe6da;border-radius:18px;border-spacing:0">
        <tr><td style="font-size:0;border-radius:17px 17px 0 0;background:#ffefc2">
          <img src="cid:${bannerId}" alt="" width="540" style="display:block;width:100%;height:auto;border:0;border-radius:17px 17px 0 0">
        </td></tr>
        <tr><td class="content" style="padding:28px 38px 32px">
          <div style="color:#256141;font-size:18px;font-weight:bold">AgriDesk</div>
          <h1 style="margin:12px 0 10px;font-size:25px;line-height:1.25;color:#163f2c">${escape(subject)}</h1>
          <p style="margin:0 0 ${payload.hindi ? 6 : 18}px;font-size:16px;line-height:24px;color:#46584e">${escape(payload.body)}</p>
          ${payload.hindi ? `<p lang="hi" style="margin:0 0 18px;font-size:16px;line-height:24px;color:#46584e">${escape(payload.hindi)}</p>` : ''}
          ${rows ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}</table>` : ''}
          ${url ? `<p style="margin:24px 0 0"><a href="${escape(url)}" style="display:inline-block;padding:13px 22px;border-radius:10px;background:#256141;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">${escape(button)}</a></p>` : ''}
        </td></tr>
      </table>
      <p style="margin:18px 0 0;font-size:13px;line-height:20px;color:#586d5f">${escape(signature)}</p>
    </td></tr>
  </table>
</body>
</html>`,
  };
}
