import { feedbackAddressLimit, feedbackMessageLimit, feedbackNameLimit, feedbackSubjectLimit, type FeedbackResult } from '../shared/feedback';

export const feedbackEndpoint = 'https://script.google.com/macros/s/AKfycbxFvv_TUrr10hAeocRFxc255yRVOCJstJURuKLfTOud8Y_Yym3jmGjlB5I7UxR9ce3P/exec';

export async function sendFeedback(endpoint: string, input: unknown): Promise<FeedbackResult> {
 if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint)) return 'unavailable';
 if (!input || typeof input !== 'object') return 'unconfirmed';
 const { id, name, email, subject, message } = input as Record<string, unknown>;
 if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) ||
     typeof name !== 'string' || name.length > feedbackNameLimit || !name.trim() || /[\r\n]/.test(name) ||
     typeof email !== 'string' || email.length > feedbackAddressLimit || !/^[\w.!#$%&'*+\/=?^`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email.trim()) ||
     typeof subject !== 'string' || subject.length > feedbackSubjectLimit || !subject.trim() || /[\r\n]/.test(subject) ||
     typeof message !== 'string' || message.length > feedbackMessageLimit || !message.trim()) return 'unconfirmed';

 try {
  const response = await fetch(endpoint, {
   method: 'POST',
   headers: { 'Content-Type': 'application/json' },
   body: JSON.stringify({ id, name: name.trim(), email: email.trim(), subject: subject.trim(), message: message.trim() }),
   signal: AbortSignal.timeout(15000),
  });
  if (response.ok) {
   const result = await response.json();
   if (result?.ok === true) return result.confirmationSent === true ? 'sent' : 'sent-without-confirmation';
   if (result?.rateLimited === true) return 'rate-limited';
  }
 } catch {
  // A timeout or invalid response does not establish whether the relay sent the email.
 }
 return 'unconfirmed';
}
