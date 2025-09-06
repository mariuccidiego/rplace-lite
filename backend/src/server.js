import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import Redis from 'ioredis';

const app = express();
app.use(express.json());
app.use(cors()); // dev convenience: allow all origins

const PORT = process.env.PORT || 4000;
const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = Number(process.env.REDIS_PORT || 6379);
const CANVAS_SIZE = 100;

// Redis connection (with fallback to in-memory for demo)
let redis;
let pixelStore = new Map(); // Fallback in-memory store

try {
    redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT });
    redis.on('connect', () => console.log('[redis] connected'));
    redis.on('error', (err) => {
        console.error('[redis] error, falling back to in-memory store', err);
        redis = null;
    });
} catch (error) {
    console.log('[redis] not available, using in-memory store');
    redis = null;
}

// Track connected users
let connectedUsers = 0;

// Simple in-memory pixel storage functions
async function setPixel(x, y, color) {
    const key = `pixel:${x}:${y}`;
    const value = JSON.stringify({ color, timestamp: Date.now() });
    
    if (redis) {
        await redis.set(key, value);
    } else {
        pixelStore.set(key, value);
    }
}

async function getPixel(x, y) {
    const key = `pixel:${x}:${y}`;
    
    if (redis) {
        return await redis.get(key);
    } else {
        return pixelStore.get(key);
    }
}

async function getAllPixels() {
    if (redis) {
        try {
            const keys = await redis.keys('pixel:*');
            const pixels = [];
            
            for (const key of keys) {
                try {
                    // Try to get as string first
                    let data = await redis.get(key);
                    
                    // If null, maybe it's a hash, try hgetall
                    if (data === null) {
                        const hashData = await redis.hgetall(key);
                        if (hashData && hashData.color) {
                            data = JSON.stringify({
                                color: hashData.color,
                                timestamp: hashData.timestamp || Date.now()
                            });
                        }
                    }
                    
                    if (data) {
                        const pixelData = JSON.parse(data);
                        const [, x, y] = key.split(':');
                        pixels.push({
                            x: parseInt(x),
                            y: parseInt(y),
                            color: pixelData.color,
                            timestamp: pixelData.timestamp
                        });
                    }
                } catch (err) {
                    console.log(`Skipping key ${key} due to error:`, err.message);
                    // Delete corrupted key
                    await redis.del(key);
                }
            }
            return pixels;
        } catch (error) {
            console.error('Error in getAllPixels:', error);
            return [];
        }
    } else {
        const pixels = [];
        for (const [key, data] of pixelStore.entries()) {
            const pixelData = JSON.parse(data);
            const [, x, y] = key.split(':');
            pixels.push({
                x: parseInt(x),
                y: parseInt(y),
                color: pixelData.color,
                timestamp: pixelData.timestamp
            });
        }
        return pixels;
    }
}

// API Routes
app.get('/ping', (req, res) => res.json({ ok: true, message: 'pong' }));

app.post('/api/pixel', async (req, res) => {
    const { x, y, color } = req.body || {};
    
    if (!Number.isInteger(x) || !Number.isInteger(y) || typeof color !== 'string') {
        return res.status(400).json({ error: 'Invalid payload: expected {x:int, y:int, color:string}' });
    }
    
    if (x < 0 || x >= CANVAS_SIZE || y < 0 || y >= CANVAS_SIZE) {
        return res.status(400).json({ error: 'Coordinates out of bounds' });
    }
    
    await setPixel(x, y, color);
    
    console.log(`Pixel placed at (${x}, ${y}) with color ${color}`);

    // Broadcast to all WebSocket clients
    const msg = JSON.stringify({ 
        type: 'pixel', 
        x, 
        y, 
        color,
        timestamp: Date.now()
    });
    
    wss.clients.forEach((client) => {
        if (client.readyState === 1) {
            client.send(msg);
        }
    });

    return res.json({ ok: true, timestamp: Date.now() });
});

// Legacy endpoint for backward compatibility
app.post('/pixel', async (req, res) => {
    return app.handle(Object.assign(req, { url: '/api/pixel' }), res);
});

// Simple JSON-based snapshot for now (will upgrade to PNG later)
app.get('/api/snapshot.png', async (req, res) => {
    try {
        const pixels = await getAllPixels();
        
        // For now, return JSON instead of PNG (frontend can handle both)
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'public, max-age=30');
        res.json({ 
            type: 'snapshot',
            size: CANVAS_SIZE,
            pixels: pixels
        });
    } catch (error) {
        console.error('Error serving snapshot:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        connectedUsers,
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        storage: redis ? 'redis' : 'memory'
    });
});

// Start HTTP server
const server = app.listen(PORT, () => console.log(`[api] listening on :${PORT}`));

// Attach WebSocket to the same HTTP server
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
    connectedUsers++;
    console.log(`[ws] client connected (${connectedUsers} total)`);
    
    // Send welcome message with current user count
    ws.send(JSON.stringify({ 
        type: 'welcome', 
        message: 'Connected to r/place lite',
        userCount: connectedUsers
    }));
    
    // Broadcast user count update to all clients
    broadcastUserCount();
    
    // Handle incoming WebSocket messages
    ws.on('message', async (data) => {
        try {
            const message = JSON.parse(data.toString());
            await handleWebSocketMessage(ws, message);
        } catch (error) {
            console.error('Error handling WebSocket message:', error);
        }
    });
    
    ws.on('close', () => {
        connectedUsers--;
        console.log(`[ws] client disconnected (${connectedUsers} total)`);
        broadcastUserCount();
    });
    
    ws.on('error', (error) => {
        console.error('[ws] client error:', error);
    });
});

async function handleWebSocketMessage(ws, message) {
    switch (message.type) {
        case 'pixel':
            // Handle pixel placement via WebSocket
            const { x, y, color } = message;
            
            if (!Number.isInteger(x) || !Number.isInteger(y) || typeof color !== 'string') {
                ws.send(JSON.stringify({ type: 'error', message: 'Invalid pixel data' }));
                return;
            }
            
            if (x < 0 || x >= CANVAS_SIZE || y < 0 || y >= CANVAS_SIZE) {
                ws.send(JSON.stringify({ type: 'error', message: 'Coordinates out of bounds' }));
                return;
            }
            
            await setPixel(x, y, color);
            
            console.log(`Pixel placed via WebSocket at (${x}, ${y}) with color ${color}`);
            
            // Broadcast to all other clients
            const broadcastMsg = JSON.stringify({ 
                type: 'pixel', 
                x, 
                y, 
                color,
                timestamp: Date.now()
            });
            
            wss.clients.forEach((client) => {
                if (client !== ws && client.readyState === 1) {
                    client.send(broadcastMsg);
                }
            });
            
            // Confirm to sender
            ws.send(JSON.stringify({ type: 'pixelConfirm', x, y, color }));
            break;
            
        case 'ping':
            ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
            break;
            
        default:
            console.log('Unknown WebSocket message type:', message.type);
    }
}

function broadcastUserCount() {
    const message = JSON.stringify({ 
        type: 'userCount', 
        count: connectedUsers 
    });
    
    wss.clients.forEach((client) => {
        if (client.readyState === 1) {
            client.send(message);
        }
    });
}

console.log('[server] r/place lite backend started');
console.log(`[server] HTTP API: http://localhost:${PORT}`);
console.log(`[server] WebSocket: ws://localhost:${PORT}`);
console.log(`[server] Canvas size: ${CANVAS_SIZE}x${CANVAS_SIZE}`);
console.log(`[server] Storage: ${redis ? 'Redis' : 'In-Memory'}`);