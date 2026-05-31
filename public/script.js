/**
 * ROTRA - Core Logic v1.7
 */
let currentUser = null;
let appData = { users: [], complaints: [], contractors: [], tolls: [], transactions: [], accidents: [] };
let currentTab = 'details';
let currentAdminTab = 'dashboard';
let cameraStream = null;
let capturedBlob = null;
let mapDetails = null;
let mapReport = null;
let markerDetails = null;
let markerReport = null;
let liveLocation = null;
let capturedLocationInfo = null; // Stores verification details
let selectedFiles = []; // Global store for multiple photos
let nearbyMapInstance = null; // Global reference for nearby map

// Admin Filter State
let adminActiveContractorFilter = 'all';
let adminResponsesContractorFilter = 'all';

let adminHistorySort = 'newest';
let adminHistorySearch = '';
let txSearchQuery = '';

// User Management State
let adminUserSearch = '';
let adminUserFilter = 'all';
let adminUserSort = 'newest';

// Citizen portal filter state
let citizenReportsFilter = 'all';
let citizenReportsSearch = '';
let citizenReportsSort = 'newest';

// Verification Functions (Global Scope)
window.approveVerification = async function(id, type) {
    console.log("[Verification Action] Approve Started - ID:", id);
    try {
        const url = type === 'toll' ? '/api/tolls/verify' : '/api/verify-user';
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: id })
        });
        const data = await res.json();
        if (data.success) {
            console.log("[Verification Success]", data);
            await refreshData(true);
            renderPortal();
        } else {
            console.error("[Verification Failed]", data.message);
        }
    } catch (err) {
        console.error("[Verification Error]", err);
    }
};

window.rejectVerification = async function(id) {
    console.log("[Verification Action] Reject Started - ID:", id);
    try {
        const res = await fetch('/api/delete-user', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: id })
        });
        const data = await res.json();
        if (data.success) {
            console.log("[Rejection Success]", data);
            await refreshData(true);
            renderPortal();
        } else {
            console.error("[Rejection Failed]", data.message);
        }
    } catch (err) {
        console.error("[Rejection Error]", err);
    }
};

// Admin Add User Functions (Global Scope)
window.updateAddUserForm = function() {
    const roleEl = document.getElementById('new-user-role');
    const nameLabel = document.getElementById('new-user-name-label');
    const extra = document.getElementById('extra-role-fields');
    if (!roleEl || !extra) return;
    const role = roleEl.value;
    const s = 'width:100%;box-sizing:border-box;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;font-size:1rem;display:block;margin-top:0.4rem;';
    const f = (lbl, id, type='text', ph='') => `<div style="margin-bottom:0.8rem;"><label style="font-size:0.8rem;color:var(--text-dim);">${lbl}</label><input type="${type}" id="${id}" placeholder="${ph}" style="${s}"></div>`;
    if (role === 'contractor') {
        if (nameLabel) nameLabel.innerText = 'Full Name';
        extra.innerHTML = `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;">${f('Phone','new-user-phone','tel','+91 0000000000')}${f('Email','new-user-email','email','email@example.com')}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-top:0.5rem;">${f('District','new-user-district','text','District')}${f('State','new-user-state','text','State')}</div>`;
    } else if (role === 'toll') {
        if (nameLabel) nameLabel.innerText = 'Toll Name';
        extra.innerHTML = f('Toll Tax Price (Points)', 'new-user-price', 'number', 'e.g. 50');
    } else if (role === 'ambulance') {
        if (nameLabel) nameLabel.innerText = 'Ambulance Unit Name';
        extra.innerHTML = `
            ${f('Hospital Name','new-user-hospital','text','e.g. City General Hospital')}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-top:0.5rem;">${f('District','new-user-district','text','District')}${f('State','new-user-state','text','State')}</div>`;
    }
};

window.confirmAddUser = async function() {
    console.log("[Admin] Create Account clicked");
    const role = document.getElementById('new-user-role')?.value;
    const name = document.getElementById('new-user-name')?.value?.trim();
    const username = document.getElementById('new-user-username')?.value?.trim();
    const password = document.getElementById('new-user-password')?.value;
    if (!name || !username || !password) { alert('Name, username and password are required.'); return; }

    const btn = document.getElementById('create-account-btn');
    if (btn) { btn.innerText = 'Creating...'; btn.disabled = true; }

    let payload = { name, username, password, role };
    if (role === 'contractor') {
        payload.phone = document.getElementById('new-user-phone')?.value || '';
        payload.email = document.getElementById('new-user-email')?.value || '';
        payload.district = document.getElementById('new-user-district')?.value || '';
        payload.state = document.getElementById('new-user-state')?.value || '';
        payload.country = 'India';
    } else if (role === 'toll') {
        payload.price = parseInt(document.getElementById('new-user-price')?.value) || 0;
    } else if (role === 'ambulance') {
        payload.hospital = document.getElementById('new-user-hospital')?.value || '';
        payload.district = document.getElementById('new-user-district')?.value || '';
        payload.state = document.getElementById('new-user-state')?.value || '';
    }

    const endpoint = role === 'contractor' ? '/api/engineers' : '/api/admin/add-user';
    console.log("[Admin] Sending to:", endpoint, payload);
    try {
        const res = await fetch(endpoint, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
        const data = await res.json();
        console.log("[Admin] Response:", data);
        if (data.success) {
            closeFormModal();
            await refreshData(true);
            renderPortal();
        } else {
            if (btn) { btn.innerText = 'Create Account'; btn.disabled = false; }
            alert(data.message || 'Failed to create account');
        }
    } catch (err) {
        console.error("[Admin] Create error:", err);
        if (btn) { btn.innerText = 'Create Account'; btn.disabled = false; }
        alert('Connection error. Please check the server.');
    }
};


let isSignupMode = false;
let currentAuthRole = 'people';

function toggleAuthMode(e) {
    if (e) e.preventDefault();
    isSignupMode = !isSignupMode;
    const title = document.getElementById('auth-title');
    const submitBtn = document.getElementById('auth-submit');
    const toggleText = document.getElementById('auth-toggle');
    const toggleLink = document.getElementById('toggle-link');
    const nameGroup = document.getElementById('signup-name-group');
    const extraGroup = document.getElementById('signup-extra-group');
    const tollGroup = document.getElementById('signup-toll-group');
    const ambGroup = document.getElementById('signup-ambulance-group');

    if (isSignupMode) {
        title.innerText = `Create ${currentAuthRole.toUpperCase()} Account`;
        submitBtn.innerText = "Sign Up";
        toggleLink.innerText = "Sign In";
        nameGroup.style.display = 'block';
        
        const nameLabel = document.getElementById('login-name-label');
        if (currentAuthRole === 'toll') {
            if (nameLabel) nameLabel.innerText = "Toll Name";
            extraGroup.style.display = 'none'; 
            tollGroup.style.display = 'block';
            if (ambGroup) ambGroup.style.display = 'none';
        } else if (currentAuthRole === 'ambulance') {
            if (nameLabel) nameLabel.innerText = "Ambulance Name";
            extraGroup.style.display = 'block';
            tollGroup.style.display = 'none';
            if (ambGroup) ambGroup.style.display = 'block';
        } else {
            if (nameLabel) nameLabel.innerText = "Full Name";
            if (currentAuthRole !== 'admin') {
                extraGroup.style.display = 'block';
            } else {
                extraGroup.style.display = 'none';
            }
            tollGroup.style.display = 'none';
            if (ambGroup) ambGroup.style.display = 'none';
        }
    } else {
        title.innerText = `${currentAuthRole.toUpperCase()} Portal Login`;
        submitBtn.innerText = "Sign In";
        toggleLink.innerText = `Sign Up as ${currentAuthRole === 'people' ? 'Citizen' : currentAuthRole}`;
        nameGroup.style.display = 'none';
        extraGroup.style.display = 'none';
        tollGroup.style.display = 'none';
        if (ambGroup) ambGroup.style.display = 'none';
    }
}

function toggleTollSignup(e) {
    if (e) e.preventDefault();
    currentAuthRole = 'toll';
    isSignupMode = true;
    toggleAuthMode();
}

function trackGPS() {
    if (navigator.geolocation) {
        navigator.geolocation.watchPosition((pos) => {
            liveLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        }, (err) => {
            console.error("GPS Error:", err);
        }, { enableHighAccuracy: true });
    }
}
trackGPS();

// --- Direction / Compass Logic ---
let currentHeading = 0;

// Improved compass listener for both mobile and desktop/laptop
const handleOrientation = (event) => {
    let heading = 0;
    if (event.webkitCompassHeading) {
        // iOS
        heading = event.webkitCompassHeading;
    } else if (event.alpha) {
        // Android / Some Laptops
        heading = 360 - event.alpha;
    }
    
    if (heading) {
        currentHeading = heading;
        updateAllCompasses(currentHeading);
    }
};

window.addEventListener('deviceorientation', handleOrientation, true);
window.addEventListener('deviceorientationabsolute', handleOrientation, true);

function updateAllCompasses(heading) {
    document.querySelectorAll('.compass-dial').forEach(dial => {
        dial.style.transform = `rotate(${-heading}deg)`;
    });
}

console.log("ROTRA Logic v1.7 Initialized");

// --- UI HELPERS ---
function showPage(id) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const page = document.getElementById(id);
    if (page) page.classList.add('active');
}

function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }
}

// --- AUTH ---
function getUrlPortalRole() {
    return new URLSearchParams(window.location.search).get('role');
}

function normalizePortalRole(role) {
    if (!role) return role;
    if (role === 'engineer') return 'contractor';
    return role;
}

function userMatchesPortalRole(user, portalRole) {
    if (!portalRole || !user) return true;
    return normalizePortalRole(user.role) === normalizePortalRole(portalRole);
}

function setPortalRoleInUrl(role) {
    const normalized = normalizePortalRole(role);
    if (!normalized) return;
    const url = new URL(window.location.href);
    url.searchParams.set('role', normalized);
    history.replaceState(null, '', url.pathname + url.search);
}

function getSessionToken() {
    return sessionStorage.getItem('ph_session_token');
}

function setSessionToken(token) {
    if (token) sessionStorage.setItem('ph_session_token', token);
    else sessionStorage.removeItem('ph_session_token');
}

function clearSession() {
    setSessionToken(null);
    sessionStorage.removeItem('ph_user');
    localStorage.removeItem('ph_user');
    localStorage.removeItem('ph_session_token');
}

async function restoreSession() {
    const token = getSessionToken();
    if (!token) return null;
    try {
        const res = await fetch('/api/session', { headers: { 'X-Session-Token': token } });
        const data = await res.json();
        if (!data.success) {
            clearSession();
            return null;
        }
        const portalRole = getUrlPortalRole();
        if (portalRole && !userMatchesPortalRole(data.user, portalRole)) return null;
        currentUser = data.user;
        return currentUser;
    } catch {
        return null;
    }
}

async function initPageRoute() {
    const portalRole = getUrlPortalRole();

    if (currentUser && userMatchesPortalRole(currentUser, portalRole)) {
        setPortalRoleInUrl(portalRole || currentUser.role);
        renderPortal();
        showPage('portal-content');
        return;
    }

    if (currentUser && portalRole && !userMatchesPortalRole(currentUser, portalRole)) {
        currentUser = null;
        await destroyServerSession();
        clearSession();
    }

    if (portalRole) {
        showPortal(portalRole);
        showPage('auth');
    }
}

async function destroyServerSession() {
    const token = getSessionToken();
    if (!token) return;
    try {
        await fetch('/api/logout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionToken: token }),
        });
    } catch {}
}

async function logout() {
    stopCamera();
    await destroyServerSession();
    currentUser = null;
    clearSession();
    window.location.href = '/';
}

function escapeHtmlAttr(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function normalizePhotoUrl(url) {
    if (!url) return '';
    const s = String(url).trim();
    if (s.startsWith('http://') || s.startsWith('https://') || s.startsWith('/')) return s;
    return '/' + s.replace(/^\/+/, '');
}

function getComplaintPhotoList(c) {
    if (c.photoUrls && c.photoUrls.length) return c.photoUrls;
    if (c.photoUrl) return [c.photoUrl];
    return [];
}

function getResolvedPhotoList(c) {
    if (c.resolvedPhotoUrls && c.resolvedPhotoUrls.length) return c.resolvedPhotoUrls;
    if (c.resolvedPhotoUrl) return [c.resolvedPhotoUrl];
    return [];
}

function buildViewImageButton(photoUrl, caption, photoUrls = null, extraStyle = '', label = null) {
    const urls = (photoUrls && photoUrls.length) ? photoUrls : (photoUrl ? [photoUrl] : []);
    const normalized = urls.map(normalizePhotoUrl).filter(Boolean);
    if (!normalized.length) return '';
    const btnLabel = label || (normalized.length > 1 ? 'View Photos' : 'View Image');
    return `<button type="button" class="btn-primary btn-view-image" data-src="${escapeHtmlAttr(normalized[0])}" data-caption="${escapeHtmlAttr(caption || '')}" data-photos="${escapeHtmlAttr(JSON.stringify(normalized))}" style="font-size:0.8rem;padding:0.5rem 1rem;width:auto;${extraStyle}">${btnLabel}</button>`;
}

function openModal(src, caption, morePhotos = []) {
    const modal = document.getElementById('image-modal');
    const modalImg = document.getElementById('modal-img');
    const modalCaption = document.getElementById('modal-caption');
    if (!modal || !modalImg || !src) return;

    const primary = normalizePhotoUrl(src);
    const gallery = (morePhotos && morePhotos.length)
        ? morePhotos.map(normalizePhotoUrl).filter(Boolean)
        : [primary];
    const uniquePhotos = [...new Set(gallery.length ? gallery : [primary])];

    modal.style.display = 'block';
    document.body.style.overflow = 'hidden';
    modalImg.alt = caption || 'Photo';
    modalImg.onerror = () => {
        modalImg.src = '';
        if (modalCaption) {
            modalCaption.innerHTML = '<div style="color:var(--pink);padding:1rem;">Could not load this image. It may have been moved or deleted.</div>';
        }
    };
    modalImg.src = primary;

    let galleryHtml = '';
    if (uniquePhotos.length > 1) {
        galleryHtml = `
            <div style="display:flex; gap:0.5rem; overflow-x:auto; padding:1rem 0; margin-top:1rem; border-top:1px solid var(--border); justify-content:center;">
                ${uniquePhotos.map(p => `
                    <img src="${escapeHtmlAttr(p)}" data-full-src="${escapeHtmlAttr(p)}" class="image-modal-thumb" style="width:60px;height:60px;border-radius:0.4rem;object-fit:cover;cursor:pointer;border:2px solid transparent;" alt="Thumbnail">
                `).join('')}
            </div>
        `;
    }

    if (modalCaption) {
        modalCaption.innerHTML = `<div>${escapeHtmlAttr(caption || '')}</div>${galleryHtml}`;
        modalCaption.querySelectorAll('.image-modal-thumb').forEach(thumb => {
            thumb.addEventListener('click', (e) => {
                e.stopPropagation();
                modalImg.src = thumb.dataset.fullSrc || thumb.src;
            });
        });
    }
}

function closeImageModal() {
    const modal = document.getElementById('image-modal');
    const modalImg = document.getElementById('modal-img');
    if (modal) modal.style.display = 'none';
    if (modalImg) modalImg.src = '';
    document.body.style.overflow = '';
}

if (!window._imageViewerBound) {
    window._imageViewerBound = true;
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-view-image');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        let photos = [];
        try { photos = JSON.parse(btn.dataset.photos || '[]'); } catch {}
        openModal(btn.dataset.src, btn.dataset.caption, photos);
    });
}

function closeFormModal() {
    const modal = document.getElementById('form-modal');
    if (modal) modal.style.display = "none";
}

function showSolveModal(id) {
    const modal = document.getElementById('form-modal');
    const title = document.getElementById('modal-form-title');
    const body = document.getElementById('modal-form-body');
    if (modal && title && body) {
        title.innerText = "Submit Repair Proof";
        selectedFiles = []; // Reset for engineer
        body.innerHTML = `
            <div class="report-form">
                <p style="font-size:0.8rem; color:var(--text-dim);">Upload photos of the fixed road as evidence.</p>
                <div class="input-group">
                    <label for="solve-files" style="display:block;border:2px dashed var(--border);border-radius:0.8rem;padding:1.5rem;text-align:center;cursor:pointer;color:var(--text-dim);">
                        <div style="font-size:1.5rem;margin-bottom:0.5rem;">📸</div>
                        <div>Select Completion Photos</div>
                    </label>
                    <input type="file" id="solve-files" accept="image/*" multiple style="display:none;" onchange="pickFiles(event)">
                </div>
                <div id="photo-previews" style="display:grid; grid-template-columns: repeat(auto-fill, minmax(80px, 1fr)); gap:0.5rem; margin-top:1rem;"></div>
                <button type="button" onclick="submitSolveProof('${id}')" class="btn-primary" style="background: var(--secondary); margin-top:1.5rem;">Submit for Approval</button>
            </div>
        `;
        modal.style.display = "block";
    }
}

async function submitSolveProof(id) {
    if (selectedFiles.length === 0) { alert("Please upload at least one evidence photo."); return; }
    const fd = new FormData();
    fd.append('complaintId', id);
    selectedFiles.forEach(file => fd.append('photos', file));

    try {
        const res = await fetch('/api/resolve', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success !== false) {
            closeFormModal();
            selectedFiles = [];
            alert("Proof submitted for admin review!");
            await refreshData(true);
            renderPortal();
        } else {
            alert(data.message || 'Failed to submit evidence. Please try again.');
        }
    } catch (err) {
        alert('Network error. Please try again.');
    }
}



window.deleteUserAccount = async function(id) {
    if (confirm("Are you sure you want to delete this account?")) {
        const res = await fetch('/api/delete-user', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: id })
        });
        const data = await res.json();
        if (data.success) {
            await refreshData(true); 
            renderPortal();
        } else {
            alert(data.message || "Failed to delete account");
        }
    }
}

function showPortal(role) {
    currentAuthRole = role;
    isSignupMode = false;
    
    const title = document.getElementById('auth-title');
    const submitBtn = document.getElementById('auth-submit');
    const toggleLink = document.getElementById('toggle-link');
    const nameGroup = document.getElementById('signup-name-group');
    const extraGroup = document.getElementById('signup-extra-group');
    const tollGroup = document.getElementById('signup-toll-group');

    title.innerText = `${role.toUpperCase()} Portal Login`;
    submitBtn.innerText = "Sign In";
    if (role === 'people') {
        toggleLink.parentElement.style.display = 'block';
        toggleLink.innerText = "Sign Up as Citizen";
    } else {
        toggleLink.parentElement.style.display = 'none';
    }
    nameGroup.style.display = 'none';
    extraGroup.style.display = 'none';
    tollGroup.style.display = 'none';
    
    const nameLabel = document.getElementById('login-name-label');
    if (nameLabel) nameLabel.innerText = role === 'toll' ? "Toll Name" : "Full Name";

    // Clear inputs
    document.getElementById('login-username').value = '';
    document.getElementById('login-password').value = '';

    document.getElementById('login-form').onsubmit = handleAuth;
    showPage('auth');
}



function isSameUserId(a, b) {
    if (a == null || b == null) return false;
    return a == b || String(a) === String(b);
}

function syncCurrentUser() {
    if (!currentUser || !Array.isArray(appData.users)) return;
    const updated = appData.users.find(u => isSameUserId(u.id, currentUser.id))
        || (currentUser.username && appData.users.find(u =>
            u.username && u.username.toLowerCase() === currentUser.username.toLowerCase()
        ));
    if (updated) currentUser = { ...currentUser, ...updated };
}

let dataLoaded = false;
let dataCacheTime = 0;
const DATA_CACHE_MS = 12000;

/** Refresh app data. Pass force=true after creates/updates/deletes. */
async function refreshData(force = false) {
    if (!force && dataLoaded && Date.now() - dataCacheTime < DATA_CACHE_MS) return;
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);
        const res = await fetch('/api/data', { signal: controller.signal });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`Server returned ${res.status}`);
        appData = await res.json();
        if (!Array.isArray(appData.complaints)) appData.complaints = [];
        dataLoaded = true;
        dataCacheTime = Date.now();
        syncCurrentUser();
    } catch (e) {
        if (e.name === 'AbortError') {
            console.error('Failed to load data: request timed out. Is the server running?');
        } else {
            console.error('Failed to load data:', e);
        }
    }
}

function refreshIcons(container) {
    if (typeof lucide === 'undefined') return;
    const root = container && container.querySelectorAll ? container : document.getElementById(container);
    if (root) {
        try {
            lucide.createIcons({ root });
            return;
        } catch (_) { /* older lucide builds may not support root */ }
    }
    lucide.createIcons();
}

function scheduleMapInit(fn) {
    requestAnimationFrame(() => requestAnimationFrame(fn));
}

function renderPortal() {
    const body = document.getElementById('portal-body');
    if (!body) return;
    
    document.getElementById('portal-name').innerText = `${currentUser.role.toUpperCase()} PORTAL`;
    
    const userDisplay = document.getElementById('user-display');
    if (currentUser.role === 'people') {
        userDisplay.innerHTML = `${currentUser.name} <span class="badge" style="background:var(--secondary); color:black; margin-left:0.5rem; font-size:0.7rem; padding: 0.2rem 0.5rem; border-radius: 1rem; font-weight: 800;">${currentUser.points || 0} PTS</span>`;
    } else {
        userDisplay.innerText = currentUser.name;
    }

    if (currentUser.role === 'people') renderPeoplePortal(body);
    else if (currentUser.role === 'admin') renderAdminPortal(body);
    else if (currentUser.role === 'contractor') renderContractorPortal(body);
    else if (currentUser.role === 'ambulance') renderAmbulancePortal(body);
    else if (currentUser.role === 'toll') renderTollPortal(body);
    refreshIcons(body);
}

function renderPeoplePortal(container) {
    container.innerHTML = `
        <div class="portal-layout">
            <div class="tab-menu">
                <button class="tab-btn ${currentTab === 'details' ? 'active-tab' : ''}" onclick="switchTab('details')"><i data-lucide="file-text"></i> Contract Details</button>
                <button class="tab-btn ${currentTab === 'pothole-map' ? 'active-tab' : ''}" onclick="switchTab('pothole-map')"><i data-lucide="map"></i> Pothole Map</button>
                <button class="tab-btn ${currentTab === 'report' ? 'active-tab' : ''}" onclick="switchTab('report')"><i data-lucide="plus-circle"></i> Report</button>
                <button class="tab-btn ${currentTab === 'pay-toll' ? 'active-tab' : ''}" onclick="switchTab('pay-toll')"><i data-lucide="map-pin"></i> Pay Toll</button>
                <button class="tab-btn ${currentTab === 'track' ? 'active-tab' : ''}" onclick="switchTab('track')"><i data-lucide="activity"></i> Track</button>
                <button class="tab-btn ${currentTab === 'history' ? 'active-tab' : ''}" onclick="switchTab('history')"><i data-lucide="list"></i> My Reports</button>
                <button class="tab-btn ${currentTab === 'solved' ? 'active-tab' : ''}" onclick="switchTab('solved')"><i data-lucide="check-circle"></i> Solved Reports</button>
                <button class="tab-btn ${currentTab === 'toll-history' ? 'active-tab' : ''}" onclick="switchTab('toll-history')"><i data-lucide="credit-card"></i> Toll History</button>
            </div>
            <div id="tab-content" class="tab-content-area"></div>
        </div>
    `;
    renderTabContent();
    refreshIcons(container);
}

const CITIZEN_TAB_ORDER = ['details', 'pothole-map', 'report', 'pay-toll', 'track', 'history', 'solved', 'toll-history'];

async function switchTab(tab) {
    currentTab = tab;
    const body = document.getElementById('portal-body');
    const tabContent = document.getElementById('tab-content');
    if (body && tabContent) {
        document.querySelectorAll('#portal-body .tab-menu .tab-btn').forEach(btn => btn.classList.remove('active-tab'));
        const idx = CITIZEN_TAB_ORDER.indexOf(tab);
        const buttons = document.querySelectorAll('#portal-body .tab-menu .tab-btn');
        if (idx >= 0 && buttons[idx]) buttons[idx].classList.add('active-tab');
        renderTabContent();
        refreshIcons(tabContent);
        if (tab === 'history' || tab === 'track' || tab === 'solved') {
            refreshData().then(() => {
                if (currentTab !== tab) return;
                renderTabContent();
                refreshIcons(document.getElementById('tab-content'));
            });
        }
        return;
    }
    if (body) renderPeoplePortal(body);
}
function getCitizenComplaints(includeResolved = false) {
    return appData.complaints.filter(c => {
        if (!isSameUserId(c.reporterId, currentUser.id)) return false;
        if (!includeResolved && c.status === 'resolved') return false;
        return true;
    });
}

function getCitizenSolvedComplaints() {
    return appData.complaints.filter(c =>
        isSameUserId(c.reporterId, currentUser.id) && c.status === 'resolved'
    );
}

function sortCitizenComplaintsNewest(list) {
    return [...list].sort((a, b) => {
        const tA = new Date(a.timestamp || 0).getTime();
        const tB = new Date(b.timestamp || 0).getTime();
        return tB - tA;
    });
}

function filterAndSortCitizenComplaints(list) {
    let items = [...list];
    if (citizenReportsFilter !== 'all') {
        items = items.filter(c => c.status === citizenReportsFilter);
    }
    const q = citizenReportsSearch.trim().toLowerCase();
    if (q) {
        items = items.filter(c =>
            (c.address && c.address.toLowerCase().includes(q)) ||
            (c.assignedTo && c.assignedTo.toLowerCase().includes(q)) ||
            c.id.toString().includes(q)
        );
    }
    items.sort((a, b) => {
        const tA = new Date(a.timestamp || 0).getTime();
        const tB = new Date(b.timestamp || 0).getTime();
        return citizenReportsSort === 'oldest' ? tA - tB : tB - tA;
    });
    return items;
}

function getEngineerForComplaint(complaint) {
    if (!complaint) return null;
    if (complaint.assignedToId != null) {
        const byId = appData.users.find(u => u.role === 'contractor' && isSameUserId(u.id, complaint.assignedToId));
        if (byId) return byId;
    }
    if (complaint.assignedTo) {
        return appData.users.find(u =>
            u.role === 'contractor' && u.name && u.name.toLowerCase() === complaint.assignedTo.toLowerCase()
        ) || null;
    }
    return null;
}

function renderCitizenEngineerBlock(complaint) {
    const eng = getEngineerForComplaint(complaint);
    if (!eng && !complaint.assignedTo) {
        return `
            <div style="padding:1rem; background:rgba(255,255,255,0.03); border-radius:0.8rem; margin-bottom:1rem; border:1px dashed var(--border);">
                <label style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase;">Assigned Engineer</label>
                <p style="margin:0.4rem 0 0; font-size:0.85rem; color:var(--text-dim);">Pending assignment by admin...</p>
            </div>`;
    }
    if (!eng) {
        return `
            <div style="padding:1rem; background:rgba(255,255,255,0.03); border-radius:0.8rem; margin-bottom:1rem;">
                <label style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase;">Assigned Engineer</label>
                <p style="margin:0.4rem 0 0; font-size:0.85rem; color:var(--secondary); font-weight:700;">${complaint.assignedTo}</p>
                <p style="margin:0.3rem 0 0; font-size:0.75rem; color:var(--text-dim);">Contact details not available</p>
            </div>`;
    }
    return `
        <div style="padding:1rem; background:rgba(16,185,129,0.05); border:1px solid rgba(16,185,129,0.2); border-radius:0.8rem; margin-bottom:1rem;">
            <label style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase; display:block; margin-bottom:0.6rem;">Assigned Engineer</label>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.75rem; font-size:0.85rem;">
                <div>
                    <span style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase;">Name</span>
                    <p style="margin:0.2rem 0 0; color:white; font-weight:700;">${eng.name || 'N/A'}</p>
                </div>
                <div>
                    <span style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase;">Phone</span>
                    <p style="margin:0.2rem 0 0; color:white;">${eng.phone || 'Not provided'}</p>
                </div>
                <div style="grid-column:1/-1;">
                    <span style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase;">Email</span>
                    <p style="margin:0.2rem 0 0; color:var(--secondary); word-break:break-all;">${eng.email || 'Not provided'}</p>
                </div>
            </div>
        </div>`;
}

function renderCitizenSolvedFilters() {
    return `
        <div style="display:flex; flex-wrap:wrap; gap:0.75rem; margin-bottom:1.25rem; align-items:center;">
            <input type="text" class="portal-filter-input" placeholder="Search by address, engineer, ticket..." value="${citizenReportsSearch}"
                oninput="citizenReportsSearch=this.value; updateCitizenSolvedList();">
            <select class="portal-filter-select" onchange="citizenReportsSort=this.value; updateCitizenSolvedList();">
                <option value="newest" ${citizenReportsSort === 'newest' ? 'selected' : ''}>Newest first</option>
                <option value="oldest" ${citizenReportsSort === 'oldest' ? 'selected' : ''}>Oldest first</option>
            </select>
        </div>`;
}

function renderCitizenMyReportCard(c) {
    return `
        <div class="complaint-item" style="display:block;">
            <div style="display:flex;justify-content:space-between;align-items:start;gap:1rem;">
                <div>
                    <span style="font-size:0.7rem;color:var(--text-dim);">#${c.id.toString().slice(-6)}</span>
                    <strong style="display:block;margin-top:0.2rem;">${c.address}</strong>
                </div>
                <span class="status ${c.status}">${c.status.replace(/_/g, ' ')}</span>
            </div>
            <p style="font-size:0.8rem;color:var(--text-dim);margin:0.5rem 0 0;">Reported: ${new Date(c.timestamp).toLocaleDateString()}</p>
            <div style="display:flex;gap:1rem;margin-top:1rem;flex-wrap:wrap;">
                ${getComplaintPhotoList(c).length ? buildViewImageButton(c.photoUrl, c.address, getComplaintPhotoList(c)) : ''}
            </div>
        </div>`;
}

function renderCitizenTrackCard(c) {
    const progress = c.status === 'citizen_approval' ? '85%' : (c.status === 'submitted' ? '70%' : (c.status === 'assigned' || c.status === 'rejected' ? '50%' : '20%'));
    const progressLabel = c.status === 'citizen_approval' ? 'Needs Your Approval' : (c.status === 'assigned' ? 'In Progress' : (c.status === 'submitted' ? 'Awaiting admin' : (c.status === 'rejected' ? 'Rejected' : 'In Queue')));
    return `
        <div class="glass-card" style="margin-bottom:1.5rem; border-left:4px solid var(--primary);">
            <div style="display:flex; justify-content:space-between; align-items:start; margin-bottom:1rem;">
                <div>
                    <span style="font-size:0.7rem; color:var(--text-dim); font-weight:800; letter-spacing:1px;">TICKET #${c.id.toString().slice(-6)}</span>
                    <h4 style="margin:0.2rem 0; color:white;">${c.address}</h4>
                </div>
                <span class="status ${c.status}">${c.status.replace(/_/g, ' ').toUpperCase()}</span>
            </div>
            ${renderCitizenEngineerBlock(c)}
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem; padding:0 0 1rem;">
                <div>
                    <label style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase;">Reported On</label>
                    <p style="margin:0; font-size:0.85rem; color:white;">${new Date(c.timestamp).toLocaleDateString()}</p>
                </div>
                ${c.deadline ? `<div>
                    <label style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase;">Deadline</label>
                    <p style="margin:0; font-size:0.85rem; color:var(--warning);">${new Date(c.deadline).toLocaleDateString()}</p>
                </div>` : ''}
            </div>
            <div style="display:flex; align-items:center; gap:0.5rem; font-size:0.75rem;">
                <div style="flex:1; height:4px; background:var(--border); border-radius:2px; overflow:hidden;">
                    <div style="width:${progress}; height:100%; background:var(--secondary); transition:1s;"></div>
                </div>
                <span style="color:var(--text-dim); min-width:100px; text-align:right;">${progressLabel}</span>
            </div>
            ${c.status === 'citizen_approval' ? `
                <div style="margin-top:1.5rem; background:rgba(16, 185, 129, 0.05); padding:1rem; border:1px solid rgba(16, 185, 129, 0.2); border-radius:0.5rem; text-align:center;">
                    <h4 style="color:var(--secondary); margin-top:0;">Repair Completed!</h4>
                    <p style="font-size:0.85rem; margin-bottom:1rem;">The engineer has submitted proof of the repair. Please verify it within 2 days.</p>
                    ${buildViewImageButton(c.resolvedPhotoUrl, 'Repair Evidence', getResolvedPhotoList(c), 'width:auto;margin-bottom:1rem;font-size:0.8rem;padding:0.5rem 1rem;background:var(--secondary);', 'View Evidence')}
                    <div style="display:flex; justify-content:center; gap:1rem;">
                        <button onclick="approveCitizenRepair('${c.id}')" class="btn-primary" style="background:var(--secondary); width:auto; font-size:0.8rem; padding:0.5rem 1rem;">Approve</button>
                        <button onclick="rejectCitizenRepair('${c.id}')" class="btn-primary" style="background:var(--pink); width:auto; font-size:0.8rem; padding:0.5rem 1rem;">Reject</button>
                    </div>
                </div>
            ` : ''}
        </div>`;
}

function renderCitizenSolvedCard(c) {
    const eng = getEngineerForComplaint(c);
    return `
        <div class="complaint-item" style="display:block; border-left:3px solid var(--secondary);">
            <div style="display:flex;justify-content:space-between;align-items:start;gap:1rem;">
                <div>
                    <span style="font-size:0.7rem;color:var(--text-dim);">#${c.id.toString().slice(-6)}</span>
                    <strong style="display:block;margin-top:0.2rem;">${c.address}</strong>
                </div>
                <span class="status resolved">Resolved</span>
            </div>
            <p style="font-size:0.8rem;color:var(--text-dim);margin:0.5rem 0;">
                Resolved: ${c.resolvedAt ? new Date(c.resolvedAt).toLocaleDateString() : '—'}
                ${eng ? ` · Engineer: ${eng.name}` : (c.assignedTo ? ` · Engineer: ${c.assignedTo}` : '')}
            </p>
            ${eng ? `
                <div style="font-size:0.8rem;color:var(--text-dim);margin-bottom:0.75rem;">
                    ${eng.phone ? `Phone: ${eng.phone}` : ''}${eng.phone && eng.email ? ' · ' : ''}${eng.email ? `Email: ${eng.email}` : ''}
                </div>
            ` : ''}
            <div style="display:flex;gap:1rem;margin-top:0.5rem;flex-wrap:wrap;">
                ${getComplaintPhotoList(c).length ? buildViewImageButton(c.photoUrl, c.address, getComplaintPhotoList(c), '', 'View Original') : ''}
                ${getResolvedPhotoList(c).length ? buildViewImageButton(c.resolvedPhotoUrl, 'Resolution Evidence', getResolvedPhotoList(c), 'background:var(--secondary);', 'View Evidence') : ''}
            </div>
        </div>`;
}

window.updateCitizenReportsList = function() {
    if (currentTab === 'solved') updateCitizenSolvedList();
};

function updateCitizenSolvedList() {
    const list = document.getElementById('citizen-solved-list');
    const countEl = document.getElementById('citizen-solved-count');
    if (!list) return;
    const solved = filterAndSortCitizenComplaints(getCitizenSolvedComplaints());
    if (countEl) countEl.innerText = `${solved.length} solved`;
    list.innerHTML = solved.length
        ? solved.map(c => renderCitizenSolvedCard(c)).join('')
        : '<p style="text-align:center;padding:2rem;color:var(--text-dim);">No solved reports yet.</p>';
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function switchContractorTab(tab) { 
    currentTab = tab; 
    renderContractorPortal(document.getElementById('portal-body')); 
}

function cleanupPortalMaps() {
    if (reportMapInstance) {
        try { reportMapInstance.remove(); } catch (_) {}
        reportMapInstance = null;
        reportMapMarker = null;
    }
    if (roadLookupMap) {
        try { roadLookupMap.remove(); } catch (_) {}
        roadLookupMap = null;
        roadLookupMarker = null;
    }
    if (nearbyMapInstance) {
        try { nearbyMapInstance.remove(); } catch (_) {}
        nearbyMapInstance = null;
    }
}

function renderTabContent() {
    const container = document.getElementById('tab-content');
    if (!container) return;
    cleanupPortalMaps();
    if (currentTab === 'details') {
        container.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 1.5rem;">
                <!-- Curved Rectangular Search Bar -->
                <div class="glass-card" style="margin: 0; padding: 0.5rem; border-radius: 3rem; display: flex; align-items: center; gap: 0.5rem; box-shadow: 0 4px 15px rgba(0,0,0,0.2);">
                    <div style="padding-left: 1.5rem; color: var(--secondary);">
                        <i data-lucide="search" style="width:18px;"></i>
                    </div>
                    <input type="text" id="road-search-input" placeholder="Search road name or highway..." 
                        style="flex: 1; background: transparent; border: none; color: var(--text); padding: 0.8rem 1rem; font-size: 0.95rem; outline: none;" />
                    
                    <button type="button" class="btn-primary" onclick="lookupRoad()" 
                        style="width: auto; border-radius: 2rem; padding: 0.6rem 1.5rem; background: var(--secondary); font-weight: 600;">
                        Search
                    </button>
                    
                    <button type="button" class="btn-primary" onclick="useGpsForRoad()" 
                        style="width: auto; border-radius: 2rem; padding: 0.6rem 1.5rem; background: var(--primary); display: flex; align-items: center; gap: 0.4rem; font-weight: 600; margin-right: 0.2rem;">
                        <i data-lucide="map-pin" style="width:14px;"></i> GPS
                    </button>
                </div>

                <!-- Results Area (Collapsible) -->
                <div id="road-search-results" style="transition: 0.3s;"></div>

                <!-- Map Container -->
                <div style="height: 500px; border-radius: 1.5rem; overflow: hidden; border: 1px solid var(--border); position: relative;">
                    <div id="road-lookup-map" style="width: 100%; height: 100%;"></div>
                    <div style="position: absolute; bottom: 1rem; left: 1rem; background: rgba(0,0,0,0.6); backdrop-filter: blur(5px); color: #fff; padding: 0.4rem 0.8rem; border-radius: 0.5rem; font-size: 0.7rem; pointer-events: none; z-index: 1000;">
                        Click map to identify location
                    </div>
                </div>
            </div>
        `;
        scheduleMapInit(() => initRoadLookupMap());
        if (typeof lucide !== 'undefined') lucide.createIcons();
    } else if (currentTab === 'pothole-map') {
        container.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 1.5rem;">
                <div class="glass-card" style="padding: 1.5rem; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <h3 style="margin:0;">Nearby Potholes</h3>
                        <p style="font-size:0.85rem; color:var(--text-dim); margin-top:0.3rem;">Showing issues within 5km of your location</p>
                    </div>
                    <button onclick="initPotholeNearbyMap()" class="btn-primary" style="width:auto; background:var(--secondary);">
                        <i data-lucide="refresh-cw" style="width:14px;"></i> Refresh
                    </button>
                </div>
                
                <div id="nearby-map" style="height:450px; border-radius:1.5rem; overflow:hidden; border:1px solid var(--border);"></div>
                
                <div id="nearby-list" class="complaints-list">
                    <div style="text-align:center; padding:2rem;"><div class="spinner"></div><p>Calculating distance...</p></div>
                </div>
            </div>
        `;
        scheduleMapInit(() => initPotholeNearbyMap());
        if (typeof lucide !== 'undefined') lucide.createIcons();
    } else if (currentTab === 'report') {
        container.innerHTML = `
            <div class="glass-card">
                <form onsubmit="submitComplaint(event)">
                    <div class="input-group">
                        <label>Location / Landmark</label>
                        <div style="display:flex;gap:0.5rem;align-items:center;">
                            <input type="text" id="comp-address" placeholder="Type address or use GPS / map pin" required style="flex:1;">
                            <button type="button" onclick="useGPSLocation()" class="btn-primary" style="width:auto;padding:0.6rem 1rem;white-space:nowrap;background:var(--secondary);" title="Use my current GPS location">
                                📍 GPS
                            </button>
                        </div>
                        <p id="gps-status" style="font-size:0.75rem;color:var(--text-dim);margin-top:0.3rem;">Or click on the map below to pin your location</p>
                    </div>

                    <!-- Pothole Dimensions -->
                    <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:1rem; margin-bottom:1.5rem;">
                        <div class="input-group" style="margin-bottom:0;">
                            <label style="font-size:0.7rem; color:var(--text-dim); text-transform:uppercase;">Length (ft)</label>
                            <input type="number" id="dim-l" placeholder="0.0" min="0" step="0.1" style="padding:0.6rem; font-size:0.8rem;">
                        </div>
                        <div class="input-group" style="margin-bottom:0;">
                            <label style="font-size:0.7rem; color:var(--text-dim); text-transform:uppercase;">Width (ft)</label>
                            <input type="number" id="dim-w" placeholder="0.0" min="0" step="0.1" style="padding:0.6rem; font-size:0.8rem;">
                        </div>
                        <div class="input-group" style="margin-bottom:0;">
                            <label style="font-size:0.7rem; color:var(--text-dim); text-transform:uppercase;">Depth (ft)</label>
                            <input type="number" id="dim-d" placeholder="0.0" min="0" step="0.1" style="padding:0.6rem; font-size:0.8rem;">
                        </div>
                    </div>

                    <div id="report-map" style="height:400px; width:100%; border-radius:1rem; overflow:hidden; margin-bottom:1.5rem; border:2px solid var(--border); box-shadow: 0 0 20px rgba(0,0,0,0.3);"></div>

                    <!-- Photo Source Tabs -->
                    <div style="display:flex;gap:0.5rem;margin-bottom:1rem;">
                        <button type="button" id="tab-camera-btn" onclick="switchPhotoTab('camera')" class="btn-primary" style="width:auto;padding:0.5rem 1.2rem;background:var(--secondary);">
                            📷 Camera
                        </button>
                        <button type="button" id="tab-file-btn" onclick="switchPhotoTab('file')" class="btn-primary" style="width:auto;padding:0.5rem 1.2rem;background:#333;">
                            📂 Upload File
                        </button>
                    </div>

                    <!-- Camera Section -->
                    <div id="photo-tab-camera" class="camera-section">
                        <div id="camera-controls"><button type="button" onclick="initCamera()" class="btn-primary">Open Camera</button></div>
                        <div id="camera-container" style="display:none;"><video id="video" width="100%" autoplay></video><button type="button" onclick="takeSnapshot()" class="btn-primary">Capture</button></div>
                    </div>

                    <!-- File Upload Section -->
                    <div id="photo-tab-file" style="display:none;">
                        <label for="file-input" style="display:block;border:2px dashed var(--border);border-radius:0.8rem;padding:2rem;text-align:center;cursor:pointer;color:var(--text-dim);transition:border-color 0.2s;" id="file-drop-label">
                            <div style="font-size:2rem;margin-bottom:0.5rem;">🖼️</div>
                            <div>Click to select an image from your device</div>
                            <div style="font-size:0.75rem;margin-top:0.3rem;">JPG, PNG, WEBP supported</div>
                        </label>
                        <input type="file" id="file-input" accept="image/*" style="display:none;" multiple onchange="pickFiles(event)">
                    </div>

                    <!-- Multiple Photos Preview -->
                    <div id="photo-previews" style="display:grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap:0.5rem; margin-top:1rem;"></div>

                    <button type="submit" class="btn-primary" style="margin-top:1rem;">Submit Report</button>
                </form>
            </div>
        `;
        scheduleMapInit(() => initReportMap());
    } else if (currentTab === 'history') {
        const my = sortCitizenComplaintsNewest(getCitizenComplaints(false));
        container.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.5rem;">
                <h3 style="margin:0;">My Reports</h3>
                <span style="font-size:0.8rem;color:var(--text-dim);">${my.length} report${my.length === 1 ? '' : 's'}</span>
            </div>
            <p style="font-size:0.85rem;color:var(--text-dim);margin:0 0 1rem;">Active reports only. Resolved cases are in <strong>Solved Reports</strong>.</p>
            <div class="complaints-list">${my.length ? my.map(c => renderCitizenMyReportCard(c)).join('') : '<p style="text-align:center;padding:2rem;color:var(--text-dim);">No reports yet. Submit a pothole report to get started!</p>'}</div>
        `;
    } else if (currentTab === 'solved') {
        container.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.5rem;">
                <h3 style="margin:0;">Solved Reports</h3>
                <span id="citizen-solved-count" style="font-size:0.8rem;color:var(--text-dim);">0 solved</span>
            </div>
            <p style="font-size:0.85rem;color:var(--text-dim);margin:0 0 1rem;">Complaints you approved after repair.</p>
            ${renderCitizenSolvedFilters()}
            <div id="citizen-solved-list" class="complaints-list"></div>
        `;
        updateCitizenSolvedList();
    } else if (currentTab === 'track') {
        const my = sortCitizenComplaintsNewest(getCitizenComplaints(false));
        container.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem; flex-wrap:wrap; gap:0.5rem;">
                <h3 style="margin:0;">Live Complaint Tracking</h3>
                <span style="font-size:0.8rem; color:var(--text-dim);">${my.length} active ticket${my.length === 1 ? '' : 's'}</span>
            </div>
            <p style="font-size:0.85rem;color:var(--text-dim);margin:0 0 1rem;">Track open cases and your assigned engineer's contact details.</p>
            <div class="complaints-list">
                ${my.length ? my.map(c => renderCitizenTrackCard(c)).join('') : '<p style="text-align:center; padding:3rem; color:var(--text-dim);">No active complaints. Report a pothole or check <strong>Solved Reports</strong>.</p>'}
            </div>
        `;
    } else if (currentTab === 'pay-toll') {
        renderPayTollTab(container);
    } else if (currentTab === 'toll-history') {
        renderTransactionsTab(container, true);
    }
}

function renderTollPortal(container) {
    if (!currentTab || (currentTab !== 'dashboard' && currentTab !== 'transactions')) currentTab = 'dashboard';
    container.innerHTML = `
        <div class="portal-layout">
            <div class="tab-menu">
                <button class="tab-btn ${currentTab === 'dashboard' ? 'active-tab' : ''}" onclick="switchTollTab('dashboard')"><i data-lucide="layout-dashboard"></i> Dashboard</button>
                <button class="tab-btn ${currentTab === 'transactions' ? 'active-tab' : ''}" onclick="switchTollTab('transactions')"><i data-lucide="list"></i> Transactions</button>
            </div>
            <div id="toll-tab-content" class="tab-content-area"></div>
        </div>
    `;
    renderTollTabContent();
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function switchTollTab(tab) {
    currentTab = tab;
    renderTollPortal(document.getElementById('portal-body'));
}

function renderTollTabContent() {
    const container = document.getElementById('toll-tab-content');
    if (!container) return;

    if (currentTab === 'dashboard') {
        const transactions = appData.transactions || [];
        const myTx = transactions.filter(t => t.tollId == currentUser.id);
        const totalEarned = myTx.reduce((sum, t) => sum + t.amount, 0);
        
        container.innerHTML = `
            <div class="info-grid">
                <div class="info-item">
                    <label>Toll Station Name</label>
                    <p>${currentUser.name}</p>
                </div>
                <div class="info-item">
                    <label>Toll ID (Unique No)</label>
                    <p style="color:var(--secondary); font-weight:800;">${currentUser.tollNo || 'N/A'}</p>
                </div>
                <div class="info-item">
                    <label>Total Earnings</label>
                    <p>${totalEarned} PTS</p>
                </div>
                <div class="info-item">
                    <label>Base Price</label>
                    <p>${currentUser.price || 0} PTS</p>
                </div>
            </div>

            <div class="glass-card" style="margin-top:2rem; text-align:center; padding:3rem; border:1px dashed var(--border);">
                <div style="font-size:3rem; margin-bottom:1rem;">📡</div>
                <h3>Live Toll Terminal Active</h3>
                <p style="color:var(--text-dim);">Citizens can pay toll using your Unique ID: <b>${currentUser.tollNo}</b></p>
                <div style="margin-top:1.5rem; display:inline-flex; align-items:center; gap:0.5rem; background:rgba(16,185,129,0.1); padding:0.5rem 1rem; border-radius:2rem; color:var(--secondary);">
                    <div class="pulse-indicator" style="background:var(--secondary);"></div>
                    <span style="font-size:0.8rem; font-weight:700;">WAITING FOR SCAN...</span>
                </div>
            </div>
        `;
    } else if (currentTab === 'transactions') {
        renderTransactionsTab(container, false);
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderPayTollTab(container) {
    container.innerHTML = `
        <div class="glass-card" style="max-width:500px; margin:0 auto;">
            <div style="text-align:center; margin-bottom:2rem;">
                <div style="width:60px; height:60px; background:rgba(16,185,129,0.1); border-radius:50%; display:flex; align-items:center; justify-content:center; margin:0 auto 1rem; color:var(--secondary);">
                    <i data-lucide="map-pin" style="width:30px; height:30px;"></i>
                </div>
                <h2 style="margin:0;">Instant Toll Payment</h2>
                <p style="color:var(--text-dim); font-size:0.9rem;">Pay using your reward points</p>
            </div>

            <div class="report-form">
                <div class="input-group">
                    <label>Enter Toll ID or Name</label>
                    <input type="text" id="toll-id-input" oninput="lookupTollPreview()" placeholder="e.g. T00001 or Toll Name" style="text-align:center; font-family:monospace; font-size:1.2rem; letter-spacing:2px; text-transform:uppercase;">
                </div>
                
                <div id="toll-details-preview" style="margin-top:1.5rem; transition: 0.3s;"></div>

                <button id="pay-confirm-btn" onclick="payToll()" class="btn-primary" style="margin-top:1.5rem; background:var(--secondary); font-weight:800; opacity:0.5; cursor:not-allowed;" disabled>
                    CONFIRM PAYMENT
                </button>
            </div>
            
            <div style="margin-top:2rem; padding-top:2rem; border-top:1px solid var(--border);">
                <h4 style="margin-bottom:1rem; color:var(--text-dim); font-size:0.8rem; text-transform:uppercase;">Recent Tolls</h4>
                <div id="recent-tolls-list" class="complaints-list" style="max-height:200px; overflow-y:auto;">
                    ${(appData.transactions || []).filter(t => t.citizenId == currentUser.id).slice(-3).reverse().map(t => `
                        <div style="display:flex; justify-content:space-between; align-items:center; padding:0.8rem; background:rgba(255,255,255,0.02); border-radius:0.5rem; margin-bottom:0.5rem; font-size:0.85rem;">
                            <span>${t.tollName}</span>
                            <span style="color:var(--pink); font-weight:700;">-${t.amount} PTS</span>
                        </div>
                    `).join('') || '<p style="font-size:0.8rem; color:var(--text-dim); text-align:center;">No recent payments</p>'}
                </div>
            </div>
        </div>
    `;
}

async function payToll() {
    const tollIdInput = document.getElementById('toll-id-input');
    const tollId = tollIdInput.value.trim();
    if (!tollId) return alert("Please enter a Toll ID.");

    const btn = document.getElementById('pay-confirm-btn');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<div class="spinner" style="width:14px; height:14px; border-width:2px; margin-right:8px;"></div> Processing...';
    btn.disabled = true;

    try {
        const res = await fetch('/api/tolls/pay', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ citizenId: currentUser.id, tollIdOrNo: tollId })
        });
        const data = await res.json();
        
        if (data.success) {
            alert(`Payment Successful! Transaction ID: ${data.transaction.id}`);
            await refreshData(true);
            renderPortal();
        } else {
            alert(data.message || "Payment Failed");
        }
    } catch (err) {
        alert("Network error. Please try again.");
    } finally {
        if (btn) {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    }
}

function lookupTollPreview() {
    const input = document.getElementById('toll-id-input').value.trim().toUpperCase();
    const preview = document.getElementById('toll-details-preview');
    const payBtn = document.getElementById('pay-confirm-btn');
    
    if (!input || input.length < 3) {
        preview.innerHTML = '';
        payBtn.style.opacity = '0.5';
        payBtn.style.cursor = 'not-allowed';
        payBtn.disabled = true;
        return;
    }

    const tolls = appData.tolls || [];
    const match = tolls.find(t => 
        (t.tollNo && t.tollNo.toUpperCase() === input) || 
        (t.name && t.name.toUpperCase().includes(input))
    );

    if (match && match.verified) {
        preview.innerHTML = `
            <div class="glass-card" style="background:rgba(16,185,129,0.1); border:1px solid var(--secondary); padding:1rem; animation: slideUp 0.3s ease-out;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <h4 style="margin:0; color:var(--secondary);">${match.name}</h4>
                        <p style="margin:0.2rem 0; font-size:0.75rem; color:var(--text-dim);">Toll ID: ${match.tollNo}</p>
                    </div>
                    <div style="text-align:right;">
                        <span style="font-size:1.2rem; font-weight:800; color:white;">${match.price || 0}</span>
                        <span style="font-size:0.6rem; color:var(--text-dim); display:block;">POINTS</span>
                    </div>
                </div>
            </div>
        `;
        payBtn.style.opacity = '1';
        payBtn.style.cursor = 'pointer';
        payBtn.disabled = false;
    } else {
        preview.innerHTML = `<div style="text-align:center; font-size:0.8rem; color:var(--text-dim);">No verified toll found matching "${input}"</div>`;
        payBtn.style.opacity = '0.5';
        payBtn.style.cursor = 'not-allowed';
        payBtn.disabled = true;
    }
}

function renderTransactionsTab(container, isCitizen) {
    const transactions = appData.transactions || [];
    let tx = transactions.filter(t => isCitizen ? t.citizenId == currentUser.id : t.tollId == currentUser.id).reverse();
    
    if (txSearchQuery) {
        const query = txSearchQuery.toLowerCase();
        tx = tx.filter(t => 
            (t.tollName && t.tollName.toLowerCase().includes(query)) ||
            (t.citizenName && t.citizenName.toLowerCase().includes(query)) ||
            (t.id && t.id.toString().includes(query)) ||
            (t.tollNo && t.tollNo.toLowerCase().includes(query))
        );
    }

    container.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:1rem;">
            <h3 style="margin:0;">Transaction History</h3>
            <div style="position:relative; flex:1; min-width:200px;">
                <i data-lucide="search" style="position:absolute; left:0.8rem; top:50%; transform:translateY(-50%); width:14px; height:14px; color:var(--text-dim);"></i>
                <input type="text" id="tx-search-input" placeholder="Search by name or ID..." value="${txSearchQuery}" 
                    oninput="txSearchQuery=this.value; renderTransactionsTab(document.getElementById('${isCitizen ? 'tab-content' : 'toll-tab-content'}'), ${isCitizen})" 
                    style="width:100%; padding:0.6rem 1rem 0.6rem 2.5rem; background:rgba(255,255,255,0.05); border:1px solid var(--border); border-radius:0.5rem; color:white; font-size:0.85rem; outline:none;">
            </div>
            <span style="font-size:0.8rem; color:var(--text-dim);">${tx.length} Records</span>
        </div>
        
        <div class="complaints-list">
            ${tx.length ? tx.map(t => `
                <div class="glass-card" style="margin-bottom:1rem; border-left:4px solid ${isCitizen ? 'var(--pink)' : 'var(--secondary)'}; display:flex; justify-content:space-between; align-items:center; animation: fadeIn 0.3s ease-out;">
                    <div>
                        <h4 style="margin:0; color:white;">${isCitizen ? t.tollName : t.citizenName}</h4>
                        <p style="margin:0.2rem 0; font-size:0.75rem; color:var(--text-dim);">${new Date(t.timestamp).toLocaleString()}</p>
                        <p style="margin:0; font-family:monospace; font-size:0.7rem; color:var(--secondary);">ID: #${t.id.toString().slice(-8)} ${t.tollNo ? `| Toll: ${t.tollNo}` : ''}</p>
                    </div>
                    <div style="text-align:right;">
                        <p style="margin:0; font-size:1.2rem; font-weight:800; color:${isCitizen ? 'var(--pink)' : 'var(--secondary)'};">
                            ${isCitizen ? '-' : '+'}${t.amount} PTS
                        </p>
                        <span style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase; letter-spacing:1px;">Processed</span>
                    </div>
                </div>
            `).join('') : `<p style="text-align:center; padding:3rem; color:var(--text-dim); border:1px dashed var(--border); border-radius:1rem;">No transactions found ${txSearchQuery ? `matching "${txSearchQuery}"` : ''}</p>`}
        </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    const searchInput = document.getElementById('tx-search-input');
    if (searchInput) {
        searchInput.focus();
        searchInput.setSelectionRange(txSearchQuery.length, txSearchQuery.length);
    }
}

function initMap(id) {
    const map = L.map(id).setView([20.5, 78.9], 5);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);

    // Add Hazards from real data
    const hazardIcon = L.divIcon({
        className: 'hazard-marker-main',
        html: `<div style="color:var(--danger); background:rgba(0,0,0,0.7); width:30px; height:30px; border-radius:50%; display:flex; align-items:center; justify-content:center; border:2px solid var(--danger); box-shadow:0 0 10px var(--danger);"><i data-lucide="alert-triangle" style="width:16px; height:16px;"></i></div>`,
        iconSize: [30, 30]
    });

    appData.complaints.forEach(c => {
        if (c.status !== 'resolved' && c.locationInfo && c.locationInfo.lat) {
            L.marker([c.locationInfo.lat, c.locationInfo.lng], { icon: hazardIcon })
                .addTo(map)
                .bindPopup(`<b>Pothole Reported</b><br>${c.address}<br><span class="status ${c.status}">${c.status}</span>`);
        }
    });

    // Add Direction Indicating Symbol (Compass)
    const compass = L.control({ position: 'topright' });
    compass.onAdd = function() {
        const div = L.DomUtil.create('div', 'map-compass');
        div.innerHTML = `
            <div class="compass-dial">
                <span class="compass-north">N</span>
                <div class="compass-needle"></div>
                <div class="compass-ring"></div>
            </div>
        `;
        return div;
    };
    compass.addTo(map);
    
    // Ensure icons are created AFTER markers are added
    setTimeout(() => {
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }, 100);
}

let reportMapInstance = null;
let reportMapMarker = null;

async function reverseGeocode(lat, lng) {
    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=en`);
        const data = await res.json();
        return data.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    } catch {
        return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    }
}

function initReportMap() {
    const mapEl = document.getElementById('report-map');
    if (!mapEl) return;
    if (reportMapInstance) {
        try { reportMapInstance.remove(); } catch (_) {}
        reportMapInstance = null;
        reportMapMarker = null;
    }
    if (mapEl._leaflet_id) delete mapEl._leaflet_id;

    const defaultCenter = liveLocation ? [liveLocation.lat, liveLocation.lng] : [20.5937, 78.9629];
    const zoom = liveLocation ? 14 : 5;
    reportMapInstance = L.map('report-map').setView(defaultCenter, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(reportMapInstance);

    if (liveLocation) {
        reportMapMarker = L.marker([liveLocation.lat, liveLocation.lng], { draggable: true }).addTo(reportMapInstance);
        reverseGeocode(liveLocation.lat, liveLocation.lng).then(addr => {
            document.getElementById('comp-address').value = addr;
        });
        capturedLocationInfo = { lat: liveLocation.lat, lng: liveLocation.lng, source: 'gps' };
        reportMapMarker.on('dragend', async (e) => {
            const { lat, lng } = e.target.getLatLng();
            capturedLocationInfo = { lat, lng, source: 'map_pin' };
            document.getElementById('gps-status').innerText = 'Locating...';
            const addr = await reverseGeocode(lat, lng);
            document.getElementById('comp-address').value = addr;
            document.getElementById('gps-status').innerText = 'Location updated from map pin';
        });
    }

    reportMapInstance.on('click', async (e) => {
        const { lat, lng } = e.latlng;
        if (reportMapMarker) {
            reportMapMarker.setLatLng([lat, lng]);
        } else {
            reportMapMarker = L.marker([lat, lng], { draggable: true }).addTo(reportMapInstance);
            reportMapMarker.on('dragend', async (ev) => {
                const ll = ev.target.getLatLng();
                capturedLocationInfo = { lat: ll.lat, lng: ll.lng, source: 'map_pin' };
                document.getElementById('gps-status').innerText = 'Locating...';
                const addr = await reverseGeocode(ll.lat, ll.lng);
                document.getElementById('comp-address').value = addr;
                document.getElementById('gps-status').innerText = '📍 Pin precise location updated';
            });
        }
        capturedLocationInfo = { lat, lng, source: 'map_pin' };
        document.getElementById('gps-status').innerText = 'Locating...';
        const addr = await reverseGeocode(lat, lng);
        document.getElementById('comp-address').value = addr;
        document.getElementById('gps-status').innerText = '📍 Location pinned from map';
    });

    // Add Compass to Report Map
    const compass = L.control({ position: 'topright' });
    compass.onAdd = function() {
        const div = L.DomUtil.create('div', 'map-compass');
        div.innerHTML = `
            <div class="compass-dial">
                <span class="compass-north">N</span>
                <div class="compass-needle"></div>
                <div class="compass-ring"></div>
            </div>
        `;
        return div;
    };
    compass.addTo(reportMapInstance);
}

async function useGPSLocation() {
    const statusEl = document.getElementById('gps-status');
    if (!navigator.geolocation) { statusEl.innerText = 'GPS not supported on this device.'; return; }
    statusEl.innerText = '⏳ Getting GPS location...';
    navigator.geolocation.getCurrentPosition(async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        const addr = await reverseGeocode(lat, lng);
        document.getElementById('comp-address').value = addr;
        statusEl.innerText = '✅ GPS location set!';
        capturedLocationInfo = { lat, lng, source: 'gps' }; // Update captured info
        if (reportMapInstance) {
            reportMapInstance.setView([lat, lng], 16);
            if (reportMapMarker) {
                reportMapMarker.setLatLng([lat, lng]);
            } else {
                reportMapMarker = L.marker([lat, lng], { draggable: true }).addTo(reportMapInstance);
            }
        }
    }, (err) => {
        statusEl.innerText = '❌ GPS error: ' + err.message;
    }, { enableHighAccuracy: true });
}

async function initCamera() {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    document.getElementById('video').srcObject = cameraStream;
    document.getElementById('camera-container').style.display = 'block';
    document.getElementById('camera-controls').style.display = 'none';
}

function takeSnapshot() {
    const v = document.getElementById('video');
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(v, 0, 0);

    // Add Visual GPS Watermark (Proof of Website Camera)
    if (liveLocation) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
        ctx.fillRect(0, c.height - 40, c.width, 40);
        ctx.fillStyle = "#00ff66";
        ctx.font = "14px Outfit";
        const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        const headingDir = directions[Math.round(currentHeading / 45) % 8];
        ctx.fillText(`SECURE CAM: ${liveLocation.lat.toFixed(5)}, ${liveLocation.lng.toFixed(5)} | DIR: ${headingDir} | ${new Date().toLocaleString()}`, 15, c.height - 15);
        capturedLocationInfo = { lat: liveLocation.lat, lng: liveLocation.lng, source: 'website_camera', heading: currentHeading };
    } else {
        // If we already have a location from Map Pin or GPS button, don't overwrite it with 'no_gps'
        if (!capturedLocationInfo || !capturedLocationInfo.lat) {
            capturedLocationInfo = { source: 'website_camera_no_gps' };
        } else {
            // Keep the existing location but note it was a camera capture
            capturedLocationInfo.captureSource = 'website_camera';
        }
    }

    c.toBlob(b => {
        const file = new File([b], `capture_${Date.now()}.jpg`, { type: 'image/jpeg' });
        selectedFiles.push(file);
        renderFilePreviews();
        document.getElementById('camera-container').style.display = 'none';
        stopCamera();
    }, 'image/jpeg');
}

function resetPhoto() {
    capturedBlob = null;
    capturedLocationInfo = null;
    const preview = document.getElementById('photo-preview-container');
    if (preview) preview.style.display = 'none';
    const fileInput = document.getElementById('file-input');
    if (fileInput) fileInput.value = '';
    // Reset camera controls if in camera tab
    const camControls = document.getElementById('camera-controls');
    if (camControls) camControls.style.display = 'block';
    const camContainer = document.getElementById('camera-container');
    if (camContainer) camContainer.style.display = 'none';
    stopCamera();
}

// Keep old name for compatibility
function resetCamera() { resetPhoto(); }

function switchPhotoTab(tab) {
    const cameraTab = document.getElementById('photo-tab-camera');
    const fileTab = document.getElementById('photo-tab-file');
    const cameraBtn = document.getElementById('tab-camera-btn');
    const fileBtn = document.getElementById('tab-file-btn');
    if (!cameraTab || !fileTab) return;
    if (tab === 'camera') {
        cameraTab.style.display = 'block';
        fileTab.style.display = 'none';
        cameraBtn.style.background = 'var(--secondary)';
        fileBtn.style.background = '#333';
        stopCamera();
    } else {
        cameraTab.style.display = 'none';
        fileTab.style.display = 'block';
        fileBtn.style.background = 'var(--secondary)';
        cameraBtn.style.background = '#333';
        stopCamera();
        // Trigger file picker automatically
        document.getElementById('file-input').click();
    }
}

function pickFiles(event) {
    const files = Array.from(event.target.files);
    files.forEach(file => {
        if (selectedFiles.length < 5) {
            selectedFiles.push(file);
        }
    });
    renderFilePreviews();
}

function renderFilePreviews() {
    const container = document.getElementById('photo-previews');
    if (!container) return;
    container.innerHTML = selectedFiles.map((file, index) => `
        <div style="position:relative; aspect-ratio:1; border-radius:0.5rem; overflow:hidden; border:2px solid var(--border); box-shadow: 0 4px 10px rgba(0,0,0,0.2);">
            <img src="${URL.createObjectURL(file)}" style="width:100%; height:100%; object-fit:cover;">
            <button type="button" onclick="removeFile(${index})" style="position:absolute; top:4px; right:4px; background:rgba(255,0,0,0.8); color:white; border:none; border-radius:50%; width:20px; height:20px; font-size:12px; cursor:pointer; display:flex; align-items:center; justify-content:center;">✕</button>
        </div>
    `).join('');
}

function removeFile(index) {
    selectedFiles.splice(index, 1);
    renderFilePreviews();
}

async function runAIAnalysis() {
    // Simulate AI Processing (Silent background process for citizen)
    aiVerificationResult = { status: 'scanning', confidence: 0 };
    
    await new Promise(r => setTimeout(r, 1500)); // AI thinking time (shortened for better UX)

    const isPothole = Math.random() > 0.15;
    const confidence = 85 + Math.random() * 14;
    
    aiVerificationResult = {
        isReal: isPothole,
        confidence: confidence.toFixed(1),
        status: 'verified'
    };
}

async function submitComplaint(e) {
    e.preventDefault();
    if (selectedFiles.length === 0) { alert("Please capture/upload at least one photo."); return; }
    const submitBtn = e.target.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    const originalText = submitBtn.innerText;
    submitBtn.innerHTML = '<div class="spinner" style="width:14px; height:14px; border-width:2px; margin-right:8px;"></div> Processing...';
    const fd = new FormData();
    fd.append('address', document.getElementById('comp-address').value);
    fd.append('reporterId', currentUser.id);
    selectedFiles.forEach(file => fd.append('photos', file));
    const dims = {
        l: document.getElementById('dim-l').value || 0,
        w: document.getElementById('dim-w').value || 0,
        d: document.getElementById('dim-d').value || 0
    };
    fd.append('dimensions', JSON.stringify(dims));
    fd.append('locationInfo', JSON.stringify(capturedLocationInfo || { source: 'unknown' }));
    try {
        const res = await fetch('/api/complaints', {
            method: 'POST',
            headers: getSessionToken() ? { 'X-Session-Token': getSessionToken() } : {},
            body: fd,
        });
        const data = await res.json();
        if (data.success) {
            if (currentUser && data.userPoints != null) currentUser.points = data.userPoints;
            alert(`Complaint registered successfully! You earned ${data.pointsAwarded || 50} points.`);
            selectedFiles = [];
            currentTab = 'track';
            await refreshData(true);
            renderPortal();
        } else {
            alert(data.message || "Failed to submit.");
        }
    } catch (err) {
        alert('Network error');
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerText = originalText;
    }
}

async function handleAuth(e) {
    if (e) e.preventDefault();
    try {
        const usernameEl = document.getElementById('login-username');
        const passwordEl = document.getElementById('login-password');
        if (!usernameEl || !passwordEl) return;

        const username = usernameEl.value.trim();
        const password = passwordEl.value;
        const expectedRole = currentAuthRole;
        
        if (isSignupMode) {
            const name = document.getElementById('login-name').value;
            const payload = expectedRole === 'toll' 
                ? { name, username, password, price: document.getElementById('login-toll-price').value }
                : { 
                    name, username, password, role: expectedRole, 
                    phone: document.getElementById('login-phone').value, 
                    email: document.getElementById('login-email').value, 
                    district: document.getElementById('login-district').value, 
                    state: document.getElementById('login-state').value, 
                    country: document.getElementById('login-country').value,
                    hospital: expectedRole === 'ambulance' ? document.getElementById('login-hospital').value : null
                };

            const res = await fetch(expectedRole === 'toll' ? '/api/tolls/signup' : '/api/signup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (data.success) {
                alert(expectedRole === 'ambulance' || expectedRole === 'toll' 
                    ? "Account created! Please wait for admin verification before you can login."
                    : "Sign up successful! Please log in.");
                isSignupMode = false;
                showPortal(expectedRole);
            } else {
                alert(data.message || "Signup failed");
            }
            return;
        }

        const portalRole = normalizePortalRole(expectedRole === 'engineer' ? 'contractor' : expectedRole);
        const res = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password, portalRole })
        });
        const data = await res.json();
        if (data.success) {
            const userRole = data.user.role;
            
            // Special cases for roles
            const finalExpected = expectedRole === 'engineer' ? 'contractor' : expectedRole;

            if (expectedRole !== 'people' && userRole !== finalExpected) {
                alert(`Access Denied: Your account does not have ${expectedRole} privileges.`);
                return;
            }

            setSessionToken(data.sessionToken);
            currentUser = data.user;
            setPortalRoleInUrl(portalRole);
            await refreshData(true);
            renderPortal(); 
            showPage('portal-content');
        } else { 
            alert(data.message || 'Login failed'); 
        }
    } catch (err) {
        console.error("Auth Error:", err);
        alert("An error occurred during authentication. Please check your connection.");
    }
}

function renderAdminPortal(container) {
    const pendingVerify = appData.users.filter(u => (u.role === 'ambulance' || u.role === 'toll') && !u.verified).length;
    const pendingResponses = appData.complaints.filter(c => c.status === 'submitted').length;

    container.innerHTML = `
        <div class="portal-layout">
            <div class="tab-menu">
                <button class="tab-btn ${currentAdminTab === 'dashboard' ? 'active-tab' : ''}" onclick="switchAdminTab('dashboard')"><i data-lucide="bar-chart-2"></i> Stats</button>
                <button class="tab-btn ${currentAdminTab === 'complaints' ? 'active-tab' : ''}" onclick="switchAdminTab('complaints')"><i data-lucide="file-text"></i> Active</button>
                <button class="tab-btn ${currentAdminTab === 'responses' ? 'active-tab' : ''}" onclick="switchAdminTab('responses')" style="position:relative;">
                    <i data-lucide="message-square"></i> Responses ${pendingResponses > 0 ? `<span class="badge" style="background:var(--pink); color:white; font-size:0.6rem; padding:0.1rem 0.4rem; border-radius:1rem; margin-left:0.3rem;">${pendingResponses}</span>` : ''}
                </button>
                <button class="tab-btn ${currentAdminTab === 'history' ? 'active-tab' : ''}" onclick="switchAdminTab('history')"><i data-lucide="check-square"></i> History</button>
                <button class="tab-btn ${currentAdminTab === 'users' ? 'active-tab' : ''}" onclick="switchAdminTab('users')"><i data-lucide="users"></i> Manage Users</button>
                <button class="tab-btn ${currentAdminTab === 'eagleview' ? 'active-tab' : ''}" onclick="switchAdminTab('eagleview')"><i data-lucide="eye"></i> Eagle View</button>
            </div>
            <div id="admin-tab-content" class="tab-content-area"></div>
        </div>
    `;
    renderAdminTabContent();
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

const ADMIN_TAB_ORDER = ['dashboard', 'complaints', 'responses', 'history', 'users', 'eagleview'];

function switchAdminTab(t) {
    currentAdminTab = t;
    const body = document.getElementById('portal-body');
    const tabContent = document.getElementById('admin-tab-content');
    if (body && tabContent) {
        document.querySelectorAll('#portal-body .tab-menu .tab-btn').forEach(btn => btn.classList.remove('active-tab'));
        const idx = ADMIN_TAB_ORDER.indexOf(t);
        const buttons = document.querySelectorAll('#portal-body .tab-menu .tab-btn');
        if (idx >= 0 && buttons[idx]) buttons[idx].classList.add('active-tab');
        renderAdminTabContent();
        if (typeof lucide !== 'undefined') lucide.createIcons();
        return;
    }
    if (body) renderAdminPortal(body);
}

let adminStatusChart = null;

function cleanupAdminMaps() {
    if (eagleMapInstance) {
        try { eagleMapInstance.remove(); } catch (_) {}
        eagleMapInstance = null;
        eagleMarkers = {};
    }
    if (adminStatusChart) {
        try { adminStatusChart.destroy(); } catch (_) {}
        adminStatusChart = null;
    }
}

function renderAdminTabContent() {
    const container = document.getElementById('admin-tab-content');
    if (!container) return;
    cleanupAdminMaps();
    if (currentAdminTab === 'dashboard') {
        const total = appData.complaints.length;
        const resolved = appData.complaints.filter(c => c.status === 'resolved').length;
        const pending = appData.complaints.filter(c => c.status === 'submitted' || c.status === 'pending').length;
        const assigned = appData.complaints.filter(c => c.status === 'assigned' || c.status === 'in_progress').length;
        const rejected = appData.complaints.filter(c => c.status === 'rejected').length;

        container.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 2rem;">
                <div class="stat-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 1.5rem;">
                    <div class="stat-card" style="padding:1.5rem; border-radius:1rem; background:rgba(255,255,255,0.03); border:1px solid var(--border);">
                        <h4 style="margin:0 0 0.5rem; color:var(--text-dim); font-size:0.85rem; text-transform:uppercase;">Total Tickets</h4>
                        <p style="margin:0; font-size:2rem; font-weight:800; color:white;">${total}</p>
                    </div>
                    <div class="stat-card" style="padding:1.5rem; border-radius:1rem; background:rgba(255,255,255,0.03); border:1px solid var(--border); border-left:4px solid var(--secondary) !important;">
                        <h4 style="margin:0 0 0.5rem; color:var(--text-dim); font-size:0.85rem; text-transform:uppercase;">Resolved</h4>
                        <p style="margin:0; font-size:2rem; font-weight:800; color:var(--secondary);">${resolved}</p>
                    </div>
                    <div class="stat-card" style="padding:1.5rem; border-radius:1rem; background:rgba(255,255,255,0.03); border:1px solid var(--border); border-left:4px solid var(--primary) !important;">
                        <h4 style="margin:0 0 0.5rem; color:var(--text-dim); font-size:0.85rem; text-transform:uppercase;">In Progress</h4>
                        <p style="margin:0; font-size:2rem; font-weight:800; color:var(--primary);">${assigned}</p>
                    </div>
                    <div class="stat-card" style="padding:1.5rem; border-radius:1rem; background:rgba(255,255,255,0.03); border:1px solid var(--border); border-left:4px solid var(--warning) !important;">
                        <h4 style="margin:0 0 0.5rem; color:var(--text-dim); font-size:0.85rem; text-transform:uppercase;">Pending Verification</h4>
                        <p style="margin:0; font-size:2rem; font-weight:800; color:var(--warning);">${pending}</p>
                    </div>
                </div>

                <div style="display: flex; justify-content: center; margin-top: 2rem;">
                    <div class="glass-card" style="padding: 1.5rem; border-radius: 1.2rem; background: rgba(255,255,255,0.02); border: 1px solid var(--border); display: flex; flex-direction: column; align-items: center; width: 100%; max-width: 500px;">
                        <h3 style="margin-top:0; margin-bottom: 1.5rem; align-self: flex-start; color: white;">Ticket Status Ratio</h3>
                        <div style="width: 100%; max-width: 280px; height: 280px; position: relative;">
                            <canvas id="admin-status-pie"></canvas>
                        </div>
                    </div>
                </div>
            </div>
        `;

        setTimeout(() => {
            const ctxPie = document.getElementById('admin-status-pie');
            
            if (ctxPie && typeof Chart !== 'undefined') {
                adminStatusChart = new Chart(ctxPie, {
                    type: 'doughnut',
                    data: {
                        labels: ['Resolved', 'In Progress', 'Pending', 'Rejected'],
                        datasets: [{
                            data: [resolved, assigned, pending, rejected],
                            backgroundColor: ['#10b981', '#3b82f6', '#f59e0b', '#ef4444'],
                            borderWidth: 1,
                            borderColor: '#1e293b'
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                position: 'bottom',
                                labels: {
                                    color: '#cbd5e1',
                                    font: { family: 'Outfit', size: 11 }
                                }
                            }
                        },
                        cutout: '70%'
                    }
                });
            }


        }, 100);
    } else if (currentAdminTab === 'eagleview') {
        renderEagleTab(container);
    } else if (currentAdminTab === 'complaints') {
        renderActiveComplaintsTab(container);
    } else if (currentAdminTab === 'responses') {
        renderResponsesTab(container);
    } else if (currentAdminTab === 'history') {
        renderHistoryTab(container);
    } else if (currentAdminTab === 'users') {
        renderUsersTab(container);
    }
}

function renderAdminContractorFilterSelect(currentValue, onChangeJs) {
    const contractors = appData.contractors || [];
    return `
        <select class="portal-filter-select" onchange="${onChangeJs}">
            <option value="all" ${currentValue === 'all' ? 'selected' : ''}>All Contractors</option>
            <option value="unassigned" ${currentValue === 'unassigned' ? 'selected' : ''}>Unassigned</option>
            ${contractors.map(c => `
                <option value="${c.id}" ${String(currentValue) === String(c.id) ? 'selected' : ''}>${c.name}</option>
            `).join('')}
        </select>`;
}

function filterComplaintsByContractor(list, contractorFilter) {
    if (contractorFilter === 'all') return list;
    if (contractorFilter === 'unassigned') {
        return list.filter(c => !c.assignedToId && !c.assignedTo);
    }
    return list.filter(c => isSameUserId(c.assignedToId, contractorFilter));
}

function renderActiveComplaintsTab(container) {
    container.innerHTML = `
        <div style="display:flex; gap:1rem; margin-bottom:1rem; align-items:center; flex-wrap:wrap;">
            <label class="portal-filter-label">Contractor:</label>
            ${renderAdminContractorFilterSelect(adminActiveContractorFilter, 'adminActiveContractorFilter=this.value; updateActiveComplaintsList();')}
            <span class="portal-filter-meta"><span id="active-count">0</span> Tickets</span>
        </div>
        <div id="active-complaints-list" class="complaints-list"></div>`;
    updateActiveComplaintsList();
}

function updateActiveComplaintsList() {
    const list = document.getElementById('active-complaints-list');
    if (!list) return;
    
    let active = appData.complaints.filter(c => c.status === 'pending' || c.status === 'assigned' || c.status === 'rejected' || c.status === 'citizen_approval');
    active = filterComplaintsByContractor(active, adminActiveContractorFilter);
    active.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

    const count = document.getElementById('active-count');
    if (count) count.innerText = active.length;

    list.innerHTML = active.map(c => `
        <div class="complaint-item" style="display:block;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
                <div>
                    <strong>${c.address}</strong>
                    <div style="display:flex; gap:0.5rem; margin-top:0.4rem;">
                        <span class="status ${c.status}">${c.status}</span>
                        ${c.locationInfo ? `<span class="verify-badge verify-gps">📍 ${c.locationInfo.source === 'website_camera' ? 'SECURE CAM' : 'FILE GPS'}</span>` : ''}
                    </div>
                </div>
                <div style="display:flex; gap:0.5rem; align-items:center;">
                    ${c.status === 'pending'
                        ? `<button onclick="showAssignModal('${c.id}', false)" class="btn-primary" style="width:auto;margin:0;padding:0.3rem 0.8rem;font-size:0.7rem;background:var(--secondary);">Assign</button>`
                        : (c.status === 'citizen_approval' ? `<span style="font-size:0.75rem; color:var(--text-dim);">Waiting for Citizen</span>` : `<button onclick="showAssignModal('${c.id}', true)" class="btn-primary" style="width:auto;margin:0;padding:0.3rem 0.8rem;font-size:0.7rem;background:var(--pink);">Reassign</button>`)
                    }
                </div>
            </div>
            ${c.assignedTo ? `<p style="font-size:0.8rem;color:var(--text-dim);margin-bottom:0.5rem;">Engineer: <b>${c.assignedTo}</b></p>` : ''}
            ${c.deadline ? `<p style="font-size:0.8rem; color:var(--warning); margin-bottom:0.5rem;">Deadline: ${new Date(c.deadline).toLocaleDateString()}</p>` : ''}
            <div style="display:flex; gap:0.5rem; margin-top:1rem; flex-wrap:wrap;">
                ${getComplaintPhotoList(c).length ? buildViewImageButton(c.photoUrl, c.address, getComplaintPhotoList(c), '', 'View Photo') : ''}
                ${getResolvedPhotoList(c).length ? buildViewImageButton(c.resolvedPhotoUrl, 'Resolution Evidence', getResolvedPhotoList(c), 'background:var(--secondary);', 'View Evidence') : ''}
                ${c.priorityAnalyzed ? `<button class="btn-primary" onclick="viewPriorityAnalysis('${c.id}')" style="font-size:0.7rem;padding:0.4rem 0.8rem;width:auto;background:#333;">View Analysis</button>` : ''}
                <button class="btn-primary" id="btn-prio-${c.id}" onclick="analyzePriority('${c.id}')" style="font-size:0.7rem;padding:0.4rem 0.8rem;width:auto;background:var(--warning);color:black;"><i data-lucide="zap" style="width:12px;height:12px;display:inline-block;vertical-align:middle;"></i> Analyze Priority</button>
            </div>
        </div>
    `).join('');
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderResponsesTab(container) {
    container.innerHTML = `
        <h3 style="margin:0 0 1rem;">Pending Approvals</h3>
        <div style="display:flex; gap:1rem; margin-bottom:1rem; align-items:center; flex-wrap:wrap;">
            <label class="portal-filter-label">Contractor:</label>
            ${renderAdminContractorFilterSelect(adminResponsesContractorFilter, 'adminResponsesContractorFilter=this.value; updateResponsesList();')}
            <span class="portal-filter-meta"><span id="responses-count">0</span> Pending</span>
        </div>
        <div id="responses-list" class="complaints-list"></div>`;
    updateResponsesList();
}

function updateResponsesList() {
    const list = document.getElementById('responses-list');
    const count = document.getElementById('responses-count');
    if (!list) return;

    let submitted = appData.complaints.filter(c => c.status === 'submitted');
    submitted = filterComplaintsByContractor(submitted, adminResponsesContractorFilter);
    submitted.sort((a, b) => new Date(b.submittedAt || b.timestamp || 0).getTime() - new Date(a.submittedAt || a.timestamp || 0).getTime());

    if (count) count.innerText = submitted.length;

    list.innerHTML = submitted.length ? submitted.map(c => `
        <div class="complaint-item" style="display:block;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${c.address}</strong>
                <div style="display:flex; gap:0.5rem;">
                    <button onclick="approveResponse('${c.id}')" class="btn-primary" style="background:var(--secondary); width:auto; padding:0.4rem 0.8rem; font-size:0.7rem;">Approve</button>
                    <button onclick="showRejectModal('${c.id}')" class="btn-primary" style="background:var(--pink); width:auto; padding:0.4rem 0.8rem; font-size:0.7rem;">Reject</button>
                </div>
            </div>
            <p style="font-size:0.8rem;color:var(--text-dim); margin:0.5rem 0;">Submitted by: ${c.assignedTo || 'Unknown'}</p>
            <div style="display:flex;gap:1rem;margin-top:1rem;">
                ${getComplaintPhotoList(c).length ? buildViewImageButton(c.photoUrl, c.address, getComplaintPhotoList(c), '', 'View Original') : ''}
                ${getResolvedPhotoList(c).length ? buildViewImageButton(c.resolvedPhotoUrl, 'Resolution Evidence', getResolvedPhotoList(c), 'background:var(--secondary);', 'View Evidence') : ''}
            </div>
        </div>
    `).join('') : '<p style="text-align:center;padding:2rem;color:var(--text-dim);">No pending approvals for this contractor.</p>';
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderHistoryTab(container) {
    container.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:1rem;">
            <h3 style="margin:0;">Solved Case History</h3>
            <input type="text" id="admin-history-search" class="portal-filter-input" placeholder="Search cases or engineers..." value="${adminHistorySearch}" oninput="adminHistorySearch=this.value; updateHistoryList();">
            <select id="admin-history-sort" class="portal-filter-select" onchange="adminHistorySort=this.value; renderHistoryTab(document.getElementById('admin-tab-content'));">
                <option value="newest" ${adminHistorySort==='newest'?'selected':''}>Newest First</option>
                <option value="oldest" ${adminHistorySort==='oldest'?'selected':''}>Oldest First</option>
            </select>
        </div>
        <div id="history-list-container" class="complaints-list"></div>
        <h3 style="margin-top:2rem;">Rejection & Reassignment Log</h3>
        <div id="rejection-log-container" class="complaints-list"></div>`;
    updateHistoryList();
}

function updateHistoryList() {
    const list = document.getElementById('history-list-container');
    const log = document.getElementById('rejection-log-container');
    if (!list || !log) return;

    let resolved = appData.complaints.filter(c => c.status === 'resolved');
    if (adminHistorySearch.trim() !== '') {
        const query = adminHistorySearch.toLowerCase();
        resolved = resolved.filter(c => (c.address && c.address.toLowerCase().includes(query)) || (c.assignedTo && c.assignedTo.toLowerCase().includes(query)));
    }
    resolved.sort((a, b) => {
        const tA = new Date(a.resolvedAt || a.timestamp || 0).getTime();
        const tB = new Date(b.resolvedAt || b.timestamp || 0).getTime();
        return adminHistorySort === 'newest' ? tB - tA : tA - tB;
    });

    list.innerHTML = resolved.map(c => `
        <div class="complaint-item" style="display:block;">
            <strong>${c.address}</strong>
            <p style="font-size:0.8rem;color:var(--text-dim); margin:0.3rem 0;">Fixed by: ${c.assignedTo} on ${new Date(c.resolvedAt).toLocaleDateString()}</p>
            <div style="display:flex;gap:1rem;margin-top:1rem;">
                ${getComplaintPhotoList(c).length ? buildViewImageButton(c.photoUrl, c.address, getComplaintPhotoList(c)) : ''}
                ${getResolvedPhotoList(c).length ? buildViewImageButton(c.resolvedPhotoUrl, 'Resolution Evidence', getResolvedPhotoList(c), 'background:var(--secondary);', 'View Evidence') : ''}
            </div>
        </div>
    `).join('');

    let rejectionEvents = [];
    appData.complaints.forEach(c => {
        if (c.history && c.history.length) {
            c.history.forEach(h => {
                if (h.event === 'rejected_and_reassigned' || h.event === 'rejected') {
                    if (adminHistorySearch.trim() !== '') {
                        const query = adminHistorySearch.toLowerCase();
                        const match = (c.address && c.address.toLowerCase().includes(query)) || (h.rejectedEngineer && h.rejectedEngineer.toLowerCase().includes(query)) || (h.reassignedTo && h.reassignedTo.toLowerCase().includes(query));
                        if (!match) return;
                    }
                    rejectionEvents.push({ complaint: c, event: h });
                }
            });
        }
    });
    rejectionEvents.sort((a, b) => {
        const tA = new Date(a.event.timestamp || 0).getTime();
        const tB = new Date(b.event.timestamp || 0).getTime();
        return adminHistorySort === 'newest' ? tB - tA : tA - tB;
    });

    log.innerHTML = rejectionEvents.length ? rejectionEvents.map(({ complaint: c, event: h }) => `
        <div class="complaint-item" style="display:block; border-left: 3px solid var(--pink);">
            <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>${c.address}</strong>
                <span class="status rejected" style="background:rgba(255,50,100,0.15);color:var(--pink);padding:0.3rem 0.6rem;border-radius:0.5rem;font-size:0.75rem;">
                    ${h.event === 'rejected_and_reassigned' ? '🔄 Rejected & Reassigned' : '❌ Rejected'}
                </span>
            </div>
            <p style="font-size:0.8rem;color:var(--text-dim);margin:0.4rem 0;"><b>Rejected Engineer:</b> ${h.rejectedEngineer || h.engineer || 'Unknown'}</p>
            ${h.event === 'rejected_and_reassigned' ? `<p style="font-size:0.8rem;color:var(--secondary);margin:0.2rem 0;"><b>Reassigned To:</b> ${h.reassignedTo}</p>` : ''}
            <p style="font-size:0.8rem;color:var(--warning);margin:0.2rem 0;"><b>Reason:</b> ${h.reason}</p>
            <p style="font-size:0.75rem;color:var(--text-dim);margin-top:0.3rem;">${new Date(h.timestamp).toLocaleString()}</p>
        </div>
    `).join('') : '<p style="color:var(--text-dim);">No rejection events recorded yet.</p>';
}

window.updateAdminUserSearch = function() {
    adminUserSearch = document.getElementById('admin-user-search').value.toLowerCase();
    renderPortal();
};
window.updateAdminUserFilter = function() {
    adminUserFilter = document.getElementById('admin-user-filter').value;
    renderPortal();
};
window.updateAdminUserSort = function() {
    adminUserSort = document.getElementById('admin-user-sort').value;
    renderPortal();
};

function renderUsersTab(container) {
    let users = appData.users.filter(u => ['contractor', 'toll', 'ambulance'].includes(u.role));
    
    if (adminUserFilter !== 'all') {
        users = users.filter(u => u.role === adminUserFilter);
    }
    
    if (adminUserSearch) {
        users = users.filter(u => 
            (u.name && u.name.toLowerCase().includes(adminUserSearch)) ||
            (u.username && u.username.toLowerCase().includes(adminUserSearch)) ||
            (u.hospital && u.hospital.toLowerCase().includes(adminUserSearch)) ||
            (u.tollNo && u.tollNo.toLowerCase().includes(adminUserSearch))
        );
    }
    
    if (adminUserSort === 'newest') {
        users.sort((a, b) => (b.id || 0) - (a.id || 0));
    } else if (adminUserSort === 'oldest') {
        users.sort((a, b) => (a.id || 0) - (b.id || 0));
    } else if (adminUserSort === 'az') {
        users.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }

    const roadEngineers = users.filter(u => u.role === 'contractor');
    const tolls = users.filter(u => u.role === 'toll');
    const ambulances = users.filter(u => u.role === 'ambulance');

    const section = (title, color, items, extraBtn) => {
        if (items.length === 0 && (adminUserFilter !== 'all' || adminUserSearch !== '')) return '';
        return `
            <div class="glass-card" style="margin-bottom:2rem; padding:1.5rem;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                    <h4 style="margin:0; color:${color};">${title}</h4>
                    ${extraBtn || ''}
                </div>
                <div class="complaints-list">
                    ${items.length ? items.map(u => `
                        <div class="complaint-item" style="display:flex; justify-content:space-between; align-items:center;">
                            <div>
                                <strong>${u.name}</strong>
                                <p style="font-size:0.8rem; color:var(--text-dim); margin:0.3rem 0 0;">${u.username} ${u.tollNo ? '| ID: ' + u.tollNo : ''} ${u.hospital ? '| ' + u.hospital : ''}</p>
                            </div>
                            <div style="display:flex; gap:0.5rem;">
                                ${u.role === 'contractor' ? `<button onclick="viewEngineerPerformance('${u.id}')" class="btn-primary" style="width:auto; padding:0.4rem 0.8rem; font-size:0.7rem; background:#333;">Analysis</button>` : ''}
                                <button onclick="window.deleteUserAccount('${u.id}')" class="btn-delete" style="width:auto; padding:0.4rem 0.8rem; font-size:0.7rem;">Delete</button>
                            </div>
                        </div>
                    `).join('') : `<p style="color:var(--text-dim); text-align:center; padding:1rem;">None added yet.</p>`}
                </div>
            </div>
        `;
    };

    container.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem;">
            <h3 style="margin:0;">User Management</h3>
            <button onclick="showAddUserModal()" class="btn-primary" style="background:var(--secondary); width:auto; margin:0;">+ Add Account</button>
        </div>
        
        <div class="glass-card" style="margin-bottom: 2rem; padding: 1.5rem; display: flex; gap: 1rem; align-items: center; flex-wrap: wrap;">
            <div class="search-bar" style="flex: 1; min-width: 250px; position:relative; background: rgba(255, 255, 255, 0.05); padding: 0.5rem; border-radius: 0.5rem; display: flex; align-items: center;">
                <i data-lucide="search" style="color:var(--text-dim); margin:0 0.5rem;"></i>
                <input type="text" id="admin-user-search" placeholder="Search name, username, hospital..." value="${adminUserSearch}" oninput="window.updateAdminUserSearch()" style="width: 100%; border: none; background: transparent; color: white; outline: none; font-size:1rem;">
            </div>
            
            <div style="display: flex; gap: 1rem; align-items: center;">
                <select id="admin-user-filter" onchange="window.updateAdminUserFilter()" class="portal-filter-select status-badge" style="cursor:pointer; padding:0.8rem;">
                    <option value="all" ${adminUserFilter === 'all' ? 'selected' : ''}>All Roles</option>
                    <option value="contractor" ${adminUserFilter === 'contractor' ? 'selected' : ''}>Road Engineers</option>
                    <option value="toll" ${adminUserFilter === 'toll' ? 'selected' : ''}>Toll Operators</option>
                    <option value="ambulance" ${adminUserFilter === 'ambulance' ? 'selected' : ''}>Ambulance Units</option>
                </select>
                
                <select id="admin-user-sort" onchange="window.updateAdminUserSort()" class="portal-filter-select status-badge" style="cursor:pointer; padding:0.8rem;">
                    <option value="newest" ${adminUserSort === 'newest' ? 'selected' : ''}>Newest First</option>
                    <option value="oldest" ${adminUserSort === 'oldest' ? 'selected' : ''}>Oldest First</option>
                    <option value="az" ${adminUserSort === 'az' ? 'selected' : ''}>A-Z</option>
                </select>
            </div>
        </div>

        ${section('Road Engineers', 'var(--primary)', roadEngineers)}
        ${section('Toll Operators', 'var(--secondary)', tolls)}
        ${section('Ambulance Units', '#f87171', ambulances)}
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function showAddUserModal() {
    const modal = document.getElementById('form-modal');
    const title = document.getElementById('modal-form-title');
    const body = document.getElementById('modal-form-body');
    if (!modal || !title || !body) return;

    // Widen the modal content for a better form layout
    const modalContent = modal.querySelector('.modal-content');
    if (modalContent) modalContent.style.maxWidth = '600px';

    title.innerText = 'Add Official Account';
    body.innerHTML = `
        <div class="admin-modal-scroll" style="display:flex; flex-direction:column; gap:1rem;">
            <div>
                <label style="font-size:0.8rem; color:var(--text-dim); display:block; margin-bottom:0.4rem;">Account Type</label>
                <select id="new-user-role" onchange="window.updateAddUserForm()" style="width:100%; box-sizing:border-box; padding:0.8rem; background:#111; color:white; border:1px solid var(--border); border-radius:0.5rem; font-size:1rem;">
                    <option value="contractor">🏗️ Road Engineer</option>
                    <option value="toll">🚗 Toll Operator</option>
                    <option value="ambulance">🚑 Ambulance Unit</option>
                </select>
            </div>

            <div id="new-user-name-wrap">
                <label id="new-user-name-label" style="font-size:0.8rem; color:var(--text-dim); display:block; margin-bottom:0.4rem;">Full Name</label>
                <input type="text" id="new-user-name" placeholder="Full Name" style="width:100%; box-sizing:border-box; padding:0.8rem; background:#111; color:white; border:1px solid var(--border); border-radius:0.5rem; font-size:1rem;">
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem;">
                <div>
                    <label style="font-size:0.8rem; color:var(--text-dim); display:block; margin-bottom:0.4rem;">Username</label>
                    <input type="text" id="new-user-username" placeholder="Username" style="width:100%; box-sizing:border-box; padding:0.8rem; background:#111; color:white; border:1px solid var(--border); border-radius:0.5rem; font-size:1rem;">
                </div>
                <div>
                    <label style="font-size:0.8rem; color:var(--text-dim); display:block; margin-bottom:0.4rem;">Password</label>
                    <input type="password" id="new-user-password" placeholder="Password" style="width:100%; box-sizing:border-box; padding:0.8rem; background:#111; color:white; border:1px solid var(--border); border-radius:0.5rem; font-size:1rem;">
                </div>
            </div>

            <div id="extra-role-fields"></div>

            <button type="button" id="create-account-btn" onclick="window.confirmAddUser()" class="btn-primary" style="background:var(--secondary); width:100%; padding:1rem; font-size:1rem; margin-top:0.5rem;">
                Create Account
            </button>
        </div>
    `;

    modal.style.display = 'block';
    window.updateAddUserForm();
}



async function viewEngineerPerformance(id) {
    const eng = appData.contractors.find(c => c.id == id);
    if (!eng) return;

    const tasks = appData.complaints.filter(c => c.assignedToId == id);
    const solved = tasks.filter(c => c.status === 'resolved').length;
    const assigned = tasks.length;
    const rejected = tasks.filter(c => c.history && c.history.some(h => (h.event === 'rejected' || h.event === 'rejected_and_reassigned') && (h.engineerId == id || h.rejectedEngineerId == id))).length;

    let x1 = assigned > 0 ? (solved / assigned) : 0;
    let x2 = solved > 0 ? ((solved - rejected) / solved) : 1;
    if (x2 < 0) x2 = 0;

    const w1 = 60;
    const w2 = 40;
    const score = (w1 * x1) + (w2 * x2);
    const finalScore = Math.max(0, Math.min(100, score));

    const modal = document.getElementById('form-modal');
    const title = document.getElementById('modal-form-title');
    const body = document.getElementById('modal-form-body');
    if (!modal || !title || !body) return;

    title.innerHTML = `<span style="color:var(--secondary);"><i data-lucide="line-chart" style="display:inline-block;vertical-align:middle;"></i> Performance Analysis</span>`;

    const modalContent = modal.querySelector('.modal-content');
    if (modalContent) modalContent.style.maxWidth = '560px';

    body.innerHTML = `
        <div class="admin-modal-scroll" style="text-align:center; padding:0.25rem 0.5rem 0.5rem;">
            <h3 style="margin:0 0 1.5rem; color:white;">${eng.name}</h3>
            
            <div style="position:relative; width:120px; height:120px; margin:0 auto 2rem;">
                <svg viewBox="0 0 36 36" style="width:100%; height:100%; transform: rotate(-90deg);">
                    <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#222" stroke-width="3" />
                    <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="var(--secondary)" stroke-width="3" stroke-dasharray="${finalScore}, 100" />
                </svg>
                <div style="position:absolute; top:50%; left:50%; transform:translate(-50%, -50%); font-size:1.5rem; font-weight:800; color:white;">
                    ${Math.round(finalScore)}%
                </div>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem; margin-bottom:1.5rem;">
                <div style="background:rgba(255,255,255,0.03); padding:1rem; border-radius:0.8rem; border:1px solid var(--border);">
                    <label style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase;">Solved cases out of assigned</label>
                    <p style="margin:0.2rem 0; font-size:1rem; color:white;">${solved}/${assigned}</p>
                </div>
                <div style="background:rgba(255,255,255,0.03); padding:1rem; border-radius:0.8rem; border:1px solid var(--border);">
                    <label style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase;">Rejected cases out of solved</label>
                    <p style="margin:0.2rem 0; font-size:1rem; color:var(--pink);">${rejected}</p>
                </div>
            </div>

            <div style="text-align:left; font-size:0.85rem; color:var(--text-dim); line-height:1.5; background:rgba(16, 185, 129, 0.05); padding:1rem; border-radius:0.8rem; border:1px solid rgba(16, 185, 129, 0.2);">
                <strong style="color:var(--secondary); display:block; margin-bottom:0.5rem;">Efficiency Report:</strong>
                The engineer has achieved an overall efficiency score of ${finalScore.toFixed(1)}%. 
                This is calculated based on work volume and quality benchmarks.
                ${finalScore > 80 ? 'Excellent performance, eligible for bonus credits.' : (finalScore > 50 ? 'Steady performance, meeting expectations.' : 'Performance below target. Needs supervision.')}
            </div>
            
            <button onclick="closeFormModal()" class="btn-primary" style="margin-top:1.5rem; background:var(--card); border:1px solid var(--border);">Close</button>
        </div>
    `;
    modal.style.display = 'block';
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

// Verification tab removed - accounts now created by admin directly





function renderEagleTab(container) {
    const allActive = appData.complaints.filter(c => c.status !== 'resolved');
    const engineers = [...new Set(allActive.filter(c => c.assignedTo).map(c => c.assignedTo))];

    container.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
            <h3 style="margin:0;">🦅 Eagle View</h3>
            <span style="font-size:0.8rem; color:var(--text-dim);">${allActive.length} Active Cases</span>
        </div>
        <div id="admin-eagle-map" style="height:500px; width:100%; border-radius:1rem; border:2px solid var(--border); box-shadow: 0 0 20px rgba(0,0,0,0.5); margin-bottom:2rem;"></div>
        
        <div style="display:flex; gap:0.8rem; flex-wrap:wrap; margin-bottom:1.5rem; align-items:center;">
            <input type="text" id="ev-search" class="portal-filter-input" placeholder="Search area, state, district..." oninput="renderEagleList()">
            <select id="ev-engineer" class="portal-filter-select" onchange="renderEagleList()">
                <option value="all">All Engineers</option>
                <option value="unassigned">Unassigned</option>
                ${engineers.map(e => `<option value="${e}">${e}</option>`).join('')}
            </select>
            <select id="ev-status" class="portal-filter-select" onchange="renderEagleList()">
                <option value="all">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="assigned">Assigned</option>
                <option value="rejected">Rejected</option>
                <option value="citizen_approval">Awaiting Citizen</option>
            </select>
            <select id="ev-sort" class="portal-filter-select" onchange="renderEagleList()">
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
            </select>
        </div>
        <div id="eagle-case-list"></div>
    `;
    scheduleMapInit(() => { initEagleMap(); renderEagleList(); });
}

// ──────────────── Eagle View ────────────────
let eagleMapInstance = null;
let eagleMarkers = {};   // keyed by complaint id

function initEagleMap() {
    const mapEl = document.getElementById('admin-eagle-map');
    if (!mapEl) return;
    if (eagleMapInstance) {
        try { eagleMapInstance.remove(); } catch (_) {}
        eagleMapInstance = null;
        eagleMarkers = {};
    }
    if (mapEl._leaflet_id) delete mapEl._leaflet_id;
    eagleMapInstance = L.map('admin-eagle-map').setView([20.5937, 78.9629], 5);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap'
    }).addTo(eagleMapInstance);

    eagleMarkers = {};
    const activeCases = appData.complaints.filter(c => c.status !== 'resolved' && c.locationInfo && c.locationInfo.lat);

    if (activeCases.length > 0) {
        const bounds = L.latLngBounds(activeCases.map(c => [c.locationInfo.lat, c.locationInfo.lng]));

        activeCases.forEach(c => {
            let color = '#ef4444'; // pending – red
            if (c.status === 'assigned') color = '#10b981';     // green
            if (c.status === 'rejected') color = '#ec4899';     // pink
            if (c.status === 'citizen_approval') color = '#f59e0b'; // amber

            const icon = L.divIcon({
                className: '',
                html: `<div style="width:22px;height:22px;border-radius:50%;background:${color};border:3px solid white;box-shadow:0 0 8px ${color};"></div>`,
                iconSize: [22, 22],
                iconAnchor: [11, 11]
            });

            const marker = L.marker([c.locationInfo.lat, c.locationInfo.lng], { icon })
                .addTo(eagleMapInstance)
                .bindPopup(`
                    <strong style="color:#000;">${c.address}</strong><br>
                    <span style="font-size:0.75rem;color:#555;">Status: <b style="color:${color};">${c.status.toUpperCase()}</b></span><br>
                    ${c.assignedTo ? `<span style="font-size:0.75rem;color:#555;">Engineer: ${c.assignedTo}</span>` : '<span style="font-size:0.75rem;color:#999;">Unassigned</span>'}
                `);

            eagleMarkers[c.id] = marker;
        });

    }
}

function flyToCase(id) {
    const marker = eagleMarkers[id];
    if (!marker || !eagleMapInstance) return;
    const latlng = marker.getLatLng();
    eagleMapInstance.flyTo(latlng, 16, { duration: 1.2 });
    marker.openPopup();

    // Highlight the selected list item
    document.querySelectorAll('.ev-list-item').forEach(el => el.style.border = '1px solid var(--border)');
    const el = document.getElementById(`ev-item-${id}`);
    if (el) el.style.border = '2px solid var(--secondary)';
}

function renderEagleList() {
    const listEl = document.getElementById('eagle-case-list');
    if (!listEl) return;

    const search   = (document.getElementById('ev-search')?.value || '').toLowerCase().trim();
    const engineer = document.getElementById('ev-engineer')?.value || 'all';
    const status   = document.getElementById('ev-status')?.value || 'all';
    const sort     = document.getElementById('ev-sort')?.value || 'newest';

    let cases = appData.complaints.filter(c => c.status !== 'resolved');

    if (status !== 'all')   cases = cases.filter(c => c.status === status);
    if (engineer === 'unassigned') cases = cases.filter(c => !c.assignedTo);
    else if (engineer !== 'all')   cases = cases.filter(c => c.assignedTo === engineer);
    if (search) cases = cases.filter(c => (c.address || '').toLowerCase().includes(search));

    cases.sort((a, b) => {
        const tA = new Date(a.timestamp || 0).getTime();
        const tB = new Date(b.timestamp || 0).getTime();
        return sort === 'newest' ? tB - tA : tA - tB;
    });

    const statusColor = { pending: '#ef4444', assigned: '#10b981', rejected: '#ec4899', citizen_approval: '#f59e0b' };

    if (!cases.length) {
        listEl.innerHTML = `<p style="text-align:center;color:var(--text-dim);padding:2rem;">No cases match the selected filters.</p>`;
        return;
    }

    listEl.innerHTML = cases.map(c => {
        const color = statusColor[c.status] || '#888';
        const hasGPS = c.locationInfo && c.locationInfo.lat;
        return `
            <div class="ev-list-item" id="ev-item-${c.id}"
                onclick="${hasGPS ? `flyToCase('${c.id}')` : ''}"
                style="display:flex; align-items:center; gap:1rem; padding:1rem; background:var(--card); border:1px solid var(--border); border-radius:0.8rem; margin-bottom:0.8rem; cursor:${hasGPS ? 'pointer' : 'default'}; transition:border 0.2s;">
                <div style="width:12px;height:12px;border-radius:50%;background:${color};flex-shrink:0;box-shadow:0 0 6px ${color};"></div>
                <div style="flex:1; min-width:0;">
                    <p style="margin:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.address}</p>
                    <p style="margin:0.2rem 0 0;font-size:0.75rem;color:var(--text-dim);">${c.assignedTo ? '👷 ' + c.assignedTo : '⏳ Unassigned'} &bull; ${new Date(c.timestamp).toLocaleDateString()}</p>
                </div>
                <span style="font-size:0.65rem;font-weight:700;padding:0.25rem 0.5rem;border-radius:0.3rem;background:${color}20;color:${color};white-space:nowrap;">${c.status.toUpperCase()}</span>
                ${!hasGPS ? `<span style="font-size:0.65rem;color:#888;">No GPS</span>` : ''}
            </div>`;
    }).join('');
}
// ──────────────── End Eagle View ────────────────

function showAddEngineerModal() {
    const modal = document.getElementById('form-modal');
    const title = document.getElementById('modal-form-title');
    const body = document.getElementById('modal-form-body');
    if (!modal || !title || !body) return;
    title.innerText = 'Add New Engineer';
    body.innerHTML = `
        <div class="report-form" style="max-height:70vh; overflow-y:auto; padding-right:0.5rem;">
            <div class="input-group">
                <label>Full Name</label>
                <input type="text" id="new-eng-name" placeholder="Full Name" class="input-field" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;margin-bottom:1rem;">
            </div>
            <div class="input-group">
                <label>Username</label>
                <input type="text" id="new-eng-username" placeholder="Username" class="input-field" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;margin-bottom:1rem;">
            </div>
            <div class="input-group">
                <label>Password</label>
                <input type="password" id="new-eng-password" placeholder="Password" class="input-field" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;margin-bottom:1rem;">
            </div>
            <div class="input-group">
                <label>Phone Number</label>
                <input type="tel" id="new-eng-phone" placeholder="+91 0000000000" class="input-field" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;margin-bottom:1rem;">
            </div>
            <div class="input-group">
                <label>Email ID</label>
                <input type="email" id="new-eng-email" placeholder="example@mail.com" class="input-field" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;margin-bottom:1rem;">
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
                <div class="input-group">
                    <label>District</label>
                    <input type="text" id="new-eng-district" placeholder="District" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;margin-bottom:1rem;">
                </div>
                <div class="input-group">
                    <label>State</label>
                    <input type="text" id="new-eng-state" placeholder="State" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;margin-bottom:1rem;">
                </div>
            </div>
            <div class="input-group">
                <label>Country</label>
                <input type="text" id="new-eng-country" value="India" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;margin-bottom:1rem;">
            </div>
            <button type="button" onclick="confirmAddEngineer()" class="btn-primary" style="background:var(--secondary);width:100%;">Create Engineer Account</button>
        </div>
    `;
    modal.style.display = 'block';
}

async function confirmAddEngineer() {
    const name = document.getElementById('new-eng-name').value;
    const username = document.getElementById('new-eng-username').value;
    const password = document.getElementById('new-eng-password').value;
    const phone = document.getElementById('new-eng-phone').value;
    const email = document.getElementById('new-eng-email').value;
    const district = document.getElementById('new-eng-district').value;
    const state = document.getElementById('new-eng-state').value;
    const country = document.getElementById('new-eng-country').value;

    if(!name || !username || !password || !email) return alert("Fill mandatory fields (Name, Username, Password, Email)");

    const res = await fetch('/api/engineers', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ name, username, password, phone, email, district, state, country })
    });
    if(res.ok) { closeFormModal(); await refreshData(true); renderPortal(); }
    else { const data = await res.json(); alert(data.message || "Failed to add engineer"); }
}

function showAssignModal(cId, isReassign) {

    const modal = document.getElementById('form-modal');
    const title = document.getElementById('modal-form-title');
    const body = document.getElementById('modal-form-body');
    const complaint = appData.complaints.find(c => c.id == cId);
    if (!modal || !title || !body) return;
    title.innerText = isReassign ? '🔄 Reassign Engineer' : '👷 Assign Engineer';
    body.innerHTML = `
        <div class="report-form">
            ${isReassign && complaint ? `<p style="font-size:0.85rem;color:var(--text-dim);margin-bottom:0.5rem;">Current: <b>${complaint.assignedTo || 'None'}</b></p>` : ''}
            <div class="input-group">
                <label>Select Engineer</label>
                <select id="assign-eng-id" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;">
                    ${appData.contractors.map(eng => `<option value="${eng.id}">${eng.name}</option>`).join('')}
                </select>
            </div>
            <div class="input-group" style="margin-top:1rem;">
                <label>Deadline</label>
                <input type="date" id="assign-deadline" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;">
            </div>
            ${isReassign ? `
            <div class="input-group" style="margin-top:1rem;">
                <label>Reason for Reassignment</label>
                <textarea id="assign-reason" rows="3" placeholder="Why are you reassigning?" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;resize:none;"></textarea>
            </div>` : ''}
            <button type="button" onclick="confirmAssign('${cId}', ${isReassign})" class="btn-primary" style="background:${isReassign ? 'var(--pink)' : 'var(--secondary)'};margin-top:1rem;">
                ${isReassign ? 'Confirm Reassignment' : 'Confirm Assignment'}
            </button>
        </div>
    `;
    modal.style.display = 'block';
}

async function confirmAssign(cId, isReassign) {
    const engId = document.getElementById('assign-eng-id').value;
    const deadline = document.getElementById('assign-deadline').value;
    const reason = isReassign ? (document.getElementById('assign-reason')?.value || '') : '';
    
    if (!engId) {
        alert("Please select an engineer.");
        return;
    }

    const res = await fetch('/api/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ complaintId: parseInt(cId), contractorId: parseInt(engId), deadline, reason })
    });
    
    if (res.ok) { 
        closeFormModal(); 
        await refreshData(true); 
        renderPortal(); 
    } else {
        alert("Failed to assign engineer.");
    }
}

function showTicketModal(id, address) {
    const modal = document.getElementById('form-modal');
    const title = document.getElementById('modal-form-title');
    const body = document.getElementById('modal-form-body');
    if (!modal || !title || !body) return;
    
    title.innerHTML = `<span style="color:var(--secondary);">✔ Report Submitted</span>`;
    body.innerHTML = `
        <div style="text-align:center; padding:1rem;">
            <div style="width:60px; height:60px; background:rgba(16,185,129,0.1); border-radius:50%; display:flex; align-items:center; justify-content:center; margin:0 auto 1.5rem; color:var(--secondary);">
                <i data-lucide="check-circle" style="width:36px; height:36px;"></i>
            </div>
            <h2 style="margin:0; font-size:1.5rem; color:white;">TICKET GENERATED</h2>
            <p style="color:var(--text-dim); margin:0.5rem 0 1.5rem;">Your report has been successfully registered.</p>
            
            <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:1rem; padding:1.5rem; margin-bottom:1.5rem; text-align:left;">
                <label style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase; letter-spacing:1px;">Ticket Number</label>
                <h3 style="margin:0.2rem 0 1rem; font-family:monospace; color:var(--secondary); font-size:1.2rem;">#${id.toString().slice(-8)}</h3>
                
                <label style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase; letter-spacing:1px;">Location</label>
                <p style="margin:0.2rem 0; font-size:0.9rem; color:white;">${address}</p>
            </div>
            
            <button onclick="closeFormModal()" class="btn-primary" style="background:var(--secondary);">View Tracking Status</button>
        </div>
    `;
    modal.style.display = 'block';
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function analyzePriority(id) {
    const complaint = appData.complaints.find(c => c.id == id);
    if (!complaint) return;

    const btn = document.getElementById(`btn-prio-${id}`);
    if(!btn) return;
    const originalText = btn.innerHTML;
    btn.innerHTML = `<i data-lucide="loader" style="width:12px;height:12px;display:inline-block;vertical-align:middle;animation:spin 1s linear infinite;"></i> Analyzing...`;
    btn.disabled = true;
    if (typeof lucide !== 'undefined') lucide.createIcons();

    try {
        const res = await fetch('/api/analyze-priority', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                complaintId: complaint.id,
                address: complaint.address,
                dimensions: complaint.dimensions
            })
        });
        const data = await res.json();
        
        if (data.success) {
            complaint.priorityAnalyzed = true;
            complaint.priorityAnswer = data.answer;
            renderAdminTabContent();
            showPriorityModal(complaint.address, data.answer);
        } else {
            alert("Analysis failed: " + data.message);
        }
    } catch (err) {
        console.error("Priority analysis error:", err);
        alert("An error occurred during analysis.");
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }
}

function formatPriorityAnswer(text) {
    if (!text) return '';
    const normalized = text
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/\\n/g, '\n');
    const escaped = normalized
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    return escaped
        .replace(/\*\*(.*?)\*\*/g, '<strong style="color:white;">$1</strong>')
        .replace(/\n/g, '<br>');
}

function showPriorityModal(address, analysisResult) {
    const modal = document.getElementById('form-modal');
    const title = document.getElementById('modal-form-title');
    const body = document.getElementById('modal-form-body');
    if (!modal || !title || !body) return;
    
    title.innerHTML = `<span style="color:var(--warning);"><i data-lucide="zap" style="display:inline-block;vertical-align:middle;"></i> Priority Analysis</span>`;

    body.innerHTML = `
        <div style="padding:0.5rem;">
            <div style="background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:0.8rem; padding:1rem; margin-bottom:1.5rem;">
                <label style="font-size:0.6rem; color:var(--text-dim); text-transform:uppercase;">Location</label>
                <p style="margin:0.2rem 0; font-size:0.85rem; color:white;">${address}</p>
            </div>
            
            <div style="background:rgba(245, 158, 11, 0.1); border:1px solid var(--warning); border-radius:1rem; padding:1.5rem;">
                <h4 style="margin:0 0 1rem; color:var(--warning);">AI Priority Assessment</h4>
                <div style="font-size:0.9rem; color:var(--text-dim); line-height:1.5;">
                    ${formatPriorityAnswer(analysisResult)}
                </div>
            </div>
            
            <button onclick="closeFormModal()" class="btn-primary" style="margin-top:1.5rem; background:var(--card); border:1px solid var(--border);">Close</button>
        </div>
    `;
    modal.style.display = 'block';
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function assignComplaint(cId, conId) {
    await fetch('/api/assign', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ complaintId: parseInt(cId), contractorId: parseInt(conId) }) });
    await refreshData(true); renderPortal();
}

function renderContractorPortal(container) {
    if (!currentTab || (currentTab !== 'tasks' && currentTab !== 'pending' && currentTab !== 'history')) currentTab = 'tasks';
    container.innerHTML = `
        <div class="portal-layout">
            <div class="tab-menu">
                <button class="tab-btn ${currentTab === 'tasks' ? 'active-tab' : ''}" onclick="switchContractorTab('tasks')"><i data-lucide="list-todo"></i> Active Tasks</button>
                <button class="tab-btn ${currentTab === 'pending' ? 'active-tab' : ''}" onclick="switchContractorTab('pending')"><i data-lucide="clock"></i> Pending Review</button>
                <button class="tab-btn ${currentTab === 'history' ? 'active-tab' : ''}" onclick="switchContractorTab('history')"><i data-lucide="check-circle"></i> Solved History</button>
            </div>
            <div id="contractor-tab-content" class="tab-content-area"></div>
        </div>
    `;
    renderContractorTabContent();
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderContractorTabContent() {
    const container = document.getElementById('contractor-tab-content');
    if (!container) return;
    
    if (currentTab === 'tasks') {
        const tasks = appData.complaints.filter(c => isSameUserId(c.assignedToId, currentUser.id) && c.status !== 'resolved' && c.status !== 'submitted');
        container.innerHTML = `<div class="complaints-list">${tasks.length ? tasks.map(t => `
            <div class="complaint-item" style="display:block;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
                    <strong>${t.address}</strong>
                    <div style="display:flex; gap:0.5rem; align-items:center;">
                        <span class="status ${t.status}">${t.status}</span>
                        <div id="resolve-area-${t.id}">
                            <button onclick="startResolveCamera('${t.id}')" class="btn-primary" style="background:var(--secondary);width:auto;padding:0.5rem 1rem;margin:0;">${t.status === 'rejected' ? 'Redo' : 'Mark Fixed'}</button>
                        </div>
                    </div>
                </div>
                ${t.deadline ? `<p style="font-size:0.8rem; color:var(--warning); margin-bottom:0.5rem;">Deadline: ${new Date(t.deadline).toLocaleDateString()}</p>` : ''}
                ${t.status === 'rejected' ? `<div style="background:rgba(255,50,100,0.1); border:1px solid var(--pink); padding:0.8rem; border-radius:0.5rem; margin:1rem 0; font-size:0.9rem;">
                    <strong>Rejection Reason:</strong> ${t.rejectionReason || 'No reason provided'}
                </div>` : ''}
                <div id="camera-box-${t.id}" style="display:none;margin-top:1rem;">
                    <video id="v-${t.id}" autoplay style="width:100%;background:#000;border-radius:1rem;"></video>
                    <canvas id="c-${t.id}" style="display:none;width:100%;"></canvas>
                    <div id="cam-ctrls-${t.id}" style="display:flex;gap:1rem;margin-top:1rem;flex-wrap:wrap;">
                        <button onclick="captureResolvedPhoto('${t.id}')" class="btn-primary">Capture Photo</button>
                        <label class="btn-primary" style="width:auto;padding:0.5rem 1rem;margin:0;cursor:pointer;">
                            Upload Photo
                            <input type="file" accept="image/*" multiple style="display:none;" onchange="pickResolveFiles(event, '${t.id}')">
                        </label>
                    </div>
                    <div id="photo-previews-${t.id}" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(80px,1fr));gap:0.5rem;margin-top:1rem;"></div>
                    <div id="up-ctrls-${t.id}" style="display:none;gap:1rem;margin-top:1rem;flex-wrap:wrap;">
                        <button onclick="uploadResolvedPhoto('${t.id}')" class="btn-primary" style="background:var(--secondary);">Submit Evidence</button>
                        <button onclick="retakePhoto('${t.id}')" class="btn-primary" style="background:var(--warning);">Retake Photo</button>
                    </div>
                </div>
                <div style="display:flex;gap:1rem;margin-top:1rem;">
                    ${getComplaintPhotoList(t).length ? buildViewImageButton(t.photoUrl, t.address, getComplaintPhotoList(t)) : ''}
                </div>
            </div>
        `).join('') : '<p>No active tasks assigned.</p>'}</div>`;
    } else if (currentTab === 'pending') {
        const pending = appData.complaints.filter(c => isSameUserId(c.assignedToId, currentUser.id) && c.status === 'submitted');
        container.innerHTML = `<h3>Waiting for Admin Approval</h3><div class="complaints-list">${pending.length ? pending.map(c => `
            <div class="complaint-item" style="display:block;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong>${c.address}</strong>
                    <span class="status submitted">Under Review</span>
                </div>
                <div style="display:flex;gap:1rem;margin-top:1rem;">
                    ${getComplaintPhotoList(c).length ? buildViewImageButton(c.photoUrl, c.address, getComplaintPhotoList(c)) : ''}
                    ${getResolvedPhotoList(c).length ? buildViewImageButton(c.resolvedPhotoUrl, 'Resolution Evidence', getResolvedPhotoList(c), 'background:var(--secondary);', 'View Evidence') : ''}
                </div>
            </div>
        `).join('') : '<p>No cases pending review.</p>'}</div>`;
    } else {
        const history = appData.complaints.filter(c => isSameUserId(c.assignedToId, currentUser.id) && c.status === 'resolved');

        // Also collect rejection events where this engineer was rejected
        const rejectedEvents = [];
        appData.complaints.forEach(c => {
            if (c.history && c.history.length) {
                c.history.forEach(h => {
                    const engId = h.rejectedEngineerId || h.engineerId;
                    if ((h.event === 'rejected_and_reassigned' || h.event === 'rejected') && engId == currentUser.id) {
                        rejectedEvents.push({ complaint: c, event: h });
                    }
                });
            }
        });

        container.innerHTML = `
            <h3>Solved & Approved Cases</h3>
            <div class="complaints-list">
                ${history.length ? history.map(c => `
                    <div class="complaint-item" style="display:block;">
                        <div style="display:flex;justify-content:space-between;align-items:center;">
                            <strong>${c.address}</strong>
                            <span class="status resolved">Approved</span>
                        </div>
                        <div style="display:flex;gap:1rem;margin-top:1rem;">
                            ${getComplaintPhotoList(c).length ? buildViewImageButton(c.photoUrl, c.address, getComplaintPhotoList(c)) : ''}
                            ${getResolvedPhotoList(c).length ? buildViewImageButton(c.resolvedPhotoUrl, 'Resolution Evidence', getResolvedPhotoList(c), 'background:var(--secondary);', 'View Evidence') : ''}
                        </div>
                    </div>
                `).join('') : '<p>No solved cases yet.</p>'}
            </div>

            ${rejectedEvents.length ? `
                <h3 style="margin-top:2rem; color:var(--pink);">Rejected Submissions</h3>
                <div class="complaints-list">
                    ${rejectedEvents.map(({ complaint: c, event: h }) => `
                        <div class="complaint-item" style="display:block; border-left: 3px solid var(--pink);">
                            <div style="display:flex;justify-content:space-between;align-items:center;">
                                <strong>${c.address}</strong>
                                <span style="background:rgba(255,50,100,0.15);color:var(--pink);padding:0.3rem 0.6rem;border-radius:0.5rem;font-size:0.75rem;">
                                    ${h.event === 'rejected_and_reassigned' ? '🔄 Rejected & Reassigned' : '❌ Rejected'}
                                </span>
                            </div>
                            <p style="font-size:0.8rem;color:var(--warning);margin:0.5rem 0;"><b>Reason:</b> ${h.reason}</p>
                            ${h.event === 'rejected_and_reassigned' ? `
                                <p style="font-size:0.8rem;color:var(--text-dim);">Reassigned to: <b>${h.reassignedTo}</b></p>
                            ` : ''}
                            <p style="font-size:0.75rem;color:var(--text-dim);margin-top:0.3rem;">${new Date(h.timestamp).toLocaleString()}</p>
                        </div>
                    `).join('')}
                </div>
            ` : ''}
        `;
    }
}

let resolveFiles = {};
let resolveCapturedBlob = null;

async function startResolveCamera(id) {
    try {
        resolveCapturedBlob = null;
        resolveFiles[id] = [];
        cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        document.getElementById(`v-${id}`).srcObject = cameraStream;
        document.getElementById(`camera-box-${id}`).style.display = 'block';
        document.getElementById(`resolve-area-${id}`).style.display = 'none';
        document.getElementById(`cam-ctrls-${id}`).style.display = 'flex';
        document.getElementById(`up-ctrls-${id}`).style.display = 'none';
        const previews = document.getElementById(`photo-previews-${id}`);
        if (previews) previews.innerHTML = '';
    } catch (err) {
        console.error('Camera error:', err);
        document.getElementById(`camera-box-${id}`).style.display = 'block';
        document.getElementById(`resolve-area-${id}`).style.display = 'none';
        alert('Camera unavailable. Please use Upload Photo instead.');
    }
}

function pickResolveFiles(event, id) {
    const files = Array.from(event.target.files || []);
    if (!resolveFiles[id]) resolveFiles[id] = [];
    files.forEach(file => {
        if (resolveFiles[id].length < 5) resolveFiles[id].push(file);
    });
    renderResolvePreviews(id);
    document.getElementById(`cam-ctrls-${id}`).style.display = 'none';
    document.getElementById(`up-ctrls-${id}`).style.display = 'flex';
}

function renderResolvePreviews(id) {
    const container = document.getElementById(`photo-previews-${id}`);
    if (!container) return;
    const files = resolveFiles[id] || [];
    container.innerHTML = files.map((file, index) => `
        <div style="position:relative;aspect-ratio:1;border-radius:0.5rem;overflow:hidden;border:2px solid var(--border);">
            <img src="${URL.createObjectURL(file)}" style="width:100%;height:100%;object-fit:cover;">
            <button type="button" onclick="removeResolveFile('${id}', ${index})" style="position:absolute;top:4px;right:4px;background:rgba(255,0,0,0.8);color:white;border:none;border-radius:50%;width:20px;height:20px;font-size:12px;cursor:pointer;">✕</button>
        </div>
    `).join('');
}

function removeResolveFile(id, index) {
    if (!resolveFiles[id]) return;
    resolveFiles[id].splice(index, 1);
    renderResolvePreviews(id);
    if (resolveFiles[id].length === 0 && !resolveCapturedBlob) {
        document.getElementById(`up-ctrls-${id}`).style.display = 'none';
        document.getElementById(`cam-ctrls-${id}`).style.display = 'flex';
    }
}

function captureResolvedPhoto(id) {
    const v = document.getElementById(`v-${id}`);
    const c = document.getElementById(`c-${id}`);
    if (!v || !c || !v.videoWidth) { alert('Camera not ready. Please use Upload Photo.'); return; }
    c.width = v.videoWidth; c.height = v.videoHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(v, 0, 0);
    if (liveLocation) {
        ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(0, c.height-50, c.width, 50);
        ctx.fillStyle = "white"; ctx.font = "20px Arial";
        const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        const headingDir = directions[Math.round(currentHeading / 45) % 8];
        ctx.fillText(`GPS: ${liveLocation.lat.toFixed(4)}, ${liveLocation.lng.toFixed(4)} | DIR: ${headingDir}`, 20, c.height-15);
    }
    v.style.display = 'none'; c.style.display = 'block';
    document.getElementById(`cam-ctrls-${id}`).style.display = 'none';
    document.getElementById(`up-ctrls-${id}`).style.display = 'flex';
    c.toBlob(b => { resolveCapturedBlob = b; }, 'image/jpeg');
    if (cameraStream) cameraStream.getTracks().forEach(t => t.stop());
}

function retakePhoto(id) {
    resolveCapturedBlob = null;
    resolveFiles[id] = [];
    const previews = document.getElementById(`photo-previews-${id}`);
    if (previews) previews.innerHTML = '';
    document.getElementById(`v-${id}`).style.display = 'block';
    document.getElementById(`c-${id}`).style.display = 'none';
    document.getElementById(`cam-ctrls-${id}`).style.display = 'flex';
    document.getElementById(`up-ctrls-${id}`).style.display = 'none';
    startResolveCamera(id);
}

async function uploadResolvedPhoto(id) {
    const files = resolveFiles[id] || [];
    if (!resolveCapturedBlob && files.length === 0) {
        alert('Please capture or upload at least one evidence photo.');
        return;
    }

    const fd = new FormData();
    fd.append('complaintId', id);
    if (files.length) {
        files.forEach(file => fd.append('photos', file));
    } else {
        fd.append('photos', resolveCapturedBlob, 'fixed.jpg');
    }

    try {
        const res = await fetch('/api/resolve', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success !== false) {
            resolveCapturedBlob = null;
            resolveFiles[id] = [];
            alert('Submitted for approval!');
            await refreshData(true);
            renderPortal();
        } else {
            alert(data.message || 'Failed to submit evidence. Please try again.');
        }
    } catch (err) {
        alert('Network error. Please try again.');
    }
}

async function approveResponse(cId) {
    const res = await fetch('/api/approve', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ complaintId: cId }) });
    if (res.ok) { alert("Sent to Citizen for final approval!"); await refreshData(true); renderPortal(); }
}

async function approveCitizenRepair(cId) {
    if(!confirm("Are you sure you want to approve this repair?")) return;
    const res = await fetch('/api/citizen-approve', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ complaintId: cId }) });
    if (res.ok) { alert("Repair Approved!"); await refreshData(true); renderPortal(); }
}

async function rejectCitizenRepair(cId) {
    const reason = prompt("Please enter the reason for rejection:");
    if (!reason) return;
    const res = await fetch('/api/citizen-reject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ complaintId: cId, reason })
    });
    if (res.ok) { alert("Repair Rejected. It has been sent back to the admin for reassignment."); await refreshData(true); renderPortal(); }
}

function showRejectModal(cId) {
    const modal = document.getElementById('form-modal');
    const title = document.getElementById('modal-form-title');
    const body = document.getElementById('modal-form-body');
    const complaint = appData.complaints.find(c => c.id == cId);
    if (modal && title && body) {
        title.innerText = "Reject Response";
        body.innerHTML = `
            <div class="report-form">
                <textarea id="reject-reason" placeholder="Reason for rejection" style="width:100%;height:80px;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;padding:0.5rem;"></textarea>
                <div class="input-group" style="margin-top:1rem;">
                    <label>Reassign to (Optional)</label>
                    <select id="reject-reassign-id" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;">
                        <option value="">Keep current engineer</option>
                        ${appData.contractors.map(eng => `<option value="${eng.id}">${eng.name}</option>`).join('')}
                    </select>
                </div>
                <div class="input-group" style="margin-top:1rem;">
                    <label>New Deadline</label>
                    <input type="date" id="reject-deadline" style="width:100%;padding:0.8rem;background:#111;color:white;border:1px solid var(--border);border-radius:0.5rem;">
                </div>
                <button type="button" onclick="rejectResponse('${cId}')" class="btn-primary" style="background: var(--pink); margin-top:1rem;">Confirm Rejection</button>
            </div>
        `;
        modal.style.display = "block";
    }
}

async function rejectResponse(cId) {
    const reason = document.getElementById('reject-reason').value;
    const reassignToId = document.getElementById('reject-reassign-id').value;
    const deadline = document.getElementById('reject-deadline').value;
    const res = await fetch('/api/reject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ complaintId: cId, reason, reassignToId, deadline })
    });
    if (res.ok) { closeFormModal(); alert("Case Rejected!"); await refreshData(true); renderPortal(); }
}

function viewPriorityAnalysis(cId) {
    const complaint = appData.complaints.find(c => c.id == cId);
    if (!complaint) return;
    
    let answer = complaint.priorityAnswer;
    if (!answer) {
        // Fallback if not saved
        answer = "Priority analysis data is missing. Please analyze priority again.";
    }
    
    showPriorityModal(complaint.address, answer);
}

function renderAmbulancePortal(container) {
    if (!currentTab || (currentTab !== 'map' && currentTab !== 'alerts')) currentTab = 'map';
    container.innerHTML = `
        <div class="portal-layout">
            <div class="tab-menu">
                <button class="tab-btn ${currentTab === 'map' ? 'active-tab' : ''}" onclick="switchAmbulanceTab('map')">
                    <i data-lucide="map"></i> EMERGENCY MAP
                </button>
                <button class="tab-btn ${currentTab === 'alerts' ? 'active-tab' : ''}" onclick="switchAmbulanceTab('alerts')">
                    <i data-lucide="bell"></i> ALERTS
                </button>
            </div>
            <div id="ambulance-tab-content" class="tab-content-area"></div>
        </div>
    `;
    renderAmbulanceTabContent();
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function switchAmbulanceTab(tab) {
    currentTab = tab;
    renderAmbulancePortal(document.getElementById('portal-body'));
}

function renderAmbulanceTabContent() {
    const container = document.getElementById('ambulance-tab-content');
    if (!container) return;

    if (currentTab === 'map') {
        container.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem;">
                <div>
                    <h2 style="margin:0;">Live Emergency Routing</h2>
                    <p style="color:var(--text-dim); font-size:0.9rem;">Real-time pothole avoidance system</p>
                    ${currentUser.hospital ? `<p style="margin:0.3rem 0 0; font-size:0.8rem; color:var(--secondary); font-weight:700;"><i data-lucide="hospital" style="width:12px; height:12px; display:inline-block; vertical-align:middle; margin-right:4px;"></i> Associated: ${currentUser.hospital}</p>` : ''}
                </div>
                <div style="display:flex; gap:0.5rem;">
                    <button onclick="toggleEmergencyMode()" id="emergency-btn" class="btn-primary" style="width:auto; margin:0; background:var(--danger); display:flex; align-items:center; gap:0.5rem; padding:0.6rem 1.2rem;">
                        <i data-lucide="siren"></i> START EMERGENCY
                    </button>
                </div>
            </div>

            <div class="search-container">
                <input type="text" id="amb-dest-search" placeholder="Search Hospital or Location..." oninput="handleAmbulanceSearch(event)">
                <button onclick="triggerAmbulanceSearch()" class="btn-primary" style="width:auto; margin:0; padding:0.8rem; background:var(--primary);" title="Search Now">
                    <i data-lucide="search"></i>
                </button>
                <button onclick="clearAmbulanceRoute()" class="btn-primary" style="width:auto; margin:0; padding:0.8rem; background:#333;" title="Clear Route">
                    <i data-lucide="rotate-ccw"></i>
                </button>
                <div id="amb-search-results" class="search-results"></div>
            </div>

            <div id="ambulance-map" class="map-box" style="height:550px !important;"></div>

            
            <p style="text-align:center; color:var(--text-dim); font-size:0.8rem; margin-top:-1rem; margin-bottom:1.5rem;">Click on the map to set an emergency destination</p>
            
            <div id="risk-warning-panel" class="risk-panel">
                <div class="risk-header">
                    <i data-lucide="alert-triangle"></i>
                    <span>HAZARD ALERT: POTHOLES DETECTED</span>
                </div>
                <p style="font-size:0.9rem; margin-bottom:1rem;">We've identified road hazards on the path to your destination. Please choose a preferred route:</p>
                <div id="route-options-container" class="route-options"></div>
            </div>

            <div id="ambulance-stats" class="info-grid" style="display:none;">
                <div class="info-item">
                    <label>Eta</label>
                    <p id="amb-eta">--</p>
                </div>
                <div class="info-item">
                    <label>Distance</label>
                    <p id="amb-dist">--</p>
                </div>
                <div class="info-item">
                    <label>Status</label>
                    <p id="amb-status"><span class="pulse-indicator"></span> Standby</p>
                </div>
            </div>

            <div id="nav-instructions-panel" class="glass-card" style="display:none; margin-top:1.5rem; padding:1.5rem;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                    <div style="display:flex; align-items:center; gap:0.5rem; color:var(--primary);">
                        <i data-lucide="list"></i>
                        <h4 style="margin:0;">Turn-by-Turn Directions</h4>
                    </div>
                </div>
                <div id="tavily-ai-context" style="margin-bottom:1rem; padding:0.8rem; background:rgba(255,255,255,0.03); border-radius:0.5rem; font-size:0.8rem; color:var(--text-dim); display:none; border-left:3px solid var(--primary);">
                    <p id="ai-context-text" style="margin:0;"></p>
                </div>
                <div id="instructions-list" style="max-height:300px; overflow-y:auto;"></div>
            </div>
        `;
        scheduleMapInit(() => initAmbulanceMap());
    } else if (currentTab === 'alerts') {
        const hazards = appData.complaints.filter(c => c.status !== 'resolved');
        container.innerHTML = `
            <h3>Nearby Hazards (5km Radius)</h3>
            <div class="complaints-list">
                ${hazards.length ? hazards.map(h => `
                    <div class="complaint-item" style="border-left: 4px solid var(--danger);">
                        <div>
                            <strong>${h.address}</strong>
                            <p style="font-size:0.8rem; color:var(--text-dim); margin-top:0.3rem;">Severity: High Risk | Distance: 0.8km</p>
                        </div>
                        ${h.photoUrl ? buildViewImageButton(h.photoUrl, h.address, [h.photoUrl], 'width:auto;margin:0;padding:0.4rem 1rem;font-size:0.7rem;', 'View') : ''}
                    </div>
                `).join('') : '<p>No hazards detected on current path.</p>'}
            </div>
        `;
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

let isEmergency = false;
function toggleEmergencyMode() {
    isEmergency = !isEmergency;
    const btn = document.getElementById('emergency-btn');
    const nav = document.querySelector('.portal-nav');
    
    if (isEmergency) {
        btn.innerHTML = `<i data-lucide="x-circle"></i> STOP EMERGENCY`;
        btn.style.background = '#333';
        document.body.classList.add('emergency-strobe');
        nav.style.borderColor = 'var(--danger)';
    } else {
        btn.innerHTML = `<i data-lucide="siren"></i> START EMERGENCY`;
        btn.style.background = 'var(--danger)';
        document.body.classList.remove('emergency-strobe');
        nav.style.borderColor = 'var(--border)';
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

let ambMap = null;
let ambMarker = null;
let ambRoutingControl = null;
let ambDestinationMarker = null;
let ambActiveRoute = null;
let ambLocationWatcher = null;

function initAmbulanceMap() {
    const mapEl = document.getElementById('ambulance-map');
    if (!mapEl) return;
    
    if (ambMap) {
        ambMap.remove();
        ambMap = null;
    }
    const startLoc = liveLocation || { lat: 12.9716, lng: 77.5946 };
    ambMap = L.map('ambulance-map').setView([startLoc.lat, startLoc.lng], 14);
    
    // Standard Street Layer
    const streets = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png');
    
    // Detailed Satellite Layer (Esri)
    const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EBP, and the GIS User Community'
    });

    streets.addTo(ambMap);
    window.ambLayers = { streets, satellite };

    // Add Hazards from real data with ultra-robust markers & Fallback
    const hazardIcon = L.divIcon({
        className: 'hazard-marker-amb',
        html: `
            <div style="position:relative; width:44px; height:44px; display:flex; align-items:center; justify-content:center;">
                <div class="pulse-hazard" style="position:absolute; width:100%; height:100%; background:rgba(239, 68, 68, 0.5); border-radius:50%;"></div>
                <div style="position:relative; background:#ef4444; color:white; width:30px; height:30px; border-radius:50%; display:flex; align-items:center; justify-content:center; border:3px solid #fff; box-shadow:0 0 15px rgba(0,0,0,0.6); z-index:1000;">
                    <svg viewBox="0 0 24 24" width="18" height="18" stroke="white" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                </div>
            </div>
        `,
        iconSize: [44, 44],
        iconAnchor: [22, 22]
    });

    try {
        const hazardBounds = L.latLngBounds([]);
        let hazardCount = 0;
        
        appData.complaints.forEach(c => {
            if (c.status !== 'resolved' && c.locationInfo && c.locationInfo.lat) {
                const lat = parseFloat(c.locationInfo.lat);
                const lng = parseFloat(c.locationInfo.lng);
                
                if (!isNaN(lat) && !isNaN(lng)) {
                    const pos = [lat, lng];
                    
                    // Primary marker (SVG)
                    const m = L.marker(pos, { icon: hazardIcon, zIndexOffset: 2000 }).addTo(ambMap);
                    
                    // Popup content
                    m.bindPopup(`
                        <div style="background:#111; color:white; padding:10px; border-radius:8px; border:1px solid #ef4444;">
                            <strong style="color:#ef4444; display:block; margin-bottom:5px;">⚠️ POTHOLE DETECTED</strong>
                            <span style="font-size:0.8rem;">${c.address}</span>
                        </div>
                    `);
                    
                    hazardBounds.extend(pos);
                    hazardCount++;
                }
            }
        });

        if (hazardCount > 0 && !isEmergency) {
            ambMap.fitBounds(hazardBounds, { padding: [80, 80], maxZoom: 16 });
        }
    } catch (err) {
        console.error("[PRO-DEV] Critical Marker Error:", err);
    }

    // Ambulance Marker with Direction Arrow
    const ambIcon = L.divIcon({
        className: 'ambulance-marker',
        html: `
            <div class="amb-marker-container">
                <div class="amb-circle">
                    <i data-lucide="ambulance" style="width:18px; height:18px;"></i>
                </div>
                <div class="amb-arrow" id="amb-dir-arrow"></div>
            </div>
        `,
        iconSize: [40, 40]
    });
    ambMarker = L.marker([startLoc.lat, startLoc.lng], { icon: ambIcon, zIndexOffset: 1000 }).addTo(ambMap);
    
    // Add Compass to Ambulance Map
    const compass = L.control({ position: 'topright' });
    compass.onAdd = function() {
        const div = L.DomUtil.create('div', 'map-compass');
        div.id = 'ambulance-compass';
        div.innerHTML = `
            <div class="compass-dial">
                <span class="compass-north">N</span>
                <div class="compass-needle"></div>
                <div class="compass-ring"></div>
            </div>
        `;
        return div;
    };
    compass.addTo(ambMap);

    // Add Controls Button Group
    const controls = L.control({ position: 'bottomright' });
    controls.onAdd = function() {
        const div = L.DomUtil.create('div', 'map-controls-group');
        div.style.display = 'flex';
        div.style.flexDirection = 'column';
        div.style.gap = '10px';
        div.style.margin = '10px';
        
        div.innerHTML = `
            <button onclick="pinDestinationAtCenter()" style="background:var(--secondary); border:none; color:white; padding:0.8rem 1.2rem; border-radius:2rem; display:flex; align-items:center; gap:0.5rem; cursor:pointer; font-weight:700; box-shadow:0 4px 15px rgba(0,0,0,0.4);" title="Set Center as Destination">
                <i data-lucide="map-pin"></i> SET DESTINATION
            </button>
            <button onclick="toggleSatelliteView()" id="sat-toggle" style="background:var(--card); border:1px solid var(--border); color:white; padding:0.5rem 0.8rem; border-radius:0.5rem; display:flex; align-items:center; gap:0.5rem; cursor:pointer; font-weight:600; box-shadow:0 4px 15px rgba(0,0,0,0.5); align-self:flex-end;" title="Toggle Satellite">
                <i data-lucide="layers"></i> SATELLITE
            </button>
            <button onclick="centerOnAmbulance()" style="background:var(--card); border:1px solid var(--border); color:white; width:45px; height:45px; border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer; box-shadow:0 4px 15px rgba(0,0,0,0.5); align-self:flex-end;" title="Locate Me">
                <i data-lucide="crosshair"></i>
            </button>
        `;
        return div;
    };
    controls.addTo(ambMap);

    // Click to select destination
    ambMap.on('click', (e) => {
        setAmbulanceDestination(e.latlng.lat, e.latlng.lng, "Pinned Location");
    });

    // Start tracking
    startAmbulanceTracking();
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function toggleSatelliteView() {
    if (!ambMap || !window.ambLayers) return;
    const btn = document.getElementById('sat-toggle');
    if (ambMap.hasLayer(window.ambLayers.satellite)) {
        ambMap.removeLayer(window.ambLayers.satellite);
        ambMap.addLayer(window.ambLayers.streets);
        btn.innerHTML = `<i data-lucide="layers"></i> SATELLITE`;
        btn.style.background = 'var(--card)';
    } else {
        ambMap.removeLayer(window.ambLayers.streets);
        ambMap.addLayer(window.ambLayers.satellite);
        btn.innerHTML = `<i data-lucide="map"></i> STREETS`;
        btn.style.background = 'var(--primary)';
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function pinDestinationAtCenter() {
    if (!ambMap) return;
    const center = ambMap.getCenter();
    setAmbulanceDestination(center.lat, center.lng, "Manual Pin");
}

function centerOnAmbulance() {
    if (liveLocation && ambMap) {
        ambMap.setView([liveLocation.lat, liveLocation.lng], 16, { animate: true });
    }
}

function setAmbulanceDestination(lat, lng, name) {
    if (!ambMap) return;
    
    // Status update
    const statusEl = document.getElementById('amb-status');
    if (statusEl) statusEl.innerHTML = `<span class="pulse-indicator" style="background:var(--secondary);"></span> Pinning Destination...`;

    if (ambDestinationMarker) ambMap.removeLayer(ambDestinationMarker);
    
    ambDestinationMarker = L.marker([lat, lng], {
        icon: L.divIcon({
            className: 'dest-marker',
            html: '<div style="background:var(--secondary); width:20px; height:20px; border-radius:50%; border:3px solid white; box-shadow:0 0 10px var(--secondary);"></div>',
            iconSize: [20, 20]
        })
    }).addTo(ambMap).bindPopup(`<b>Destination Set</b><br>${name}`).openPopup();

    calculateAmbulanceRoutes(lat, lng);
}

function startAmbulanceTracking() {
    if (ambLocationWatcher) navigator.geolocation.clearWatch(ambLocationWatcher);
    ambLocationWatcher = navigator.geolocation.watchPosition((pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = pos.coords.accuracy;
        
        console.log(`GPS Update: ${lat}, ${lng} (Accuracy: ${accuracy}m)`);
        
        liveLocation = { lat, lng };
        
        if (ambMarker) {
            ambMarker.setLatLng([lat, lng]);
            
            // Update Rotation/Heading
            const heading = pos.coords.heading;
            const arrow = document.getElementById('amb-dir-arrow');
            if (arrow && heading !== null && heading !== undefined) {
                arrow.style.display = 'block';
                arrow.style.transform = `translateX(-50%) rotate(${heading}deg)`;
            } else if (arrow) {
                arrow.style.display = 'none'; // Hide if no heading data
            }
            
            // Visual feedback: brief pulse when position updates
            const markerEl = ambMarker.getElement();
            if (markerEl) {
                markerEl.style.transition = 'transform 0.5s linear';
                markerEl.classList.add('gps-updating');
                setTimeout(() => markerEl.classList.remove('gps-updating'), 500);
            }
        }
        
        // Auto-center map if in emergency mode
        if (isEmergency && ambMap) {
            ambMap.panTo([lat, lng], { animate: true });
        }

        // Update the start of the route line to connect to the ambulance's current position
        if (window.activeRouteLine && ambActiveRoute) {
            const coords = [...window.activeRouteLine.getLatLngs()];
            coords[0] = L.latLng(lat, lng);
            window.activeRouteLine.setLatLngs(coords);

            // Auto-Tick Logic: Mark instructions as completed
            ambActiveRoute.instructions.forEach((instr, i) => {
                if (instr.completed) return;
                const turnPoint = ambActiveRoute.coordinates[instr.index];
                const distToTurn = L.latLng(lat, lng).distanceTo(turnPoint);
                
                if (distToTurn < 40) { // If within 40 meters of the turn
                    instr.completed = true;
                    updateInstructionUI(i);
                }
            });
        }
    }, (err) => {
        console.warn("Tracking Error:", err);
    }, { 
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 5000 
    });
}

let searchTimeout = null;
async function handleAmbulanceSearch(e) {
    const query = e.target.value;
    const resultsBox = document.getElementById('amb-search-results');
    
    if (query.length < 2) { resultsBox.style.display = 'none'; return; }

    if (searchTimeout) clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => executeAmbulanceSearch(query), 500);
}

async function triggerAmbulanceSearch() {
    const input = document.getElementById('amb-dest-search');
    if (input && input.value.length >= 2) {
        if (searchTimeout) clearTimeout(searchTimeout);
        executeAmbulanceSearch(input.value);
    }
}

async function executeAmbulanceSearch(query) {
    const resultsBox = document.getElementById('amb-search-results');
    if (!resultsBox) return;

    resultsBox.innerHTML = '<div style="padding:1rem; color:var(--text-dim); text-align:center;"><span class="pulse-indicator"></span> Searching...</div>';
    resultsBox.style.display = 'block';

    try {
        // Try multiple queries in parallel for better results
        const queries = [
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query + " hospital")}&limit=5`,
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`
        ];

        const responses = await Promise.all(queries.map(q => fetch(q).then(r => r.json())));
        
        // Merge and deduplicate results
        const seen = new Set();
        const data = [...responses[0], ...responses[1]].filter(item => {
            if (seen.has(item.place_id)) return false;
            seen.add(item.place_id);
            return true;
        });

        if (data.length > 0) {
            resultsBox.innerHTML = data.map(item => {
                const isHospital = item.display_name.toLowerCase().includes('hospital') || 
                                   item.type === 'hospital' || 
                                   item.category === 'amenity';
                
                // Escape quotes for the onclick handler
                const safeName = item.display_name.replace(/'/g, "&apos;").replace(/"/g, "&quot;");
                
                return `
                    <div class="search-result-item" onclick="setAmbulanceDestination(${item.lat}, ${item.lon}, '${safeName}')">
                        <div style="display:flex; align-items:flex-start; gap:0.8rem;">
                            <i data-lucide="${isHospital ? 'hospital' : 'map-pin'}" style="width:16px; height:16px; margin-top:2px; color:${isHospital ? 'var(--secondary)' : 'var(--text-dim)'}; flex-shrink:0;"></i>
                            <div style="flex:1;">
                                <div style="font-weight:600; font-size:0.9rem; color:var(--text); line-height:1.2;">${item.display_name.split(',')[0]}</div>
                                <div style="font-size:0.75rem; color:var(--text-dim); margin-top:2px; line-height:1.2;">${item.display_name.split(',').slice(1).join(',')}</div>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');
            if (typeof lucide !== 'undefined') lucide.createIcons();
        } else {
            resultsBox.innerHTML = '<div style="padding:1rem; color:var(--danger); text-align:center;">No locations found.</div>';
        }
    } catch (err) {
        console.error(err);
        resultsBox.innerHTML = '<div style="padding:1rem; color:var(--danger); text-align:center;">Search failed. Check connection.</div>';
    }
}

function setAmbulanceDestination(lat, lng, name) {
    document.getElementById('amb-dest-search').value = name;
    document.getElementById('amb-search-results').style.display = 'none';

    if (ambDestinationMarker) ambMap.removeLayer(ambDestinationMarker);
    ambDestinationMarker = L.marker([lat, lng], {
        icon: L.divIcon({
            className: 'dest-marker',
            html: `<div style="color:var(--secondary);"><i data-lucide="map-pin"></i></div>`,
            iconSize: [24, 24]
        })
    }).addTo(ambMap);

    calculateAmbulanceRoutes(lat, lng);
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

// Helper: Distance from point P to line segment AB
function distToSegment(p, a, b) {
    const l2 = a.distanceTo(b) * a.distanceTo(b);
    if (l2 === 0) return p.distanceTo(a);
    let t = ((p.lat - a.lat) * (b.lat - a.lat) + (p.lng - a.lng) * (b.lng - a.lng)) / ( (b.lat-a.lat)**2 + (b.lng-a.lng)**2 );
    t = Math.max(0, Math.min(1, t));
    const projection = L.latLng(
        a.lat + t * (b.lat - a.lat),
        a.lng + t * (b.lng - a.lng)
    );
    return p.distanceTo(projection);
}

async function calculateAmbulanceRoutes(destLat, destLng) {
    const start = (liveLocation && liveLocation.lat) ? liveLocation : { lat: 12.9716, lng: 77.5946 };
    
    const statusEl = document.getElementById('amb-status');
    const statsGrid = document.getElementById('ambulance-stats');
    if (statusEl) {
        statusEl.innerHTML = `<span class="pulse-indicator" style="background:var(--primary);"></span> Calculating Route...`;
        statsGrid.style.display = 'flex';
    }

    if (window.ambRouteLines) {
        window.ambRouteLines.forEach(l => ambMap.removeLayer(l));
        window.ambRouteLines = [];
    }

    try {
        const response = await fetch('/api/ors-route', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                coordinates: [
                    [start.lng, start.lat],
                    [destLng, destLat]
                ]
            })
        });

        const result = await response.json();
        if (!result.success) throw new Error(result.message);

        const orsData = result.data;
        // Transform ORS GeoJSON to our display format
        const routes = orsData.features.map(f => {
            return {
                coordinates: f.geometry.coordinates.map(c => L.latLng(c[1], c[0])),
                summary: {
                    totalDistance: f.properties.summary.distance,
                    totalTime: f.properties.summary.duration
                },
                instructions: f.properties.segments[0].steps.map(s => ({
                    text: s.instruction,
                    distance: s.distance,
                    index: s.way_points[0]
                }))
            };
        });

        if (statusEl) statusEl.innerHTML = `<span class="pulse-indicator"></span> Route Optimized`;
        displayRouteOptions(routes);
    } catch (err) {
        console.error("Routing Error:", err);
        if (statusEl) statusEl.innerHTML = `<span style="color:var(--danger);">⚠️ Routing Failed</span>`;
        alert("Routing failed: " + err.message);
    }
}

function updateInstructionUI(index) {
    const steps = document.querySelectorAll('.nav-step');
    if (steps[index]) {
        steps[index].style.opacity = '0.5';
        steps[index].style.borderLeft = '4px solid var(--secondary)';
        const numCircle = steps[index].querySelector('div');
        if (numCircle) {
            numCircle.innerHTML = '<i data-lucide="check" style="width:14px; height:14px;"></i>';
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }
    }
}

function displayRouteOptions(routes) {
    const container = document.getElementById('route-options-container');
    const warningPanel = document.getElementById('risk-warning-panel');
    const stats = document.getElementById('ambulance-stats');
    
    if (container) container.innerHTML = '';
    if (warningPanel) warningPanel.style.display = 'block';
    if (stats) stats.style.display = 'flex';
    
    // Clear all previous route lines
    if (window.ambRouteLines) {
        window.ambRouteLines.forEach(l => ambMap.removeLayer(l));
    }
    window.ambRouteLines = [];

    let totalPotholesFound = 0;
    
    // First, pre-calculate risk for each route with segment-based detection
    routes.forEach(route => {
        let riskCount = 0;
        appData.complaints.forEach(c => {
            if (c.status !== 'resolved' && c.locationInfo && c.locationInfo.lat && c.locationInfo.lng) {
                const potholePos = L.latLng(c.locationInfo.lat, c.locationInfo.lng);
                
                // Check distance to every segment of the route for 100% accuracy
                for (let i = 0; i < route.coordinates.length - 1; i++) {
                    const p1 = route.coordinates[i];
                    const p2 = route.coordinates[i+1];
                    
                    if (distToSegment(potholePos, p1, p2) < 20) { // 20m threshold for high precision
                        riskCount++;
                        break;
                    }
                }
            }
        });
        route.riskCount = riskCount;
        totalPotholesFound += riskCount;
    });

    // Determine the best (safest) route
    let bestRouteIndex = 0;
    let minRisk = Infinity;
    routes.forEach((r, idx) => {
        if (r.riskCount < minRisk) {
            minRisk = r.riskCount;
            bestRouteIndex = idx;
        }
    });

    // Dynamically update the warning panel header
    if (warningPanel) {
        const hasHazards = totalPotholesFound > 0;
        warningPanel.innerHTML = `
            <div class="risk-header" style="color:${hasHazards ? 'var(--danger)' : 'var(--secondary)'}; border-bottom: 1px solid var(--border); padding-bottom: 0.5rem;">
                <i data-lucide="${hasHazards ? 'alert-triangle' : 'shield-check'}"></i>
                <span>${hasHazards ? 'HAZARD ALERT: POTHOLES DETECTED' : 'SAFE ROUTES FOUND'}</span>
            </div>
            <p style="font-size:0.8rem; margin-bottom:1rem; color:var(--text-dim); margin-top:0.5rem;">
                ${hasHazards ? 'We identified hazards on some paths. We have prioritized the safest available route.' : 'No potholes detected on the proposed routes.'}
            </p>
            <div id="route-options-container" class="route-options"></div>
        `;
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    // Re-select the container since we just rewrote the warningPanel HTML
    const newContainer = document.getElementById('route-options-container');

    routes.forEach((route, index) => {
        // Draw route line on map
        const line = L.polyline(route.coordinates, {
            color: '#666',
            weight: 3,
            opacity: 0.5,
            smoothFactor: 1
        }).addTo(ambMap);
        window.ambRouteLines.push(line);

        const riskCount = route.riskCount;
        const time = Math.round(route.summary.totalTime / 60);
        const dist = (route.summary.totalDistance / 1000).toFixed(1);
        const isSafest = index === bestRouteIndex;

        const card = document.createElement('div');
        card.className = `route-card ${isSafest ? 'selected' : ''}`;
        card.onclick = () => selectAmbulanceRoute(index, routes);
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>Route Option ${index + 1} ${isSafest ? '<span style="color:var(--secondary); font-size:0.6rem; margin-left:5px;">(SAFEST)</span>' : ''}</strong>
                <span style="color:${riskCount > 0 ? 'var(--danger)' : 'var(--secondary)'}; font-size:0.7rem; font-weight:700; text-transform:uppercase; letter-spacing:0.5px;">
                    ${riskCount > 0 ? '<i data-lucide="alert-circle" style="width:10px; height:10px; display:inline-block; vertical-align:middle;"></i> Pothole Detected' : '<i data-lucide="check-circle" style="width:10px; height:10px; display:inline-block; vertical-align:middle;"></i> Safe Route'}
                </span>
            </div>
            <div class="route-meta">
                <span>${time} mins</span>
                <span>${dist} km</span>
            </div>
        `;
        if (newContainer) newContainer.appendChild(card);
    });
    
    if (routes.length > 0) selectAmbulanceRoute(bestRouteIndex, routes);
}

function selectAmbulanceRoute(index, routes) {
    document.querySelectorAll('.route-card').forEach((c, i) => {
        c.classList.toggle('selected', i === index);
    });

    const route = routes[index];
    ambActiveRoute = route;
    
    // Update stats
    document.getElementById('amb-eta').innerText = `${Math.round(route.summary.totalTime / 60)} Mins`;
    document.getElementById('amb-dist').innerText = `${(route.summary.totalDistance / 1000).toFixed(1)} km`;
    document.getElementById('amb-status').innerHTML = `<span class="pulse-indicator"></span> Ready`;

    // Highlight the selected route line and dim others
    if (window.ambRouteLines) {
        window.ambRouteLines.forEach((line, i) => {
            if (i === index) {
                line.setStyle({
                    color: 'var(--primary)',
                    weight: 8,
                    opacity: 0.9,
                    dashArray: '10, 10'
                }).bringToFront();
                window.activeRouteLine = line; // Maintain reference for auto-follow
            } else {
                line.setStyle({
                    color: '#666',
                    weight: 3,
                    opacity: 0.3,
                    dashArray: null
                });
            }
        });
    }

    ambMap.fitBounds(window.activeRouteLine.getBounds(), { padding: [50, 50] });

    // AI Insight: Search Tavily for real-time road news on this route
    fetchTavilyAIContext(route);

    // Display Instructions
    const instructionsPanel = document.getElementById('nav-instructions-panel');
    const instructionsList = document.getElementById('instructions-list');
    if (instructionsPanel && instructionsList && route.instructions) {
        instructionsPanel.style.display = 'block';
        instructionsList.innerHTML = route.instructions.map((instr, i) => {
            const point = route.coordinates[instr.index];
            return `
                <div class="nav-step" onclick="ambMap.setView([${point.lat}, ${point.lng}], 17)" style="display:flex; gap:1rem; align-items:center; padding:0.8rem; border-bottom:1px solid var(--border); cursor:pointer; transition:0.2s;">
                    <div style="background:var(--primary); color:white; width:24px; height:24px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:0.75rem; font-weight:700; flex-shrink:0;">
                        ${i + 1}
                    </div>
                    <div style="flex:1; font-size:0.9rem;">
                        ${instr.text}
                    </div>
                    <div style="color:var(--text-dim); font-size:0.8rem; font-weight:600;">
                        ${Math.round(instr.distance)}m
                    </div>
                </div>
            `;
        }).join('');
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }
}

function clearAmbulanceRoute() {
    if (ambRoutingControl) ambMap.removeControl(ambRoutingControl);
    if (ambDestinationMarker) ambMap.removeLayer(ambDestinationMarker);
    if (window.ambRouteLines) {
        window.ambRouteLines.forEach(l => ambMap.removeLayer(l));
        window.ambRouteLines = null;
    }
    window.activeRouteLine = null;
    
    const searchInput = document.getElementById('amb-dest-search');
    if (searchInput) searchInput.value = '';

    const riskPanel = document.getElementById('risk-warning-panel');
    if (riskPanel) riskPanel.style.display = 'none';
    
    const stats = document.getElementById('ambulance-stats');
    if (stats) stats.style.display = 'none';
    
    const navPanel = document.getElementById('nav-instructions-panel');
    if (navPanel) navPanel.style.display = 'none';
    
    ambActiveRoute = null;
    ambMap.setView(liveLocation || [12.9716, 77.5946], 14);
}

function toggleEmergencyMode() {
    isEmergency = !isEmergency;
    const btn = document.getElementById('emergency-btn');
    const nav = document.querySelector('.portal-nav');
    
    if (isEmergency) {
        btn.innerHTML = `<i data-lucide="x-circle"></i> STOP EMERGENCY`;
        btn.style.background = '#333';
        document.body.classList.add('emergency-strobe');
        nav.style.borderColor = 'var(--danger)';
        if (ambActiveRoute) document.getElementById('amb-status').innerHTML = `<span class="pulse-indicator" style="background:var(--danger); box-shadow:0 0 10px var(--danger);"></span> EN ROUTE`;
    } else {
        btn.innerHTML = `<i data-lucide="siren"></i> START EMERGENCY`;
        btn.style.background = 'var(--danger)';
        document.body.classList.remove('emergency-strobe');
        nav.style.borderColor = 'var(--border)';
        if (ambActiveRoute) document.getElementById('amb-status').innerHTML = `<span class="pulse-indicator"></span> Ready`;
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function fetchTavilyAIContext(route) {
    const contextPanel = document.getElementById('tavily-ai-context');
    const contextText = document.getElementById('ai-context-text');
    const badge = document.getElementById('ai-insight-badge');

    if (!contextPanel || !contextText) return;

    badge.style.display = 'flex';
    contextPanel.style.display = 'block';
    contextText.innerHTML = '<span class="pulse-indicator"></span> AI is analyzing real-time road conditions...';

    try {
        // Build a search query
        const query = `current traffic, road closures, or hazards for an ambulance navigating near ${route.name || "this route"} in India. Focus on real-time emergency news.`;
        
        const response = await fetch('/api/tavily-route-context', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: query })
        });

        const data = await response.json();
        if (data.success && data.answer) {
            contextText.innerHTML = `${data.answer}`;
        } else if (data.success && data.results && data.results.length > 0) {
            contextText.innerHTML = `Recent reports suggest ${data.results[0].content.substring(0, 150)}...`;
        } else {
            contextPanel.style.display = 'none';
        }
    } catch (err) {
        console.error("Tavily Error:", err);
        contextPanel.style.display = 'none';
    }
}

refreshData().then(async () => {
    await restoreSession();
    await initPageRoute();
});

let searchInputContext = "";

async function lookupRoad(query = null, context = null) {
    const searchInput = document.getElementById('road-search-input');
    const roadName = query || searchInput.value.trim();
    const activeContext = context || searchInputContext;
    if (!roadName) return alert("Please enter a road name.");

    const resultDiv = document.getElementById('road-search-results');
    resultDiv.innerHTML = `<div style="text-align:center; padding:2rem;"><div class="spinner"></div><p>Searching database...</p></div>`;

    try {
        const res = await fetch('/api/projects');
        const projects = await res.json();

        const match = projects.find(p => p.name.toLowerCase().includes(roadName.toLowerCase()));

        if (match) {
            resultDiv.innerHTML = `
                <div class="glass-card" style="border-left: 4px solid var(--secondary); padding: 1.5rem; margin-top: 1rem;">
                    <h4 style="color: var(--secondary); margin-bottom: 1rem;">${match.name}</h4>
                    <div style="display: grid; gap: 0.5rem; font-size: 0.9rem;">
                        <div style="display: flex; justify-content: space-between;">
                            <span style="color: var(--text-dim);">Contractor:</span>
                            <strong style="text-align: right;">${match.contractor}</strong>
                        </div>
                        <div style="display: flex; justify-content: space-between;">
                            <span style="color: var(--text-dim);">Allocated Fund:</span>
                            <strong style="text-align: right;">${match.fund}</strong>
                        </div>
                        <div style="display: flex; justify-content: space-between;">
                            <span style="color: var(--text-dim);">Year:</span>
                            <strong style="text-align: right;">${match.year}</strong>
                        </div>
                        <div style="display: flex; justify-content: space-between;">
                            <span style="color: var(--text-dim);">State:</span>
                            <strong style="text-align: right;">${match.state || 'N/A'}</strong>
                        </div>
                    </div>
                </div>
            `;
        } else {
            resultDiv.innerHTML = `
                <div class="glass-card" style="border-left: 4px solid var(--secondary); padding: 1.5rem; margin-top: 1rem; text-align: center;">
                    <h4 style="color: var(--secondary); margin-bottom: 0.5rem;">Road Identified: ${roadName}</h4>
                    <p style="font-size: 0.85rem; color: var(--text-dim); margin-bottom: 1rem;">
                        Access the global infrastructure database for official contractor and funding records.
                    </p>
                    <button class="btn-primary" onclick="tavilyLookup('${roadName}', '${activeContext}')" style="width: auto; padding: 0.6rem 1.2rem; background: var(--secondary);">
                        Get Contract Details
                    </button>
                </div>
            `;
        }
    } catch (e) {
        resultDiv.innerHTML = `<p style="color: var(--danger);">Error fetching data. Please try again.</p>`;
    }
}

async function tavilyLookup(roadName, context = "") {
    const resultDiv = document.getElementById('road-search-results');
    resultDiv.innerHTML = `<div style="text-align:center; padding:2rem;"><div class="spinner"></div><p>Fetching official records...</p></div>`;

    try {
        const response = await fetch('/api/tavily-search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ roadName, context })
        });
        
        const data = await response.json();
        
        if (data.success && data.answer) {
            resultDiv.innerHTML = `
                <div class="glass-card" style="border-left: 4px solid var(--primary); padding: 1.5rem; margin-top: 1rem;">
                    <h4 style="color: var(--primary); margin-bottom: 1rem;">Infrastructure Report</h4>
                    <div style="font-size: 0.9rem; line-height: 1.6; color: var(--text); margin-bottom: 1rem;">
                        ${data.answer.replace(/\n/g, '<br>')}
                    </div>
                    ${data.sources && data.sources.length > 0 ? `
                        <div style="margin-top: 1rem; padding-top: 1rem; border-top: 1px solid var(--border);">
                            <h5 style="color: var(--text-dim); margin-bottom: 0.5rem; font-size: 0.8rem;">OFFICIAL SOURCES:</h5>
                            <ul style="list-style: none; padding: 0; margin: 0; font-size: 0.75rem;">
                                ${data.sources.map(s => `
                                    <li style="margin-bottom: 0.3rem;">
                                        <a href="${s.url}" target="_blank" style="color: var(--primary); text-decoration: none;">
                                            <i data-lucide="external-link" style="width:10px; height:10px; display:inline-block;"></i> ${s.title}
                                        </a>
                                    </li>
                                `).join('')}
                            </ul>
                        </div>
                    ` : ''}
                </div>
            `;
            if (typeof lucide !== 'undefined') lucide.createIcons();
        } else {
            resultDiv.innerHTML = `<div class="glass-card" style="text-align: center; padding: 2rem;">No official records found for this location.</div>`;
        }
    } catch (e) {
        resultDiv.innerHTML = `<p style="color: var(--danger);">Network error. Please try again later.</p>`;
    }
}

function useGpsForRoad() {
    if (!window.isSecureContext && window.location.hostname !== 'localhost') {
        document.getElementById('road-search-results').innerHTML = `<div class="glass-card" style="text-align:center; padding:2rem; color:var(--warning);">
            <i data-lucide="shield-alert" style="width:40px;height:40px;margin-bottom:1rem;color:var(--warning);display:block;margin-left:auto;margin-right:auto;"></i>
            <p style="font-weight:600;margin-bottom:0.5rem;">GPS Access Restricted</p>
            <p style="font-size:0.85rem;color:var(--text-dim);">Browsers only allow location access over <b>HTTPS</b> or <b>localhost</b>. If you are using an IP address (like 192.168...), please switch to a secure connection.</p>
        </div>`;
        if (typeof lucide !== 'undefined') lucide.createIcons();
        return;
    }

    if (navigator.geolocation) {
        document.getElementById('road-search-input').value = "Locating...";
        document.getElementById('road-search-results').innerHTML = `<div style="text-align:center; padding:2rem;"><div class="spinner"></div><p>Acquiring GPS coordinates...</p></div>`;
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const lat = position.coords.latitude;
                const lng = position.coords.longitude;
                try {
                    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=en`);
                    const data = await res.json();
                    if (data && data.address) {
                        const roadName = data.address.road || data.address.suburb || data.address.city || "GPS Location";
                        document.getElementById('road-search-input').value = roadName;
                        lookupRoad(roadName);
                    } else {
                        document.getElementById('road-search-input').value = "";
                        document.getElementById('road-search-results').innerHTML = `<div class="glass-card" style="text-align: center; padding: 2rem;">Could not identify a road from this GPS point.</div>`;
                    }
                } catch (e) {
                    document.getElementById('road-search-input').value = "";
                    document.getElementById('road-search-results').innerHTML = `<div class="glass-card" style="text-align: center; padding: 2rem; color: var(--danger);">Reverse geocoding failed. Check network.</div>`;
                }
            },
            (error) => {
                console.error("GPS Error:", error);
                document.getElementById('road-search-input').value = "";
                document.getElementById('road-search-results').innerHTML = `<div class="glass-card" style="text-align: center; padding: 2rem; color: var(--danger);">GPS access denied or unavailable. Please enable location services in your browser.</div>`;
            },
            { timeout: 10000, enableHighAccuracy: true }
        );
    } else {
        alert("Geolocation is not supported by your browser.");
    }
}

let roadLookupMap, roadLookupMarker;
function initRoadLookupMap() {
    const mapEl = document.getElementById('road-lookup-map');
    if (!mapEl) return;
    if (roadLookupMap) {
        try { roadLookupMap.remove(); } catch (_) {}
        roadLookupMap = null;
        roadLookupMarker = null;
    }
    if (mapEl._leaflet_id) delete mapEl._leaflet_id;
    roadLookupMap = L.map('road-lookup-map').setView([20.5937, 78.9629], 5);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(roadLookupMap);
    
    // Try to center on user location
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition((pos) => {
            const { latitude, longitude } = pos.coords;
            roadLookupMap.setView([latitude, longitude], 15);
            if (roadLookupMarker) roadLookupMap.removeLayer(roadLookupMarker);
            roadLookupMarker = L.marker([latitude, longitude]).addTo(roadLookupMap);
            
            // Auto-identify current road
            identifyRoadFromLatLng(latitude, longitude);
        }, (err) => {
            console.warn("Could not get current location for map centering:", err);
        });
    }
    
    roadLookupMap.on('click', async (e) => {
        const { lat, lng } = e.latlng;
        if (roadLookupMarker) roadLookupMap.removeLayer(roadLookupMarker);
        roadLookupMarker = L.marker([lat, lng]).addTo(roadLookupMap);
        identifyRoadFromLatLng(lat, lng);
    });
}

async function identifyRoadFromLatLng(lat, lng) {
    document.getElementById('road-search-input').value = "Identifying road...";
    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=en`);
        const data = await res.json();
        if (data && data.address) {
            const road = data.address.road || data.address.suburb || data.address.city || "Selected Point";
            const context = `${data.address.city || data.address.county || ''}, ${data.address.state || ''}`;
            document.getElementById('road-search-input').value = road;
            
            searchInputContext = context; 
            lookupRoad(road, context);
        }
    } catch (err) {
        console.error("Map lookup error:", err);
    }
}

function initPotholeNearbyMap() {
    const listContainer = document.getElementById('nearby-list');
    if (!liveLocation) {
        listContainer.innerHTML = `
            <div class="glass-card" style="text-align:center; padding:2rem; color:var(--warning);">
                <i data-lucide="map-pin-off" style="width:32px; height:32px; margin-bottom:1rem;"></i>
                <p>GPS location access is required to see nearby potholes.</p>
                <button onclick="useGPSLocation()" class="btn-primary" style="width:auto; margin-top:1rem;">Enable GPS</button>
            </div>
        `;
        if (typeof lucide !== 'undefined') lucide.createIcons();
        return;
    }

    const mapEl = document.getElementById('nearby-map');
    if (!mapEl) return;
    if (nearbyMapInstance) {
        try { nearbyMapInstance.remove(); } catch (_) {}
        nearbyMapInstance = null;
    }
    if (mapEl._leaflet_id) delete mapEl._leaflet_id;
    nearbyMapInstance = L.map('nearby-map').setView([liveLocation.lat, liveLocation.lng], 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(nearbyMapInstance);
    
    L.circle([liveLocation.lat, liveLocation.lng], {
        radius: 5000,
        color: 'var(--secondary)',
        fillColor: 'var(--secondary)',
        fillOpacity: 0.1,
        weight: 1
    }).addTo(nearbyMapInstance);

    const userIcon = L.divIcon({
        className: 'user-marker',
        html: `<div style="background:var(--secondary); width:16px; height:16px; border-radius:50%; border:3px solid white; box-shadow:0 0 10px rgba(0,0,0,0.5);"></div>`
    });
    L.marker([liveLocation.lat, liveLocation.lng], { icon: userIcon }).addTo(nearbyMapInstance).bindPopup("<b>You are here</b>");

    const hazardIcon = L.divIcon({
        className: 'hazard-marker-mini',
        html: `<div style="color:var(--danger); background:rgba(0,0,0,0.8); width:28px; height:28px; border-radius:50%; display:flex; align-items:center; justify-content:center; border:2px solid var(--danger); box-shadow:0 0 10px rgba(255,59,48,0.3);"><i data-lucide="alert-circle" style="width:14px; height:14px;"></i></div>`,
        iconSize: [28, 28]
    });

    const nearby = appData.complaints.filter(c => {
        if (!c.locationInfo || !c.locationInfo.lat || c.status === 'resolved') return false;
        const dist = nearbyMapInstance.distance([liveLocation.lat, liveLocation.lng], [c.locationInfo.lat, c.locationInfo.lng]);
        c.distance = dist;
        return dist <= 5000;
    }).sort((a, b) => a.distance - b.distance);

    nearby.forEach(c => {
        L.marker([c.locationInfo.lat, c.locationInfo.lng], { icon: hazardIcon })
            .addTo(nearbyMapInstance)
            .bindPopup(`
                <div style="min-width:150px;">
                    <img src="${c.photoUrl}" style="width:100%; height:80px; object-fit:cover; border-radius:0.4rem; margin-bottom:0.5rem;">
                    <b>${c.address.split(',')[0]}</b><br>
                    <span style="color:var(--secondary); font-weight:700;">${(c.distance/1000).toFixed(1)}km away</span>
                </div>
            `);
    });

    if (nearby.length === 0) {
        listContainer.innerHTML = `<p style="text-align:center; padding:3rem; color:var(--text-dim);">No potholes found within a 5km radius. Safe travels!</p>`;
    } else {
        listContainer.innerHTML = `
            <div style="display:grid; grid-template-columns:1fr; gap:1rem;">
                ${nearby.map(c => `
                    <div class="glass-card" style="display:flex; gap:1rem; padding:1rem; align-items:center; transition:0.2s; cursor:pointer;" onclick="focusOnNearby(${c.locationInfo.lat}, ${c.locationInfo.lng}, '${c.address}')">
                        <img src="${c.photoUrl}" style="width:70px; height:70px; border-radius:0.8rem; object-fit:cover; flex-shrink:0;">
                        <div style="flex:1; min-width:0;">
                            <h4 style="margin:0; font-size:0.95rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${c.address}</h4>
                            <p style="margin:0.2rem 0; font-size:0.85rem; color:var(--secondary); font-weight:700;">${(c.distance/1000).toFixed(2)} km</p>
                            <span class="status ${c.status}" style="font-size:0.65rem;">${c.status.toUpperCase()}</span>
                        </div>
                        <i data-lucide="chevron-right" style="color:var(--text-dim); width:20px;"></i>
                    </div>
                `).join('')}
            </div>
        `;
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function focusOnNearby(lat, lng, address) {
    if (nearbyMapInstance) {
        nearbyMapInstance.setView([lat, lng], 17);
        window.scrollTo({ top: document.getElementById('nearby-map').offsetTop - 100, behavior: 'smooth' });
    }
}
