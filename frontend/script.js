// Configuration
const BACKEND_HTTP = 'http://localhost:4000';
const BACKEND_WS = 'ws://localhost:4000';
const CANVAS_SIZE = 100;

// Color palette - 16 colors like original r/place
const COLORS = [
    '#FFFFFF', '#E4E4E4', '#888888', '#222222',
    '#FFA7D1', '#E50000', '#E59500', '#A06A42',
    '#E5D900', '#94E044', '#02BE01', '#00D3DD',
    '#0083C7', '#0000EA', '#CF6EE4', '#820080'
];

// App state
class RPlaceApp {
    constructor() {
        this.scale = 1;
        this.offsetX = 0;
        this.offsetY = 0;
        this.selectedColor = COLORS[0];
        this.isDragging = false;
        this.hasDragged = false; // track if drag occurred to suppress click
        this.clickSuppressUntil = 0; // timestamp until which clicks are ignored
        this.mouseDownPos = { x: 0, y: 0 }; // screen coords at mousedown
        this.lastMousePos = { x: 0, y: 0 };
        this.ws = null;
        this.userCount = 0;

        this.init();
    }

    init() {
        this.setupElements();
        this.setupCanvas();
        this.setupEventListeners();
        this.setupColorPalette();
        this.connectWebSocket();
        this.loadInitialImage();
        this.centerCanvas();
    }

    setupElements() {
        this.statusEl = document.getElementById('status');
        this.canvas = document.getElementById('board');
        this.ctx = this.canvas.getContext('2d');
        this.canvasContainer = document.getElementById('canvas-container');
        this.pixelCursor = document.getElementById('pixel-cursor');
        this.coordinatesEl = document.getElementById('coordinates');
        this.zoomLevelEl = document.getElementById('zoom-level');
        this.selectedColorSwatch = document.getElementById('selected-color-swatch');
        this.userCountEl = document.getElementById('user-count');
        this.customColorInput = document.getElementById('custom-color');
        this.customColorHex = document.getElementById('custom-color-hex');
    }

    setupCanvas() {
        // Set initial canvas style
        this.updateCanvasTransform();

        // Create initial white canvas
        this.ctx.fillStyle = '#FFFFFF';
        this.ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

        // Add some initial pattern for testing
        this.createInitialPattern();
    }

    createInitialPattern() {
        // Create a simple grid pattern for visual reference
        this.ctx.strokeStyle = '#f0f0f0';
        this.ctx.lineWidth = 1;

        for (let i = 0; i <= CANVAS_SIZE; i += 100) {
            this.ctx.beginPath();
            this.ctx.moveTo(i, 0);
            this.ctx.lineTo(i, CANVAS_SIZE);
            this.ctx.stroke();

            this.ctx.beginPath();
            this.ctx.moveTo(0, i);
            this.ctx.lineTo(CANVAS_SIZE, i);
            this.ctx.stroke();
        }
    }

    setupColorPalette() {
        const palette = document.getElementById('color-palette');
        COLORS.forEach((color, index) => {
            const btn = document.createElement('div');
            btn.className = 'color-btn';
            btn.style.backgroundColor = color;
            // A11y
            btn.setAttribute('role', 'button');
            btn.tabIndex = 0;
            btn.setAttribute('aria-label', `Color ${index + 1}: ${color}`);
            btn.addEventListener('click', () => this.selectColor(color, btn));
            btn.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    this.selectColor(color, btn);
                }
            });

            if (index === 0) {
                btn.classList.add('selected');
            }

            palette.appendChild(btn);
        });

        // Initialize selected swatch color
        if (this.selectedColorSwatch) {
            this.selectedColorSwatch.style.backgroundColor = this.selectedColor;
        }
        // Initialize custom inputs to selected color
        if (this.customColorInput) this.customColorInput.value = this.selectedColor;
        if (this.customColorHex) this.customColorHex.value = this.selectedColor;
    }

    selectColor(color, btn) {
        const hex = this.normalizeHex(color) || color;
        this.selectedColor = hex;

        // Update UI
        document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('selected'));
        if (btn && btn.classList && typeof btn.classList.add === 'function') {
            btn.classList.add('selected');
        }
        if (this.selectedColorSwatch) {
            this.selectedColorSwatch.style.backgroundColor = hex;
        }
        // Sync custom inputs
        if (this.customColorInput) this.customColorInput.value = hex;
        if (this.customColorHex) this.customColorHex.value = hex;

        // Update cursor color
        this.pixelCursor.style.borderColor = hex;
    }

    normalizeHex(value) {
        if (!value) return null;
        let v = String(value).trim();
        if (v[0] !== '#') v = '#' + v;
        v = v.toUpperCase();
        const hex3 = /^#([0-9A-F]{3})$/;
        const hex6 = /^#([0-9A-F]{6})$/;
        if (hex3.test(v)) {
            const r = v[1], g = v[2], b = v[3];
            return `#${r}${r}${g}${g}${b}${b}`;
        }
        if (hex6.test(v)) return v;
        return null;
    }

    setupEventListeners() {
        // Mouse events for canvas interaction
        this.canvasContainer.addEventListener('mousedown', (e) => this.handleMouseDown(e));
        this.canvasContainer.addEventListener('mousemove', (e) => this.handleMouseMove(e));
        this.canvasContainer.addEventListener('mouseup', (e) => this.handleMouseUp(e));
        // If mouse leaves while dragging, stop dragging and trigger suppression
        this.canvasContainer.addEventListener('mouseleave', (e) => this.handleMouseLeave(e));
        this.canvasContainer.addEventListener('wheel', (e) => this.handleWheel(e));
        this.canvasContainer.addEventListener('click', (e) => this.handleClick(e));

        // Zoom controls
        document.getElementById('zoom-in').addEventListener('click', () => this.zoomIn());
        document.getElementById('zoom-out').addEventListener('click', () => this.zoomOut());
        document.getElementById('reset-view').addEventListener('click', () => this.resetView());

        // Prevent context menu
        this.canvasContainer.addEventListener('contextmenu', (e) => e.preventDefault());

        // Custom color handlers
        if (this.customColorInput) {
            this.customColorInput.addEventListener('input', () => {
                const color = this.normalizeHex(this.customColorInput.value);
                if (color) {
                    if (this.customColorHex) this.customColorHex.value = color;
                    this.selectColor(color);
                }
            });
        }
        if (this.customColorHex) {
            this.customColorHex.addEventListener('input', () => {
                const color = this.normalizeHex(this.customColorHex.value);
                if (color) {
                    if (this.customColorInput) this.customColorInput.value = color;
                    this.selectColor(color);
                }
            });
            this.customColorHex.addEventListener('blur', () => {
                const color = this.normalizeHex(this.customColorHex.value);
                if (color) this.customColorHex.value = color;
            });
        }
    }

    handleMouseDown(e) {
        if (e.button === 0) { // Left click
            this.isDragging = true;
            this.hasDragged = false;
            this.mouseDownPos = { x: e.clientX, y: e.clientY };
            this.lastMousePos = { x: e.clientX, y: e.clientY };
            this.canvasContainer.classList.add('dragging');
        }
    }

    handleMouseMove(e) {
        const rect = this.canvasContainer.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        if (this.isDragging) {
            // Pan the canvas
            const deltaX = e.clientX - this.lastMousePos.x;
            const deltaY = e.clientY - this.lastMousePos.y;

            this.offsetX += deltaX;
            this.offsetY += deltaY;

            this.updateCanvasTransform();
            this.lastMousePos = { x: e.clientX, y: e.clientY };

            // Mark as dragged if movement exceeds small threshold
            const totalDx = e.clientX - this.mouseDownPos.x;
            const totalDy = e.clientY - this.mouseDownPos.y;
            const DRAG_CLICK_THRESHOLD = 4; // pixels
            if (Math.abs(totalDx) > DRAG_CLICK_THRESHOLD || Math.abs(totalDy) > DRAG_CLICK_THRESHOLD) {
                this.hasDragged = true;
            }
        }

        // Update pixel cursor and coordinates
        this.updatePixelCursor(mouseX, mouseY);
        this.updateCoordinates(mouseX, mouseY);
    }

    handleMouseUp(e) {
        this.isDragging = false;
        this.canvasContainer.classList.remove('dragging');
        // After a drag, suppress clicks briefly to avoid accidental placements
        if (this.hasDragged) {
            const POST_DRAG_CLICK_SUPPRESS_MS = 220;
            this.clickSuppressUntil = performance.now() + POST_DRAG_CLICK_SUPPRESS_MS;
        }
        // Reset drag flag so future clicks aren't blocked beyond the suppression window
        this.hasDragged = false;
    }

    handleMouseLeave(e) {
        if (this.isDragging) {
            this.isDragging = false;
            this.canvasContainer.classList.remove('dragging');
            if (this.hasDragged) {
                const POST_DRAG_CLICK_SUPPRESS_MS = 220;
                this.clickSuppressUntil = performance.now() + POST_DRAG_CLICK_SUPPRESS_MS;
            }
            this.hasDragged = false;
        }
    }

    handleWheel(e) {
        e.preventDefault();

        const rect = this.canvasContainer.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const delta = e.deltaY > 0 ? 0.9 : 1.1;
        const newScale = Math.max(0.1, Math.min(50, this.scale * delta));

        // Zoom towards mouse position
        const worldX = (mouseX - this.offsetX) / this.scale;
        const worldY = (mouseY - this.offsetY) / this.scale;

        this.scale = newScale;
        this.offsetX = mouseX - worldX * this.scale;
        this.offsetY = mouseY - worldY * this.scale;

        this.updateCanvasTransform();
        this.updateZoomLevel();
    }

    handleClick(e) {
        // Suppress click if we're within the post-drag window
        const now = performance.now();
        if (!this.isDragging && now >= this.clickSuppressUntil) {
            const rect = this.canvasContainer.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;

            const pixelCoords = this.getPixelCoordinates(mouseX, mouseY);
            if (this.isValidPixel(pixelCoords.x, pixelCoords.y)) {
                this.placePixel(pixelCoords.x, pixelCoords.y, this.selectedColor);
            }
        }
    }

    getPixelCoordinates(mouseX, mouseY) {
        const worldX = (mouseX - this.offsetX) / this.scale;
        const worldY = (mouseY - this.offsetY) / this.scale;

        return {
            x: Math.floor(worldX),
            y: Math.floor(worldY)
        };
    }

    isValidPixel(x, y) {
        return x >= 0 && x < CANVAS_SIZE && y >= 0 && y < CANVAS_SIZE;
    }

    updatePixelCursor(mouseX, mouseY) {
        const pixelCoords = this.getPixelCoordinates(mouseX, mouseY);

        if (this.isValidPixel(pixelCoords.x, pixelCoords.y)) {

            const pixelSize = this.scale;
            const left = this.offsetX + (pixelCoords.x * pixelSize);
            const top = this.offsetY + (pixelCoords.y * pixelSize);

            this.pixelCursor.style.left = `${left}px`;
            this.pixelCursor.style.top = `${top}px`;
            this.pixelCursor.style.width = `${pixelSize}px`;
            this.pixelCursor.style.height = `${pixelSize}px`;
            this.pixelCursor.style.display = 'block';
        } else {
            this.pixelCursor.style.display = 'none';
        }
    }

    updateCoordinates(mouseX, mouseY) {
        const pixelCoords = this.getPixelCoordinates(mouseX, mouseY);
        const xCoordShow = this.isValidPixel(pixelCoords.x, pixelCoords.y) ? pixelCoords.x : '-';
        const yCoordShow = this.isValidPixel(pixelCoords.x, pixelCoords.y) ? pixelCoords.y : '-';
        this.coordinatesEl.textContent = `Pixel: (${xCoordShow}, ${yCoordShow})`;
    }

    updateCanvasTransform() {
        this.canvas.style.transform = `translate(${this.offsetX}px, ${this.offsetY}px) scale(${this.scale})`;
        this.canvas.style.transformOrigin = '0 0';
    }

    updateZoomLevel() {
        if (this.zoomLevelEl) {
            this.zoomLevelEl.textContent = `${this.scale.toFixed(1)}x`;
        }
    }

    zoomIn() {
        this.scale = Math.min(50, this.scale * 1.5);
        this.updateCanvasTransform();
        this.updateZoomLevel();
    }

    zoomOut() {
        this.scale = Math.max(0.1, this.scale / 1.5);
        this.updateCanvasTransform();
        this.updateZoomLevel();
    }

    resetView() {
        this.centerCanvas();
        this.updateCanvasTransform();
        this.updateZoomLevel();
    }

    centerCanvas() {
        const containerRect = this.canvasContainer.getBoundingClientRect();
        this.scale = Math.min(containerRect.width / CANVAS_SIZE, containerRect.height / CANVAS_SIZE) * 0.8;
        this.offsetX = (containerRect.width - CANVAS_SIZE * this.scale) / 2;
        this.offsetY = (containerRect.height - CANVAS_SIZE * this.scale) / 2;
        this.updateCanvasTransform();
        this.updateZoomLevel();
    }

    // Pixel manipulation
    placePixel(x, y, color) {
        console.log(`Placing pixel at (${x}, ${y}) with color ${color}`);

        // Immediately update local canvas
        this.drawPixel(x, y, color);

        // Send to backend
        this.sendPixelUpdate(x, y, color);
    }

    drawPixel(x, y, color) {
        this.ctx.fillStyle = color;
        this.ctx.fillRect(x, y, 1, 1);
    }

    sendPixelUpdate(x, y, color) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({
                type: 'pixel',
                x: x,
                y: y,
                color: color
            }));
        } else {
            // Fallback to HTTP
            fetch(`${BACKEND_HTTP}/api/pixel`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ x, y, color })
            }).catch(err => console.error('Failed to send pixel:', err));
        }
    }

    // WebSocket management
    connectWebSocket() {
        console.log('Connecting to WebSocket...');
        this.ws = new WebSocket(BACKEND_WS);

        this.ws.onopen = () => {
            console.log('[WebSocket] Connected');
            this.setStatus('Connected', 'green');
        };

        this.ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                this.handleWebSocketMessage(data);
            } catch (error) {
                console.error('Failed to parse WebSocket message:', error);
            }
        };

        this.ws.onclose = () => {
            console.log('[WebSocket] Disconnected');
            this.setStatus('Disconnected', 'red');

            // Attempt to reconnect after 3 seconds
            setTimeout(() => this.connectWebSocket(), 3000);
        };

        this.ws.onerror = (error) => {
            console.error('[WebSocket] Error:', error);
            this.setStatus('Connection Error', 'red');
        };
    }

    handleWebSocketMessage(data) {
        switch (data.type) {
            case 'pixel':
                // Another user placed a pixel
                if (data.x !== undefined && data.y !== undefined && data.color) {
                    this.drawPixel(data.x, data.y, data.color);
                }
                break;

            case 'delta':
                // Multiple pixel updates
                if (data.pixels && Array.isArray(data.pixels)) {
                    data.pixels.forEach(pixel => {
                        this.drawPixel(pixel.x, pixel.y, pixel.color);
                    });
                }
                break;

            case 'userCount':
                this.userCount = data.count || 0;
                this.userCountEl.textContent = this.userCount;
                break;

            case 'snapshot':
                // Full board update (if implemented)
                if (data.imageUrl) {
                    this.loadImageFromUrl(data.imageUrl);
                }
                break;
        }
    }

    loadInitialImage() {
        // Try to load initial state from backend
        fetch(`${BACKEND_HTTP}/api/snapshot.png`)
            .then(response => {
                if (response.ok) {
                    const contentType = response.headers.get('content-type');
                    if (contentType && contentType.includes('application/json')) {
                        // Handle JSON snapshot
                        return response.json();
                    } else {
                        // Handle PNG snapshot
                        return response.blob();
                    }
                }
                throw new Error('No snapshot available');
            })
            .then(data => {
                if (data instanceof Blob) {
                    // PNG blob
                    const img = new Image();
                    img.onload = () => {
                        this.ctx.drawImage(img, 0, 0);
                    };
                    img.src = URL.createObjectURL(data);
                } else if (data.type === 'snapshot') {
                    // JSON snapshot
                    console.log(`Loading ${data.pixels.length} pixels from JSON snapshot`);
                    data.pixels.forEach(pixel => {
                        this.drawPixel(pixel.x, pixel.y, pixel.color);
                    });
                }
                this.setStatus('Ready', 'green');
            })
            .catch(error => {
                console.log('No initial snapshot, starting with blank canvas');
                this.setStatus('Ready', 'green');
            });
    }

    loadImageFromUrl(url) {
        const img = new Image();
        img.onload = () => {
            this.ctx.drawImage(img, 0, 0);
        };
        img.src = url;
    }

    setStatus(message, color = 'white') {
        this.statusEl.textContent = message;
        this.statusEl.style.color = color;
    }
}

// Initialize the app when the page loads
document.addEventListener('DOMContentLoaded', () => {
    window.rplaceApp = new RPlaceApp();
});

// Test backend connectivity
fetch(`${BACKEND_HTTP}/ping`)
    .then(r => r.json())
    .then(d => {
        console.log(`Backend available: ${d.message}`);
    })
    .catch(() => {
        console.warn('Backend not available, running in offline mode');
    });