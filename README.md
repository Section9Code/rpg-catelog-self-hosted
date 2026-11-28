# RPG Catalog (self-hosted)

A catalog of a whole tabletop RPG library that runs on your own machine or NAS with Docker. No Firebase or other cloud service. It keeps the data model of the earlier `module-library-*` apps.

This is being built in stages. What is here now:

- **API** (`api/`): Express 5 + TypeScript over MongoDB 7. Public search, detail, filters and summary; admin login, create, edit, publish, delete, cover upload and import of the extraction CLI's JSON.
- **Web app** (`web/`): Angular 21 with Tailwind, served by nginx. Home page with totals and the newest modules, a filtered and paged module list (filters live in the URL, so searches can be bookmarked), and the full module page with spoiler sections hidden until asked. Passes axe checks for WCAG 2.1 AA.
- **Docker Compose** with MongoDB, the API and the web app. Only the web container publishes a port; nginx proxies `/api` and `/files` to the API.

- **Admin area** at `/admin` (log in with `ADMIN_PASSWORD`): dashboard, module list with search and a publish switch per row, the 7 tab editor (details, characters, locations, hooks, rumours, GM notes, raw JSON) with cover upload and delete, and an import page for the CLI's JSON files. Fields you change by hand are recorded, so later automatic extraction leaves them alone. A logged in admin also gets an Edit link on every public module page.

- **PDF import** at `/admin/jobs`: drop PDFs (or DOCX files) and each book is converted to text on your own machine, goes live in the catalog within a minute or two, then fills in fully when the next extraction batch returns. See [PDF import](#pdf-import).

Coming next: Google Drive and SFTP sources, the in-app reader and the read-only MCP server.

## Run it

```bash
cp .env.example .env        # then set ADMIN_PASSWORD and TOKEN_SECRET
docker compose up -d --build
```

Open http://localhost:8080 (set `WEB_PORT` in `.env` to use another port).

Load the three example modules (only when the catalog is empty). They arrive unpublished; publish them from Admin, Modules:

```bash
docker compose exec api npm run seed
```

Bulk import the extraction CLI's output: put its folders (`<name>/<name>.json` plus `<name>.png`) in `./import`, then

```bash
docker compose exec api npm run import -- /import
```

Imported modules start unpublished; existing ones are skipped, never overwritten.

## PDF import

1. **Upload.** Drop files on Admin, PDF import (up to 500 MB each, `MAX_UPLOAD_MB`). Each file is stored once, by its SHA-256, in the private `library/` folder of the `catalog-files` volume. Uploading the same file again does nothing.
2. **Convert.** The `docling` container turns the book into markdown (with OCR for scanned pages). Nothing leaves your machine. Page 1 becomes the cover. With `CONVERTER=mupdf` the API reads the PDF's text itself instead: lighter, but no OCR and no headings, so you can run without the several GB Docling image (`docker compose up -d --scale docling=0`).
3. **Quick first pass.** With `OPENROUTER_API_KEY` set, the first 30 KB of text goes to Jev (`typesafe/jev-1.14`, Decisions API) and an Extractions model on OpenRouter. They fill the title, author, publisher, system, type, sessions, levels and themes, and decide what kind of book it is. An adventure module goes live straight away, marked "still filling in". A rulebook, supplement or other kind is cataloged and never sent to the LLM. Without the key, the record goes live under the PDF's title.
4. **Full extraction in a batch.** Every `BATCH_INTERVAL_MINUTES` (or "Send queue now"), waiting modules go to the Claude API Message Batches (`ANTHROPIC_API_KEY`, model `claude-opus-5-5`, about half price) or the OpenRouter Batch API (`EXTRACT_PROVIDER=openrouter`). The result replaces the first pass values with no review step. **Fields you edited by hand keep your value**; the editor's "Automatic filling" panel shows where each value came from and lets you unlock a field or re-run the extraction.

Each job records its usage and cost. Failed jobs show the reason and a Retry button; "Extract now" sends one book at full price without waiting for the batch.

Keys go in `.env` (or in files named by `ANTHROPIC_API_KEY_FILE` / `OPENROUTER_API_KEY_FILE`), never in the repo. All settings are listed in `.env.example`.

## Library sources

Besides uploads, the app can catalog whole folders. Add them under **Admin > Sources**. Each source is read only and is synced every `SOURCE_POLL_MINUTES` (15 by default) or with **Sync now**.

- **Google Drive.** In the Google Cloud console, make a project, enable the Google Drive API, create a service account and download its JSON key. Save it as `secrets/google-sa.json` next to `docker-compose.yml`. In Drive, share your RPG folder with the service account's email address (the Sources page shows it) as Viewer. Then add a Drive source with the folder's link.
- **SFTP.** Make a key only for this (`ssh-keygen -t ed25519 -f secrets/sftp_key -N ""`), add `secrets/sftp_key.pub` to the server user's `authorized_keys`, and give that user read only access to the folder. Add the source, press **Test connection**, check the fingerprint against `ssh-keyscan <host> | ssh-keygen -lf -`, and save it. Syncs refuse to run if the host key changes.
- **Local folder.** Set `LOCAL_LIBRARY_DIR` in `.env` to a folder on this machine (a NAS mount works too). It is mounted read only at `/library-local`, and a source points at a folder inside it.

Every file is known by its SHA-256, so the same PDF in two places is one library item with two locations and is converted and extracted once. Drive's MD5 avoids downloading files it already has. A file changed at its source runs through the pipeline again, keeping your hand edits. A file that disappears is hidden, not deleted. Images become maps with their own thumbnail, and other files are cataloged by name. A new book whose title and page count (and system, when known) match an existing one is held as a possible duplicate: **Merge** or **Keep both** it from the library page.

## Reading the books

Every item has a **Read** button. PDFs open in a page viewer, and the page is in the address, so `/library/<id>/read?page=42` opens page 42 and can be bookmarked. Images open full size. The **Text** tab shows the book's converted text, and you can download the file or its text.

The files are your purchased books, so by default only the admin can open them and their text (`READ_FILES_PUBLIC=false`). The catalog itself stays public. The app hands the logged in admin a link to each file that works for 30 minutes, and the file is served with byte ranges, so large PDFs open quickly.

## MCP server for a local AI

An optional fifth container lets a local AI search and read the whole catalog through the Model Context Protocol. It can't change anything: it only sends GET requests to the API, and the API refuses its token on every write route. It has no database access of its own.

To turn it on, add this to `.env`:

```
COMPOSE_PROFILES=mcp
MCP_TOKEN=<the output of: openssl rand -hex 32>
```

Then run `docker compose up -d`. It serves Streamable HTTP at `http://localhost:8090/mcp`. Clients send `Authorization: Bearer <MCP_TOKEN>`. It listens on this machine only. To reach it from your network, set `MCP_PORT=0.0.0.0:8090` (and, ideally, `MCP_ALLOWED_HOSTS` to the host name clients use). For a client that only speaks stdio, run `docker compose exec -T mcp node dist/stdio.js`.

A client config for Streamable HTTP looks like this:

```json
{ "mcpServers": { "rpg-catalog": { "type": "http", "url": "http://localhost:8090/mcp", "headers": { "Authorization": "Bearer <MCP_TOKEN>" } } } }
```

| Tool | What it returns |
| --- | --- |
| `search_modules` | Modules matching words and filters (system, family, type, themes, levels, publisher, author), as short summaries with ids |
| `get_module` | One module with every field |
| `search_library` | Any library item by title, kind, system or source folder |
| `get_library_item` | One item's fields, locations and possible duplicate |
| `search_text` | Passages from the books' text that match, with item ids and offsets |
| `read_text` | A slice of one book's text, up to 20,000 characters at a time |
| `list_filters` | The systems, themes, publishers and folders in use |
| `get_summary` | Catalog totals, and library items by kind and system |

Modules are also resources at `catalog://modules/{id}`. Searches return at most 50 results, and any answer is cut at 20,000 characters. The MCP server can read the books' text whatever `READ_FILES_PUBLIC` says, but it never serves the files themselves.

## API

All routes are under `/api` and return JSON. Admin routes need `Authorization: Bearer <token>` from `POST /api/auth/login`.

| Method and path | Access | What it does |
| --- | --- | --- |
| `GET /api/health` | public | Pings MongoDB |
| `POST /api/auth/login` | public | `{ password }` gives `{ token }` (valid 7 days by default) |
| `GET /api/modules` | public | Search: `search`, `system`, `systemFamily`, `adventureType`, `themes` (comma list), `levelMin`, `levelMax`, `author`, `publisher`, `estimatedSessions`, `sort` (`newest`, `oldest`, `name`), `page`, `pageSize` (max 100). Admins can add `includeInactive=true`, or `active=true` or `false` to list only published or unpublished |
| `GET /api/modules/recent` | public | 6 newest published modules |
| `GET /api/modules/:id` | public | One module; unpublished ones only for admins |
| `POST /api/modules` | admin | Create; id comes from the name; 409 if taken |
| `PUT /api/modules/:id` | admin | Replace editable fields; changed fields are recorded in `edited_fields` so later extraction never overwrites them |
| `PATCH /api/modules/:id/active` | admin | `{ active }` publish or unpublish |
| `DELETE /api/modules/:id` | admin | Delete the module and its images |
| `POST /api/modules/:id/cover` | admin | Multipart `cover` image (10 MB max); saves a PNG and a 400 px WebP thumbnail |
| `POST /api/import` | admin | Multipart `module` (CLI JSON) plus optional `cover`; saved unpublished |
| `GET /api/filters` | public | Filter values in use across published modules |
| `GET /api/summary` | public | Totals of modules, characters, hooks and rumours |
| `POST /api/modules/:id/re-extract` | admin | Queue the module's book for extraction again |
| `POST /api/modules/:id/unlock` | admin | `{ field }` lets the next extraction fill a hand edited field |
| `POST /api/import/pdf` | admin | Multipart `files` (PDF or DOCX, up to 50 per request); queues each new file |
| `GET /api/import/status` | admin | Converter, first pass and extraction settings, and job counts |
| `GET /api/import/jobs` | admin | Jobs newest first, with status, usage and cost; `status` filters |
| `GET /api/import/jobs/:id` | admin | One job, its library item and the first 20,000 characters of its text |
| `GET /api/import/jobs/:id/markdown` | admin | The full text as a `.md` download |
| `POST /api/import/jobs/:id/retry` | admin | Send a failed job through again from the step it failed in |
| `POST /api/import/jobs/:id/extract-now` | admin | Extract one book now at full price |
| `POST /api/import/batches/send` | admin | Send the waiting queue as a batch now |
| `GET /api/library` | public | Library items: `kind`, `system`, `source`, `folder`, `search`, `limit`, `offset`. Admins can add `text=true` (search the books' text), `duplicates=true` and `hidden=true` |
| `GET /api/library/facets` | public | Systems and folders in the library |
| `GET /api/library/:id` | public | One item; admins also get locations and the possible duplicate |
| `PUT /api/library/:id` | admin | Edit `title`, `kind`, `system_family`, `system`, `publisher`, `author`; edits are locked against the first pass |
| `POST /api/library/:id/treat-as-module` | admin | Make the item a module and queue it for extraction |
| `POST /api/library/:id/merge` | admin | `{ into }` merge a duplicate into another item |
| `POST /api/library/:id/keep-both` | admin | Clear the duplicate flag and carry on |
| `GET /api/library/summary` | public | Library totals by kind and system |
| `GET /api/library/search-text` | admin or MCP | `q`, `limit`: passages from the books' text |
| `GET /api/library/:id/link` | admin | Links to the file and its text that work for 30 minutes |
| `GET /api/library/:id/file` | admin or link | The file, with byte ranges; `download=1` to save it |
| `GET /api/library/:id/text` | admin, MCP or link | `offset`, `length` (max 200,000): a slice of the text; `download=1` for the whole `.md` |
| `GET /api/sources/info` | admin | Service account email, whether the SFTP key is present, the local root |
| `GET`, `POST /api/sources`, `PUT`, `DELETE /api/sources/:id` | admin | Manage sources |
| `POST /api/sources/:id/test` | admin | List the source without changing anything; SFTP also returns the host key fingerprint |
| `POST /api/sources/:id/fingerprint` | admin | `{ fingerprint }` save the SFTP host key fingerprint |
| `POST /api/sources/:id/sync` | admin | Sync now |
| `GET /files/images/*` | public | Cover images. Library files are never served here |

Errors are `{ "error": "..." }`; validation messages name the failing field, for example `"characters[1].role" must be a string`.

## Develop

```bash
docker run -d --name rpg-mongo -p 27017:27017 mongo:7
cd api
npm ci
npm test               # needs the MongoDB above; each test file uses a throwaway database
ADMIN_PASSWORD=dev npm run dev

cd ../web
npm ci
npm start              # http://localhost:4200, proxies /api and /files to the API on port 3000
npm test

cd ../mcp
npm ci
npm test               # the MCP tools against a fake API
```

## Backups

```bash
docker compose exec -T mongo mongodump --archive > backup.archive
docker run --rm -v rpg-catelog-self-hosted_catalog-files:/data -v "$PWD":/out alpine tar czf /out/files.tgz -C /data .
```

Restore with `docker compose exec -T mongo mongorestore --archive < backup.archive`.
