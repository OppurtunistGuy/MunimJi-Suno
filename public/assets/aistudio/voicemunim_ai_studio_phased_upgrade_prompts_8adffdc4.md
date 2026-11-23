# VoiceMunim — 7-Phase Google AI Studio Upgrade Prompts

**Usage:** Paste **one prompt at a time** into Google AI Studio Build mode. Verify the output or screenshot before moving to the next phase.

---

## Key Architecture Notes (Why Phase 2 Comes Before UI Polish)

1. **Fixing the Dropped First Command (Audio Pre-Buffer):**
   When a user taps the mic, `getUserMedia()`, `AudioContext`, WebSocket connection, and Gemini Live's `setupComplete` handshake take ~0.5–1.5 seconds. Keeping the mic stream warm (mute/unmute instead of tearing down) and buffering PCM chunks in a client-side queue—then flushing the queue the millisecond `setupComplete` arrives—ensures the very first spoken sentence is never dropped.
2. **Scaling to 1,000+ Concurrent Shopkeepers:**
   Never hold open WebSockets for idle users. Use **on-demand WebSockets + client-side pre-buffering + a 20-second idle auto-disconnect**. In production, stream audio directly from the browser to Gemini using short-lived ephemeral tokens so your Cloud Run backend only processes lightweight JSON tool calls.
3. **Pan-India Multilingual Support:**
   Gemini Live API natively supports major Indian languages and dialects (Hindi, Marathi, Gujarati, Marwari/Rajasthani, Telugu, Kannada, Tamil, Malayalam, Bengali, Punjabi, Hinglish, and English). Explicitly instructing the agent to mirror the speaker's exact language while keeping backend tool parameters normalized unlocks pan-India support immediately.

---

## Prompt 1: Fix Errors First
~~~text
Fix the 2 errors that show up when running the code, and clear the console errors in the preview. Don't change any UI or features. When done, tell me what the errors were and what you changed.
~~~

---

## Prompt 2: Fix Mic Lag, Dropped First Command & Pan-India Languages
~~~text
Only update the voice connection logic and Gemini systemInstruction. Don't change the layout of other tabs.

1. Fix the mic cold-start lag and dropped first command:
   - Keep the browser AudioContext and microphone stream warm after the first permission grant (mute/unmute instead of tearing down getUserMedia every time).
   - Add a client-side PCM audio pre-buffer queue: the moment the user taps the mic, start capturing audio chunks into the queue immediately, and flush all buffered chunks to the Gemini Live WebSocket the exact millisecond `setupComplete` is received so the first spoken command is never lost.
   - Add a clean 3-state mic indicator: "Connecting..." (brief), "Listening..." (only once audio capture is active), and "Speaking...".
   - Keep WebSockets on-demand (not permanently open) with a 20-second idle auto-disconnect so the app scales cleanly for 1,000+ concurrent shop owners without idle API costs.

2. Pan-India Multilingual Voice Support:
   - Update `systemInstruction` so VoiceMunim automatically detects and replies in whatever Indian language or dialect the shopkeeper speaks — including Hindi, Marathi, Gujarati, Marwari/Rajasthani, Telugu, Kannada, Tamil, Malayalam, Bengali, Punjabi, Hinglish, and English.
   - Always mirror the user's spoken language naturally (including for out-of-scope refusals and stock read-back confirmations), while keeping all backend function-call arguments (SKU IDs, locations, numbers) normalized in standard format.

Tell me what you changed in the audio pipeline and systemInstruction when done.
~~~

---

## Prompt 3: Counter Screen
~~~text
Only change the Counter screen. Don't touch other tabs.

1. Mic button: replace the crossed-out mic icon with a normal mic icon. Make the button bigger, use a bright saffron/orange colour (#F97316), and add a soft pulse animation while it's listening (with a brief subtle connecting state while the socket handshakes). Change the label to "Boliye 🎤" with the subtitle "Apni bhasha mein bikri, stock ya udhaar poochiye".
2. Conversation: a bot reply is being split into several message bubbles because it streams in chunks. Join the chunks into ONE bubble per reply.
3. Make the user's messages and the bot's messages look different: user messages on the right with a light orange background, bot messages on the left in white.
4. Rename the "Hands-Free VAD" toggle to "Hands-free".

Show me a screenshot when done.
~~~

---

## Prompt 4: Stock Screen
~~~text
Only change the Stock screen.

1. The "Transfer Branch" buttons are solid black on every card, which makes the screen look heavy. Make both "Adjust Stock" and "Transfer Branch" outline buttons with an icon, same size, no solid black.
2. Status colours: "Critical" = red pill, "Low" = amber pill, "In Stock" = subtle green text. Colour the quantity number to match the status.
3. Shorten the search placeholder to "Item dhoondhein..." so it doesn't get cut off.

Show me a screenshot when done.
~~~

---

## Prompt 5: Cash Flow Screen
~~~text
Only change the Cash Flow screen.

1. Udhaar ledger: show each customer's balance on the right side, large and bold. Use red if the payment is overdue, dark grey if not.
2. Format phone numbers as "98000 00003" (no +91 prefix in the display).
3. Show dates in a friendly format: "Aaj", "Kal", or "24 Nov". Never "2026-11-24".
4. Rename "Split Settle" to "Part Payment".
5. Make "Remind" an outline button with a WhatsApp icon instead of solid black.

Show me a screenshot when done.
~~~

---

## Prompt 6: History Screen (Currently `Voice_Logs`)
~~~text
Only change the Voice_Logs tab.

1. Rename the tab to "History" in the bottom nav and the page title.
2. Replace the wide table with a mobile-friendly timeline list. Each entry should read like: "Tata Salt 1kg · Branch 2 se Godown · +8 pack · 9:02 pm" with a small sync status icon.
3. Remove the "Simulate WhatsApp UNDO" button from the UI. Keep the function in code, but only show it when the app runs in dev mode.
4. Never show raw values like "transfer_in · owner" or "Base Delta". Use plain words.
5. Move the Google Sheets setup section (Authorize, Create Sheet, Paste Sheet ID) into a new Settings screen that opens from the gear icon in the header.

Show me a screenshot when done.
~~~

---

## Prompt 7: Global Look & Language
~~~text
App-wide changes. Don't change any logic.

1. Brand colour: use saffron #F97316 as the primary colour for active nav tabs, the mic button and key buttons. Green #16A34A for money coming in, red #DC2626 for money going out or overdue.
2. Header: move the "Excel" button into a menu under the gear icon. Keep only the store name, the language toggle and the Owner badge in the header.
3. UI Language: make Hinglish the default UI language. Translate all labels, buttons and tab names to simple Hinglish (e.g. "Counter", "Stock", "Hisaab", "History"). The EN toggle switches UI text to English (note: voice conversation continues auto-detecting all Indian languages regardless of UI toggle).
4. Test at mobile width (390px) and fix anything that overflows or gets cut off.

Show me screenshots of all 4 tabs at mobile width.
~~~

---

## Quick Verification Checklist
- [ ] **After Prompt 1:** Zero console errors in preview.
- [ ] **After Prompt 2:** Tap mic and speak *immediately* in Gujarati, Telugu, or Bengali — first sentence is captured without needing to repeat, and the agent replies in the same language.
- [ ] **After Prompt 2:** Stay silent for 20+ seconds — WebSocket disconnects cleanly without runaway API usage.
- [ ] **After Prompt 7:** All 4 tabs (`Counter`, `Stock`, `Hisaab`, `History`) render cleanly at `390px` mobile width with no horizontal overflow.