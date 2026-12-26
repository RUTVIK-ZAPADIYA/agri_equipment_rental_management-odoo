import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import { indiaTime } from '../../services/notify.js';
import { balanceOf, loadBill } from './bill.js';
const file = (name) =>
  fileURLToPath(new URL(`./fonts/${name}.ttf`, import.meta.url));
const scripts = [
  [/[\u0900-\u097f]/, 'Devanagari'],
  [/[\u0a80-\u0aff]/, 'Gujarati'],
];
const faces = ['', 'Devanagari', 'Gujarati'];
const ink = '#1d2b23';
const grey = '#5f6d65';
const line = '#dfe6df';
const green = '#174b35';
const rupees = (paise) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 });
const day = (value) => (value ? indiaTime(value).split(',')[0] : '—');
/** Splits text where the script changes, because each script has its own font. */
function runs(text) {
  const result = [];
  for (const char of text) {
    const last = result.at(-1);
    const script = scripts.find(([match]) => match.test(char))?.[1] || '';
    // Joiners and spaces stay with the letters before them.
    if (last && (last.script === script || /[\s\u200c\u200d]/.test(char)))
      last.text += char;
    else result.push({ script, text: char });
  }
  return result;
}
class Page {
  constructor(doc) {
    this.doc = doc;
    for (const face of faces)
      for (const [weight, style] of [
        ['400Regular', ''],
        ['700Bold', '-bold'],
      ])
        doc.registerFont('f' + face + style, file(`NotoSans${face}_${weight}`));
  }
  measure(text, bold, size) {
    return runs(text).map((run) => {
      this.doc.font('f' + run.script + (bold ? '-bold' : '')).fontSize(size);
      return { ...run, width: this.doc.widthOfString(run.text) };
    });
  }
  /** Writes wrapped text and returns the height used. */
  text(value, x, y, options = {}) {
    const { width = 240, bold, size = 9.5, color = ink, right } = options;
    const height = size * 1.45;
    const lines = [];
    const long = (text) =>
      this.measure(text, bold, size).reduce((n, r) => n + r.width, 0) > width;
    for (const part of String(value ?? '').split('\n')) {
      let current = '';
      for (const word of part.split(/\s+/)) {
        const next = current ? current + ' ' + word : word;
        if (current && long(next)) {
          lines.push(current);
          current = word;
        } else current = next;
        // One word longer than the column is cut, never drawn over the next one.
        while (current.length > 1 && long(current)) {
          let cut = current.length - 1;
          while (cut > 1 && long(current.slice(0, cut))) cut -= 1;
          lines.push(current.slice(0, cut));
          current = current.slice(cut);
        }
      }
      lines.push(current);
    }
    lines.forEach((text, i) => {
      const parts = this.measure(text, bold, size);
      const total = parts.reduce((n, r) => n + r.width, 0);
      let at = right ? x + width - total : x;
      for (const run of parts) {
        this.doc
          .font('f' + run.script + (bold ? '-bold' : ''))
          .fontSize(size)
          .fillColor(color)
          .text(run.text, at, y + i * height, { lineBreak: false });
        at += run.width;
      }
    });
    return lines.length * height;
  }
  rule(y, color = line) {
    this.doc.moveTo(48, y).lineTo(547, y).lineWidth(0.8).stroke(color);
  }
}
function draw(page, { invoice: i, payments, business: b }) {
  const { doc } = page;
  const left = 48;
  const half = 250;
  let y = 48;
  // Seller on the left, the bill’s own details on the right
  let a = page.text(b.name || 'AgriDesk', left, y, {
    size: 17,
    bold: true,
    color: green,
    width: 270,
  });
  a += page.text(
    [
      b.address,
      [b.phone, b.email].filter(Boolean).join(' · '),
      b.taxId && 'GSTIN ' + b.taxId,
    ]
      .filter(Boolean)
      .join('\n'),
    left,
    y + a + 2,
    { color: grey, size: 9, width: 270 },
  );
  page.text('INVOICE', 347, y, { size: 17, bold: true, width: 200, right: 1 });
  const facts = page.text(
    [
      i.number,
      'Issued ' + day(i.issuedAt),
      i.dueAt && balanceOf(i) ? 'Pay by ' + day(i.dueAt) : '',
    ]
      .filter(Boolean)
      .join('\n'),
    347,
    y + 27,
    { width: 200, right: 1, size: 9, color: grey },
  );
  y += Math.max(a, facts + 27) + 16;
  page.rule(y);
  y += 14;
  // Customer and work
  const f = i.farmer || {};
  page.text('Billed to', left, y, { size: 8.5, color: grey });
  page.text('Work', left + half, y, { size: 8.5, color: grey });
  y += 14;
  const who = page.text(f.name || 'Archived farmer', left, y, { bold: true });
  const place = page.text(
    [
      f.address,
      [f.village?.name, f.village?.district].filter(Boolean).join(', '),
      f.phone,
      f.email,
    ]
      .filter(Boolean)
      .join('\n'),
    left,
    y + who,
    { width: 230, size: 9, color: grey },
  );
  const work = page.text(
    [
      i.booking?.number && 'Booking ' + i.booking.number,
      i.booking?.startAt && 'Date ' + day(i.booking.startAt),
      i.equipment?.name && 'Machine ' + i.equipment.name,
      'Status ' + i.status,
    ]
      .filter(Boolean)
      .join('\n'),
    left + half,
    y,
    { size: 9, color: grey },
  );
  y += Math.max(who + place, work) + 18;
  // The work, with columns that line up with their headings
  const columns = [
    [left + 10, 205, false],
    [270, 80, true],
    [360, 85, true],
    [452, 85, true],
  ];
  const row = (cells, at, options) =>
    Math.max(
      ...cells.map((cell, n) =>
        page.text(cell, columns[n][0], at, {
          width: columns[n][1],
          right: columns[n][2],
          ...options,
        }),
      ),
    );
  doc.rect(left, y, 499, 24).fill('#eef4ed');
  row(['Service', 'Quantity', 'Rate', 'Amount'], y + 5, {
    bold: true,
    size: 9,
  });
  y += 32;
  const unit = (i.unit || 'Hour').toLowerCase();
  y +=
    row(
      [
        i.booking?.service?.name || 'Equipment rental',
        i.quantity == null
          ? '—'
          : `${Number(i.quantity.toFixed(2))} ${unit}${i.quantity === 1 ? '' : 's'}`,
        i.agreedRatePaise == null ? '—' : rupees(i.agreedRatePaise),
        rupees(i.subtotalPaise),
      ],
      y,
    ) + 8;
  page.rule(y);
  y += 10;
  const total = (label, value, options = {}) => {
    page.text(value, 412, y, { width: 125, right: true, ...options });
    y += page.text(label, 270, y, { width: 140, color: grey, ...options }) + 4;
  };
  total('Subtotal', rupees(i.subtotalPaise));
  if (i.discountPaise) total('Discount', '− ' + rupees(i.discountPaise));
  if (i.chargesPaise)
    total(
      i.chargesNote ? `Other charges (${i.chargesNote})` : 'Other charges',
      rupees(i.chargesPaise),
    );
  if (i.taxPaise) total('Tax', rupees(i.taxPaise));
  total('Total', rupees(i.totalPaise), { bold: true, color: ink });
  total('Received', rupees(i.paidPaise));
  y += 4;
  doc.rect(260, y, 287, 30).fill(green);
  page.text('Balance due', 270, y + 7, { bold: true, color: '#fff', size: 11 });
  page.text(rupees(balanceOf(i)), 387, y + 7, {
    width: 150,
    right: true,
    bold: true,
    color: '#fff',
    size: 11,
  });
  y += 48;
  if (payments.length) {
    y += page.text('Payments received', left, y, { bold: true }) + 6;
    // A long history continues on the next page.
    for (const p of payments) {
      if (y > 760) {
        doc.addPage();
        y = 48;
      }
      page.text(day(p.paidAt), left, y, { width: 90, size: 9, color: grey });
      page.text([p.method, p.reference].filter(Boolean).join(' · '), 145, y, {
        width: 270,
        size: 9,
        color: grey,
      });
      page.text(rupees(p.amountPaise), 422, y, {
        width: 115,
        right: true,
        size: 9,
      });
      y += 17;
    }
    y += 10;
  }
  if ((b.bankDetails && balanceOf(i)) || b.invoiceNote) {
    if (y > 680) {
      doc.addPage();
      y = 48;
    }
    page.rule(y);
    y += 12;
    if (b.bankDetails && balanceOf(i)) {
      y += page.text('How to pay', left, y, { bold: true }) + 2;
      y += page.text(b.bankDetails, left, y, {
        width: 499,
        size: 9,
        color: grey,
      });
      y += 10;
    }
    if (b.invoiceNote)
      page.text(b.invoiceNote, left, y, { width: 499, size: 9, color: grey });
  }
}
/** The invoice as a PDF file, always from the current records. */
export async function invoicePdf(id) {
  const bill = await loadBill(id);
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    info: {
      Title: 'Invoice ' + bill.invoice.number,
      Author: bill.business.name || 'AgriDesk',
    },
  });
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  draw(new Page(doc), bill);
  doc.end();
  return {
    filename: bill.invoice.number.replace(/[^\w-]/g, '') + '.pdf',
    content: await finished,
    contentType: 'application/pdf',
  };
}
