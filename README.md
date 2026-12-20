# TOLGOGE PROXIES

A Node.js website with:
- Proxy package display: 750MB ($3.50), 2GB ($8.50), 50GB monthly ($140)
- Website chat where visitors enter a username only
- Telegram notifications to you, with replies sent back into the website chat
- Customer reviews that remain pending until you approve them in Telegram

## 1. Requirements
- Node.js 20 or newer
- A Telegram bot created with `@BotFather`

## 2. Install
In this project folder, run:

```bash
npm install
```

Copy `.env.example` to `.env` and add your Telegram bot token.

## 3. Get your Telegram chat ID
1. Open your new bot in Telegram and press Start.
2. Send `/id`.
3. Copy the numeric chat ID from the bot's reply.
4. Put it in `ADMIN_CHAT_ID` in `.env`.

Keep `BOT_TOKEN` and `.env` private. Never put the bot token in `public/index.html` or upload `.env` to GitHub.

## 4. Run locally
```bash
npm start
```
Open `http://localhost:3000`.

## 5. How Telegram support works
When a visitor sends a website chat message, the bot sends you the username, message and private chat session ID.

Reply in Telegram using:
```text
/reply SESSION_ID Your reply here
```

To approve or reject a customer review:
```text
/approve REVIEW_ID
/reject REVIEW_ID
```

Only the Telegram chat ID in `ADMIN_CHAT_ID` can use admin commands.

## 6. Hosting
Deploy this Node.js project to a host that supports persistent disk storage and long-running Node apps. Set `BOT_TOKEN`, `ADMIN_CHAT_ID`, and `PORT` as hosting environment variables. The SQLite database (`tolgoge.sqlite`) must be kept on persistent storage.

For privacy, customers chat through your website and do not see your Telegram username or phone number. Your hosting provider still processes connection metadata such as IP addresses; use a reputable host and HTTPS. Do not promise visitors that no system can process IP addresses.

## Important
The listed reviews are genuine customer submissions only. Do not invent customer testimonials. Approve a review only after checking that it reflects a real customer's experience.
