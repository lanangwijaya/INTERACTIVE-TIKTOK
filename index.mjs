
import express from "express";
import { TikTokLiveConnection, WebcastEvent } from "tiktok-live-connector";

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const KEY = process.env.BRIDGE_KEY || "GANTI_SECRET_KAMU";
const TIKTOK_ID = process.env.TIKTOK_ID || "USERNAME_TIKTOK";

let liveActive = false;
let connected = false;
let queue = [];
let lastError = "";

const cooldown = new Map();

function auth(req, res, next) {
    if ((req.headers["x-bridge-key"] || req.query.key) !== KEY) {
        return res.status(403).json({ error: "Forbidden" });
    }
    next();
}

function push(data) {
    if (queue.length >= 500) queue.shift();
    queue.push(data);
}

const connection = new TikTokLiveConnection(TIKTOK_ID);

connection.on("connected", () => {
    connected = true;
    liveActive = true;
    lastError = "";
    console.log("TikTok LIVE connected");
});

connection.on("disconnected", () => {
    connected = false;
    console.log("TikTok disconnected; LIVE belum dinyatakan berakhir.");
});

connection.on("error", err => {
    lastError = String(err?.message || err);
    console.log(lastError);
});

// Komentar username Roblox, tanpa !join
connection.on(WebcastEvent.CHAT, data => {
    const comment = String(data.comment || "").trim();
    const match = comment.match(/^@?([A-Za-z0-9_]{3,20})$/);
    if (!match) return;

    const id = String(data.user?.uniqueId || "");
    const now = Date.now();

    if (id && now - (cooldown.get(id) || 0) < 3000) return;
    if (id) cooldown.set(id, now);

    push({
        type: "JOIN",
        robloxName: match[1],
        tiktokId: id
    });
});

// Like / tap-tap
connection.on(WebcastEvent.LIKE, data => {
    const count = Math.max(0, Math.min(1000, Number(data.likeCount) || 0));
    if (count <= 0) return;

    push({
        type: "LIKE",
        tiktokId: String(data.user?.uniqueId || ""),
        count
    });
});

// Gift
connection.on(WebcastEvent.GIFT, data => {
    const gift = data.giftDetails || {};
    const diamond = Number(gift.diamondCount || data.gift?.diamondCount || 0);
    const repeat = Math.max(1, Number(data.repeatCount || 1));

    // Hindari menghitung gift streak sebelum selesai.
    if (Number(data.giftType) === 1 && data.repeatEnd === false) return;

    const coins = Math.max(0, Math.min(100000, diamond * repeat));
    if (!coins) return;

    push({
        type: "GIFT",
        tiktokId: String(data.user?.uniqueId || ""),
        giftName: String(gift.giftName || "Gift").slice(0, 40),
        coins
    });
});

app.get("/", (req, res) => {
    res.send("NANG TIKTOK LIVE GAME ONLINE");
});

app.get("/poll", auth, (req, res) => {
    res.json({
        liveActive,
        connected,
        events: queue.splice(0, 100),
        lastError
    });
});

app.post("/live/end", auth, (req, res) => {
    liveActive = false;
    queue = [];
    res.json({ ok: true });
});

app.post("/live/start", auth, (req, res) => {
    liveActive = true;
    res.json({ ok: true });
});

app.listen(PORT, () => console.log("Bridge running:", PORT));

connection.connect().catch(err => {
    lastError = String(err?.message || err);
    console.log("TikTok connection failed:", lastError);
});
