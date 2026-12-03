export const feedbackEmail = 'lysbringergullsky@gmail.com';
export const feedbackSubject = 'Solside feedback';
export const feedbackMessageLimit = 4000;
export const feedbackNameLimit = 100;
export const feedbackAddressLimit = 254;
export const feedbackSubjectLimit = 160;

export interface FeedbackFields {
 name: string;
 email: string;
 subject: string;
 message: string;
}

export interface FeedbackSubmission extends FeedbackFields {
 id: string;
}

export type FeedbackResult = 'sent' | 'sent-without-confirmation' | 'rate-limited' | 'unavailable' | 'unconfirmed';
