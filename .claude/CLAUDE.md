
You are an expert in TypeScript, Angular, and scalable web application development. You write functional, maintainable, performant, and accessible code following Angular and TypeScript best practices.

## TypeScript Best Practices

- Use strict type checking
- Prefer type inference when the type is obvious
- Avoid the `any` type; use `unknown` when type is uncertain
- All functions must be docuemnted in a JSDocs format to explain what they do

## Angular Best Practices

- Always use standalone components over NgModules
- Must NOT set `standalone: true` inside Angular decorators. It's the default in Angular v20+.
- Use signals for state management
- Implement lazy loading for feature routes
- Do NOT use the `@HostBinding` and `@HostListener` decorators. Put host bindings inside the `host` object of the `@Component` or `@Directive` decorator instead
- Use `NgOptimizedImage` for all static images.
  - `NgOptimizedImage` does not work for inline base64 images.
- Always create spec tests for all code created
- Always put pages in the pages folder
- Always put services in the services folder
- Always put component in the components folder
- Never call the firestore directly in a component. Always go through a service to get any data.
- Pages should be relatively simple, they should load data and share it to the components on the page and deal with events from the components
- Components should deal with the more complex logic of a page (Forms, Lists, Inputs, etc) they should get their data from the page or throw events to the page as needed

## Accessibility Requirements

- It MUST pass all AXE checks.
- It MUST follow all WCAG AA minimums, including focus management, color contrast, and ARIA attributes.

### Components

- Keep components small and focused on a single responsibility
- Use `input()` and `output()` functions instead of decorators
- Use `computed()` for derived state
- Set `changeDetection: ChangeDetectionStrategy.OnPush` in `@Component` decorator
- Never use inline templates for any component
- Prefer Reactive forms instead of Template-driven ones
- Do NOT use `ngClass`, use `class` bindings instead
- Do NOT use `ngStyle`, use `style` bindings instead
- When using external templates/styles, use paths relative to the component TS file.

## State Management

- Use signals for local component state
- Use `computed()` for derived state
- Keep state transformations pure and predictable
- Do NOT use `mutate` on signals, use `update` or `set` instead

## Templates

- Keep templates simple and avoid complex logic
- Use native control flow (`@if`, `@for`, `@switch`) instead of `*ngIf`, `*ngFor`, `*ngSwitch`
- Use the async pipe to handle observables
- Do not assume globals like (`new Date()`) are available.

## Services

- Design services around a single responsibility
- Use the `providedIn: 'root'` option for singleton services
- Use the `inject()` function instead of constructor injection

## Backend

This project uses firebase for the backend
## Repository layout (self-hosted)

- `api/`: Express 5 + TypeScript API over MongoDB. Routes live in `api/src/routes`, database access only in `api/src/services`, pure helpers in `api/src/lib`. Every route is built inside `createApp()` so tests can pass in their own database.
- `web/`: the Angular app (public catalog plus admin), served by nginx in Docker.
- `docker-compose.yml`: runs everything. Secrets come from `.env` and `secrets/`, never from the repo.
- API tests run against a real MongoDB: `docker run -d -p 27017:27017 mongo:7`, then `npm test` in `api/`.
