const FEEDBACK_RECIPIENT = 'lysbringergullsky@gmail.com';
const FEEDBACK_MESSAGE_LIMIT = 4000;
const FEEDBACK_DAILY_LIMIT = 25;
const FEEDBACK_ADDRESS_DAILY_LIMIT = 5;

function feedbackResponse(result) {
 return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(event) {
 const body = event?.postData?.contents;
 if (!body || body.length > 28000) return feedbackResponse({ ok: false });

 let submission;
 try {
  submission = JSON.parse(body);
 } catch {
  return feedbackResponse({ ok: false });
 }
 const { id, name, email, subject, message } = submission ?? {};
 if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) ||
     typeof name !== 'string' || name.length > 100 || !name.trim() || /[\r\n]/.test(name) ||
     typeof email !== 'string' || email.length > 254 || !/^[\w.!#$%&'*+\/=?^`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email.trim()) ||
     typeof subject !== 'string' || subject.length > 160 || !subject.trim() || /[\r\n]/.test(subject) ||
     typeof message !== 'string' || message.length > FEEDBACK_MESSAGE_LIMIT || !message.trim()) {
  return feedbackResponse({ ok: false });
 }

 // Serialize requests so simultaneous retries cannot both send the same message.
 const lock = LockService.getScriptLock();
 if (!lock.tryLock(5000)) return feedbackResponse({ ok: false });
 try {
  const properties = PropertiesService.getScriptProperties();
  const today = new Date().toISOString().slice(0, 10);
  const key = 'feedback-receipts';
  const state = JSON.parse(properties.getProperty(key) || 'null');
  const todayReceipts = state?.day === today ? state.receipts : [];
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const previousReceipts = state?.day === yesterday ? state.receipts : state?.day === today ? state.previousReceipts : [];
  const existing = [...todayReceipts, ...previousReceipts].find(receipt => receipt.id === id);
  if (existing) return feedbackResponse({ ok: true, confirmationSent: existing.confirmationSent });
  if (todayReceipts.length >= FEEDBACK_DAILY_LIMIT) return feedbackResponse({ ok: false, rateLimited: true });

  const address = email.trim();
  const addressHash = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, address.toLowerCase()));
  const addressCount = todayReceipts.filter(receipt => receipt.confirmationAddress === addressHash).length;
  if (addressCount >= FEEDBACK_ADDRESS_DAILY_LIMIT) return feedbackResponse({ ok: false, rateLimited: true });

  // Reserve the number under the script lock before sending. Never reuse a
  // reference if delivery succeeds but recording the receipt fails.
  const counterKey = 'feedback-last-number';
  const number = Number(properties.getProperty(counterKey) ?? '0') + 1;
  if (!Number.isSafeInteger(number) || number < 1) return feedbackResponse({ ok: false });
  properties.setProperty(counterKey, String(number));
  const reference = '[#' + String(number).padStart(4, '0') + ']';

  const receipt = { id, confirmationAddress: addressHash, confirmationSent: false };
  const deliveryState = { day: today, receipts: [...todayReceipts, receipt], previousReceipts };
  const feedback = `Navn: ${name.trim()}\nE-post: ${address}\nEmne: ${subject.trim()}\n\n${message.trim()}`;
  MailApp.sendEmail(FEEDBACK_RECIPIENT, 'Solside Feedback ' + reference + ' ' + subject.trim(), feedback, { replyTo: address });
  properties.setProperty(key, JSON.stringify(deliveryState));

  try {
   MailApp.sendEmail(address, 'Takk for tilbakemeldingen til Solside ' + reference,
    'Vi har mottatt tilbakemeldingen din og tar den med i vurderingen av videre forbedringer i Solside.\n\nTakk for at du tok deg tid til å skrive til oss!');
   receipt.confirmationSent = true;
   properties.setProperty(key, JSON.stringify(deliveryState));
  } catch {
   // The feedback itself was already sent. An email receipt is best effort.
  }
  return feedbackResponse({ ok: true, confirmationSent: receipt.confirmationSent });
 } catch {
  return feedbackResponse({ ok: false });
 } finally {
  lock.releaseLock();
 }
}
