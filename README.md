# SkillBridge (Frontend-Only)

A responsive website that connects people based on their skills, built with plain HTML, CSS, and JavaScript.

## Features

- Login and signup with validation (email format + password length)
- Quick `Continue as Demo` and `Reset Demo Data` buttons for presentation reliability
- Skills directory in card/grid view
- User presence badges (`Active now` / `Offline`)
- One-click presentation mode to show 2 active users
- Two different accounts can be logged in from two browser tabs and will appear to each other
- Newly created custom-skill accounts (for example Web Dev, Guitar) are visible across tabs
- Profile view for each user
- Start Session button opens Google Meet (`https://meet.google.com/new`)
- Exact Meet room URL can be pasted, saved, and shared in chat
- Local chat interface stored in `localStorage`
- Mobile + desktop responsive design

## Tech Stack

- HTML
- CSS
- JavaScript
- Storage: `localStorage` (no paid APIs, no Firebase)

## Folder Structure

```text
webactual/
|-- index.html
|-- styles.css
|-- app.js
`-- README.md
```

## Run Locally

1. Open `index.html` directly in your browser.
2. Optional: run a local static server for cleaner URL behavior.

Example with Node:

```bash
npx serve .
```

Example with Python:

```bash
python -m http.server 5500
```

Then open `http://localhost:5500`.

## Demo Login

- Email: `demo@skillbridge.dev`
- Password: `demo123`

## Data Notes

- Users are stored in `localStorage` key: `skillbridge_users`
- Current session user: `skillbridge_current_user`
- Chat messages: `skillbridge_chats`
- Presence data: `skillbridge_presence`

## Publish to GitHub (and GitHub Pages)

1. Initialize Git in this folder:

```bash
git init
git add .
git commit -m "Initial SkillBridge frontend"
```

2. Create a GitHub repository and push:

```bash
git remote add origin <your-repo-url>
git branch -M main
git push -u origin main
```

3. Enable GitHub Pages:
- Go to repository `Settings` -> `Pages`
- Source: `Deploy from a branch`
- Branch: `main` and folder `/ (root)`

Your site will be hosted from the generated GitHub Pages URL.
