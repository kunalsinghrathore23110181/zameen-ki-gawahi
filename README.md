# Zameen ki Gawahi · ઝમીન કી ગવાહી · ज़मीन की गवाही

**"Bujurgon ki zubaani, zameen ka saboot."** The elders' spoken word becomes the land's proof.

A voice-first tool for India's Forest Rights Act. An Adivasi elder **speaks** in Gujarati, Hindi or a mix,
and the app writes the formal **statement of elder** that Rule 13 of the Forest Rights Rules accepts as evidence.
A family member **walks** the field while **naming landmarks aloud**, and the phone turns the walk into a map
with the area in acres. Old wells, bunds and memorial stones are **named aloud** and photographed. Everything becomes
a printable **claim file**, with a QR code on each statement that plays the elder's original voice.

Nobody types. India runs on voice, and so does this claim.

The interface and spoken prompts work in **Gujarati, Hindi and English** (switch at the top right), and the elder can answer in Gujarati, Hindi or English, or in another language through interpreter mode. Every statement is written in the claim's language with an all-English version beside it.

> Theme: **Public infrastructure and civic services** · Scaler × Wispr Flow "India Runs on Voice" hackathon, Round 2 prototype.

---

## Run it (one command, no keys)

```bash
docker compose up --build
```

Then open **http://localhost:3000** in **Chrome or Edge** and allow the microphone.

- No `.env` file and no API keys are needed. The main screen opens with a complete demo claim (Kamli-ba, a fictional family).
- Voice input works without keys through the browser's built-in speech recognition (Chrome / Edge).
- Browsers only allow the microphone on `localhost` or `https://`. Use `http://localhost:3000`, not an IP address.
- Without Docker: `npm install` then `npm start` (Node 18 or newer).

**Live link (optional):** https://zameen-ki-gawahi.onrender.com/ · 
**Demo video:**https://youtu.be/Y0AMjrK-M4Q

---

## The core voice flow

| Step | The person says | The app does and says back |
|---|---|---|
| 1. New claim | "Navo davo, Raman Gamit, gam Pipaldahad" | Pulls out the claimant and village, repeats them: "Raman Gamit, gam Pipaldahad. Barabar chhe?" |
| 2. Consent | "Ha" | Records the spoken consent. No consent, no recording. |
| 3. Elder's testimony | Answers five spoken questions in her own words | After each answer, repeats one line back ("Samjayu: mahudanu zad, nalu, kuvo. Barabar chhe?"). A spoken correction like "Aambo nahi, aamli" fixes only that word. |
| 4. Formal statement | — | Writes a first-person statement in Gujarati or Hindi with an English translation, quoting the elder's own words. Every sentence links to the recording it came from. Reads it aloud and records her spoken approval. |
| 5. Boundary walk | Walks the field edge saying "mahudo… nalu… Ramjibhai ni paal" | Traces GPS points, pins each spoken landmark where it was said, closes the outline and says the area: "Khetar aashre 2.3 acre nu chhe." |
| 6. Physical evidence | "Juno kuvo" | Saves the photo, GPS point and spoken label (well, bund, tree, memorial stone). |
| 7. Claim file | — | Checks for at least two types of Rule 13 evidence and prints the claim file (A4, save as PDF). |

## Noise, accents and mixed languages

- **Noise:** the mic uses echo cancellation, noise suppression and auto gain. The app measures background noise before it starts and asks the speaker to come closer if it is loud, and asks them to speak softer if the audio clips. A live level meter shows the mic is hearing.
- **End of speech:** silence detection ends each answer automatically; a "Done speaking" button and a "Hear the question again" button are always there.
- **Mixed languages:** with a Sarvam key, each chunk is sent with automatic language detection, so Gujarati, Hindi and English can mix in one answer. Without a key, the chosen recogniser (gu-IN or hi-IN) handles Hinglish and Gujlish.
- **Accents and spellings:** names already confirmed for the claim (claimant, village, elder, witnesses) correct near-miss spellings in later answers, so "Raamjibhai" becomes "Ramjibhai".
- **Unclear answers:** an empty or garbled answer is re-asked ("Maaf karjo, barabar sambhlayu nahi"). After two failures the app switches to **interpreter mode**.
- **Unsupported languages (Bhili, Dangi, Gondi):** in interpreter mode the elder's original speech is recorded and kept as evidence, then a bilingual volunteer repeats it in Gujarati or Hindi. Both recordings are linked to the same sentence.
- **Dates:** event-based dates ("after the big drought", "when there was no road") are kept as spoken and marked approximate, never turned into a made-up exact year.

## How it is built

- `server.js`: a small Express server (about 250 lines). It serves the app and, only when keys are set, calls Sarvam speech-to-text (Saaras), text-to-speech (Bulbul) and an optional OpenAI-compatible model, so keys never reach the browser. Per-device rate limiting protects paid credits. It also stores evidence audio for the QR codes and draws the QR codes.
- `public/js/`: plain JavaScript modules, no build step.
  - `audio.js`: microphone capture, level meter, noise check, silence detection, 16 kHz WAV encoding.
  - `speech.js`: listening (Sarvam or the browser recogniser), speaking (Sarvam or the browser voice), yes/no in Gujarati, Hindi and English.
  - `extract.js`: rules that pull names, ages, relations, dates, landmarks, crops and witnesses out of Gujarati and Hindi speech, and write the formal statement. Works with no AI key.
  - `walk.js`: GPS boundary walk, area in acres, Leaflet map, printable SVG map.
  - `views.js`: the screens and voice flows. `seed.js`: the demo claim.
- Data stays in the browser (localStorage and IndexedDB). There is no database to set up.

### Optional keys

Copy `.env.example` to `.env` and fill in what you have. Placeholder values count as "not set".

| Variable | What it adds |
|---|---|
| `SARVAM_API_KEY` | Sarvam Saaras speech-to-text with language detection and mixed-language speech; Bulbul voices in Gujarati and Hindi |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | An AI model writes the statement instead of the built-in rules. Every sentence must still cite the answers it came from, or the rules are used. |
| `SARVAM_TRANSLATE_MODEL` | Model for translating the elder's quoted words into English (default `mayura:v1`). Without Sarvam or an AI key, the English version is written from the facts the app understood, and names are romanised. |

If a key is missing or a service fails, the app falls back to browser speech and the built-in rules and keeps working.

## Why this matters

- The Forest Rights Rules (Rule 13) list "statement of elders other than claimants, reduced in writing" as evidence, and a claim needs at least two kinds of evidence.
- As of June 2026, 54 lakh claims had been filed under the Act; 18.1 lakh had been rejected and 10.5 lakh were still pending.
- The memory of who cleared which field exists. It lives in elders' speech, in languages that rarely get written down. This tool writes it down without changing it.

## Limitations of this prototype

- It is not an official government form, and it does not file anything with any authority.
- Browser speech recognition needs Chrome or Edge and an internet connection. Offline speech is on the roadmap.
- Demo data is fictional.

## Licence

MIT. See [LICENSE](LICENSE).
