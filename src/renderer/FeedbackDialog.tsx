import React, { useEffect, useRef, useState } from 'react';
import { feedbackAddressLimit, feedbackEmail, feedbackMessageLimit, feedbackNameLimit, feedbackSubject, feedbackSubjectLimit, type FeedbackFields, type FeedbackResult } from '../shared/feedback';

export function FeedbackDialog({ onClose }: { onClose: () => void }) {
 const dialog = useRef<HTMLDialogElement>(null);
 const submissionId = useRef<string | undefined>(undefined);
 const [fields, setFields] = useState<FeedbackFields>({ name: '', email: '', subject: '', message: '' });
 const [sending, setSending] = useState(false);
 const [result, setResult] = useState<FeedbackResult>();
 const complete = Object.values(fields).every(value => value.trim());
 const sent = result === 'sent' || result === 'sent-without-confirmation';

 useEffect(() => {
  const element = dialog.current!;
  element.showModal();
  return () => element.close();
 }, []);

 function updateField(field: keyof FeedbackFields, value: string) {
  submissionId.current = undefined;
  setFields(current => ({ ...current, [field]: value }));
 }

 async function submit(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault();
  if (sending || !complete) return;
  submissionId.current ??= crypto.randomUUID();
  setSending(true);
  setResult(undefined);
  try {
   setResult(await window.desktop.sendFeedback({ id: submissionId.current, ...fields }));
  } catch {
   setResult('unconfirmed');
  } finally {
   setSending(false);
  }
 }

 return <dialog ref={dialog} className="save-as-dialog feedback-dialog" aria-labelledby="feedback-title"
  onCancel={event => { event.preventDefault(); if (!sending) onClose(); }}>
  <h2 id="feedback-title">Tilbakemelding</h2>
  {sent ? <>
   <p role="status">Tilbakemeldingen er sendt.</p>
   {result === 'sent-without-confirmation' && <p>Det ble ikke sendt en e-postbekreftelse for denne meldingen.</p>}
   <div className="actions"><button type="button" className="new" data-help="feedback-close" autoFocus onClick={onClose}>Lukk</button></div>
  </> : <form onSubmit={submit}>
   <label htmlFor="feedback-name">Navn</label>
   <input id="feedback-name" data-help="feedback-name" autoComplete="name" required maxLength={feedbackNameLimit}
    value={fields.name} readOnly={sending} onChange={event => updateField('name', event.target.value)}/>
   <label htmlFor="feedback-email">E-postadresse</label>
   <input id="feedback-email" data-help="feedback-email" type="email" autoComplete="email" required maxLength={feedbackAddressLimit}
    value={fields.email} readOnly={sending} onChange={event => updateField('email', event.target.value)}/>
   <label htmlFor="feedback-subject">Emne</label>
   <input id="feedback-subject" data-help="feedback-subject" required maxLength={feedbackSubjectLimit}
    value={fields.subject} readOnly={sending} onChange={event => updateField('subject', event.target.value)}/>
   <label htmlFor="feedback-message">Melding</label>
   <textarea id="feedback-message" data-help="feedback-message" required maxLength={feedbackMessageLimit}
    value={fields.message} readOnly={sending} onChange={event => updateField('message', event.target.value)}/>
   {result === 'rate-limited' ? <p className="save-dialog-error" role="alert">Dagsgrensen for tilbakemeldinger er nådd. Prøv igjen etter at grensen nullstilles ved midnatt UTC.</p> : result && <p className="save-dialog-error" role="alert">
    {result === 'unavailable' ? 'Sending fra Solside er ikke tilgjengelig ennå.' : 'Kunne ikke bekrefte at meldingen ble sendt. Prøv igjen.'}
    {' Du kan også sende meldingen til '}{feedbackEmail}{' med emnet «'}{feedbackSubject}{'».'}
   </p>}
   <div className="actions">
    <button type="button" data-help="feedback-close" disabled={sending} onClick={onClose}>Avbryt</button>
    <button type="submit" className="new" data-help="feedback-send" disabled={sending || !complete}>{sending ? 'Sender …' : 'Send tilbakemelding'}</button>
   </div>
  </form>}
 </dialog>;
}
