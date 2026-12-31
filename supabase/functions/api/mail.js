// Sends the two emails FitBurrow has: a code to confirm a recovery email, and a code for a forgotten PIN. Through Brevo (free: 300 a day).
// Needs the function secret BREVO_KEY and, in fb.props, mail_from = the address confirmed as a sender in Brevo. Without them nothing about emails shows in the app.
const html = (s) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
export function letter({ kind, code, user }) {
  const c = code.slice(0, 4) + ' ' + code.slice(4), reset = kind === 'reset';
  const top = reset ? `Here is your code to choose a new FitBurrow PIN. Your sign-in name is ${user}.` : 'Type this code in FitBurrow to save this address as your recovery email.';
  const end = reset ? "It works once, for 1 hour. Never share it, whoever asks. If you didn't ask for this, you can ignore this email and your PIN stays the same."
    : "It works for 1 hour. If you don't use FitBurrow, someone typed your address by mistake and you can ignore this email.";
  return { subject: reset ? 'Your FitBurrow reset code' : 'Confirm your recovery email for FitBurrow', textContent: `${top}\n\n${c}\n\n${end}`,
    htmlContent: `<div style="font:16px/1.5 sans-serif;color:#2b2118;max-width:460px"><p>${html(top)}</p><p style="font-size:30px;font-weight:700;letter-spacing:2px">${c}</p><p style="color:#6b5d50">${html(end)}</p></div>` };
}
export const mailer = (key, from, send = fetch) => (!key || !from ? null : async (m) => {
  const r = await send('https://api.brevo.com/v3/smtp/email', { method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ sender: { name: 'FitBurrow', email: from }, to: [{ email: m.to }], ...letter(m) }) });
  const t = await r.text(); if (!r.ok) throw new Error(`Brevo ${r.status} ${t.slice(0, 200).replace(/\S+@\S+/g, '(address)')}`); // no addresses in the log
});
