// ============= CONFIGURATION =============
const CONFIG = {
    API_ENDPOINT: "http://localhost:3000/api/predict-fatigue",
    ATTENTION_DECAY_RATE: 5,
    FATIGUE_PENALTY: { critical: 25, warning: 15, noise: 5 }
};

let state = {
    attentionBudget: 100,
    activeAlerts: 0,
    suppressedAlerts: 0
};

// ============= NEURAL NETWORK ANIMATION =============
const canvas = document.getElementById('neuralCanvas');
const ctx = canvas.getContext('2d');
canvas.width = window.innerWidth;
canvas.height = window.innerHeight;

const nodes = [];
const nodeCount = 50;

for (let i = 0; i < nodeCount; i++) {
    nodes.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.5,
        vy: (Math.random() - 0.5) * 0.5
    });
}

function animateNeural() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    nodes.forEach(node => {
        node.x += node.vx;
        node.y += node.vy;
        
        if (node.x < 0 || node.x > canvas.width) node.vx *= -1;
        if (node.y < 0 || node.y > canvas.height) node.vy *= -1;
        
        ctx.beginPath();
        ctx.arc(node.x, node.y, 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(59, 130, 246, 0.5)';
        ctx.fill();
    });
    
    nodes.forEach((node, i) => {
        nodes.slice(i + 1).forEach(other => {
            const dx = node.x - other.x;
            const dy = node.y - other.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            
            if (dist < 150) {
                ctx.beginPath();
                ctx.moveTo(node.x, node.y);
                ctx.lineTo(other.x, other.y);
                ctx.strokeStyle = `rgba(59, 130, 246, ${0.2 * (1 - dist / 150)})`;
                ctx.stroke();
            }
        });
    });
    
    requestAnimationFrame(animateNeural);
}

animateNeural();

// ============= MAP INITIALIZATION =============
window.onload = function() {
    const hq = { lat: 12.9716, lng: 77.5946 };
    const map = new google.maps.Map(document.getElementById("map"), {
        zoom: 11,
        center: hq,
        styles: [
            { elementType: "geometry", stylers: [{ color: "#0a0a1f" }] },
            { elementType: "labels.text.stroke", stylers: [{ color: "#0a0a1f" }] },
            { elementType: "labels.text.fill", stylers: [{ color: "#3b82f6" }] },
            { featureType: "water", elementType: "geometry", stylers: [{ color: "#1a1a3e" }] }
        ]
    });

    const zones = [
        { loc: { lat: 12.92, lng: 77.62 }, color: "#ef4444", label: "Flood Zone" },
        { loc: { lat: 13.05, lng: 77.55 }, color: "#f97316", label: "Seismic Risk" }
    ];

    zones.forEach(z => {
        new google.maps.Circle({
            map,
            center: z.loc,
            radius: 2500,
            fillColor: z.color,
            fillOpacity: 0.25,
            strokeColor: z.color,
            strokeWeight: 2
        });
        
        new google.maps.Marker({ 
            map, 
            position: z.loc, 
            title: z.label,
            icon: {
                path: google.maps.SymbolPath.CIRCLE,
                scale: 10,
                fillColor: z.color,
                fillOpacity: 0.8,
                strokeColor: '#fff',
                strokeWeight: 2
            }
        });
    });

    updateDashboard();
    addLog("System initialized. All systems online.");
};

// ============= AI PREDICTION =============
async function getRealVertexPrediction(eventType, currentBudget) {
    const latencyEl = document.getElementById("ai-latency");
    latencyEl.innerText = "...";
    latencyEl.className = "text-yellow-400 font-mono";

    const features = {
        hours_awake: Number((24 - currentBudget / 4).toFixed(1)),
        stress_level: Math.floor(1 + Math.random() * 9),
        last_break_mins_ago: Math.floor(30 + Math.random() * 300),
        event_type: eventType
    };

    addLog(`<span class="text-cyan-400">[NETWORK]</span> → Vertex AI | Awake=${features.hours_awake}h, Stress=${features.stress_level}`);

    try {
        const start = Date.now();
        const response = await fetch(CONFIG.API_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(features)
        });

        if (!response.ok) throw new Error("Backend error");

        const data = await response.json();
        const latency = Date.now() - start;

        latencyEl.innerText = `${latency}ms`;
        latencyEl.className = "text-green-400 font-mono";
        
        document.getElementById("ai-response-time").innerText = `${latency}ms`;

        return {
            shouldSend: data.prediction === "HIGH_RISK" || eventType === "critical",
            risk: data.prediction,
            source: data.source || "Vertex AI"
        };

    } catch (err) {
        latencyEl.innerText = "OFFLINE";
        latencyEl.className = "text-red-400 font-mono";
        addLog('<span class="text-red-400">[ERROR]</span> Vertex AI unreachable → fallback mode');

        return {
            shouldSend: currentBudget > 30 || eventType === "critical",
            risk: "Fallback",
            source: "Fallback"
        };
    }
}

// ============= EVENT SIMULATION =============
async function simulateEvent(type, btn) {
    btn.classList.add("opacity-50", "scale-95");
    btn.disabled = true;

    const ai = await getRealVertexPrediction(type, state.attentionBudget);

    btn.classList.remove("opacity-50", "scale-95");
    btn.disabled = false;

    addLog(`<span class="text-purple-400">[AI DECISION]</span> ${ai.risk} | Source: ${ai.source} | Action: ${ai.shouldSend ? "SEND" : "SUPPRESS"}`);

    if (ai.shouldSend) {
        state.attentionBudget -= CONFIG.FATIGUE_PENALTY[type];
        if (state.attentionBudget < 0) state.attentionBudget = 0;
        state.activeAlerts++;

        updateDashboard();
        addAlertCard(type, ai.risk);
        sendToPhone(type, ai.risk);

        if (Notification.permission === "granted" && type !== "noise") {
            new Notification(`⚠️ GuardianFlow Alert`, {
                body: `${type.toUpperCase()}: ${ai.risk}`,
                icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="%233b82f6"/></svg>'
            });
        }
    } else {
        state.suppressedAlerts++;
        updateDashboard();
    }
}

// ============= UI HELPERS =============
function addAlertCard(type, risk) {
    const colors = {
        critical: 'from-red-500/20 to-pink-500/20 border-red-500/50 glow-red',
        warning: 'from-yellow-500/20 to-orange-500/20 border-yellow-500/50',
        noise: 'from-gray-500/20 to-gray-600/20 border-gray-500/50'
    };

    const icons = {
        critical: 'fa-bolt',
        warning: 'fa-exclamation-triangle',
        noise: 'fa-cloud-rain'
    };

    const feed = document.getElementById("alert-feed");
    
    if (feed.children[0]?.classList.contains('text-center')) {
        feed.innerHTML = '';
    }
    
    feed.insertAdjacentHTML("afterbegin", `
        <div class="alert-card glass rounded-xl p-4 bg-gradient-to-r ${colors[type]} border holographic">
            <div class="flex items-start justify-between">
                <div class="flex items-start gap-3">
                    <div class="w-10 h-10 rounded-lg bg-gradient-to-br ${type === 'critical' ? 'from-red-500 to-pink-600' : type === 'warning' ? 'from-yellow-500 to-orange-600' : 'from-gray-500 to-gray-600'} flex items-center justify-center">
                        <i class="fas ${icons[type]}"></i>
                    </div>
                    <div>
                        <div class="font-bold orbitron text-lg">${type.toUpperCase()}</div>
                        <div class="text-xs text-gray-400 mt-1">${new Date().toLocaleTimeString()}</div>
                    </div>
                </div>
                <div class="text-right">
                    <div class="text-xs font-semibold text-gray-400">AI ANALYSIS</div>
                    <div class="font-bold orbitron ${risk === 'HIGH_RISK' ? 'text-red-400' : 'text-green-400'}">${risk}</div>
                </div>
            </div>
        </div>
    `);
}

function sendToPhone(type, risk) {
    const screen = document.getElementById("phone-screen");
    const colors = {
        critical: 'bg-red-500/20 border-red-500',
        warning: 'bg-yellow-500/20 border-yellow-500',
        noise: 'bg-gray-500/20 border-gray-500'
    };
    
    screen.insertAdjacentHTML("beforeend", `
        <div class="glass rounded-lg p-3 ${colors[type]} border-l-4 text-xs animate-pulse">
            <div class="font-bold">${type.toUpperCase()}</div>
            <div class="text-gray-400 mt-1">Risk: ${risk}</div>
            <div class="text-gray-500 text-[10px] mt-1">${new Date().toLocaleTimeString()}</div>
        </div>
    `);
    screen.scrollTop = screen.scrollHeight;
}

function addLog(msg) {
    const log = document.getElementById("system-log");
    const li = document.createElement("li");
    li.innerHTML = `<span class="text-blue-400">[${new Date().toLocaleTimeString()}]</span> ${msg}`;
    log.prepend(li);
    
    if (log.children.length > 50) {
        log.removeChild(log.lastChild);
    }
}

function updateDashboard() {
    document.getElementById("active-alerts-count").innerText = state.activeAlerts;
    document.getElementById("suppressed-count").innerText = state.suppressedAlerts;

    const bar = document.getElementById("attention-bar");
    const text = document.getElementById("budget-text");

    bar.style.width = `${state.attentionBudget}%`;
    text.innerText = `${state.attentionBudget}%`;
    
    // Update color based on budget
    if (state.attentionBudget > 60) {
        text.className = "text-xl font-bold orbitron text-green-400";
    } else if (state.attentionBudget > 30) {
        text.className = "text-xl font-bold orbitron text-yellow-400";
    } else {
        text.className = "text-xl font-bold orbitron text-red-400";
    }
}

// ============= AUTO RECOVERY =============
setInterval(() => {
    if (state.attentionBudget < 100) {
        state.attentionBudget = Math.min(100, state.attentionBudget + CONFIG.ATTENTION_DECAY_RATE);
        updateDashboard();
    }
}, 10000);

// ============= REQUEST NOTIFICATION PERMISSION =============
if ("Notification" in window && Notification.permission !== "granted") {
    Notification.requestPermission();
}

// ============= RESIZE CANVAS =============
window.addEventListener('resize', () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
});