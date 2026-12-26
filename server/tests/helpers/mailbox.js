import net from 'node:net';
// Local SMTP sink: tests exercise Nodemailer and SMTP, never an external mailbox.
export const mailbox = { messages: [], rejectMessages: false, server: null };
export async function startMailbox() {
  const server = net.createServer((socket) => {
    socket.setEncoding('utf8');
    socket.write('220 agri-test ESMTP\r\n');
    let buffer = '';
    let dataMode = false;
    let lines = [];
    let recipient = '';
    let authMode = 0;
    socket.on('error', () => {
      /* A deliberately rejected test connection may close abruptly. */
    });
    socket.on('data', (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (dataMode) {
          if (line !== '.') {
            lines.push(line.startsWith('..') ? line.slice(1) : line);
            continue;
          }
          dataMode = false;
          if (mailbox.rejectMessages)
            socket.write('550 Test delivery rejected\r\n');
          else {
            mailbox.messages.push({ to: recipient, raw: lines.join('\r\n') });
            socket.write('250 Message accepted\r\n');
          }
          lines = [];
          continue;
        }
        if (authMode) {
          authMode -= 1;
          socket.write(
            authMode
              ? '334 UGFzc3dvcmQ6\r\n'
              : '235 Authentication successful\r\n',
          );
          continue;
        }
        if (/^EHLO/i.test(line))
          socket.write(
            '250-agri-test\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n',
          );
        else if (/^HELO/i.test(line)) socket.write('250 agri-test\r\n');
        else if (/^AUTH PLAIN /i.test(line))
          socket.write('235 Authentication successful\r\n');
        else if (/^AUTH LOGIN/i.test(line)) {
          authMode = 2;
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (/^MAIL FROM:/i.test(line))
          socket.write('250 Sender accepted\r\n');
        else if (/^RCPT TO:/i.test(line)) {
          recipient = line.match(/<([^>]+)>/)?.[1] || '';
          socket.write('250 Recipient accepted\r\n');
        } else if (/^DATA$/i.test(line)) {
          dataMode = true;
          socket.write('354 End with a dot\r\n');
        } else if (/^QUIT$/i.test(line)) socket.end('221 Bye\r\n');
        else if (/^(RSET|NOOP)/i.test(line)) socket.write('250 OK\r\n');
        else socket.write('500 Unknown command\r\n');
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  mailbox.server = server;
  return server.address().port;
}
export function deliveredCode(email) {
  const message = mailbox.messages.findLast((item) => item.to === email);
  if (!message) throw new Error(`No test email delivered to ${email}`);
  const code = message.raw.match(
    /(?:sign-in|registration|password reset) code is: (\d{6})/,
  );
  if (!code) throw new Error('Verification code missing from email.');
  return code[1];
}
export async function closeMailbox() {
  if (mailbox.server)
    await new Promise((resolve) => mailbox.server.close(resolve));
}
