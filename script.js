        (function () {
            'use strict';

            // -----------------------------------------------------------------
            // 1. CONFIGURATION (Google Sheet CSV & Scanner Settings)
            // -----------------------------------------------------------------
            const CONFIG = {
                // Your published Google Sheet CSV URL:
                googleSheetCsvUrl: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSIR84D3M80A0Dy4NM8xID3htR4WjOgBnwqte2u7EGd-yNgKpuTV5DWXfjhM8zf0vmmxViLPW2nNrDn/pub?gid=0&single=true&output=csv',
                // Optional: Full HTTPS URL to scanner.html (leave empty to auto-detect next to index.html)
                scannerUrl: '',
                // Secret salt used to generate tamper-resistant unique QR codes (keep matching in Code.gs & scanner.html)
                qrSecretSalt: 'YETBAREK-HANA-2027',
                coupleAm: 'ይትባረክ እና ሃና',
                coupleEn: 'YETBAREK & HANA',
                monogram: 'ይ & ሃ',
                weddingDateISO: '2027-01-10', // Sunday, January 10, 2027 (ጥር 2, 2019 E.C.)
                telegramUrl: 'https://t.me/'
            };

            const FALLBACK_GUESTS = [
                { id: 'G001', name: 'ሃይማኖት አበበ (Haymanot)', seats: '2', table: 'VIP 1' },
                { id: 'G002', name: 'ዳዊት ተስፋዬ (Dawit)', seats: '1', table: 'Table 2' },
                { id: 'G003', name: 'ሳራ ገብረመድኅን (Sara)', seats: '2', table: 'Table 3' },
                { id: 'G245', name: 'Haymanot', seats: '1', table: 'VIP 1' }
            ];

            const urlParams = new URLSearchParams(window.location.search);
            const urlGuestId = (urlParams.get('id') || '').trim();
            const urlGuestName = (urlParams.get('nm') || '').trim();
            const isAdminMode = urlParams.get('admin') === 'true' || !urlGuestId;

            const savedSheetUrl = (() => {
                try {
                    return localStorage.getItem('wedding_sheet_csv_url') || '';
                } catch (_) {
                    return '';
                }
            })();

            const cachedGuests = (() => {
                try {
                    const raw = localStorage.getItem('wedding_guests_cache_v1');
                    const parsed = raw ? JSON.parse(raw) : null;
                    return Array.isArray(parsed) && parsed.length ? parsed : null;
                } catch (_) {
                    return null;
                }
            })();

            const state = {
                coupleAm: CONFIG.coupleAm,
                coupleEn: CONFIG.coupleEn,
                monogram: CONFIG.monogram,
                weddingDateISO: CONFIG.weddingDateISO,
                telegramUrl: CONFIG.telegramUrl,
                sheetUrl: CONFIG.googleSheetCsvUrl || savedSheetUrl || '',
                guests: cachedGuests ? cachedGuests.slice() : FALLBACK_GUESTS.slice(),
                guestId: urlGuestId || 'G245',
                guestName: urlGuestName || 'Haymanot',
                guestSeats: '1',
                guestTable: 'VIP 1',
                countdownTimer: null,
                lightboxIndex: 0
            };

            const ET_MONTHS = [
                'መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ',
                'ጥር', 'የካቲት', 'መጋቢት', 'ሚያዝያ',
                'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜን'
            ];

            const EN_MONTHS = [
                'January', 'February', 'March', 'April', 'May', 'June',
                'July', 'August', 'September', 'October', 'November', 'December'
            ];

            // Gallery photos (1.jpeg is featured in Hero; 3.jpeg & 4.jpeg are displayed here)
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

            // -----------------------------------------------------------------
            // 2. UTILITY HELPERS (Toast, Clipboard, Hash, Calendar, CSV Parser)
            // -----------------------------------------------------------------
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
                    showToast(successMsg || 'Copied to clipboard!');
                } catch (err) {
                    console.error('Copy failed:', err);
                    showToast('Unable to copy automatically.');
                }
            }

            // Deterministic 32-bit FNV-1a unique verification code (matches scanner.html & Code.gs)
            function generateUniqueCode(guestId, salt) {
                const cleanId = String(guestId || '').trim().toUpperCase();
                const input = `${cleanId}|${String(salt || CONFIG.qrSecretSalt)}`;
                let hash = 2166136261;
                for (let i = 0; i < input.length; i++) {
                    hash ^= input.charCodeAt(i);
                    hash = (hash + (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24)) >>> 0;
                }
                const token = ('000000' + hash.toString(36).toUpperCase()).slice(-6);
                return `YH-${cleanId.replace(/[^A-Z0-9]/g, '') || 'GUEST'}-${token}`;
            }

            // Build check-in web URL for QR code so phone cameras open scanner.html (not Notes app)
            function buildGuestQrUrl(guestId) {
                const code = generateUniqueCode(guestId, CONFIG.qrSecretSalt);
                let baseScannerUrl = (CONFIG.scannerUrl || '').trim();

                if (!baseScannerUrl) {
                    const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
                    if (isHttp) {
                        const dir = window.location.pathname.replace(/\/[^/]*$/, '/');
                        baseScannerUrl = `${window.location.origin}${dir}scanner.html`;
                    } else {
                        baseScannerUrl = 'https://your-wedding-site.github.io/scanner.html';
                    }
                }

                const sep = baseScannerUrl.includes('?') ? '&' : '?';
                return `${baseScannerUrl}${sep}id=${encodeURIComponent(guestId)}&code=${encodeURIComponent(code)}`;
            }

            function normalizeGoogleSheetUrl(rawUrl) {
                const url = String(rawUrl || '').trim();
                if (!url) return '';
                if (url.includes('output=csv') || url.includes('format=csv')) return url;
                const match = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
                if (match && match[1]) {
                    const gidMatch = url.match(/[?#&]gid=(\d+)/);
                    const gidPart = gidMatch ? `&gid=${gidMatch[1]}` : '';
                    return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=csv${gidPart}`;
                }
                return url;
            }

            function parseCSV(csvText) {
                const rows = [];
                let row = [];
                let field = '';
                let inQuotes = false;

                for (let i = 0; i < csvText.length; i++) {
                    const ch = csvText[i];
                    const next = csvText[i + 1];

                    if (inQuotes) {
                        if (ch === '"' && next === '"') {
                            field += '"';
                            i++;
                        } else if (ch === '"') {
                            inQuotes = false;
                        } else {
                            field += ch;
                        }
                    } else if (ch === '"') {
                        inQuotes = true;
                    } else if (ch === ',') {
                        row.push(field.trim());
                        field = '';
                    } else if (ch === '\r' && next === '\n') {
                        row.push(field.trim());
                        rows.push(row);
                        row = [];
                        field = '';
                        i++;
                    } else if (ch === '\n' || ch === '\r') {
                        row.push(field.trim());
                        rows.push(row);
                        row = [];
                        field = '';
                    } else {
                        field += ch;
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
                const findCol = (candidates, fallbackIdx) => {
                    for (const key of candidates) {
                        const idx = headers.findIndex((h) => h === key || h.includes(key));
                        if (idx !== -1) return idx;
                    }
                    return fallbackIdx;
                };

                const idIdx = findCol(['guestid', 'id', 'code'], 0);
                const nameIdx = findCol(['guestname', 'fullname', 'name'], 1);
                const seatsIdx = findCol(['seats', 'guests', 'count', 'pax'], 2);
                const tableIdx = findCol(['table', 'seat', 'section'], 3);

                const parsed = [];
                for (let i = 1; i < rows.length; i++) {
                    const r = rows[i];
                    const id = (r[idIdx] || '').trim();
                    const name = (r[nameIdx] || '').trim();
                    if (!id && !name) continue;
                    parsed.push({
                        id: id || `G${String(i).padStart(3, '0')}`,
                        name: name || 'Honored Guest',
                        seats: (r[seatsIdx] || '1').trim() || '1',
                        table: (r[tableIdx] || 'General').trim() || 'General'
                    });
                }
                return parsed;
            }

            function applyActiveGuestFromList() {
                const match = state.guests.find(
                    (g) => g.id.toLowerCase() === state.guestId.toLowerCase()
                );
                if (match) {
                    state.guestId = match.id;
                    state.guestName = urlGuestName || match.name;
                    state.guestSeats = match.seats || '1';
                    state.guestTable = match.table || 'General';
                }
            }

            async function syncGoogleSheet(customUrl, silent) {
                const raw = (customUrl !== undefined ? customUrl : state.sheetUrl || '').trim();
                const badge = document.getElementById('sheet-sync-badge');

                if (!raw) {
                    applyActiveGuestFromList();
                    renderAdminGuestList();
                    return;
                }

                const csvUrl = normalizeGoogleSheetUrl(raw);
                if (badge) badge.textContent = 'Syncing...';

                try {
                    const res = await fetch(csvUrl, { cache: 'no-store' });
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);
                    const text = await res.text();
                    const parsed = parseGuestsFromCSV(text);
                    if (!parsed.length) throw new Error('No guest rows found');

                    state.sheetUrl = raw;
                    state.guests = parsed;
                    try {
                        localStorage.setItem('wedding_sheet_csv_url', raw);
                        localStorage.setItem('wedding_guests_cache_v1', JSON.stringify(parsed));
                    } catch (_) { /* ignore */ }

                    applyActiveGuestFromList();
                    renderCoupleAndGuestInfo();
                    renderGuestQRCode();
                    renderAdminGuestList();

                    if (badge) badge.textContent = `${parsed.length} Guests`;
                    if (!silent) showToast(`Synced ${parsed.length} guests from Google Sheet!`);
                } catch (err) {
                    console.error('Sheet sync error:', err);
                    if (badge) badge.textContent = 'Sync Failed';
                    if (!silent) showToast('Could not read sheet. Ensure it is Published to Web (CSV) or Public.');
                }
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

            function setTextById(id, value) {
                const el = document.getElementById(id);
                if (el) el.textContent = value;
            }

            // -----------------------------------------------------------------
            // 3. RENDER COUPLE, GUEST, COUNTDOWN, CALENDAR & QR PASS
            // -----------------------------------------------------------------
            function renderCoupleAndGuestInfo() {
                const { year, month, day } = parseISODate(state.weddingDateISO);
                const et = gregorianToEthiopian(year, month, day);
                const enMonthName = EN_MONTHS[month - 1] || 'January';
                const etDateStr = `${et.monthName} ${et.day}, ${et.year}`;
                const enDateStr = `${enMonthName.toUpperCase()} ${day}, ${year}`;

                setTextById('cover-monogram', state.monogram);
                setTextById('nav-monogram', state.monogram);
                setTextById('cover-couple-am', state.coupleAm);
                setTextById('cover-couple-en', state.coupleEn);
                setTextById('hero-couple-am', state.coupleAm);
                setTextById('hero-couple-en', state.coupleEn);
                setTextById('footer-couple', state.coupleAm);

                setTextById('pass-guest-name', state.guestName);
                setTextById('pass-guest-id', state.guestId);
                setTextById('pass-guest-seats', state.guestSeats);
                setTextById('pass-guest-table', state.guestTable);
                setTextById('pass-unique-code', generateUniqueCode(state.guestId, CONFIG.qrSecretSalt));

                setTextById('cover-card-date', `${etDateStr} • ${enDateStr}`);
                setTextById('hero-photo-date', `${etDateStr} • ${enDateStr}`);
                setTextById('hero-date-et', etDateStr);
                setTextById('hero-date-en', enDateStr);

                const tgLink = document.getElementById('telegram-share-link');
                if (tgLink) tgLink.href = state.telegramUrl || 'https://t.me/';
            }

            function startCountdown() {
                try {
                    if (state.countdownTimer) {
                        clearInterval(state.countdownTimer);
                    }

                    const daysEl = document.getElementById('cd-days');
                    const hoursEl = document.getElementById('cd-hours');
                    const minsEl = document.getElementById('cd-mins');
                    const secsEl = document.getElementById('cd-secs');
                    const statusEl = document.getElementById('countdown-status');

                    if (!daysEl || !hoursEl || !minsEl || !secsEl) return;

                    const { year, month, day } = parseISODate(state.weddingDateISO);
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

                const { year, month, day: weddingDay } = parseISODate(state.weddingDateISO);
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

            function renderGuestQRCode() {
                try {
                    const qrContainer = document.getElementById('guest-qr-code');
                    if (!qrContainer) return;

                    qrContainer.innerHTML = '';
                    const qrUrl = buildGuestQrUrl(state.guestId);
                    setTextById('pass-unique-code', generateUniqueCode(state.guestId, CONFIG.qrSecretSalt));

                    if (typeof QRCode !== 'undefined') {
                        new QRCode(qrContainer, {
                            text: qrUrl,
                            width: 164,
                            height: 164,
                            colorDark: '#2E2A26',
                            colorLight: '#FAF7F2',
                            correctLevel: QRCode.CorrectLevel.M
                        });
                    } else {
                        qrContainer.textContent = `ID: ${state.guestId}`;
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
                    ctx.fillText('OFFICIAL SINGLE-ENTRY WEDDING PASS', canvas.width / 2, 125);

                    ctx.fillStyle = '#2E2A26';
                    ctx.font = '700 44px Georgia, serif';
                    ctx.fillText(state.coupleEn, canvas.width / 2, 195);

                    const { year, month, day } = parseISODate(state.weddingDateISO);
                    ctx.fillStyle = '#A8864D';
                    ctx.font = '500 22px sans-serif';
                    ctx.fillText(`${(EN_MONTHS[month - 1] || '').toUpperCase()} ${day}, ${year}`, canvas.width / 2, 240);

                    ctx.fillStyle = '#6E665E';
                    ctx.font = '500 18px sans-serif';
                    ctx.fillText('HONORED GUEST', canvas.width / 2, 315);

                    ctx.fillStyle = '#2E2A26';
                    ctx.font = '700 36px Georgia, serif';
                    ctx.fillText(state.guestName, canvas.width / 2, 365);

                    ctx.fillStyle = '#A8864D';
                    ctx.font = '600 20px sans-serif';
                    ctx.fillText(`ID: ${state.guestId}  •  Seats: ${state.guestSeats}  •  Table: ${state.guestTable}`, canvas.width / 2, 408);

                    const uniqueCode = generateUniqueCode(state.guestId, CONFIG.qrSecretSalt);

                    const finishDownload = () => {
                        ctx.fillStyle = '#2E2A26';
                        ctx.font = '600 20px monospace';
                        ctx.fillText(uniqueCode, canvas.width / 2, 785);

                        ctx.fillStyle = '#6E665E';
                        ctx.font = '400 18px sans-serif';
                        ctx.fillText('St. Estifanos Hall | Gurd Shola, Addis Ababa', canvas.width / 2, 855);

                        const link = document.createElement('a');
                        link.download = `Wedding-Pass-${state.guestId}.png`;
                        link.href = canvas.toDataURL('image/png');
                        link.click();
                        showToast('የመግቢያ ካርዱ ወርዷል! (Guest Pass downloaded)');
                    };

                    const qrContainer = document.getElementById('guest-qr-code');
                    const qrCanvas = qrContainer ? qrContainer.querySelector('canvas') : null;
                    const qrImg = qrContainer ? qrContainer.querySelector('img') : null;

                    if (qrCanvas) {
                        ctx.drawImage(qrCanvas, (canvas.width - 280) / 2, 455, 280, 280);
                        finishDownload();
                    } else if (qrImg) {
                        if (qrImg.complete && qrImg.naturalWidth > 0) {
                            ctx.drawImage(qrImg, (canvas.width - 280) / 2, 455, 280, 280);
                            finishDownload();
                        } else {
                            qrImg.onload = () => {
                                ctx.drawImage(qrImg, (canvas.width - 280) / 2, 455, 280, 280);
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

            // -----------------------------------------------------------------
            // 4. GALLERY & LIGHTBOX
            // -----------------------------------------------------------------
            function renderGallery() {
                const grid = document.getElementById('gallery-grid');
                if (!grid) return;

                grid.innerHTML = '';
                GALLERY_IMAGES.forEach((item, idx) => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'group relative shrink-0 snap-center w-[78vw] max-w-[340px] sm:w-[380px] sm:max-w-none md:w-[420px] aspect-[4/5] rounded-2xl overflow-hidden bg-cream border border-champagne/20 shadow-card focus:outline-none focus:ring-2 focus:ring-champagne cursor-pointer';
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
                const closeBtn = document.getElementById('lightbox-close');
                const prevBtn = document.getElementById('lightbox-prev');
                const nextBtn = document.getElementById('lightbox-next');

                if (closeBtn) closeBtn.addEventListener('click', closeLightbox);
                if (prevBtn) prevBtn.addEventListener('click', () => openLightbox(state.lightboxIndex - 1));
                if (nextBtn) nextBtn.addEventListener('click', () => openLightbox(state.lightboxIndex + 1));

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
                        toggleDrawer(false);
                        return;
                    }
                    if (!modal || modal.classList.contains('hidden')) return;
                    if (e.key === 'ArrowLeft') openLightbox(state.lightboxIndex - 1);
                    if (e.key === 'ArrowRight') openLightbox(state.lightboxIndex + 1);
                });
            }

            // -----------------------------------------------------------------
            // 5. ADMIN GUEST LIST & CUSTOMIZE DRAWER
            // -----------------------------------------------------------------
            function renderAdminGuestList() {
                const listEl = document.getElementById('admin-guest-list');
                const searchEl = document.getElementById('guest-search-input');
                if (!listEl) return;

                const query = (searchEl ? searchEl.value : '').trim().toLowerCase();
                const filtered = state.guests.filter((g) => {
                    if (!query) return true;
                    return g.name.toLowerCase().includes(query) ||
                        g.id.toLowerCase().includes(query) ||
                        (g.table || '').toLowerCase().includes(query);
                });

                listEl.innerHTML = '';
                if (!filtered.length) {
                    const empty = document.createElement('p');
                    empty.className = 'text-xs text-muted text-center py-3';
                    empty.textContent = 'No matching guests found.';
                    listEl.appendChild(empty);
                    return;
                }

                filtered.forEach((guest) => {
                    const row = document.createElement('div');
                    row.className = 'flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-champagne/20';

                    const info = document.createElement('div');
                    info.className = 'min-w-0';

                    const nameP = document.createElement('p');
                    nameP.className = 'text-xs font-semibold text-charcoal truncate';
                    nameP.textContent = guest.name;

                    const metaP = document.createElement('p');
                    metaP.className = 'text-[11px] text-muted';
                    metaP.textContent = `${guest.id} • ${guest.seats} seat(s) • ${guest.table}`;

                    info.appendChild(nameP);
                    info.appendChild(metaP);

                    const actions = document.createElement('div');
                    actions.className = 'flex items-center gap-1.5 shrink-0';

                    const previewBtn = document.createElement('button');
                    previewBtn.type = 'button';
                    previewBtn.className = 'px-2.5 py-1.5 rounded-lg bg-cream hover:bg-champagne/20 text-[11px] font-medium text-charcoal cursor-pointer';
                    previewBtn.textContent = 'QR';
                    previewBtn.addEventListener('click', () => {
                        state.guestId = guest.id;
                        state.guestName = guest.name;
                        state.guestSeats = guest.seats;
                        state.guestTable = guest.table;
                        renderCoupleAndGuestInfo();
                        renderGuestQRCode();
                        populateDrawerInputs();
                        showToast(`Loaded pass for ${guest.name}`);
                    });

                    const copyBtn = document.createElement('button');
                    copyBtn.type = 'button';
                    copyBtn.className = 'px-2.5 py-1.5 rounded-lg bg-champagne hover:bg-champagneDark text-[11px] font-medium text-white cursor-pointer';
                    copyBtn.textContent = 'Copy Link';
                    copyBtn.addEventListener('click', () => {
                        const base = `${window.location.origin}${window.location.pathname}`;
                        const link = `${base}?id=${encodeURIComponent(guest.id)}`;
                        copyTextToClipboard(link, `Copied link for ${guest.name}`);
                    });

                    actions.appendChild(previewBtn);
                    actions.appendChild(copyBtn);
                    row.appendChild(info);
                    row.appendChild(actions);
                    listEl.appendChild(row);
                });
            }

            function populateDrawerInputs() {
                const setVal = (id, val) => {
                    const el = document.getElementById(id);
                    if (el) el.value = val;
                };
                setVal('input-sheet-url', state.sheetUrl);
                setVal('input-couple-am', state.coupleAm);
                setVal('input-couple-en', state.coupleEn);
                setVal('input-monogram', state.monogram);
                setVal('input-date', state.weddingDateISO);
                setVal('input-guest-name', state.guestName);
                setVal('input-guest-id', state.guestId);
                setVal('input-guest-seats', state.guestSeats);
                setVal('input-guest-table', state.guestTable);
                setVal('input-telegram', state.telegramUrl);
            }

            function toggleDrawer(open) {
                const drawer = document.getElementById('customize-drawer');
                const backdrop = document.getElementById('drawer-backdrop');
                if (!drawer || !backdrop) return;

                if (open) {
                    populateDrawerInputs();
                    renderAdminGuestList();
                    backdrop.classList.remove('hidden');
                    drawer.classList.remove('translate-x-full');
                } else {
                    backdrop.classList.add('hidden');
                    drawer.classList.add('translate-x-full');
                }
            }

            // -----------------------------------------------------------------
            // 6. SCROLL REVEAL, GALLERY SCROLL & MOBILE INTERACTIVE POSTA
            // -----------------------------------------------------------------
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

            function bindGalleryScrollControls() {
                const scroller = document.getElementById('gallery-grid');
                const prevBtn = document.getElementById('gallery-scroll-prev');
                const nextBtn = document.getElementById('gallery-scroll-next');
                if (!scroller) return;

                const scrollStep = () => Math.max(280, Math.round(scroller.clientWidth * 0.8));

                if (prevBtn) {
                    prevBtn.addEventListener('click', () => {
                        scroller.scrollBy({ left: -scrollStep(), behavior: 'smooth' });
                    });
                }

                if (nextBtn) {
                    nextBtn.addEventListener('click', () => {
                        scroller.scrollBy({ left: scrollStep(), behavior: 'smooth' });
                    });
                }

                let isDown = false;
                let startX = 0;
                let startScrollLeft = 0;
                let hasDragged = false;

                scroller.addEventListener('mousedown', (e) => {
                    isDown = true;
                    hasDragged = false;
                    startX = e.pageX - scroller.offsetLeft;
                    startScrollLeft = scroller.scrollLeft;
                });

                scroller.addEventListener('mousemove', (e) => {
                    if (!isDown) return;
                    const walk = e.pageX - scroller.offsetLeft - startX;
                    if (Math.abs(walk) > 6) {
                        hasDragged = true;
                        scroller.classList.add('is-dragging');
                        e.preventDefault();
                        scroller.scrollLeft = startScrollLeft - walk;
                    }
                });

                const stopDrag = () => {
                    isDown = false;
                    scroller.classList.remove('is-dragging');
                };

                scroller.addEventListener('mouseup', stopDrag);
                scroller.addEventListener('mouseleave', stopDrag);

                scroller.addEventListener('click', (e) => {
                    if (hasDragged) {
                        e.preventDefault();
                        e.stopPropagation();
                        hasDragged = false;
                    }
                }, true);
            }

            function bindCoverInteractions() {
                const cover = document.getElementById('opening-cover');
                const envelope = document.getElementById('posta-envelope');
                const flap = document.getElementById('posta-flap');
                const card = document.getElementById('posta-card');
                const seal = document.getElementById('posta-seal');

                // If cover is absent or already opened, immediately reveal the hero page
                if (!cover || cover.classList.contains('is-opened')) {
                    document.body.classList.remove('cover-locked');
                    document.body.classList.add('hero-entered');
                    document.body.style.overflow = '';
                    return;
                }

                document.body.classList.add('cover-locked');
                document.body.style.overflow = 'hidden';

                const resetDragStyles = () => {
                    cover.classList.remove('is-interacting', 'is-pressed');
                    if (envelope) {
                        envelope.style.setProperty('--tilt-x', '0deg');
                        envelope.style.setProperty('--tilt-y', '0deg');
                        envelope.style.setProperty('--sheen-x', '50%');
                        envelope.style.setProperty('--sheen-y', '35%');
                    }
                    if (flap) flap.style.transform = '';
                    if (card) {
                        card.style.transform = '';
                        card.style.opacity = '';
                    }
                    if (seal) {
                        seal.style.transform = '';
                        seal.style.opacity = '';
                    }
                };

                const openInvitation = () => {
                    if (cover.classList.contains('is-opening') || cover.classList.contains('is-opened')) return;
                    resetDragStyles();

                    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                        try {
                            navigator.vibrate(18);
                        } catch (_) { /* ignore */ }
                    }

                    // Stage 1: Crisp envelope seal burst, 3D flap unfold, and rising ivory card
                    cover.classList.add('is-opening');

                    // Stage 2: Smoothly bloom the Hero right as the cover begins cross-fading out
                    setTimeout(() => {
                        window.scrollTo({ top: 0, behavior: 'auto' });
                        document.body.classList.remove('cover-locked');
                        document.body.classList.add('hero-entered');
                    }, 780);

                    // Stage 3: Unlock scroll & hide cover once the cross-fade finishes
                    setTimeout(() => {
                        cover.classList.add('is-opened');
                        document.body.style.overflow = '';
                    }, 1360);
                };

                let touchStartX = 0;
                let touchStartY = 0;
                let lastDeltaX = 0;
                let lastDeltaY = 0;
                let suppressNextClick = false;

                cover.addEventListener('touchstart', (e) => {
                    if (cover.classList.contains('is-opening') || cover.classList.contains('is-opened')) return;
                    const touch = e.touches[0];
                    if (!touch) return;
                    touchStartX = touch.clientX;
                    touchStartY = touch.clientY;
                    lastDeltaX = 0;
                    lastDeltaY = 0;
                    cover.classList.add('is-pressed');
                }, { passive: true });

                cover.addEventListener('touchmove', (e) => {
                    if (cover.classList.contains('is-opening') || cover.classList.contains('is-opened')) return;
                    const touch = e.touches[0];
                    if (!touch) return;

                    lastDeltaX = touch.clientX - touchStartX;
                    lastDeltaY = touch.clientY - touchStartY;

                    if (Math.abs(lastDeltaX) > 6 || Math.abs(lastDeltaY) > 6) {
                        cover.classList.add('is-interacting');
                    }

                    if (envelope) {
                        const rect = envelope.getBoundingClientRect();
                        const relX = Math.max(0, Math.min(1, (touch.clientX - rect.left) / Math.max(1, rect.width)));
                        const relY = Math.max(0, Math.min(1, (touch.clientY - rect.top) / Math.max(1, rect.height)));
                        const tiltY = Math.max(-10, Math.min(10, lastDeltaX / 16));
                        const tiltX = Math.max(-10, Math.min(10, -lastDeltaY / 18));

                        envelope.style.setProperty('--tilt-x', `${tiltX.toFixed(2)}deg`);
                        envelope.style.setProperty('--tilt-y', `${tiltY.toFixed(2)}deg`);
                        envelope.style.setProperty('--sheen-x', `${(relX * 100).toFixed(1)}%`);
                        envelope.style.setProperty('--sheen-y', `${(relY * 100).toFixed(1)}%`);
                    }

                    if (lastDeltaY < -8) {
                        const progress = Math.min(1, Math.abs(lastDeltaY) / 115);
                        if (flap) {
                            flap.style.transform = `rotateX(${(-progress * 96).toFixed(1)}deg)`;
                        }
                        if (card) {
                            card.style.transform = `translateY(${(4 - progress * 24).toFixed(1)}%) scale(${(0.96 + progress * 0.04).toFixed(3)})`;
                            card.style.opacity = `${(0.92 + progress * 0.08).toFixed(2)}`;
                        }
                        if (seal) {
                            seal.style.opacity = `${Math.max(0.15, 1 - progress * 0.95).toFixed(2)}`;
                            seal.style.transform = `translate(-50%, -50%) scale(${(1 - progress * 0.22).toFixed(2)})`;
                        }
                    }
                }, { passive: true });

                const handleTouchEnd = () => {
                    if (cover.classList.contains('is-opening') || cover.classList.contains('is-opened')) return;
                    const isSwipeUpOpen = lastDeltaY <= -52;
                    const isQuickTap = Math.abs(lastDeltaX) < 12 && Math.abs(lastDeltaY) < 12;

                    if (isSwipeUpOpen || isQuickTap) {
                        suppressNextClick = true;
                        setTimeout(() => { suppressNextClick = false; }, 400);
                        openInvitation();
                    } else {
                        suppressNextClick = true;
                        setTimeout(() => { suppressNextClick = false; }, 250);
                        resetDragStyles();
                    }
                };

                cover.addEventListener('touchend', handleTouchEnd, { passive: true });
                cover.addEventListener('touchcancel', resetDragStyles, { passive: true });

                if (window.matchMedia && window.matchMedia('(hover: hover)').matches && envelope) {
                    cover.addEventListener('mousemove', (e) => {
                        if (cover.classList.contains('is-opening') || cover.classList.contains('is-opened')) return;
                        const rect = envelope.getBoundingClientRect();
                        const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                        const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
                        const tiltY = (relX - 0.5) * 10;
                        const tiltX = (0.5 - relY) * 8;

                        envelope.style.setProperty('--tilt-x', `${tiltX.toFixed(2)}deg`);
                        envelope.style.setProperty('--tilt-y', `${tiltY.toFixed(2)}deg`);
                        envelope.style.setProperty('--sheen-x', `${(relX * 100).toFixed(1)}%`);
                        envelope.style.setProperty('--sheen-y', `${(relY * 100).toFixed(1)}%`);
                    });

                    cover.addEventListener('mouseleave', () => {
                        if (!cover.classList.contains('is-opening')) resetDragStyles();
                    });
                }

                cover.addEventListener('click', () => {
                    if (suppressNextClick) return;
                    openInvitation();
                });

                cover.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openInvitation();
                    }
                });
            }

            function bindEvents() {
                bindGalleryScrollControls();
                bindCoverInteractions();

                // Hide Admin button automatically when guest opens their personal ?id= link
                const openDrawerBtn = document.getElementById('open-drawer-btn');
                if (openDrawerBtn && !isAdminMode) {
                    openDrawerBtn.classList.add('hidden');
                }

                document.querySelectorAll('.copy-addr-btn').forEach((btn) => {
                    btn.addEventListener('click', () => {
                        const addr = btn.getAttribute('data-copy') || '';
                        copyTextToClipboard(addr, 'አድራሻው ተቀድቷል! (Address copied)');
                    });
                });

                const dlPassBtn = document.getElementById('download-pass-btn');
                if (dlPassBtn) dlPassBtn.addEventListener('click', downloadGuestPassPNG);

                const copyLinkBtn = document.getElementById('copy-invite-link-btn');
                if (copyLinkBtn) {
                    copyLinkBtn.addEventListener('click', () => {
                        const base = `${window.location.origin}${window.location.pathname}`;
                        const shareUrl = `${base}?id=${encodeURIComponent(state.guestId)}`;
                        copyTextToClipboard(shareUrl, 'የጥሪ ሊንኩ ተቀድቷል! (Invite link copied)');
                    });
                }

                const closeDrawerBtn = document.getElementById('close-drawer-btn');
                const backdrop = document.getElementById('drawer-backdrop');
                if (openDrawerBtn) openDrawerBtn.addEventListener('click', () => toggleDrawer(true));
                if (closeDrawerBtn) closeDrawerBtn.addEventListener('click', () => toggleDrawer(false));
                if (backdrop) backdrop.addEventListener('click', () => toggleDrawer(false));

                const syncBtn = document.getElementById('sync-sheet-btn');
                if (syncBtn) {
                    syncBtn.addEventListener('click', () => {
                        const val = document.getElementById('input-sheet-url')?.value || '';
                        syncGoogleSheet(val, false);
                    });
                }

                const searchInput = document.getElementById('guest-search-input');
                if (searchInput) {
                    searchInput.addEventListener('input', renderAdminGuestList);
                }

                const applyBtn = document.getElementById('apply-custom-btn');
                if (applyBtn) {
                    applyBtn.addEventListener('click', () => {
                        state.coupleAm = document.getElementById('input-couple-am')?.value.trim() || state.coupleAm;
                        state.coupleEn = document.getElementById('input-couple-en')?.value.trim() || state.coupleEn;
                        state.monogram = document.getElementById('input-monogram')?.value.trim() || state.monogram;
                        state.weddingDateISO = document.getElementById('input-date')?.value || state.weddingDateISO;
                        state.guestName = document.getElementById('input-guest-name')?.value.trim() || state.guestName;
                        state.guestId = document.getElementById('input-guest-id')?.value.trim() || state.guestId;
                        state.guestSeats = document.getElementById('input-guest-seats')?.value.trim() || state.guestSeats;
                        state.guestTable = document.getElementById('input-guest-table')?.value.trim() || state.guestTable;
                        state.telegramUrl = document.getElementById('input-telegram')?.value.trim() || state.telegramUrl;

                        renderCoupleAndGuestInfo();
                        renderCalendar();
                        renderGuestQRCode();
                        startCountdown();
                        toggleDrawer(false);
                        showToast('ለውጦቹ ተተግብረዋል! (Changes applied)');
                    });
                }
            }

            function initApp() {
                applyActiveGuestFromList();
                renderCoupleAndGuestInfo();
                renderCalendar();
                renderGallery();
                renderGuestQRCode();
                startCountdown();
                bindEvents();
                bindLightboxEvents();
                initScrollReveal();
                if (state.sheetUrl) {
                    syncGoogleSheet(state.sheetUrl, true);
                }
            }

            if (document.readyState === 'loading') {
                window.addEventListener('DOMContentLoaded', initApp);
            } else {
                initApp();
            }

            // Ensure deferred QRCode library always renders once loaded
            window.addEventListener('load', () => {
                const qrContainer = document.getElementById('guest-qr-code');
                if (qrContainer && !qrContainer.querySelector('canvas, img')) {
                    renderGuestQRCode();
                }
            });
        })();