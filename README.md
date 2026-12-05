# Team Kanban Board

A private, accessible kanban board built with React, TypeScript, Vite and Supabase. Organize tasks across **Backlog**, **In Progress**, **In Review** and **Done**, and move them by dragging or with a keyboard-friendly menu. Each person signs in and sees only their own cards.

## Features

- **Four-column board** with drag-and-drop reordering within and between columns.
- **Cards** with a title, priority (High, Medium, Low), optional assignee, optional due date, and Overdue / Today highlights.
- **Move without dragging.** Every card has a "Move…" menu (to another column, or up/down within its column) that works with a keyboard, a screen reader and touch.
- **Search and filters** by assignee and priority, with the result count announced to screen readers.
- **Undo** after deleting a card (the toast stays for 15 seconds and pauses while hovered or focused).
- **Backup:** export the board as JSON and import it back. Imports add cards and never overwrite existing ones.
- **Accounts:** email and password sign-in through Supabase Auth.

## Privacy and security

- Cards live in a Supabase Postgres table protected by **Row Level Security**. Every policy limits access to the signed-in user's own rows (`created_by = auth.uid()`), so one person can never read, change or delete another person's cards. Signed-out visitors can access nothing.
- The app uses only the public **publishable** key. Never put a `service_role` / secret key in this project.
- Imported files and stored data are validated and length-limited before use.
- The production build ships a Content-Security-Policy that limits network connections to the configured Supabase project.

## Accessibility

Built toward **WCAG 2.2 AA**: all controls work with a keyboard, the card editor is a native modal dialog with focus management, a skip link jumps to the board, status changes are announced through a live region, colors meet contrast ratios, and the layout reflows on narrow screens. Automated and screen-reader testing is still recommended before relying on it.

## Getting started

Requirements: Node.js 18+ and a Supabase project with a `cards` table (with RLS) matching this app.

```bash
git clone https://github.com/Egg-Sal0/kanban-board.git
cd kanban-board
npm install
cp .env.example .env.local   # then fill in your Supabase URL and publishable key
npm run dev                  # http://localhost:5173
```

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | yes | Your Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | yes | The public publishable (anon) key |
| `VITE_SITE_URL` | no | Public address of the deployed site. When set, the build adds the canonical link, social-preview URLs, `sitemap.xml` and a `Sitemap:` line in `robots.txt` |

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Type-check and create a production build in `dist/` |
| `npm run preview` | Serve the production build locally |

## Tech stack

React 19, TypeScript, Vite, Supabase (Auth and Postgres with Row Level Security). No UI framework: plain CSS.

## Project structure

```
src/
  App.tsx            sign-in gate and page title
  BoardApp.tsx       the board: data loading, saving, moving, filters, announcements
  components/        Auth, Board, Column, Card, CardModal
  lib/               supabase client, input validation and sanitizing
public/              favicon, social image, llms.txt
```
