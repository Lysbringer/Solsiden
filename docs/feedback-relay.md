# Enable feedback email

Solside sends the submitter’s name, email address, subject, and message to a Google Apps Script web app. The relay sends the feedback to `lysbringergullsky@gmail.com` as plain text with a subject such as `Solside Feedback [#0001] Forslag`, where `Forslag` is the subject entered by the submitter. The submitter’s email address is the reply-to address. The relay also sends a fixed confirmation to the submitter without including their feedback text.

The confirmation subject includes the same reference. The script property `feedback-last-number` persists across days and deployments in the same project. The first number is 0001. The relay reserves each number before sending, so a failed delivery can leave a gap.

The relay accepts up to five submissions per email address and 25 submissions overall per UTC day. It attempts a confirmation for each accepted submission. Once either limit is reached, further submissions covered by that limit are rejected before any email is sent. The relay keeps recent submission IDs and address hashes to enforce the limits and avoid duplicate emails on retry.

1. Sign in to [Google Apps Script](https://script.google.com/) with the account that will send the emails and create a new project.
2. Replace the contents of `Code.gs` with [the relay script](../scripts/feedback-relay.gs) and save it.
3. Choose **Deploy → New deployment → Web app**. Under **Execute as**, choose **Me**. Under **Who has access**, choose **Anyone** so Solside users can send feedback without signing in. Authorize the deployment when Google prompts you.
4. Copy the deployment URL ending in `/exec`. To test it in Developer Edition, set `$env:SOLSIDE_FEEDBACK_ENDPOINT` to that URL before running `npm.cmd start`. Once verified, set `feedbackEndpoint` in [the main process configuration](../src/main/feedback.ts) so the URL is included in future builds.
5. Send a short message from **Meld feil eller send forslag** in Developer Edition. Check the owner’s inbox and the submitter’s inbox, and confirm that replies from the owner’s inbox go to the submitter.

When updating the relay, edit the existing deployment and select a new version to keep the same URL.
