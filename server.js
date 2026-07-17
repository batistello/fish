const express = require('express');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const JWT_SECRET = 'sua_chave_secreta_aqui_mude_se_quiser';
let db;

(async () => {
    db = await open({ filename: './database.db', driver: sqlite3.Database });
    await db.exec(`
        CREATE TABLE IF NOT EXISTS players (name TEXT PRIMARY KEY, equipment TEXT, pos_x INTEGER DEFAULT 0, pos_y INTEGER DEFAULT 0, target_quadrant INTEGER DEFAULT 1, target_x INTEGER DEFAULT 400, target_y INTEGER DEFAULT 170, last_fish_check INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS buckets (name TEXT PRIMARY KEY, fish_count INTEGER DEFAULT 0);
    `);
    try { await db.run('ALTER TABLE players ADD COLUMN target_x INTEGER DEFAULT 400'); } catch(e) {}
    try { await db.run('ALTER TABLE players ADD COLUMN target_y INTEGER DEFAULT 170'); } catch(e) {}
    try { await db.run('ALTER TABLE players ADD COLUMN last_fish_check INTEGER DEFAULT 0'); } catch(e) {}
    
    setInterval(async () => {
        const players = await db.all('SELECT * FROM players');
        const agora = Date.now();
        for (const p of players) {
            if (agora - p.last_fish_check >= 8000 && p.target_y >= 120 && p.target_y <= 280) {
                if (Math.random() < 0.35) {
                    await db.run('UPDATE buckets SET fish_count = fish_count + 1 WHERE name = ?', [p.name]);
                }
                await db.run('UPDATE players SET last_fish_check = ? WHERE name = ?', [agora, p.name]);
            }
        }
    }, 5000);
})();

app.post('/api/login', async (req, res) => {
    const { name } = req.body;
    await db.run('INSERT OR IGNORE INTO buckets (name, fish_count) VALUES (?, 0)', [name]);
    const token = jwt.sign({ name }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, name });
});

app.post('/api/join', (req, res, next) => {
    const token = req.headers['authorization']?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Acesso negado' });
    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ error: 'Token inválido' });
        req.user = user; next();
    });
}, async (req, res) => {
    const { equipment, pos_x, pos_y, target_quadrant, target_x, target_y } = req.body;
    await db.run('REPLACE INTO players (name, equipment, pos_x, pos_y, target_quadrant, target_x, target_y, last_fish_check) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', 
        [req.user.name, equipment, pos_x, pos_y, target_quadrant, target_x, target_y, Date.now()]);
    res.json({ success: true });
});

app.get('/api/map', async (req, res) => res.json(await db.all('SELECT * FROM players')));
app.get('/api/player/:name', async (req, res) => res.json(await db.get('SELECT p.*, b.fish_count FROM players p LEFT JOIN buckets b ON p.name = b.name WHERE p.name = ?', [req.params.name]) || {}));
app.get('/api/ranking', async (req, res) => res.json(await db.all('SELECT name, fish_count FROM buckets ORDER BY fish_count DESC LIMIT 10')));

app.listen(3000, () => console.log('Servidor rodando na porta 3000'));
