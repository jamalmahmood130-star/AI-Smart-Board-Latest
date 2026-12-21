# HTTPS deployment

## Before starting

- Use a Windows or Linux host that supports Python 3.11–3.13, Node 22.12 or later, ODBC Driver 18, and the packages in the repository. Install Microsoft SQL Server or connect to an existing supported instance.
- Point a DNS name at your HTTPS reverse proxy. In production, use a valid tldraw deployment key for that host and set NEXT_PUBLIC_TLDRAW_LICENSE_KEY before building the Next.js client. [tldraw license documentation](https://tldraw.dev/sdk-features/license-key)
- Reserve a persistent directory for uploads and recordings and sufficient temporary space for request buffering and FFmpeg. Each note can be up to 15 MiB and each source recording up to 120 MiB. Measure typical output size during a pilot and provision for the number of lectures retained, source and output overhead, and backups.
- Set GEMINI_API_KEY and SMART_BOARD_GEMINI_MODEL in the server environment for handwriting and AI. Do not place the key in a Next.js environment file or source control.

## Database and storage

1. Create a dedicated SQL Server database and apply [01-schema.sql](../database/01-schema.sql) and [02-recording-lease.sql](../database/02-recording-lease.sql) in that order. Use an administrative account for the scripts and a separate application service identity with data access to the SmartBoard tables.
2. Configure SMART_BOARD_ODBC for that identity. Use Encrypt=yes and a server certificate trusted by the application host, with TrustServerCertificate=no. Keep SQL Server reachable only from the authorized application network.
3. Set SMART_BOARD_STORAGE to the persistent storage directory. Allow the FastAPI and recording worker service identities to read and write that directory. Keep it outside the web root.
4. Back up the SQL database and the corresponding upload/recording files together. Verify a restore with a test database and a separate storage directory.

## Run the services

From server, install requirements.txt into a virtual environment. Start FastAPI and the recording worker as separate supervised services. On Linux:

~~~sh
python -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn smartboard.main:app --host 127.0.0.1 --port 8000 --proxy-headers --forwarded-allow-ips 127.0.0.1
.venv/bin/python -m smartboard.recording_worker
~~~

Use the virtual environment’s Scripts/python.exe on Windows. The FFmpeg worker uses SMART_BOARD_FFMPEG, the FFmpeg executable on the service PATH, or the bundled imageio-ffmpeg executable in that order. Run the worker as an unprivileged account with no public-facing port and restrict its network and filesystem access to its job requirements.

From client, run npm ci, npm run build, then npm run start -- --hostname 127.0.0.1 --port 3000. Set SMART_BOARD_SECURE_COOKIE=true on FastAPI. Use a supervisor for automatic restart and log retention. Monitor worker logs, recording failures, free storage and SQL availability.

## Reverse proxy

This Caddy 2.10+ example serves the UI and API on the same domain, sends API uploads directly to FastAPI, and enables automatic HTTPS when the domain and network prerequisites are met. Replace board.example.org with your DNS name. [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https) · [Caddy request body limits](https://caddyserver.com/docs/caddyfile/directives/request_body)

~~~caddyfile
board.example.org {
    header Strict-Transport-Security "max-age=31536000"
    handle /api/* {
        request_body {
            max_size 127000000
        }
        reverse_proxy 127.0.0.1:8000
    }
    handle {
        reverse_proxy 127.0.0.1:3000
    }
}
~~~

Keep TCP 3000 and 8000 on loopback and expose only the HTTPS proxy. Retain application-level size validation. If a CDN or load balancer also handles uploads, set its body limit and timeout to cover the largest recordings you intend to accept.

## Smoke test and recovery

- Create two accounts over HTTPS. Sign in, verify the Secure and HttpOnly cookie flags, and check lecture ownership through the API.
- Make and reopen a two-page lecture. Upload teaching notes, export a PDF, and download a short processed MP4 with audio.
- Use a known test key and a classroom-safe prompt to verify Gemini recognition and suggestions. Confirm the key is absent from client requests and build output.
- Stop and restart the recording worker. Queued items should resume. A job whose worker disappeared can be reclaimed after the 20-minute lease.
- Check the backup restore, confirm uploads are served through authorization, and verify the app keeps fast drawing feedback while files and the recorder are closed.
