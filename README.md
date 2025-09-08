# PixelBoard 🎨

A lightweight, real-time collaborative pixel art board. Build pixel murals together with friends or your community.

## Features

- **Real-time collaboration** over WebSocket
- **Zoom and pan** with smooth mouse controls
- **Configurable color palette** (16 colors by default)
- **Live user counter**
- **Docker-ready** for easy deployment

## Quick Start

```bash
git clone https://github.com/mariuccidiego/rplace-lite.git
cd rplace-lite
docker-compose up
```

Open `http://localhost:3000` and start placing pixels!

## How to Use

1. **Pick a color** from the palette
2. **Zoom/pan** with mouse wheel and dragging
3. **Click** to place a pixel
4. **See real-time updates** from other users

## Tech Stack

- **Frontend**: HTML5 Canvas + JavaScript
- **Backend**: Node.js + Express + WebSocket
- **Storage**: Redis (with in-memory fallback)
- **Deployment**: Docker Compose

## 📁 Project Structure

```
rplace-lite/
├── frontend/
│   ├── index.html          # Main UI with canvas and controls
│   ├── style.css           # Application styles
│   ├── script.js           # Canvas logic and WebSocket client
│   └── Dockerfile          # Frontend container
├── backend/
│   ├── src/
│   │   └── server.js       # Express + WebSocket server
│   ├── package.json        # Node.js dependencies
│   └── Dockerfile          # Backend container
├── docker-compose.yml      # Multi-container orchestration
└── README.md              # This file
```

## 🎮 Usage

1. **Select a color** from the palette on the left
2. **Zoom** using mouse wheel or zoom controls
3. **Pan** by dragging the canvas
4. **Place pixels** by clicking on the canvas
5. **See live updates** from other users in real-time

### Controls
- **Mouse wheel**: Zoom in/out
- **Click and drag**: Pan the canvas
- **Click**: Place a pixel
- **Color palette**: Select pixel color

## 🔧 Configuration

### Environment Variables
```env
# Backend
PORT=4000
REDIS_URL=redis://redis:6379

# Frontend
BACKEND_HTTP=http://localhost:4000
BACKEND_WS=ws://localhost:4000
```

### Canvas Settings
```javascript
const CANVAS_SIZE = 100;  // 100x100 pixel grid
const COLORS = [          // Default 16-color palette
    '#FFFFFF', '#E4E4E4', '#888888', '#222222',
    // ... more colors
];
```

## 🛠️ Development

### Adding Features
The codebase is designed to be extensible:

- **Frontend**: Modify `script.js` for UI/canvas logic
- **Backend**: Extend `server.js` for API endpoints
- **Storage**: Redis operations in `setPixel()`/`getAllPixels()`

## 📊 Performance

- **Real-time updates** with minimal latency
- **Efficient pixel storage** using Redis hashes
- **Optimized canvas rendering** with transform-based zoom
- **WebSocket broadcasting** to all connected clients

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- Inspired by Reddit's **r/place** 2017 and 2022 events
- Built with modern web technologies
- Technical insights from [Reddit Engineering's r/place 2022 blog post](https://www.reddit.com/r/RedditEng/comments/x97j2q/how_we_built_rplace_2022_conclusion/)

**Made with ❤️ by Diego Mariucci**
