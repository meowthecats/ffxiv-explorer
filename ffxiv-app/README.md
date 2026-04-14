# ⚔ FFXIV Explorer

A full-stack web app for browsing Final Fantasy XIV game data — items, abilities, and more — powered by [XIVAPI](https://xivapi.com).

---

## What's inside?

```
ffxiv-app/
├── package.json      ← lists our dependencies (like npm's shopping list)
├── server.js         ← our backend (Node.js + Express)
└── public/
    └── index.html    ← our frontend (HTML, CSS, JavaScript)
```

**How requests flow:**

```
Your Browser (index.html)
      ↓  fetch("/api/search?q=potion")
Our Backend (server.js on port 3000)
      ↓  fetch("https://xivapi.com/search?...")
XIVAPI (the real FFXIV data source)
      ↑  returns JSON
Our Backend (shapes & caches the data)
      ↑  returns clean JSON
Your Browser (displays cards)
```

---

## Setup (step by step)

### 1. Install Node.js (if you haven't already)
Go to https://nodejs.org and download the **LTS** version.

### 2. Install dependencies
Open a terminal in the `ffxiv-app` folder and run:

```bash
npm install
```

This downloads Express (our web server framework) and a few helpers.

### 3. Start the server
```bash
node server.js
```

You should see:
```
🗡️  FFXIV Explorer is running!
   Open http://localhost:3000 in your browser.
```

### 4. Open the app
Navigate to **http://localhost:3000** in your browser. Search for anything — try "Potion", "Fire", or "Gae Bolg"!

---

## API Routes (what your backend exposes)

| Route | What it does |
|---|---|
| `GET /api/search?q=potion&type=item` | Search items by name |
| `GET /api/search?q=fire&type=action` | Search abilities by name |
| `GET /api/item/1675` | Get full details for item #1675 |
| `GET /api/action/127` | Get full details for action #127 |
| `GET /api/jobs` | List all FFXIV jobs/classes |

---

## Customising & learning

- **Want to add more data?** Look at https://xivapi.com/docs to see all the available endpoints (recipes, quests, achievements, etc.)
- **Want live reload during development?** Install nodemon and use `npm run dev`
- **Want to deploy online?** Try [Railway](https://railway.app) or [Render](https://render.com) — both have free tiers and deploy Node.js apps easily.
