# AI Smart Board

The web application is in this directory. The supplied prototype lives in [AI-Smart-Blackboard](../AI-Smart-Blackboard).

## Local setup

1. Install Node.js 22.12 or later, Python 3.11 or later, Microsoft SQL Server and Microsoft ODBC Driver 18.
2. Create a database named **SmartBoard** in SQL Server Management Studio. Select that database in the query window and run [01-schema.sql](database/01-schema.sql). Then run [02-recording-lease.sql](database/02-recording-lease.sql). See the [ERD](database/ERD.md).
3. In the server folder, copy .env.example to .env and update SMART_BOARD_ODBC for your instance. The example uses Windows integrated authentication and trusts the local development certificate.
4. Start FastAPI from PowerShell in the server folder.

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m uvicorn smartboard.main:app --host 127.0.0.1 --port 8000
~~~

5. In another terminal, open the client folder and run npm ci and npm run dev. Open [the classroom](http://localhost:3000). The Next.js development server forwards /api to FastAPI. The default upstream is http://127.0.0.1:8000.

Only use the local HTTP setup on loopback. For HTTPS deployment, set SMART_BOARD_SECURE_COOKIE=true and use a SQL Server certificate trusted by the application host.

## API reference

Interactive [OpenAPI reference](http://127.0.0.1:8000/api/docs). Use a cookie jar and send a value of 1 in the X-Smart-Board header with POST, PUT and DELETE requests.

| Method and URL | JSON input | Success |
| --- | --- | --- |
| POST /api/auth/register | name, email, password | 201 and profile, sets session cookie |
| POST /api/auth/login | email, password | 200 and profile, sets session cookie |
| GET /api/auth/me | | 200 and current profile |
| POST /api/auth/logout | | 204, revokes and clears the session |

## Stage 1 verification

| HCI criterion | Check |
| --- | --- |
| System status | Submit the sign-in form on a throttled connection and observe the labelled progress indicator. |
| Recovery | Enter incorrect credentials, fix them and retry. The message explains what to do. |
| Keyboard and accessibility | Tab through the form, verify visible focus and submit using Enter. Verify progress and error messages with a screen reader. |
| Touch and responsive layout | Open at 360 px and 768 px. Confirm a single-column layout and controls with a 44 px minimum height. |
| Trust | Verify that the session cookie is HttpOnly, time-limited, and marked Secure over HTTPS. Sign out and retry the session endpoint. |

Run npm test -- --runInBand and npm run typecheck in client. In server use .\.venv\Scripts\python.exe -m pytest. To run the SQL-backed test, first apply both SQL scripts to a dedicated test database and set SMART_BOARD_TEST_ODBC to its ODBC connection string. The test uses unique accounts and removes the account after the test.

## Stage 2 whiteboard and lectures

| Method and URL | Success |
| --- | --- |
| GET /api/lectures?offset=0 | Up to 50 owned lectures, most recent first |
| POST /api/lectures | 201 with the created lecture. Send title and subject. |
| GET /api/lectures/{id} | Lecture, current revision and assembled tldraw document |
| PUT /api/lectures/{id}/board | New revision. Send revision and the tldraw document snapshot in document. HTTP 409 means a different version was saved first. |
| DELETE /api/lectures/{id} | 204 and associated metadata removed |

Open the tldraw page menu to add, rename and switch pages. The board holds unsaved changes in the open tab and retries network failures. In development, tldraw runs on localhost. Production requires a [tldraw deployment key](https://tldraw.dev/sdk-features/license-key) in NEXT_PUBLIC_TLDRAW_LICENSE_KEY before building the client.

| HCI criterion | Check |
| --- | --- |
| Visibility and error prevention | Draw on two pages, wait for Saved, then reopen the lecture. Disconnect before an edit and verify Unsaved changes and a warning before leaving. |
| Recognition | Create lectures in two subjects and confirm recent lectures appear with the subject and a labelled Open button. |
| User control | Draw a shape and undo, redo, change the ink colour, and cancel a lecture deletion. |
| Efficiency | Try tldraw shortcuts, zoom, pan, and page switching. |
| Projector readability | Toggle Dark board and test text and ink against both themes. |

## Stage 3 files and PDF

In Files and PDF, upload a PDF, PNG, JPEG or WebP up to 15 MB. Select an uploaded document and, for a PDF, enter the source page number. Place it on the canvas and draw over it. Download lecture PDF exports all lecture pages in board order.

| Method and URL | Success |
| --- | --- |
| GET /api/lectures/{id}/files | Metadata for files belonging to that lecture |
| POST /api/lectures/{id}/files | 201 with metadata. Send a multipart field named file. |
| GET /api/lectures/{id}/files/{file_id} | Authenticated file content |

| HCI criterion | Check |
| --- | --- |
| Status and recovery | Upload a PDF, observe progress, and test a file over 15 MB. |
| User control | Cancel an upload while throttled. Place a page and undo the insertion. |
| Progressive disclosure | Toggle Files and PDF and confirm the board stays visible. |
| Closure | Download with two populated pages and one empty page. Confirm their order and compare annotations with the board. |

## Stage 4 lecture recordings

Run the recording worker in a third terminal from server.

~~~powershell
..venvScriptspython.exe -m smartboard.recording_worker
~~~

The worker claims jobs from SQL Server and uses FFmpeg to produce MP4 files. Screen and microphone capture requires a browser that implements desktop screen sharing. Use shorter clips to stay within the 120 MB upload limit. A teacher can add a transcript and download it alongside the video.

| Method and URL | Success |
| --- | --- |
| GET /api/lectures/{id}/recordings | Recordings and processing state |
| POST /api/lectures/{id}/recordings | 202 on multipart file upload |
| GET /api/lectures/{id}/recordings/{recording_id} | Current processing state |
| GET /api/lectures/{id}/recordings/{recording_id}/video | MP4 attachment once ready |
| PUT or GET /api/lectures/{id}/recordings/{recording_id}/transcript | Save JSON with transcript, or download transcript text |
| DELETE /api/lectures/{id}/recordings/{recording_id} | 204 and process cancelled or resulting file deleted |

| HCI criterion | Check |
| --- | --- |
| Visibility and consent | Read the permission explanation, share the board with the microphone, and confirm the red recording indicator and timer. |
| User control | Keep recording from the stop confirmation. Repeat and discard the clip. |
| Status and closure | Stop and upload, wait for processing, then download the MP4 and check board activity and voice. |
| Accessibility | Add a transcript and download it. Test denial of microphone permission and verify the recovery message. |

## Stage 5 handwriting recognition

Open Classroom tools → Recognition. Offline Windows Ink reads selected pen strokes, or all pen strokes on the current page. It uses the local Windows handwriting language pack and the classroom server. Install the server requirements once and keep the frontend, backend, and database running while disconnected. Review the transcription before inserting it. For online text and LaTeX recognition, explicitly select Gemini and configure GEMINI_API_KEY and SMART_BOARD_GEMINI_MODEL in server/.env.

POST /api/lectures/{id}/recognition accepts a multipart PNG field named file up to 4 MB. It returns text, latex, uncertain and notes. Provider failures and missing configuration return actionable messages.

| HCI criterion | Check |
| --- | --- |
| Visibility and user control | Recognize handwritten F = ma, cancel once and retry. |
| Trust and recovery | Try an ambiguous sign, verify the uncertainty message, correct the output, insert it and undo. |
| Real-world notation | Repeat with a fraction and a chemical equation. Verify subscripts and arrows in both editable fields. |

## Stage 6 AI assistant and templates

Choose Formula, Next solution step, Diagram, or Common student mistake. Enter a topic and review the AI-generated response. Edit its text or diagram labels, insert it on the board or dismiss it. Lesson starter, Worked example and Exit ticket templates are included and can be used without Gemini.

POST /api/lectures/{id}/assistant accepts JSON with prompt and kind. Allowed values for kind are formula, next_step, diagram and common_mistake. The response has text, uncertain and diagram_nodes.

| HCI criterion | Check |
| --- | --- |
| Status, cancellation and recovery | Submit a topic on a throttled connection, observe progress, cancel, and retry. |
| Privacy and trust | Confirm the panel says what is sent and identifies its output as AI-generated. |
| User control | Request an example, check the board stays unchanged until insertion, edit the response and undo after insertion. |
| Recognition | Insert each built-in template from the menu without making an AI request. |

## Stage 7 subject tools

The Subject tools panel follows the lecture subject. Maths supports coordinate grids, editable quadratic plots, geometry shapes, fraction reduction and linear equations. Physics includes circuit symbols, force and motion diagrams and a formula sheet. Chemistry accepts equations and SMILES, draws 2D structures using RDKit, shows a 3D structure when RDKit can generate one and displays a 118-element periodic table. Biology has editable animal cell, heart chamber and digestive system diagrams.

| Method and URL | Success |
| --- | --- |
| GET /api/lectures/{id}/chemistry/elements | Atomic number, symbol, name and mass for 118 elements |
| POST /api/lectures/{id}/chemistry/molecule | Send JSON with smiles. Returns formula, canonical SMILES, PNG data and optional 3D molblock. |

| HCI criterion | Check |
| --- | --- |
| Recognition and progressive disclosure | Create one lecture per subject and open Subject tools. Confirm each menu follows the lecture subject. |
| Real-world notation | Plot y = x², reduce 6/8, solve 2x + 3 = 11 and insert 2H₂ + O₂ → 2H₂O. |
| Recovery and accessibility | Try invalid SMILES, then draw water and inspect the 2D description and 3D model. Check keyboard selection in the periodic table. |
| User control | Place and edit a heart label, undo it, then place a circuit symbol and move it on the board. |

## Stage 8 guides and acceptance checks

- [Deployment](docs/deployment.md)
- [Test plan and usability study](docs/testing.md)
- [Figma-ready wireframes](docs/wireframes.md)
- [Postman collection](docs/smart-board.postman_collection.json)

| HCI criterion | Check |
| --- | --- |
| Help and keyboard access | Sign in with a fresh account, navigate the walkthrough using Tab and Escape, then search Help for recording. |
| Responsive and progressive disclosure | Use a phone-width viewport. Open each side panel and verify it sits beside or below the board. Touch common controls and overflow tools. |
| Accessible status | Screen-read the non-board screens, exercise form failures, and verify an offline notice and a recoverable save state. |
| Performance and trust | Verify that PDF.js, recording controls and 3Dmol load only when needed. Verify uploads, API requests and downloads over HTTPS. |

