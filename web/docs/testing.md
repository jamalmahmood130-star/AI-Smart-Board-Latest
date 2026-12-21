# Test and usability plan

## Automated checks

From server, run .venv/Scripts/python.exe -m pytest -q on Windows or .venv/bin/python -m pytest -q on Linux. Configure SMART_BOARD_TEST_ODBC to a dedicated test database and run both SQL scripts to include the database-backed cases.

- **Pytest unit and validation.** Check account field validation and same-origin request header enforcement.
- **Pytest integration.** Exercise account creation, Argon2 password storage, secure cookies, rate limiting, sign-out, lecture persistence, stale writes, cross-account access, valid and invalid uploads, FFmpeg and transcript downloads, recognition and assistant integration with mocked Gemini responses, and RDKit structure generation.
- **Jest.** In client run npm test -- --runInBand. Tests cover API response handling, request headers, integer fraction reduction and linear equations.
- **Build.** Run npm run typecheck and npm run build from client.

## Cross-browser and accessibility

Use an empty test account and an HTTPS deployment with a valid tldraw key for hosted tests. Keep screenshots, device details, browser version, viewport, observed behaviour and pass/fail results. Run device and accessibility tasks with a real tablet and phone in addition to browser emulation.

| Browser | What to exercise |
| --- | --- |
| Chrome desktop | Account and lecture, drawing and multi-page autosave, PDF worker and export, screen and microphone selection, WebGL molecule |
| Edge desktop | Repeat Chrome workflow. Verify touch emulation and a 390 px viewport. |
| Firefox desktop | Repeat the classroom and export workflow. Verify whether screen sharing offers window and display selection and whether the selected recording codec plays. |
| Safari desktop and iOS | Test touch and keyboard, page menus, local PDF worker, fixed canvas sizing, WebGL, MP4 playback and any available screen capture. Confirm the visible fallback when capture is unavailable. |

Check keyboard operation with Tab, Shift+Tab, Enter and Escape. Verify selected state, dialog focus return and failure recovery. Use NVDA on Windows and VoiceOver on Apple devices for the non-canvas screens, live status and error announcements. Check pointer and touch input, stylus palm rejection where exposed, 44 px targets, colour contrast with both themes, 200% browser zoom, reduced motion, slow networks and disconnect/reconnect. Classify WCAG 2.2 AA results by success criterion and record remaining findings. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

Check upload type, size boundary and cancellation. Test partial upload, worker stopped, cancelled job and database reconnect. Test two separate browser identities on lecture, file, drawing, transcript, recording, AI and chemistry endpoints. Test expired sessions and simultaneous saves from two tabs. Verify PDFs with an empty page and a populated page, and confirm voice is audible in the converted recording.

## Moderated usability script

Use a test classroom and sample material. Recruit at least five teachers and five students where practical, including people using shared devices. Ask participants to think aloud. Read each task neutrally and avoid demonstrating the solution. Record completion, time, mistakes, assistance, recovery and observations. Ask before recording the session. Keep identifying details out of the notes.

### Teacher tasks

1. Create an account and a Physics lecture. Add a second page, draw a free-body diagram and correct an error using Undo.
2. Upload a two-page handout, place its second page on the board and annotate a key detail. Download the lecture PDF and check the page order.
3. Start a short recording with voice. Find the running timer, keep recording when offered the option, then stop and download the converted clip. Add a short transcript.
4. Write and recognize an equation, revise an ambiguous symbol and insert only the version you want. Request an AI suggestion and dismiss it.
5. Disconnect the network, make an edit, identify the save status and reconnect. Show how to find the lecture again.

### Student tasks

1. Open the teacher’s exported PDF on a phone and locate the annotated handout page.
2. Watch the teacher’s shared MP4, find where the teacher explains the formula and cross-check it against the shared transcript.
3. In a supplied test account, open a Maths lecture, locate the graph tools and insert the plot y = x². Use Help to find out how to change the pen size.

### Post-test questionnaire

Use this adapted System Usability Scale questionnaire immediately after the tasks. Ask participants to rate each statement from 1 (strongly disagree) to 5 (strongly agree).

1. I expect I would use this product often.
2. The product felt more complicated than it needed to be.
3. The product was easy for me to use.
4. I would need technical help to use this product.
5. The product’s features worked well together.
6. The product behaved inconsistently in too many places.
7. Most people would learn to use the product quickly.
8. I found the product awkward to operate.
9. I felt confident while using the product.
10. I had to learn a lot before I could get started.

For items 1, 3, 5, 7 and 9, subtract 1 from the rating. For items 2, 4, 6, 8 and 10, subtract the rating from 5. Sum the ten adjusted values and multiply by 2.5 for a 0–100 score. Report sample size and group distribution alongside scores and observations. Use the original wording in a formal study that needs comparability with published SUS benchmarks.

Questionnaire and scoring source. [John Brooke, SUS: A Quick and Dirty Usability Scale](https://germanupa.de/sites/default/files/2021-12/brooke1996sus.pdf)

## Verification completed

- The Next.js production build, four Jest cases, and three Pytest cases passed. The integration cases ran on local Microsoft SQL Server.
- Chrome, Edge at 390 px, Firefox and the Playwright WebKit engine passed the classroom smoke workflow. It covered account access, first-run walkthrough, a pen stroke, two saved pages, Maths grid insertion, PDF.js placement, a two-page PDF download, reopening and help search.
- Chrome loaded the RDKit molecule in the 3Dmol.js WebGL viewer and exercised periodic table selection. A recorded clip using synthetic screen and microphone tracks converted to an MP4 with an audio track.
- Live Gemini output, native browser permission prompts, actual Safari and iOS devices, screen readers and a moderated usability study remain manual acceptance checks.
