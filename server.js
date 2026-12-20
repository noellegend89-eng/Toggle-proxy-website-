require("dotenv").config();

const express = require("express");
const path = require("path");
const crypto = require("crypto");
const Database = require("better-sqlite3");
const TelegramBot = require("node-telegram-bot-api");

const app = express();
const PORT = process.env.PORT || 3000;
const db = new Database("tolgoge.sqlite");

app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    client_key TEXT UNIQUE NOT NULL,
    username TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    sender TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    body TEXT NOT NULL,
    approved INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const getSession = db.prepare("SELECT * FROM sessions WHERE id = ?");
const insertMessage = db.prepare(
  "INSERT INTO messages (session_id, sender, body) VALUES (?, ?, ?)"
);

function cleanText(value, max = 1000) {
  return String(value || "").trim().replace(/[<>]/g, "").slice(0, max);
}

function addMessage(sessionId, sender, body) {
  insertMessage.run(sessionId, sender, body);
}

let bot = null;
const adminChatId = String(process.env.ADMIN_CHAT_ID || "");

if (process.env.BOT_TOKEN) {
  bot = new TelegramBot(process.env.BOT_TOKEN, { polling: true });

  bot.on("polling_error", (err) => {
    console.error("Telegram polling error:", err.message);
  });

  bot.on("message", async (msg) => {
    const chatId = String(msg.chat.id);
    const text = cleanText(msg.text, 1500);
    if (!text || !text.startsWith("/")) return;

    if (text === "/start" || text === "/help") {
      return bot.sendMessage(
        chatId,
        "TOLGOGE PROXIES support bot. Send /id to see this chat ID.\\n\\nReply to a customer with:\\n/reply SESSION_ID Your message\\n\\nApprove a review with /approve REVIEW_ID or reject it with /reject REVIEW_ID."
      );
    }

    if (text === "/id") {
      return bot.sendMessage(chatId, `Your Telegram chat ID is: ${chatId}`);
    }

    if (adminChatId && chatId !== adminChatId) {
      return bot.sendMessage(chatId, "This bot is private.");
    }

    const replyMatch = text.match(/^\\/reply\\s+(\\S+)\\s+([\\s\\S]+)$/);
    if (replyMatch) {
      const sessionId = replyMatch[1];
      const body = cleanText(replyMatch[2], 1000);
      if (!getSession.get(sessionId)) {
        return bot.sendMessage(chatId, "I couldn't find that chat session.");
      }
      addMessage(sessionId, "support", body);
      return bot.sendMessage(chatId, "Reply sent to the website chat.");
    }

    const approveMatch = text.match(/^\\/approve\\s+(\\d+)$/);
    if (approveMatch) {
      const result = db.prepare("UPDATE reviews SET approved = 1 WHERE id = ?").run(Number(approveMatch[1]));
      return bot.sendMessage(chatId, result.changes ? "Review approved and published." : "Review not found.");
    }

    const rejectMatch = text.match(/^\\/reject\\s+(\\d+)$/);
    if (rejectMatch) {
      const result = db.prepare("DELETE FROM reviews WHERE id = ? AND approved = 0").run(Number(rejectMatch[1]));
      return bot.sendMessage(chatId, result.changes ? "Pending review rejected." : "Pending review not found.");
    }
  });
}

// Create or restore a visitor chat. The visitor only enters a username.
app.post("/api/session", (req, res) => {
  const username = cleanText(req.body.username, 30).replace(/\s+/g, "");
  const clientKey = cleanText(req.body.clientKey, 80);

  if (!/^[a-zA-Z0-9_]{2,30}$/.test(username)) {
    return res.status(400).json({ error: "Use 2–30 letters, numbers or underscores for your username." });
  }
  if (!/^[a-zA-Z0-9-]{20,80}$/.test(clientKey)) {
    return res.status(400).json({ error: "Please refresh the page and try again." });
  }

  let session = db.prepare("SELECT * FROM sessions WHERE client_key = ?").get(clientKey);
  if (session) {
    db.prepare("UPDATE sessions SET username = ? WHERE id = ?").run(username, session.id);
  } else {
    const id = crypto.randomUUID();
    db.prepare("INSERT INTO sessions (id, client_key, username) VALUES (?, ?, ?)").run(id, clientKey, username);
    session = getSession.get(id);
  }

  res.json({ sessionId: session.id, username });
});

app.get("/api/messages", (req, res) => {
  const sessionId = cleanText(req.query.sessionId, 80);
  if (!getSession.get(sessionId)) return res.status(404).json({ error: "Chat not found." });
  const after = Math.max(0, Number(req.query.after) || 0);
  const messages = db.prepare(
    "SELECT id, sender, body, created_at AS createdAt FROM messages WHERE session_id = ? AND id > ? ORDER BY id ASC LIMIT 100"
  ).all(sessionId, after);
  res.json({ messages });
});

app.post("/api/messages", async (req, res) => {
  const sessionId = cleanText(req.body.sessionId, 80);
  const body = cleanText(req.body.body, 1000);
  const session = getSession.get(sessionId);

  if (!session) return res.status(404).json({ error: "Chat not found." });
  if (body.length < 1) return res.status(400).json({ error: "Type a message first." });

  addMessage(sessionId, "visitor", body);

  if (bot && adminChatId) {
    try {
      await bot.sendMessage(
        adminChatId,
        `New proxy request on TOLGOGE PROXIES\\nUsername: ${session.username}\\nChat ID: ${sessionId}\\nMessage: ${body}\\n\\nReply using:\\n/reply ${sessionId} Your message`
      );
    } catch (err) {
      console.error("Could not notify Telegram:", err.message);
    }
  }

  res.json({ ok: true });
});

app.get("/api/reviews", (req, res) => {
  const reviews = db.prepare(
    "SELECT username, body, created_at AS createdAt FROM reviews WHERE approved = 1 ORDER BY id DESC LIMIT 30"
  ).all();
  res.json({ reviews });
});

app.post("/api/reviews", async (req, res) => {
  const username = cleanText(req.body.username, 30);
  const body = cleanText(req.body.body, 500);
  if (!/^[a-zA-Z0-9_]{2,30}$/.test(username)) {
    return res.status(400).json({ error: "Enter a valid username (2–30 characters)." });
  }
  if (body.length < 5) return res.status(400).json({ error: "Please write a longer review." });

  const result = db.prepare("INSERT INTO reviews (username, body) VALUES (?, ?)").run(username, body);
  if (bot && adminChatId) {
    try {
      await bot.sendMessage(
        adminChatId,
        `New review awaiting approval\\nReview ID: ${result.lastInsertRowid}\\nUsername: ${username}\\nReview: ${body}\\n\\nApprove: /approve ${result.lastInsertRowid}\\nReject: /reject ${result.lastInsertRowid}`
      );
    } catch (err) {
      console.error("Could not send review notification:", err.message);
    }
  }
  res.json({ ok: true, message: "Thanks! Your review will appear after approval." });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`TOLGOGE PROXIES running on port ${PORT}`);
  if (!bot) console.log("Telegram bot is not configured yet. Add BOT_TOKEN and ADMIN_CHAT_ID.");
});
