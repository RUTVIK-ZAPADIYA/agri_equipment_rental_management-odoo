import { readFileSync } from 'node:fs';
import { env } from '../config/env.js';

const fields = readFileSync(new URL('./fields.jpg', import.meta.url));
const bannerId = 'fields@agridesk';

export function verificationEmail(otp, purpose) {
  const changed = purpose === 'password changed';
  if (!changed && !/^\d{6}$/.test(otp))
    throw new Error('Invalid verification code');
  const registering = purpose === 'registration';
  const resetting = purpose === 'password reset';
  const farmer = purpose === 'farmer sign-in';
  const title = changed
    ? 'Your password was changed'
    : resetting
      ? 'Reset your password'
      : registering
        ? 'Verify your email'
        : 'Confirm your sign-in';
  const instructions = changed
    ? 'Your AgriDesk password has been reset and your existing sessions have been signed out. Sign in with your new password to continue.'
    : resetting
      ? 'Enter this code on the password reset screen and choose a strong new password for your AgriDesk account.'
      : registering
        ? 'Enter this code on the registration screen to verify your email and create your farmer account. अपना खाता बनाने के लिए यह कोड डालें।'
        : farmer
          ? 'Enter this code to open your farmer account. अपना खाता खोलने के लिए यह कोड डालें।'
          : 'Enter this code on the sign-in screen to open your AgriDesk workspace.';
  const safety = resetting
    ? 'If you did not request a password reset, you can ignore this email. Your password will change only after this code is verified.'
    : registering
      ? 'If you didn’t request an account, you can ignore this email.'
      : farmer
        ? 'If you did not ask for it, ignore this email. Nobody from our office will ask you for this code.'
        : 'If you didn’t try to sign in, change your password and contact your business owner.';
  const minutes = env.OTP_EXPIRES_MINUTES;
  const expiry = `Expires in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  const label = resetting
    ? 'password reset'
    : registering
      ? 'registration'
      : 'sign-in';
  return {
    subject: changed
      ? 'Your AgriDesk password was changed'
      : `Your AgriDesk ${label} verification code`,
    text: changed
      ? `${instructions}\n\nIf you did not make this change, contact your business owner immediately.`
      : `Your AgriDesk ${label} code is: ${otp}\n\n${instructions}\n\n${expiry}. Use it once and keep it private.\n\n${safety}`,
    attachments: [{ filename: 'fields.jpg', content: fields, cid: bannerId }],
    html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>
    @media only screen and (max-width: 480px) {
      .page { padding: 12px 8px !important; }
      .content { padding: 24px 18px !important; }
      .digits { font-size: 32px !important; letter-spacing: 5px !important; }
      h1 { font-size: 25px !important; }
    }
  </style>
</head>
<body style="margin:0;background:#f1f4ed;font-family:Arial,Helvetica,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${changed ? 'Your password was reset. Contact your business owner if you did not make this change.' : `${title} with your one-time AgriDesk code. ${expiry}.`}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f1f4ed">
    <tr><td class="page" align="center" style="padding:36px 12px">
      <!--[if mso]><table role="presentation" width="540"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:540px;border:1px solid #dfe6da;border-radius:18px;border-spacing:0">
        <tr><td style="font-size:0;border-radius:17px 17px 0 0;background:#ffefc2">
          <img src="cid:${bannerId}" alt="" width="540" style="display:block;width:100%;height:auto;border:0;border-radius:17px 17px 0 0">
        </td></tr>
        <tr><td align="center" class="content" style="padding:30px 42px">
          <div style="color:#256141;font-size:19px;font-weight:bold;letter-spacing:-0.6px">AgriDesk</div>
          <h1 style="margin:12px 0 8px;font-size:30px;line-height:1.2;letter-spacing:-0.8px;color:#163f2c">${title}</h1>
          <p style="margin:0 0 22px;font-size:16px;line-height:24px;color:#46584e">${instructions}</p>
          ${
            changed
              ? ''
              : `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            <tr><td align="center" bgcolor="#163f2c" style="padding:20px 4px;border-radius:13px">
              <div style="font-size:11px;line-height:16px;font-weight:bold;letter-spacing:2px;color:#cce4ab">VERIFICATION CODE</div>
              <div class="digits" dir="ltr" style="font-family:'Courier New',monospace;font-size:42px;line-height:1.35;font-weight:bold;letter-spacing:8px;color:#ffffff;white-space:nowrap;user-select:all">${otp}</div>
              <div style="font-size:14px;line-height:20px;color:#e1edd9">${expiry} &middot; Single use</div>
            </td></tr>
          </table>`
          }
          <p style="margin:22px 0 0;font-size:14px;line-height:21px;color:#46584e">${changed ? 'If you did not make this change, contact your business owner immediately.' : `<strong>Keep this code private.</strong> ${safety}`}</p>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
      <p style="margin:18px 0 0;font-size:12px;line-height:18px;color:#586d5f">AgriDesk &middot; Equipment Rental Management</p>
    </td></tr>
  </table>
</body>
</html>`,
  };
}
