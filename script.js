(function () {

    'use strict';



    // =========================================================================

    // 1. CONFIGURATION — PASTE YOUR GOOGLE SHEET CSV LINK HERE

    // =========================================================================

    const CONFIG = {

        coupleAm: 'ይትባረክ እና ሃና',

        coupleEn: 'YETBAREK & HANA',

        monogram: 'ይ & ሃ',

        weddingDateISO: '2027-01-10', // Sunday, January 10, 2027 (ጥር 2, 2019 E.C.)

        telegramUrl: 'https://t.me/',



        // Paste your Google Sheet "Publish to web -> CSV" link (or public share link) below:

        googleSheetCsvUrl: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSIR84D3M80A0Dy4NM8xID3htR4WjOgBnwqte2u7EGd-yNgKpuTV5DWXfjhM8zf0vmmxViLPW2nNrDn/pub?gid=0&single=true&output=csv ',



        // Optional: Your hosted scanner.html URL (e.g. 'https://username.github.io/wedding/scanner.html').

        // Leave empty '' if scanner.html is hosted in the same HTTPS folder as index.html — it auto-detects!

        scannerUrl: ''

    };



    const STORAGE_KEY_SHEET = 'wedding_invite_google_sheet_url';



    // Sample fallback guests (shown only until you paste your real Google Sheet link)

    const SAMPLE_GUESTS = [

        { id: 'G001', name: 'Haymanot', seats: '1', table: 'VIP 1' },

        { id: 'G002', name: 'Dawit Kebede', seats: '2', table: 'Table 4' },

        { id: 'G003', name: 'Sara Tesfaye', seats: '1', table: 'Table 2' }

    ];



    const ET_MONTHS = [

        'መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ',

        'ጥር', 'የካቲት', 'መጋቢት', 'ሚያዝያ',

        'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜን'

    ];



    const EN_MONTHS = [

        'January', 'February', 'March', 'April', 'May', 'June',

        'July', 'August', 'September', 'October', 'November', 'December'

    ];



    // Gallery photos (1.jpeg is featured in Hero; 3.jpeg & 4.jpeg are shown here)

    const GALLERY_IMAGES = [

        {

            url: './image/3.jpeg',

            fallbackUrl: 'images/3.jpeg',

            filename: '3.jpeg',

            caption: 'ውብ የባህል ልብስ እና ፈገግታ • Traditional elegance together'

        },

        {

            url: './image/4.jpeg',

            fallbackUrl: 'images/4.jpeg',

            filename: '4.jpeg',

            caption: 'በቤተ ክርስቲያን በረከት እና ቃል ኪዳን • Church blessing in golden kaba'

        }

    ];



    const urlParams = new URLSearchParams(window.location.search);

    const urlGuestId = (urlParams.get('id') || '').trim();

    const urlGuestName = (urlParams.get('nm') || '').trim();

    const isAdminMode = urlParams.get('admin') === 'true' || !urlGuestId;



    const state = {

        sheetUrl: CONFIG.googleSheetCsvUrl || localStorage.getItem(STORAGE_KEY_SHEET) || '',

        guests: [...SAMPLE_GUESTS],

        currentGuest: {

            id: urlGuestId || 'G001',

            name: urlGuestName || 'Haymanot',

            seats: '',

            table: ''

        },

        countdownTimer: null,

        lightboxIndex: 0

    };



    // =========================================================================

    // 2. UTILITY HELPERS (Toast, Clipboard, Hash, CSV Parser, Calendar Math)

    // =========================================================================

    let toastTimeout = null;



    function showToast(message) {

        const toast = document.getElementById('toast-box');

        if (!toast) return;

        toast.textContent = message;

        toast.classList.remove('opacity-0');

        toast.classList.add('opacity-100');

        clearTimeout(toastTimeout);

        toastTimeout = setTimeout(() => {

            toast.classList.remove('opacity-100');

            toast.classList.add('opacity-0');

        }, 2600);

    }



    function copyTextToClipboard(text, successMsg) {

        if (navigator.clipboard && window.isSecureContext) {

            navigator.clipboard.writeText(text).then(

                () => showToast(successMsg || 'Copied!'),

                () => fallbackCopy(text, successMsg)

            );

        } else {

            fallbackCopy(text, successMsg);

        }

    }



    function fallbackCopy(text, successMsg) {

        try {

            const tempInput = document.createElement('textarea');

            tempInput.value = text;

            tempInput.setAttribute('readonly', '');

            tempInput.style.position = 'fixed';

            tempInput.style.left = '-9999px';

            document.body.appendChild(tempInput);

            tempInput.select();

            document.execCommand('copy');

            document.body.removeChild(tempInput);

            showToast(successMsg || 'Copied!');

        } catch (err) {

            showToast('Unable to copy automatically.');

        }

    }



    function setTextById(id, value) {

        const el = document.getElementById(id);

        if (el) el.textContent = value;

    }



    // Deterministic unique verification code per Guest ID + Wedding Date

    function generateUniquePassCode(guestId) {

        const seed = `${String(guestId || '').toUpperCase()}|${CONFIG.coupleEn}|${CONFIG.weddingDateISO}`;

        let hash = 2166136261;

        for (let i = 0; i < seed.length; i++) {

            hash ^= seed.charCodeAt(i);

            hash = Math.imul(hash, 16777619);

        }

        const token = (hash >>> 0).toString(36).toUpperCase().padStart(7, '0');

        return `YH-${token}`;

    }



    // Build an https:// check-in URL for the QR code so normal phone cameras open scanner.html (NOT Notes)

    function buildQrCheckInPayload(guestId, uniqueCode) {

        const explicitUrl = (CONFIG.scannerUrl || '').trim();

        if (explicitUrl && /^https?:\/\//i.test(explicitUrl)) {

            const u = new URL(explicitUrl);

            u.searchParams.set('id', guestId);

            u.searchParams.set('code', uniqueCode);

            return u.toString();

        }



        // Auto-detect scanner.html in the same folder when hosted over http:// or https://

        if (window.location.protocol === 'https:' || window.location.protocol === 'http:') {

            const base = new URL('scanner.html', window.location.href);

            base.searchParams.set('id', guestId);

            base.searchParams.set('code', uniqueCode);

            return base.toString();

        }



        // Fallback if opened locally via file:// before hosting

        return `WEDDING-PASS|ID:${guestId}|CODE:${uniqueCode}|DATE:${CONFIG.weddingDateISO}`;

    }



    // Convert any standard Google Sheet link into a direct CSV export link

    function normalizeGoogleSheetCsvUrl(rawUrl) {

        const trimmed = (rawUrl || '').trim();

        if (!trimmed) return '';

        if (trimmed.includes('output=csv') || trimmed.includes('tqx=out:csv')) {

            return trimmed;

        }

        const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);

        if (match && match[1]) {

            const gidMatch = trimmed.match(/[?#&]gid=([0-9]+)/);

            const gidPart = gidMatch ? `&gid=${gidMatch[1]}` : '';

            return `https://docs.google.com/spreadsheets/d/${match[1]}/gviz/tq?tqx=out:csv${gidPart}`;

        }

        return trimmed;

    }



    // RFC-4180 compliant CSV parser (handles commas & quotes inside names/tables)

    function parseCSV(csvText) {

        const rows = [];

        let row = [];

        let field = '';

        let inQuotes = false;

        const text = csvText.replace(/^\uFEFF/, '');



        for (let i = 0; i < text.length; i++) {

            const char = text[i];

            const next = text[i + 1];



            if (inQuotes) {

                if (char === '"' && next === '"') {

                    field += '"';

                    i++;

                } else if (char === '"') {

                    inQuotes = false;

                } else {

                    field += char;

                }

            } else {

                if (char === '"') {

                    inQuotes = true;

                } else if (char === ',') {

                    row.push(field.trim());

                    field = '';

                } else if (char === '\r' && next === '\n') {

                    row.push(field.trim());

                    rows.push(row);

                    row = [];

                    field = '';

                    i++;

                } else if (char === '\n' || char === '\r') {

                    row.push(field.trim());

                    rows.push(row);

                    row = [];

                    field = '';

                } else {

                    field += char;

                }

            }

        }

        if (field.length > 0 || row.length > 0) {

            row.push(field.trim());

            rows.push(row);

        }

        return rows.filter((r) => r.some((cell) => cell !== ''));

    }



    function parseGuestsFromCSV(csvText) {

        const rows = parseCSV(csvText);

        if (rows.length < 2) return [];



        const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

        const findCol = (candidates, fallback) => {

            const idx = headers.findIndex((h) => candidates.includes(h));

            return idx !== -1 ? idx : fallback;

        };



        const idCol = findCol(['id', 'guestid', 'code', 'passid', 'no'], 0);

        const nameCol = findCol(['name', 'guestname', 'fullname', 'guest', 'nm'], 1);

        const seatsCol = findCol(['seats', 'seat', 'guests', 'count', 'pax'], -1);

        const tableCol = findCol(['table', 'tableno', 'tablenumber', 'section'], -1);



        return rows.slice(1).map((r) => ({

            id: (r[idCol] || '').trim(),

            name: (r[nameCol] || 'Honored Guest').trim(),

            seats: seatsCol !== -1 ? (r[seatsCol] || '').trim() : '',

            table: tableCol !== -1 ? (r[tableCol] || '').trim() : ''

        })).filter((g) => g.id !== '');

    }



    function gregorianToEthiopian(gYear, gMonth, gDay) {

        const a = Math.floor((14 - gMonth) / 12);

        const y = gYear + 4800 - a;

        const m = gMonth + 12 * a - 3;

        const jdn = gDay + Math.floor((153 * m + 2) / 5) + 365 * y +

            Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;



        const r = (jdn - 1723856) % 1461;

        const n = (r % 365) + 365 * Math.floor(r / 1460);

        const etYear = 4 * Math.floor((jdn - 1723856) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460);

        const etMonth = Math.floor(n / 30) + 1;

        const etDay = (n % 30) + 1;



        return {

            year: etYear,

            month: etMonth,

            day: etDay,

            monthName: ET_MONTHS[etMonth - 1] || ''

        };

    }



    function parseISODate(isoStr) {

        const parts = (isoStr || '2027-01-10').split('-').map(Number);

        return {

            year: parts[0] || 2027,

            month: parts[1] || 1,

            day: parts[2] || 10

        };

    }



    // =========================================================================

    // 3. GOOGLE SHEET SYNC & GUEST RESOLUTION

    // =========================================================================

    async function loadGuestsFromGoogleSheet(urlToLoad, showFeedback) {

        const statusEl = document.getElementById('sheet-status-msg');

        const normalizedUrl = normalizeGoogleSheetCsvUrl(urlToLoad);



        if (!normalizedUrl) {

            state.guests = [...SAMPLE_GUESTS];

            resolveActiveGuest();

            renderGuestManagerList();

            if (statusEl) statusEl.textContent = 'Using sample guest list. Paste your Google Sheet CSV link above to sync.';

            return;

        }



        if (statusEl) statusEl.textContent = 'Loading guest list from Google Sheet...';



        try {

            const response = await fetch(normalizedUrl, { cache: 'no-store' });

            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const csvText = await response.text();

            const parsed = parseGuestsFromCSV(csvText);



            if (!parsed.length) {

                throw new Error('No guest rows found. Ensure Row 1 has ID and Name headers.');

            }



            state.guests = parsed;

            resolveActiveGuest();

            renderGuestManagerList();



            if (statusEl) statusEl.textContent = `Synced ${parsed.length} guests from Google Sheet.`;

            if (showFeedback) showToast(`Synced ${parsed.length} guests from Google Sheet!`);

        } catch (err) {

            console.error('Google Sheet sync error:', err);

            if (statusEl) {

                statusEl.textContent = 'Could not fetch sheet. Make sure it is published as CSV or set to "Anyone with the link can view".';

            }

            if (showFeedback) showToast('Failed to load Google Sheet.');

        }

    }



    function resolveActiveGuest() {

        const requestedId = (urlGuestId || state.currentGuest.id || '').toLowerCase();

        const found = state.guests.find((g) => g.id.toLowerCase() === requestedId);



        if (found) {

            state.currentGuest = { ...found };

        } else if (urlGuestId) {

            state.currentGuest = {

                id: urlGuestId,

                name: urlGuestName || 'Honored Guest',

                seats: '',

                table: ''

            };

        } else if (state.guests.length > 0) {

            state.currentGuest = { ...state.guests[0] };

        }



        renderCoupleAndGuestInfo();

        renderGuestQRCode();

    }



    function buildGuestInviteUrl(guestId) {

        const base = `${window.location.origin}${window.location.pathname}`;

        return `${base}?id=${encodeURIComponent(guestId)}`;

    }



    // =========================================================================

    // 4. RENDER UI SECTIONS (Couple, Guest, Badges, Countdown, Calendar, QR)

    // =========================================================================

    function renderMetaBadges(containerId, guest) {

        const container = document.getElementById(containerId);

        if (!container) return;

        container.innerHTML = '';



        const items = [];

        if (guest.seats) items.push(`መቀመጫ / Seats: ${guest.seats}`);

        if (guest.table) items.push(`ጠረጴዛ / Table: ${guest.table}`);



        items.forEach((label) => {

            const badge = document.createElement('span');

            badge.className = 'font-ethiopic inline-flex items-center px-2.5 py-1 rounded-full bg-sageLight text-sage text-[11px] font-semibold';

            badge.textContent = label;

            container.appendChild(badge);

        });

    }



    function renderCoupleAndGuestInfo() {

        const { year, month, day } = parseISODate(CONFIG.weddingDateISO);

        const et = gregorianToEthiopian(year, month, day);

        const enMonthName = EN_MONTHS[month - 1] || 'January';

        const etDateStr = `${et.monthName} ${et.day}, ${et.year}`;

        const enDateStr = `${enMonthName.toUpperCase()} ${day}, ${year}`;



        setTextById('cover-monogram', CONFIG.monogram);

        setTextById('nav-monogram', CONFIG.monogram);

        setTextById('cover-couple-am', CONFIG.coupleAm);

        setTextById('cover-couple-en', CONFIG.coupleEn);

        setTextById('hero-couple-am', CONFIG.coupleAm);

        setTextById('hero-couple-en', CONFIG.coupleEn);

        setTextById('footer-couple', CONFIG.coupleAm);



        setTextById('cover-guest-name', state.currentGuest.name);

        setTextById('cover-guest-id', state.currentGuest.id);

        setTextById('pass-guest-name', state.currentGuest.name);

        setTextById('pass-guest-id', state.currentGuest.id);



        renderMetaBadges('cover-guest-meta', state.currentGuest);

        renderMetaBadges('pass-guest-meta', state.currentGuest);



        setTextById('hero-photo-date', `${etDateStr} • ${enDateStr}`);

        setTextById('hero-date-et', etDateStr);

        setTextById('hero-date-en', enDateStr);



        const tgLink = document.getElementById('telegram-share-link');

        if (tgLink) tgLink.href = CONFIG.telegramUrl || 'https://t.me/';

    }



    function startCountdown() {

        try {

            if (state.countdownTimer) clearInterval(state.countdownTimer);



            const daysEl = document.getElementById('cd-days');

            const hoursEl = document.getElementById('cd-hours');

            const minsEl = document.getElementById('cd-mins');

            const secsEl = document.getElementById('cd-secs');

            const statusEl = document.getElementById('countdown-status');

            if (!daysEl || !hoursEl || !minsEl || !secsEl) return;



            const { year, month, day } = parseISODate(CONFIG.weddingDateISO);

            // 09:00 AM EAT (UTC+3) = 06:00 UTC

            const targetTime = Date.UTC(year, month - 1, day, 6, 0, 0);



            const updateTick = () => {

                const diff = targetTime - Date.now();

                if (diff <= 0) {

                    daysEl.textContent = '00';

                    hoursEl.textContent = '00';

                    minsEl.textContent = '00';

                    secsEl.textContent = '00';

                    if (statusEl) {

                        statusEl.textContent = 'እንኳን ለዚህ ቀን አደረሰን! • Today is the celebration!';

                        statusEl.classList.remove('hidden');

                    }

                    clearInterval(state.countdownTimer);

                    return;

                }



                if (statusEl) statusEl.classList.add('hidden');

                const d = Math.floor(diff / (1000 * 60 * 60 * 24));

                const h = Math.floor((diff / (1000 * 60 * 60)) % 24);

                const m = Math.floor((diff / (1000 * 60)) % 60);

                const s = Math.floor((diff / 1000) % 60);



                daysEl.textContent = String(d).padStart(2, '0');

                hoursEl.textContent = String(h).padStart(2, '0');

                minsEl.textContent = String(m).padStart(2, '0');

                secsEl.textContent = String(s).padStart(2, '0');

            };



            updateTick();

            state.countdownTimer = setInterval(updateTick, 1000);

        } catch (err) {

            console.error('Countdown error:', err);

        }

    }



    function renderCalendar() {

        const grid = document.getElementById('calendar-days-grid');

        if (!grid) return;



        const { year, month, day: weddingDay } = parseISODate(CONFIG.weddingDateISO);

        const etWedding = gregorianToEthiopian(year, month, weddingDay);

        const enMonthName = EN_MONTHS[month - 1] || 'January';



        setTextById('calendar-header-label', `${etWedding.monthName} ${etWedding.year}`);

        setTextById('calendar-subtitle', `${etWedding.monthName} ${etWedding.year} • ${enMonthName} ${year}`);



        const firstDayOfWeek = new Date(year, month - 1, 1).getDay();

        const totalDays = new Date(year, month, 0).getDate();



        grid.innerHTML = '';

        for (let i = 0; i < firstDayOfWeek; i++) {

            grid.appendChild(document.createElement('div'));

        }



        for (let d = 1; d <= totalDays; d++) {

            const etDate = gregorianToEthiopian(year, month, d);

            const isWeddingDay = d === weddingDay;



            const cell = document.createElement('div');

            cell.className = isWeddingDay

                ? 'rounded-xl py-2 px-1 bg-champagne text-white shadow-md ring-2 ring-champagne/40 flex flex-col items-center justify-center'

                : 'rounded-xl py-2 px-1 bg-ivory/80 border border-champagne/15 text-charcoal flex flex-col items-center justify-center';



            const etSpan = document.createElement('span');

            etSpan.className = `text-xs sm:text-sm font-ethiopic font-semibold leading-tight ${isWeddingDay ? 'text-white' : 'text-champagneDark'}`;

            etSpan.textContent = String(etDate.day);



            const gSpan = document.createElement('span');

            gSpan.className = `text-[10px] sm:text-[11px] leading-tight ${isWeddingDay ? 'text-white/85' : 'text-muted'}`;

            gSpan.textContent = String(d);



            cell.appendChild(etSpan);

            cell.appendChild(gSpan);

            grid.appendChild(cell);

        }

    }



    // Generates a unique scannable QR code containing the scanner.html URL

    function renderGuestQRCode() {

        try {

            const qrContainer = document.getElementById('guest-qr-code');

            if (!qrContainer) return;



            const uniqueCode = generateUniquePassCode(state.currentGuest.id);

            setTextById('pass-unique-code', uniqueCode);



            const payload = buildQrCheckInPayload(state.currentGuest.id, uniqueCode);



            qrContainer.innerHTML = '';

            if (typeof QRCode !== 'undefined') {

                new QRCode(qrContainer, {

                    text: payload,

                    width: 172,

                    height: 172,

                    colorDark: '#2E2A26',

                    colorLight: '#FAF7F2',

                    correctLevel: QRCode.CorrectLevel.M

                });

            } else {

                qrContainer.textContent = `ID: ${state.currentGuest.id}`;

            }

        } catch (err) {

            console.error('QR generation error:', err);

        }

    }



    function downloadGuestPassPNG() {

        try {

            const canvas = document.createElement('canvas');

            canvas.width = 720;

            canvas.height = 1000;

            const ctx = canvas.getContext('2d');

            if (!ctx) return;



            ctx.fillStyle = '#FAF7F2';

            ctx.fillRect(0, 0, canvas.width, canvas.height);



            ctx.strokeStyle = '#C6A46C';

            ctx.lineWidth = 6;

            ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);



            ctx.fillStyle = '#FFFFFF';

            ctx.fillRect(54, 54, canvas.width - 108, canvas.height - 108);



            ctx.textAlign = 'center';

            ctx.fillStyle = '#7D8F7B';

            ctx.font = '600 20px sans-serif';

            ctx.fillText('OFFICIAL WEDDING GUEST PASS', canvas.width / 2, 125);



            ctx.fillStyle = '#2E2A26';

            ctx.font = '700 44px Georgia, serif';

            ctx.fillText(CONFIG.coupleEn, canvas.width / 2, 192);



            const { year, month, day } = parseISODate(CONFIG.weddingDateISO);

            ctx.fillStyle = '#A8864D';

            ctx.font = '500 22px sans-serif';

            ctx.fillText(`${(EN_MONTHS[month - 1] || '').toUpperCase()} ${day}, ${year}`, canvas.width / 2, 236);



            ctx.fillStyle = '#6E665E';

            ctx.font = '500 18px sans-serif';

            ctx.fillText('HONORED GUEST', canvas.width / 2, 310);



            ctx.fillStyle = '#2E2A26';

            ctx.font = '700 38px Georgia, serif';

            ctx.fillText(state.currentGuest.name, canvas.width / 2, 360);



            const metaParts = [`ID: ${state.currentGuest.id}`];

            if (state.currentGuest.seats) metaParts.push(`Seats: ${state.currentGuest.seats}`);

            if (state.currentGuest.table) metaParts.push(`Table: ${state.currentGuest.table}`);



            ctx.fillStyle = '#A8864D';

            ctx.font = '600 21px sans-serif';

            ctx.fillText(metaParts.join('  •  '), canvas.width / 2, 405);



            const uniqueCode = generateUniquePassCode(state.currentGuest.id);



            const finishDownload = () => {

                ctx.fillStyle = '#6E665E';

                ctx.font = '600 18px monospace';

                ctx.fillText(uniqueCode, canvas.width / 2, 795);



                ctx.font = '400 17px sans-serif';

                ctx.fillText('East West | Gofa Mebrat, Addis Ababa', canvas.width / 2, 855);

                ctx.fillText('Valid for single entry scan at venue', canvas.width / 2, 888);



                const link = document.createElement('a');

                link.download = `Wedding-Pass-${state.currentGuest.id}.png`;

                link.href = canvas.toDataURL('image/png');

                link.click();

                showToast('የመግቢያ ካርዱ ወርዷል! (Guest Pass downloaded)');

            };



            const qrContainer = document.getElementById('guest-qr-code');

            const qrCanvas = qrContainer ? qrContainer.querySelector('canvas') : null;

            const qrImg = qrContainer ? qrContainer.querySelector('img') : null;



            if (qrCanvas) {

                ctx.drawImage(qrCanvas, (canvas.width - 290) / 2, 460, 290, 290);

                finishDownload();

            } else if (qrImg) {

                if (qrImg.complete && qrImg.naturalWidth > 0) {

                    ctx.drawImage(qrImg, (canvas.width - 290) / 2, 460, 290, 290);

                    finishDownload();

                } else {

                    qrImg.onload = () => {

                        ctx.drawImage(qrImg, (canvas.width - 290) / 2, 460, 290, 290);

                        finishDownload();

                    };

                }

            } else {

                finishDownload();

            }

        } catch (err) {

            console.error('Pass download error:', err);

            showToast('Could not generate pass image.');

        }

    }



    // =========================================================================

    // 5. GALLERY & LIGHTBOX

    // =========================================================================

    function renderGallery() {

        const grid = document.getElementById('gallery-grid');

        if (!grid) return;



        grid.innerHTML = '';

        GALLERY_IMAGES.forEach((item, idx) => {

            const btn = document.createElement('button');

            btn.type = 'button';

            btn.className = 'group relative aspect-[4/5] rounded-2xl overflow-hidden bg-cream border border-champagne/20 shadow-card focus:outline-none focus:ring-2 focus:ring-champagne cursor-pointer';

            btn.setAttribute('aria-label', `View photo ${idx + 1}: ${item.caption}`);



            const img = document.createElement('img');

            img.src = item.url;

            img.alt = item.caption;

            img.loading = 'lazy';

            img.className = 'w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500';

            img.onerror = function () {

                if (!this.dataset.tried && item.fallbackUrl) {

                    this.dataset.tried = '1';

                    this.src = item.fallbackUrl;

                } else {

                    this.onerror = null;

                    this.src = `https://placehold.co/600x750/F4EFE6/A8864D?text=${encodeURIComponent(item.filename || 'Photo ' + (idx + 1))}`;

                }

            };



            const overlay = document.createElement('div');

            overlay.className = 'absolute inset-x-0 bottom-0 bg-gradient-to-t from-charcoal/60 via-charcoal/15 to-transparent p-3 text-left';



            const captionP = document.createElement('p');

            captionP.className = 'font-ethiopic text-xs text-white/95 line-clamp-2';

            captionP.textContent = item.caption;



            overlay.appendChild(captionP);

            btn.appendChild(img);

            btn.appendChild(overlay);

            btn.addEventListener('click', () => openLightbox(idx));

            grid.appendChild(btn);

        });

    }



    function openLightbox(index) {

        if (!GALLERY_IMAGES.length) return;

        state.lightboxIndex = (index + GALLERY_IMAGES.length) % GALLERY_IMAGES.length;



        const modal = document.getElementById('lightbox-modal');

        const img = document.getElementById('lightbox-img');

        const caption = document.getElementById('lightbox-caption');

        if (!modal || !img) return;



        const current = GALLERY_IMAGES[state.lightboxIndex];

        delete img.dataset.tried;

        img.onerror = function () {

            if (!this.dataset.tried && current.fallbackUrl) {

                this.dataset.tried = '1';

                this.src = current.fallbackUrl;

            } else {

                this.onerror = null;

                this.src = `https://placehold.co/800x1000/F4EFE6/A8864D?text=${encodeURIComponent(current.filename || 'Photo')}`;

            }

        };

        img.src = current.url;

        img.alt = current.caption;

        if (caption) {

            caption.textContent = `${current.caption} (${state.lightboxIndex + 1} / ${GALLERY_IMAGES.length})`;

        }



        modal.classList.remove('hidden');

        document.body.style.overflow = 'hidden';

    }



    function closeLightbox() {

        const modal = document.getElementById('lightbox-modal');

        if (modal) modal.classList.add('hidden');

        document.body.style.overflow = '';

    }



    function bindLightboxEvents() {

        const modal = document.getElementById('lightbox-modal');

        document.getElementById('lightbox-close')?.addEventListener('click', closeLightbox);

        document.getElementById('lightbox-prev')?.addEventListener('click', () => openLightbox(state.lightboxIndex - 1));

        document.getElementById('lightbox-next')?.addEventListener('click', () => openLightbox(state.lightboxIndex + 1));



        if (modal) {

            modal.addEventListener('click', (e) => {

                if (e.target === modal) closeLightbox();

            });



            let touchStartX = 0;

            modal.addEventListener('touchstart', (e) => {

                touchStartX = e.changedTouches[0].screenX;

            }, { passive: true });



            modal.addEventListener('touchend', (e) => {

                const diffX = e.changedTouches[0].screenX - touchStartX;

                if (Math.abs(diffX) > 45) {

                    openLightbox(diffX < 0 ? state.lightboxIndex + 1 : state.lightboxIndex - 1);

                }

            }, { passive: true });

        }



        document.addEventListener('keydown', (e) => {

            if (e.key === 'Escape') {

                closeLightbox();

                toggleAdminDrawer(false);

                return;

            }

            if (!modal || modal.classList.contains('hidden')) return;

            if (e.key === 'ArrowLeft') openLightbox(state.lightboxIndex - 1);

            if (e.key === 'ArrowRight') openLightbox(state.lightboxIndex + 1);

        });

    }



    // =========================================================================

    // 6. GOOGLE SHEET GUEST MANAGER DRAWER

    // =========================================================================

    function toggleAdminDrawer(open) {

        const drawer = document.getElementById('admin-drawer');

        const backdrop = document.getElementById('drawer-backdrop');

        if (!drawer || !backdrop) return;



        if (open) {

            const urlInput = document.getElementById('sheet-url-input');

            if (urlInput) urlInput.value = state.sheetUrl;

            renderGuestManagerList();

            backdrop.classList.remove('hidden');

            drawer.classList.remove('translate-x-full');

        } else {

            backdrop.classList.add('hidden');

            drawer.classList.add('translate-x-full');

        }

    }



    function renderGuestManagerList() {

        const container = document.getElementById('guest-list-container');

        const countBadge = document.getElementById('guest-count-badge');

        const searchVal = (document.getElementById('guest-search-input')?.value || '').trim().toLowerCase();

        if (!container) return;



        const filtered = state.guests.filter((g) => {

            if (!searchVal) return true;

            return (

                g.name.toLowerCase().includes(searchVal) ||

                g.id.toLowerCase().includes(searchVal) ||

                (g.table || '').toLowerCase().includes(searchVal)

            );

        });



        if (countBadge) countBadge.textContent = String(filtered.length);

        container.innerHTML = '';



        if (!filtered.length) {

            const emptyP = document.createElement('p');

            emptyP.className = 'text-xs text-muted text-center py-6';

            emptyP.textContent = 'No matching guests found.';

            container.appendChild(emptyP);

            return;

        }



        filtered.forEach((guest) => {

            const isActive = guest.id.toLowerCase() === state.currentGuest.id.toLowerCase();



            const card = document.createElement('div');

            card.className = isActive

                ? 'p-3.5 rounded-2xl border-2 border-champagne bg-ivory space-y-2.5'

                : 'p-3.5 rounded-2xl border border-champagne/25 bg-white space-y-2.5';



            const topRow = document.createElement('div');

            topRow.className = 'flex items-start justify-between gap-2';



            const infoDiv = document.createElement('div');

            const nameP = document.createElement('p');

            nameP.className = 'text-sm font-semibold text-charcoal';

            nameP.textContent = guest.name;



            const metaP = document.createElement('p');

            metaP.className = 'text-[11px] text-muted';

            const details = [`ID: ${guest.id}`];

            if (guest.seats) details.push(`Seats: ${guest.seats}`);

            if (guest.table) details.push(`Table: ${guest.table}`);

            metaP.textContent = details.join(' • ');



            infoDiv.appendChild(nameP);

            infoDiv.appendChild(metaP);



            const codeBadge = document.createElement('span');

            codeBadge.className = 'font-mono text-[10px] px-2 py-1 rounded-lg bg-cream text-champagneDark font-semibold shrink-0';

            codeBadge.textContent = generateUniquePassCode(guest.id);



            topRow.appendChild(infoDiv);

            topRow.appendChild(codeBadge);



            const actionsRow = document.createElement('div');

            actionsRow.className = 'flex gap-2';



            const previewBtn = document.createElement('button');

            previewBtn.type = 'button';

            previewBtn.className = 'flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-champagne/15 hover:bg-champagne hover:text-white text-champagneDark text-xs font-medium transition cursor-pointer';

            previewBtn.textContent = 'Preview QR';

            previewBtn.addEventListener('click', () => {

                state.currentGuest = { ...guest };

                renderCoupleAndGuestInfo();

                renderGuestQRCode();

                toggleAdminDrawer(false);

                document.getElementById('opening-cover')?.classList.add('is-opened');

                document.getElementById('guest-pass')?.scrollIntoView({ behavior: 'smooth' });

                showToast(`Viewing pass for ${guest.name}`);

            });



            const copyBtn = document.createElement('button');

            copyBtn.type = 'button';

            copyBtn.className = 'flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-charcoal hover:bg-charcoal/90 text-white text-xs font-medium transition cursor-pointer';

            copyBtn.textContent = 'Copy Invite Link';

            copyBtn.addEventListener('click', () => {

                copyTextToClipboard(buildGuestInviteUrl(guest.id), `Invite link copied for ${guest.name}!`);

            });



            actionsRow.appendChild(previewBtn);

            actionsRow.appendChild(copyBtn);



            card.appendChild(topRow);

            card.appendChild(actionsRow);

            container.appendChild(card);

        });

    }



    // =========================================================================

    // 7. SCROLL REVEAL, EVENT BINDING & INITIALIZATION

    // =========================================================================

    function initScrollReveal() {

        const elements = document.querySelectorAll('.reveal');

        if ('IntersectionObserver' in window) {

            const observer = new IntersectionObserver((entries) => {

                entries.forEach((entry) => {

                    if (entry.isIntersecting) {

                        entry.target.classList.add('visible');

                        observer.unobserve(entry.target);

                    }

                });

            }, { threshold: 0.1 });

            elements.forEach((el) => observer.observe(el));

        } else {

            elements.forEach((el) => el.classList.add('visible'));

        }

    }



    function bindEvents() {

        // Tap or click anywhere on the opening cover to open the invitation

        const cover = document.getElementById('opening-cover');

        if (cover) {

            const openInvitation = () => cover.classList.add('is-opened');

            cover.addEventListener('click', openInvitation);

            cover.addEventListener('keydown', (e) => {

                if (e.key === 'Enter' || e.key === ' ') {

                    e.preventDefault();

                    openInvitation();

                }

            });

        }



        // Venue address copy buttons

        document.querySelectorAll('.copy-addr-btn').forEach((btn) => {

            btn.addEventListener('click', () => {

                const addr = btn.getAttribute('data-copy') || '';

                copyTextToClipboard(addr, 'አድራሻው ተቀድቷል! (Address copied)');

            });

        });



        // Guest Pass PNG Download & Personal Link Copy

        document.getElementById('download-pass-btn')?.addEventListener('click', downloadGuestPassPNG);

        document.getElementById('copy-invite-link-btn')?.addEventListener('click', () => {

            copyTextToClipboard(

                buildGuestInviteUrl(state.currentGuest.id),

                'የጥሪ ሊንኩ ተቀድቷል! (Invite link copied)'

            );

        });



        // Hide Admin button automatically when a guest opens their unique ?id= link

        const openAdminBtn = document.getElementById('open-admin-btn');

        if (openAdminBtn) {

            if (!isAdminMode) {

                openAdminBtn.classList.add('hidden');

            } else {

                openAdminBtn.addEventListener('click', () => toggleAdminDrawer(true));

            }

        }



        document.getElementById('close-admin-btn')?.addEventListener('click', () => toggleAdminDrawer(false));

        document.getElementById('drawer-backdrop')?.addEventListener('click', () => toggleAdminDrawer(false));



        document.getElementById('load-sheet-btn')?.addEventListener('click', () => {

            const raw = (document.getElementById('sheet-url-input')?.value || '').trim();

            state.sheetUrl = raw;

            try {

                localStorage.setItem(STORAGE_KEY_SHEET, raw);

            } catch (e) {}

            loadGuestsFromGoogleSheet(raw, true);

        });



        document.getElementById('guest-search-input')?.addEventListener('input', renderGuestManagerList);

    }



    function initApp() {

        renderCoupleAndGuestInfo();

        renderCalendar();

        renderGallery();

        renderGuestQRCode();

        startCountdown();

        bindEvents();

        bindLightboxEvents();

        initScrollReveal();

        loadGuestsFromGoogleSheet(state.sheetUrl, false);

    }



    if (document.readyState === 'loading') {

        window.addEventListener('DOMContentLoaded', initApp);

    } else {

        initApp();

    }

})();





//================================================================================

//SECTION 4 OF 5: GOOGLE APPS SCRIPT (Paste into Google Sheets -> Extensions -> Apps Script)

//================================================================================

/**

 * Wedding Entrance "Scan Once" Backend for Google Sheets

 * - Recognizes a valid guest QR code on the FIRST scan and marks CheckedIn = YES + ScanTime.

 * - Rejects any SECOND scan (from the same phone or any other phone) as ALREADY_SCANNED.

 * - Uses LockService so two phones scanning the same code simultaneously cannot double-admit.

 */



function doPost(e) {

    var lock = LockService.getScriptLock();

    try {

        lock.waitLock(10000);



        var body = {};

        if (e && e.postData && e.postData.contents) {

            body = JSON.parse(e.postData.contents);

        }



        var guestId = String(body.id || '').trim();

        if (!guestId) {

            return buildJsonResponse({ status: 'INVALID', message: 'Missing Guest ID' });

        }



        var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];

        var data = sheet.getDataRange().getValues();

        if (data.length < 2) {

            return buildJsonResponse({ status: 'NOT_FOUND', id: guestId, message: 'Guest list is empty.' });

        }



        var headers = data[0].map(function (h) {

            return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');

        });



        var idCol = findHeaderIndex(headers, ['id', 'guestid', 'code', 'passid', 'no'], 0);

        var nameCol = findHeaderIndex(headers, ['name', 'guestname', 'fullname', 'guest', 'nm'], 1);

        var seatsCol = findHeaderIndex(headers, ['seats', 'seat', 'guests', 'count', 'pax'], -1);

        var tableCol = findHeaderIndex(headers, ['table', 'tableno', 'tablenumber', 'section'], -1);

        var checkedCol = findHeaderIndex(headers, ['checkedin', 'scanned', 'status', 'admitted'], -1);

        var timeCol = findHeaderIndex(headers, ['scantime', 'checkedintime', 'timestamp', 'time'], -1);



        // Auto-create CheckedIn and ScanTime columns if not yet in Row 1

        if (checkedCol === -1) {

            checkedCol = data[0].length;

            sheet.getRange(1, checkedCol + 1).setValue('CheckedIn');

        }

        if (timeCol === -1) {

            timeCol = Math.max(data[0].length, checkedCol + 1);

            sheet.getRange(1, timeCol + 1).setValue('ScanTime');

        }



        var targetRowIndex = -1;

        for (var i = 1; i < data.length; i++) {

            var rowId = String(data[i][idCol] || '').trim();

            if (rowId.toLowerCase() === guestId.toLowerCase()) {

                targetRowIndex = i;

                break;

            }

        }



        if (targetRowIndex === -1) {

            return buildJsonResponse({

                status: 'NOT_FOUND',

                id: guestId,

                message: 'Guest ID is not on the invitation list.'

            });

        }



        var row = data[targetRowIndex];

        var guestObj = {

            id: String(row[idCol] || '').trim(),

            name: String(row[nameCol] || 'Honored Guest').trim(),

            seats: seatsCol !== -1 ? String(row[seatsCol] || '').trim() : '',

            table: tableCol !== -1 ? String(row[tableCol] || '').trim() : ''

        };



        var currentStatus = String(row[checkedCol] || '').trim().toUpperCase();

        var previousTime = row[timeCol] ? String(row[timeCol]).trim() : '';



        if (currentStatus === 'YES' || currentStatus === 'TRUE' || currentStatus === 'SCANNED' || currentStatus === '1') {

            return buildJsonResponse({

                status: 'ALREADY_SCANNED',

                guest: guestObj,

                scanTime: previousTime || 'Earlier today',

                stats: computeAttendanceStats(sheet, idCol, checkedCol)

            });

        }



        // FIRST SCAN: Mark CheckedIn = YES and save Addis Ababa timestamp

        var nowStr = Utilities.formatDate(new Date(), 'Africa/Addis_Ababa', 'yyyy-MM-dd hh:mm:ss a');

        sheet.getRange(targetRowIndex + 1, checkedCol + 1).setValue('YES');

        sheet.getRange(targetRowIndex + 1, timeCol + 1).setValue(nowStr);

        SpreadsheetApp.flush();



        return buildJsonResponse({

            status: 'VALID',

            guest: guestObj,

            scanTime: nowStr,

            stats: computeAttendanceStats(sheet, idCol, checkedCol)

        });

    } catch (err) {

        return buildJsonResponse({

            status: 'ERROR',

            message: err && err.message ? err.message : 'Server error'

        });

    } finally {

        try {

            lock.releaseLock();

        } catch (e) {}

    }

}



function doGet(e) {

    try {

        var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];

        var data = sheet.getDataRange().getValues();

        if (data.length < 2) {

            return buildJsonResponse({ status: 'OK', stats: { total: 0, checkedIn: 0 } });

        }

        var headers = data[0].map(function (h) {

            return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');

        });

        var idCol = findHeaderIndex(headers, ['id', 'guestid', 'code', 'passid', 'no'], 0);

        var checkedCol = findHeaderIndex(headers, ['checkedin', 'scanned', 'status', 'admitted'], -1);



        return buildJsonResponse({

            status: 'OK',

            stats: computeAttendanceStats(sheet, idCol, checkedCol)

        });

    } catch (err) {

        return buildJsonResponse({ status: 'ERROR', message: String(err) });

    }

}



function findHeaderIndex(headers, candidates, fallbackIdx) {

    for (var i = 0; i < headers.length; i++) {

        if (candidates.indexOf(headers[i]) !== -1) return i;

    }

    return fallbackIdx;

}



function computeAttendanceStats(sheet, idCol, checkedCol) {

    var data = sheet.getDataRange().getValues();

    var total = 0;

    var checkedIn = 0;

    for (var i = 1; i < data.length; i++) {

        if (String(data[i][idCol] || '').trim() !== '') {

            total++;

            if (checkedCol !== -1) {

                var val = String(data[i][checkedCol] || '').trim().toUpperCase();

                if (val === 'YES' || val === 'TRUE' || val === 'SCANNED' || val === '1') {

                    checkedIn++;

                }

            }

        }

    }

    return { total: total, checkedIn: checkedIn };

}



function buildJsonResponse(obj) {

    return ContentService

        .createTextOutput(JSON.stringify(obj))

        .setMimeType(ContentService.MimeType.JSON);

}

