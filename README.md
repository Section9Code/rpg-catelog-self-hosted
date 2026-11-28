# RPG Catalog (self-hosted)

A catalog of a whole tabletop RPG library that runs on your own machine or NAS with Docker. No Firebase or other cloud service. It keeps the data model of the earlier `module-library-*` apps.

This is being built in stages. What is here now:

- **API** (`api/`): Express 5 + TypeScript over MongoDB 7. Public search, detail, filters and summary; admin login, create, edit, publish, delete, cover upload and import of the extraction CLI's JSON.
- **Web app** (`web/`): Angular 21 with Tailwind, served by nginx. Home page with totals and the newest modules, a filtered and paged module list (filters live in the URL, so searches can be bookmarked), and the full module page with spoiler sections hidden until asked. Passes axe checks for WCAG 2.1 AA.
- **Docker Compose** with MongoDB, the API and the web app. Only the web container publishes a port; nginx proxies `/api` and `/files` to the API.

- **Admin area** at `/admin` (log in with `ADMIN_PASSWORD`): dashboard, module list with search and a publish switch per row, the 7 tab editor (details, characters, locations, hooks, rumours, GM notes, raw JSON) with cover upload and delete, and an import page for the CLI's JSON files. Fields you change by hand are recorded, so later automatic extraction leaves them alone. A logged in admin also gets an Edit link on every public module page.

Coming next: the PDF import pipeline (Docling, first pass, batch extraction), Google Drive and SFTP sources, the in-app reader and the read-only MCP server.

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
| `GET /files/*` | public | Stored images |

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
```

## Backups

```bash
docker compose exec -T mongo mongodump --archive > backup.archive
docker run --rm -v rpg-catelog-self-hosted_catalog-files:/data -v "$PWD":/out alpine tar czf /out/files.tgz -C /data .
```

Restore with `docker compose exec -T mongo mongorestore --archive < backup.archive`.
