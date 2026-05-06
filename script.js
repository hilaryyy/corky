const { ipcRenderer } = require("electron");

// --- 1. ELEMENTS & AUDIO ---
const clickSound = new Audio('./assets/click.mp3');
const snipSound = new Audio('./assets/snip.mp3');
const corkboard = document.querySelector('.corkboard');
const addControls = document.querySelector('.add-controls');
const editControls = document.querySelector('.edit-controls');
const quitBtn = document.querySelector('.quit');
const clearBtn = document.querySelector('.clear-btn');
const svg = document.getElementById('connection-svg');

const severBtn = document.createElement('button');
severBtn.innerText = 'sever connection';
severBtn.classList.add('sever-btn');
severBtn.style.display = 'none';
severBtn.style.color = '#000';
editControls.parentElement.appendChild(severBtn);

// Menus & Modals
const todoMenu = document.getElementById('todo-menu');
const editColorMenu = document.getElementById('edit-color-menu');
const editPinMenu = document.getElementById('edit-pin-menu');
const imageMenu = document.getElementById('image-menu');
const sizeModal = document.getElementById('image-size-modal');

// Buttons
const addTodoBtn = document.querySelector('.add-todo');
const editColorBtn = document.querySelector('.edit-color');
const editPinBtn = document.querySelector('.edit-pin'); 
const addImageBtn = document.querySelector('.add-image');
const makeConnectionBtn = document.querySelector('.make-connection');
const uploadBtn = document.querySelector('.upload-btn');
const deleteBtn = document.querySelector('.delete-note');
const cancelModal = document.getElementById('cancel-modal');

// Inputs
const imageInput = document.getElementById('image-input');

// --- 2. STATE ---
let selectedNote = null;
let isInitialLoad = true; 
let isConnecting = false;
let connections = [];
let pendingImageSrc = null;
let selectedLine = null;
let topZ = 100;

// --- 3. UTILITIES ---
function playClickSound() {
    clickSound.pause();
    clickSound.currentTime = 0;
    clickSound.play();
}


function generateUID(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

function updateConnectionBtnVisibility() {
    const notes = document.querySelectorAll('.note');
    const noteCount = notes.length;
    
    if (noteCount < 2) {
        makeConnectionBtn.style.display = 'none';
        return;
    }

    if (noteCount === 2) {
        const id1 = notes[0].getAttribute('data-id');
        const id2 = notes[1].getAttribute('data-id');
        
        const alreadyConnected = connections.some(conn => {
            const sId = conn.source.getAttribute('data-id');
            const tId = conn.target.getAttribute('data-id');
            return (sId === id1 && tId === id2) || (sId === id2 && tId === id1);
        });

        makeConnectionBtn.style.display = alreadyConnected ? 'none' : 'inline-block';
    } else {
        makeConnectionBtn.style.display = 'inline-block';
    }
}

// --- 4. DATA PERSISTENCE ---
// --- 4. DATA PERSISTENCE ---
function saveCorkyData() {
    if (isInitialLoad) return; 

    const notes = [];
    document.querySelectorAll('.note').forEach((note) => {
        // Specifically look for the element with the 'pushpin' class
        const pin = note.querySelector('.pushpin');
        const textarea = note.querySelector('textarea');
        
        // Target the image content specifically, excluding the pushpin
        const mainImg = note.querySelector('img:not(.pushpin)');

        notes.push({
            id: note.getAttribute('data-id'),
            content: textarea ? textarea.value : '',
            // If it's an image note, we save the src of the main image
            imageSrc: note.classList.contains('image-note') && mainImg ? mainImg.src : null,
            x: note.style.left,
            y: note.style.top,
            rotation: note.style.transform,
            color: note.style.backgroundColor,
            sizeClass: note.classList.contains('small') ? 'small' : (note.classList.contains('large') ? 'large' : 'medium'),
            // CRITICAL: Ensure these are captured
            pinType: pin ? pin.getAttribute('data-type') : null,
            pinLeft: pin ? pin.style.left : '50%',
            pinTop: pin ? pin.style.top : '-15px'
        });
    });

    const savedConnections = connections.map(conn => ({
        sourceId: conn.source.getAttribute('data-id'),
        targetId: conn.target.getAttribute('data-id')
    }));

    localStorage.setItem('corky-data', JSON.stringify({ notes, savedConnections }));
}

// --- 5. RENDERING ---
function renderNoteBase(el, x, y, color, sizeClass, id, rotation = null) {
    el.classList.add('note', sizeClass);
    el.style.left = x;
    el.style.top = y;

    el.style.transform = rotation || "rotate(0deg)";

    if (color) el.style.backgroundColor = color;
    el.setAttribute('data-id', id || generateUID('note'));

    el.addEventListener('mousedown', (e) => {
        el.style.zIndex = ++topZ;
        if (e.target.tagName === 'TEXTAREA' || e.target.classList.contains('pushpin')) return;
        playClickSound();

        if (isConnecting && selectedNote && selectedNote !== el) {
            createConnection(selectedNote, el);
            stopConnecting();
            return;
        }

        if (selectedNote) selectedNote.classList.remove('selected');
        selectedNote = el;
        el.classList.add('selected');

        severBtn.style.display = 'none';
        selectedLine = null;
        
        addControls.classList.add('hidden');
        editControls.classList.add('active');

        // UPDATED: Central visibility check
        updateConnectionBtnVisibility();
        editColorBtn.style.display = el.classList.contains('image-note') ? 'none' : 'block';
    });

    corkboard.appendChild(el);
    makeElementDraggable(el);
    makeElementRotatable(el);
}

function renderNote(content = '', x = '150px', y = '150px', sizeClass = 'medium', color = '#fff9c4', pinType = null, pinLeft = '50%', pinTop = '-15px', id = null, rotation = null) {
    const note = document.createElement('div');
    const textarea = document.createElement('textarea');

    textarea.placeholder = "write a note...";
    textarea.value = content;
    textarea.addEventListener('input', saveCorkyData);
    note.appendChild(textarea);
    
    renderNoteBase(note, x, y, color, sizeClass, id, rotation);
    
    // If a pin is specified (like during load), apply it
    if (pinType) {
        applyPin(pinType, pinLeft, pinTop, note);
    } else {
        // If it's a brand new note, save the initial state
        saveCorkyData();
    }
}

function renderImageNote(src, x, y, sizeClass = 'medium', id = null, rotation = null) {
    const note = document.createElement('div');
    note.classList.add('image-note');
    const img = document.createElement('img');
    img.src = src;
    img.style.width = "100%";
    note.appendChild(img);
    
    renderNoteBase(note, x, y, '#fff', sizeClass, id, rotation);
    
    // Only save if it's a brand new note (not during initial load)
    if (!isInitialLoad) {
        saveCorkyData();
    }
    
    return note; // CRITICAL: This allows applyPin to find the note
}

// --- 6. DRAG / PIN / CONNECTION LOGIC ---
function makeElementDraggable(el) {
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
    el.onmousedown = function(e) {
        if (e.target.tagName === 'TEXTAREA' || isConnecting) return;
        
        if (e.target.classList.contains('pushpin')) {
            const pin = e.target;
            const noteRect = el.getBoundingClientRect();
            document.onmousemove = (moveE) => {
                pin.style.left = (moveE.clientX - noteRect.left) + "px";
                pin.style.top = (moveE.clientY - noteRect.top) + "px";
            };
            document.onmouseup = () => {
                document.onmousemove = null;
                saveCorkyData();
            };
            return;
        }

        e.preventDefault();
        pos3 = e.clientX;
        pos4 = e.clientY;
        document.onmousemove = (e) => {
            pos1 = pos3 - e.clientX;
            pos2 = pos4 - e.clientY;
            pos3 = e.clientX;
            pos4 = e.clientY;

            let newTop = el.offsetTop - pos2;
            let newLeft = el.offsetLeft - pos1;

            const boardRect = corkboard.getBoundingClientRect();
            
            // --- REWIRED BOUNDARY LOGIC ---
            // Instead of stopping at 0 or the board height, we allow a "buffer".
            // "50" means 50 pixels of the note must stay on the board.
            const visibilityBuffer = 50; 

            // Vertical Boundary (allowing it to go further down)
            if (newTop < -el.offsetHeight + visibilityBuffer) {
                newTop = -el.offsetHeight + visibilityBuffer;
            }
            // This line specifically lets the note "sink" further into the bottom edge
            if (newTop > boardRect.height - visibilityBuffer) {
                newTop = boardRect.height - visibilityBuffer;
            }

            // Horizontal Boundary
            if (newLeft < -el.offsetWidth + visibilityBuffer) {
                newLeft = -el.offsetWidth + visibilityBuffer;
            }
            if (newLeft > boardRect.width - visibilityBuffer) {
                newLeft = boardRect.width - visibilityBuffer;
            }

            el.style.top = newTop + "px";
            el.style.left = newLeft + "px";
            
            updateLinePositions();
        };
        document.onmouseup = () => {
            document.onmousemove = null;
            document.onmouseup = null;
            saveCorkyData();
        };
    };
}

function makeElementRotatable(el) {
    const zone = document.createElement('div');
    zone.classList.add('rotate-zone');
    el.appendChild(zone);

    zone.onmousedown = function(e) {
        e.preventDefault();
        e.stopPropagation(); // Stops the selection/drag logic from interfering

        const rect = el.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        const onMouseMove = (moveE) => {
            // Use requestAnimationFrame for smooth, real-time updates
            window.requestAnimationFrame(() => {
                const deltaX = moveE.clientX - centerX;
                const deltaY = moveE.clientY - centerY;
                const radians = Math.atan2(deltaY, deltaX);
                let degrees = radians * (180 / Math.PI);

                // Update rotation
                el.style.transform = `rotate(${degrees + 45}deg)`;
                
                // Force lines to follow
                updateLinePositions();
            });
        };

        const onMouseUp = () => {
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            saveCorkyData(); // Save final position
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    };
}


function applyPin(type, left = null, top = null, targetNote = selectedNote) {
    if (!targetNote) return;

    const oldPin = targetNote.querySelector('.pushpin');
    if (oldPin) oldPin.remove();

    const pinImg = document.createElement('img');
    pinImg.src = `./assets/${type}.png`;
    pinImg.classList.add('pushpin');
    pinImg.setAttribute('data-type', type);

    // --- Dynamic Positioning Logic ---
    if (type === 'star') {
        // Stars stay higher up on bigger notes
        if (targetNote.classList.contains('medium') || targetNote.classList.contains('large')) {
            pinImg.style.top = top || '-25px';
        } else {
            pinImg.style.top = top || '-10px';
        }
        pinImg.style.left = left || '90%';
        
    } else if (type === 'paperclip') {
        // Fixed: Paperclips moved further down to look more natural
        // -5px for small, -15px for medium/large (adjust these values to your liking)
        if (targetNote.classList.contains('medium') || targetNote.classList.contains('large')) {
            pinImg.style.top = top || '-10px'; 
        } else {
            pinImg.style.top = top || '-10px';
        }
        pinImg.style.left = left || '90%';

    } else if (type === 'clip') {
        if (targetNote.classList.contains('small')) {
            pinImg.style.top = top || '-15px';
        } else {
            pinImg.style.top = top || '-30px';
        }
        pinImg.style.left = left || '50%';
        
    } else {
        // Standard pushpins
        pinImg.style.left = left || '50%';
        pinImg.style.top = top || '-15px';
    }

    targetNote.appendChild(pinImg);

    clickSound.currentTime = 0;
    clickSound.play();

    saveCorkyData();
}

function createConnection(source, target) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("class", "connection-line");
    
    line.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        playClickSound();
        
        // Deselect previous note
        if (selectedNote) selectedNote.classList.remove('selected');
        selectedNote = null;
        
        // Deselect previous line
        if (selectedLine) selectedLine.classList.remove('selected-line');
        
        // Select this line
        selectedLine = line;
        line.classList.add('selected-line'); // This triggers the glow CSS

        // Show UI for severing
        addControls.classList.add('hidden');
        editControls.classList.remove('active');
        severBtn.style.display = 'block';
    });

    svg.appendChild(line);
    const conn = { source, target, element: line };
    connections.push(conn);
    
    updateLinePositions();
    updateConnectionBtnVisibility();
    saveCorkyData();
}

function updateLinePositions() {
    const boardRect = corkboard.getBoundingClientRect();
    connections.forEach(conn => {
        const r1 = conn.source.getBoundingClientRect();
        const r2 = conn.target.getBoundingClientRect();

        conn.element.setAttribute("x1", r1.left - boardRect.left + r1.width / 2);
        conn.element.setAttribute("y1", r1.top - boardRect.top + r1.height / 2);
        conn.element.setAttribute("x2", r2.left - boardRect.left + r2.width / 2);
        conn.element.setAttribute("y2", r2.top - boardRect.top + r2.height / 2);
    });
}

function stopConnecting() {
    isConnecting = false;
    makeConnectionBtn.style.color = '#000';
    makeConnectionBtn.innerText = "connect";
}

// --- 7. EVENT LISTENERS ---

[addTodoBtn, editColorBtn, editPinBtn, addImageBtn].forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        playClickSound();
        let target;
        if (btn === addTodoBtn) target = todoMenu;
        else if (btn === editColorBtn) target = editColorMenu;
        else if (btn === editPinBtn) target = editPinMenu;
        else if (btn === addImageBtn) target = imageMenu;

        const isOpen = target.classList.toggle('show-panel');
        [addTodoBtn, editColorBtn, editPinBtn, addImageBtn].forEach(b => b.style.color = '#000');
        if (isOpen) btn.style.color = '#8b4513';
        document.querySelectorAll('.dropdown-content').forEach(m => { if (m !== target) m.classList.remove('show-panel'); });
    });
});

document.querySelectorAll('.size-btn').forEach(btn => {
    btn.onclick = () => {
        const size = btn.classList.contains('small') ? 'small' : (btn.classList.contains('large') ? 'large' : 'medium');
        renderNote('', '150px', '150px', size);
        todoMenu.classList.remove('show-panel');
        addTodoBtn.style.color = '#000';
    };
});

document.querySelectorAll('.color-btn').forEach(btn => {
    btn.onclick = () => { if (selectedNote) { selectedNote.style.backgroundColor = btn.getAttribute('data-color'); saveCorkyData(); }};
});

document.querySelectorAll('.pin-btn').forEach(btn => {
    btn.onclick = () => applyPin(btn.getAttribute('data-pin'));
});

uploadBtn.onclick = () => imageInput.click();
imageInput.onchange = (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
            pendingImageSrc = event.target.result;
            imageMenu.classList.remove('show-panel');
            addImageBtn.style.color = '#000';
            sizeModal.classList.remove('hidden');
        };
        reader.readAsDataURL(file);
    }
};

document.querySelectorAll('.img-size-btn').forEach(btn => {
    btn.onclick = () => {
        renderImageNote(pendingImageSrc, '150px', '150px', btn.getAttribute('data-size'));
        sizeModal.classList.add('hidden');
    };
});
cancelModal.onclick = () => sizeModal.classList.add('hidden');

makeConnectionBtn.onclick = () => {
    if (!selectedNote) return;
    isConnecting = !isConnecting;
    makeConnectionBtn.style.color = isConnecting ? '#8b4513' : '#000';
    makeConnectionBtn.innerText = isConnecting ? "select target" : "connect";
};

corkboard.onmousedown = (e) => {
    if (e.target === corkboard || e.target === svg) {
        if (selectedNote) selectedNote.classList.remove('selected');
        if (selectedLine) selectedLine.classList.remove('selected-line');
        selectedNote = null;
        selectedLine = null;
        isConnecting = false; 
        severBtn.style.display = 'none';
        makeConnectionBtn.style.color = '#000';
        makeConnectionBtn.innerText = "connect";
        addControls.classList.remove('hidden');
        editControls.classList.remove('active');
        document.querySelectorAll('.dropdown-content').forEach(m => m.classList.remove('show-panel'));
        [addTodoBtn, editColorBtn, editPinBtn, addImageBtn].forEach(b => b.style.color = '#000');
    }
};

deleteBtn.onclick = () => {
    if (selectedNote) {
        connections = connections.filter(c => {
            if (c.source === selectedNote || c.target === selectedNote) {
                c.element.remove();
                return false;
            }
            return true;
        });
        selectedNote.remove();
        selectedNote = null;
        addControls.classList.remove('hidden');
        editControls.classList.remove('active');
        updateConnectionBtnVisibility(); // Check if we should hide now
        saveCorkyData();
    }
};

clearBtn.onclick = () => { if (confirm("Clear board?")) { localStorage.clear(); location.reload(); } };
quitBtn.onclick = () => ipcRenderer.send("quit-app");

severBtn.onclick = () => {
    if (selectedLine) {
        snipSound.currentTime = 0;
        snipSound.play();
        connections = connections.filter(c => {
            if (c.element === selectedLine) {
                c.element.remove();
                return false;
            }
            return true;
        });
        selectedLine = null;
        severBtn.style.display = 'none';
        addControls.classList.remove('hidden');
        updateConnectionBtnVisibility(); // Check if we should show now
        saveCorkyData();
    }
};

// --- 8. INITIAL LOAD ---
// --- 8. INITIAL LOAD ---
window.addEventListener('DOMContentLoaded', () => {
    isInitialLoad = true; // Ensure guard is active
    const data = JSON.parse(localStorage.getItem('corky-data'));
    
    if (!data) { 
        isInitialLoad = false; 
        return; 
    }
    
    // 1. Render all notes and images first
    data.notes.forEach(d => {
        if (d.imageSrc) {
            const imgNote = renderImageNote(d.imageSrc, d.x, d.y, d.sizeClass, d.id, d.rotation);
            // Apply the pin immediately to the returned note
            if (d.pinType) {
                applyPin(d.pinType, d.pinLeft, d.pinTop, imgNote);
            }
        } else {
            renderNote(d.content, d.x, d.y, d.sizeClass, d.color, d.pinType, d.pinLeft, d.pinTop, d.id, d.rotation);
        }
    });

    // 2. Re-establish connections
    if (data.savedConnections) {
        data.savedConnections.forEach(sc => {
            const s = document.querySelector(`[data-id="${sc.sourceId}"]`);
            const t = document.querySelector(`[data-id="${sc.targetId}"]`);
            if (s && t) createConnection(s, t);
        });
    }

    // 3. Final step: allow saving again
    isInitialLoad = false;
});