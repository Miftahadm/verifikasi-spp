import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type {
  BoardingPassStudentData,
  HerBoardingPassSettings,
  SantriRecord,
} from '../types/adm.ts';
import { isHerSettledClient } from './herReports.ts';

export const HER_SETTINGS_STORAGE_KEY = 'validator_spp_her_pass_settings';

export const DEFAULT_BOARDING_PASS_SETTINGS: HerBoardingPassSettings = {
  institutionTitle: 'TRUBUS IMAN Boarding School',
  passTitle: 'HER KELAS',
  backToSchoolLabel: '11 July 2026',
  notedText: 'Lunas HER Kenaikan Kelas adalah Syarat Masuk Pondok Tahun Ajaran Baru 2025/2026',
  termsText: 'Syarat dan ketentuan (S/K) berlaku.',
  theme: 'garuda-green',
  showKeteranganHer: true,
  keteranganHerText: '',
  showStatusHer: true,
  statusHerText: '',
  showNoted: true,
};

export function loadStoredBoardingPassSettings(): HerBoardingPassSettings {
  try {
    const raw = window.localStorage.getItem(HER_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_BOARDING_PASS_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<HerBoardingPassSettings>;
    return {
      institutionTitle:
        typeof parsed.institutionTitle === 'string' && parsed.institutionTitle.trim()
          ? parsed.institutionTitle.trim()
          : DEFAULT_BOARDING_PASS_SETTINGS.institutionTitle,
      passTitle:
        typeof parsed.passTitle === 'string' && parsed.passTitle.trim()
          ? parsed.passTitle.trim()
          : DEFAULT_BOARDING_PASS_SETTINGS.passTitle,
      backToSchoolLabel:
        typeof parsed.backToSchoolLabel === 'string' && parsed.backToSchoolLabel.trim()
          ? parsed.backToSchoolLabel.trim()
          : DEFAULT_BOARDING_PASS_SETTINGS.backToSchoolLabel,
      notedText:
        typeof parsed.notedText === 'string'
          ? parsed.notedText
          : DEFAULT_BOARDING_PASS_SETTINGS.notedText,
      termsText:
        typeof parsed.termsText === 'string' && parsed.termsText.trim()
          ? parsed.termsText.trim()
          : DEFAULT_BOARDING_PASS_SETTINGS.termsText,
      theme: parsed.theme === 'garuda-navy' ? 'garuda-navy' : 'garuda-green',
      showKeteranganHer:
        typeof parsed.showKeteranganHer === 'boolean' ? parsed.showKeteranganHer : true,
      keteranganHerText:
        typeof parsed.keteranganHerText === 'string' ? parsed.keteranganHerText : '',
      showStatusHer: typeof parsed.showStatusHer === 'boolean' ? parsed.showStatusHer : true,
      statusHerText: typeof parsed.statusHerText === 'string' ? parsed.statusHerText : '',
      showNoted: typeof parsed.showNoted === 'boolean' ? parsed.showNoted : true,
    };
  } catch {
    return DEFAULT_BOARDING_PASS_SETTINGS;
  }
}

export function saveStoredBoardingPassSettings(settings: HerBoardingPassSettings): void {
  try {
    window.localStorage.setItem(HER_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

function formatDatePrintedEn(date = new Date()): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const d = String(date.getDate()).padStart(2, '0');
  const m = months[date.getMonth()] ?? 'Jan';
  const y = date.getFullYear();
  return `${d} ${m} ${y}`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radii: { tl: number; tr: number; br: number; bl: number }
) {
  ctx.beginPath();
  ctx.moveTo(x + radii.tl, y);
  ctx.lineTo(x + width - radii.tr, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radii.tr);
  ctx.lineTo(x + width, y + height - radii.br);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radii.br, y + height);
  ctx.lineTo(x + radii.bl, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radii.bl);
  ctx.lineTo(x, y + radii.tl);
  ctx.quadraticCurveTo(x, y, x + radii.tl, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['-'];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        // Append remaining words to last line with ellipsis if too wide
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let trimmed = rest;
        while (trimmed.length > 3 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
          trimmed = trimmed.slice(0, -1);
        }
        lines.push(ctx.measureText(rest).width > maxWidth ? `${trimmed}...` : rest);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function drawAirplaneIcon(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  color: string
) {
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.fillStyle = color;

  // Classic right-facing commercial airplane silhouette (Garuda boarding pass motif)
  ctx.beginPath();
  // Fuselage
  ctx.moveTo(-14, -2);
  ctx.lineTo(8, -2);
  ctx.quadraticCurveTo(15, 0, 8, 2);
  ctx.lineTo(-14, 2);
  ctx.closePath();
  ctx.fill();

  // Top & bottom swept wings
  ctx.beginPath();
  ctx.moveTo(2, -1);
  ctx.lineTo(-5, -13);
  ctx.lineTo(-8, -13);
  ctx.lineTo(-3, -1);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(2, 1);
  ctx.lineTo(-5, 13);
  ctx.lineTo(-8, 13);
  ctx.lineTo(-3, 1);
  ctx.closePath();
  ctx.fill();

  // Tail fins
  ctx.beginPath();
  ctx.moveTo(-11, -1);
  ctx.lineTo(-15, -6);
  ctx.lineTo(-17, -6);
  ctx.lineTo(-14, -1);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-11, 1);
  ctx.lineTo(-15, 6);
  ctx.lineTo(-17, 6);
  ctx.lineTo(-14, 1);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function loadCorsSafeImage(url: string, timeoutMs = 2500): Promise<HTMLImageElement | null> {
  const cleaned = url.trim();
  if (!cleaned || !/^https?:\/\//i.test(cleaned)) {
    return Promise.resolve(null);
  }
  // Google Drive viewer pages aren't direct raster images
  if (cleaned.includes('drive.google.com/file/') && !cleaned.includes('uc?')) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeoutId = window.setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      window.clearTimeout(timeoutId);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeoutId);
      resolve(null);
    };
    img.src = cleaned;
  });
}

export async function renderHerBoardingPassToCanvas(
  canvas: HTMLCanvasElement,
  student: BoardingPassStudentData,
  settings: HerBoardingPassSettings,
  renderOpts?: { qrCanvas?: HTMLCanvasElement; photoTimeoutMs?: number }
): Promise<void> {
  const WIDTH = 1600;
  const HEIGHT = 740;
  if (canvas.width !== WIDTH) canvas.width = WIDTH;
  if (canvas.height !== HEIGHT) canvas.height = HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isNavy = settings.theme === 'garuda-navy';
  const palette = isNavy
    ? {
        headerStart: '#0B3B70',
        headerEnd: '#0F766E',
        accent: '#0B3B70',
        accentSoftBg: '#EFF6FF',
        accentBorder: '#0284C7',
        wingTint: 'rgba(255, 255, 255, 0.09)',
      }
    : {
        headerStart: '#1BA026',
        headerEnd: '#148E1F',
        accent: '#39AD48',
        accentSoftBg: '#EAF7EC',
        accentBorder: '#3CC04E',
        wingTint: 'rgba(255, 255, 255, 0.11)',
      };

  const settled = isHerSettledClient(student);
  const autoStatusDisplay = settled
    ? student.sudahHer.trim() || 'Sudah HER'
    : student.sudahHer.trim() || 'Belum HER';
  const customStatusText = settings.statusHerText.trim();
  const statusDisplay = customStatusText || autoStatusDisplay;
  const statusColor = customStatusText
    ? customStatusText.toLowerCase().includes('belum')
      ? '#C2410C'
      : palette.accent
    : settled
      ? palette.accent
      : '#C2410C';

  // Solid white base so JPEG export never produces black corners
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Outer card frame
  const padX = 12;
  const padY = 10;
  const cardW = WIDTH - padX * 2;
  const cardH = HEIGHT - padY * 2;

  ctx.save();
  drawRoundedRectPath(ctx, padX, padY, cardW, cardH, { tl: 22, tr: 22, br: 22, bl: 22 });
  ctx.fillStyle = '#E6E6E6';
  ctx.fill();
  ctx.clip();

  // Top Garuda-inspired Header Bar
  const headerH = 92;
  const headerGrad = ctx.createLinearGradient(padX, padY, padX + cardW, padY);
  headerGrad.addColorStop(0, palette.headerStart);
  headerGrad.addColorStop(1, palette.headerEnd);
  ctx.fillStyle = headerGrad;
  ctx.fillRect(padX, padY, cardW, headerH);

  // Stylized Garuda wing swooshes inside the header
  ctx.save();
  ctx.fillStyle = palette.wingTint;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    const baseX = padX + cardW - 520 + i * 38;
    ctx.moveTo(baseX, padY + headerH);
    ctx.lineTo(baseX + 90, padY);
    ctx.lineTo(baseX + 114, padY);
    ctx.lineTo(baseX + 24, padY + headerH);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Header Institution Title (bold first word + regular remainder like reference)
  const titleParts = settings.institutionTitle.trim().split(/\s+/);
  const firstWord = titleParts[0] || 'TRUBUS';
  const restWords = titleParts.slice(1).join(' ');

  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.font = '800 44px "Inter", "Segoe UI", Arial, sans-serif';
  const firstWordWidth = ctx.measureText(firstWord).width;
  ctx.fillText(firstWord, padX + 28, padY + headerH / 2 + 2);

  if (restWords) {
    ctx.font = '500 32px "Inter", "Segoe UI", Arial, sans-serif';
    ctx.fillText(` ${restWords}`, padX + 28 + firstWordWidth + 4, padY + headerH / 2 + 2);
  }

  // Right Pass Title (HER KELAS)
  ctx.font = '600 24px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(settings.passTitle || 'HER KELAS', padX + cardW - 30, padY + headerH / 2 + 2);
  ctx.textAlign = 'left';

  // Inner body white/gray contrast band near bottom perforation edge (reference visual polish)
  ctx.fillStyle = '#E8E8E8';
  ctx.fillRect(padX, padY + headerH, cardW, cardH - headerH);

  // Vertical dashed tear-off perforation
  const splitX = Math.round(WIDTH * 0.652);
  ctx.save();
  ctx.strokeStyle = '#BDBDBD';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 9]);
  ctx.beginPath();
  ctx.moveTo(splitX, padY + headerH + 6);
  ctx.lineTo(splitX, padY + cardH - 18);
  ctx.stroke();
  ctx.restore();

  // Bottom semicircular boarding pass tear notch
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(splitX, padY + cardH, 16, Math.PI, 0, false);
  ctx.fill();

  // Subtle top white border line below header
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(padX, padY + headerH, cardW, 4);

  // ==========================
  // LEFT MAIN BOARDING PASS
  // ==========================
  const leftX = padX + 32;
  const labelColor = '#5B5B5B';
  const valueColor = '#2A2525';
  ctx.textBaseline = 'top';

  // Row 1: DATE PRINTED | SPP Terbayar: | Keterangan HER
  const row1Y = padY + headerH + 46;
  ctx.font = '500 20px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = labelColor;
  ctx.fillText('DATE PRINTED', leftX, row1Y);
  ctx.fillText('SPP Terbayar:', leftX + 340, row1Y);
  if (settings.showKeteranganHer) {
    ctx.fillText('Keterangan HER', leftX + 795, row1Y);
  }

  const row1ValY = row1Y + 42;
  ctx.font = '700 32px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = valueColor;
  ctx.fillText(formatDatePrintedEn(), leftX, row1ValY);

  const sppPaidText = student.sppSudahDibayarkanKet.trim() || student.sppSudahDibayarkan.trim() || '-';
  ctx.fillText(sppPaidText.slice(0, 26), leftX + 340, row1ValY);

  const herKetRaw = settings.keteranganHerText.trim() || student.herKelas.trim();
  const herKetDisplay = herKetRaw ? herKetRaw.replace(/,/g, '') : '-';
  if (settings.showKeteranganHer) {
    ctx.fillText(herKetDisplay.slice(0, 14), leftX + 795, row1ValY);
  }

  // Row 2: PASSENGER NAME
  const row2Y = row1ValY + 72;
  ctx.font = '500 20px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = labelColor;
  ctx.fillText('PASSENGER NAME', leftX, row2Y);

  ctx.font = '800 38px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = valueColor;
  const studentNameLines = wrapTextLines(ctx, student.nama.toUpperCase(), splitX - leftX - 42, 1);
  ctx.fillText(studentNameLines[0], leftX, row2Y + 38);

  // Row 3: CLASS
  const row3Y = row2Y + 112;
  ctx.font = '500 20px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = labelColor;
  ctx.fillText('CLASS', leftX, row3Y);

  ctx.font = '800 35px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = valueColor;
  ctx.fillText(student.kelas || '-', leftX, row3Y + 38);

  // Row 4: FROM RUMAH ---- ✈ ---- TO PONDOK (Back to School ...)
  const row4Y = row3Y + 104;
  ctx.font = '500 20px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = labelColor;
  ctx.fillText('FROM', leftX + 28, row4Y);
  ctx.fillText('TO', leftX + 618, row4Y);

  // Dashed track + airplane
  ctx.strokeStyle = '#C9C9C9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(leftX + 178, row4Y + 24);
  ctx.lineTo(leftX + 204, row4Y + 24);
  ctx.moveTo(leftX + 248, row4Y + 24);
  ctx.lineTo(leftX + 274, row4Y + 24);
  ctx.stroke();

  drawAirplaneIcon(ctx, leftX + 226, row4Y + 24, '#363333');

  ctx.font = '800 32px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = valueColor;
  ctx.fillText('RUMAH', leftX, row4Y + 42);
  ctx.fillText(
    `PONDOK (Back to School ${settings.backToSchoolLabel})`,
    leftX + 314,
    row4Y + 42
  );

  // Bottom S/K Box
  const skBoxY = padY + cardH - 76;
  const skBoxW = splitX - leftX - 40;
  const skBoxH = 62;
  drawRoundedRectPath(ctx, leftX, skBoxY, skBoxW, skBoxH, { tl: 14, tr: 14, br: 14, bl: 14 });
  ctx.fillStyle = palette.accentSoftBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.accentBorder;
  ctx.stroke();

  ctx.font = '500 20px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#333333';
  ctx.textBaseline = 'middle';
  ctx.fillText(settings.termsText, leftX + 24, skBoxY + skBoxH / 2);
  ctx.textBaseline = 'top';

  // ==========================
  // RIGHT TEAR-OFF STUB
  // ==========================
  const stubX = splitX + 32;
  const stubMaxW = padX + cardW - stubX - 28;

  // Stub Header Title
  ctx.font = '800 26px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = palette.accent;
  const stubTitleLines = wrapTextLines(ctx, settings.institutionTitle, stubMaxW, 1);
  ctx.fillText(stubTitleLines[0], stubX, padY + headerH + 46);

  // Status HER (optional)
  const stubStatusY = padY + headerH + 102;
  if (settings.showStatusHer) {
    ctx.font = '500 19px "Inter", "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = labelColor;
    ctx.fillText('Status HER', stubX, stubStatusY);

    ctx.font = '800 30px "Inter", "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = statusColor;
    ctx.fillText(statusDisplay.slice(0, 22), stubX, stubStatusY + 34);
  }

  // BSIVA (shifts up smoothly if Status HER is hidden)
  const stubBsivaY = settings.showStatusHer ? stubStatusY + 96 : stubStatusY;
  ctx.font = '500 19px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = labelColor;
  ctx.fillText('BSIVA', stubX, stubBsivaY);

  ctx.font = '800 28px "Inter", "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = valueColor;
  ctx.fillText(student.bsi, stubX, stubBsivaY + 32);

  // NOTED (s/k): (optional & editable)
  const stubNotedY = stubBsivaY + 88;
  if (settings.showNoted) {
    ctx.font = '500 18px "Inter", "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = labelColor;
    ctx.fillText('NOTED (s/k):', stubX, stubNotedY);

    ctx.font = '700 19px "Inter", "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = valueColor;
    const notedLines = wrapTextLines(ctx, settings.notedText.trim() || '-', stubMaxW, 3);
    notedLines.forEach((line, idx) => {
      ctx.fillText(line, stubX, stubNotedY + 30 + idx * 25);
    });
  }

  // Bottom Stub Row: Photo Box + Dynamic QR Code
  const bottomStubY = padY + cardH - 210;
  const photoBoxSize = 192;
  const photoBoxX = stubX + 26;

  drawRoundedRectPath(ctx, photoBoxX, bottomStubY, photoBoxSize, photoBoxSize, {
    tl: 16,
    tr: 16,
    br: 16,
    bl: 16,
  });
  ctx.fillStyle = palette.accentSoftBg;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = palette.accentBorder;
  ctx.stroke();

  const photoImg = student.linkFoto
    ? await loadCorsSafeImage(student.linkFoto, renderOpts?.photoTimeoutMs ?? 2500)
    : null;
  if (photoImg) {
    ctx.save();
    drawRoundedRectPath(ctx, photoBoxX + 3, bottomStubY + 3, photoBoxSize - 6, photoBoxSize - 6, {
      tl: 14,
      tr: 14,
      br: 14,
      bl: 14,
    });
    ctx.clip();
    const scale = Math.max(
      photoBoxSize / photoImg.naturalWidth,
      photoBoxSize / photoImg.naturalHeight
    );
    const drawW = photoImg.naturalWidth * scale;
    const drawH = photoImg.naturalHeight * scale;
    const dx = photoBoxX + (photoBoxSize - drawW) / 2;
    const dy = bottomStubY + (photoBoxSize - drawH) / 2;
    ctx.drawImage(photoImg, dx, dy, drawW, drawH);
    ctx.restore();
  } else {
    ctx.font = '500 24px "Inter", "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#222222';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('No Photo', photoBoxX + photoBoxSize / 2, bottomStubY + photoBoxSize / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  }

  // Dynamic QR Code on right
  const qrSize = 204;
  const qrX = stubX + stubMaxW - qrSize - 6;
  const qrY = bottomStubY - 6;

  drawRoundedRectPath(ctx, qrX - 6, qrY - 6, qrSize + 12, qrSize + 12, {
    tl: 12,
    tr: 12,
    br: 12,
    bl: 12,
  });
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.accentBorder;
  ctx.stroke();

  const qrPayload = JSON.stringify({
    app: 'Validator SPP',
    inst: settings.institutionTitle,
    bsiva: student.bsi,
    nama: student.nama,
    kelas: student.kelas,
    ...(settings.showStatusHer ? { statusHer: statusDisplay } : {}),
    ...(settings.showKeteranganHer ? { herKelas: herKetDisplay } : {}),
    herNaikKelas: student.herNaikKelas || '-',
    sppTerbayar: sppPaidText,
  });

  const qrCanvas = renderOpts?.qrCanvas ?? document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, qrPayload, {
    width: qrSize,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111111',
      light: '#FFFFFF',
    },
  });
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

  ctx.restore();

  // Outer crisp card outline
  drawRoundedRectPath(ctx, padX, padY, cardW, cardH, { tl: 22, tr: 22, br: 22, bl: 22 });
  ctx.strokeStyle = '#D5D8DC';
  ctx.lineWidth = 2;
  ctx.stroke();
}

export async function downloadHerBoardingPassJpeg(
  student: BoardingPassStudentData,
  settings: HerBoardingPassSettings
): Promise<void> {
  const offscreen = document.createElement('canvas');
  await renderHerBoardingPassToCanvas(offscreen, student, settings);

  const dataUrl = offscreen.toDataURL('image/jpeg', 0.95);
  const safeName = student.nama
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `HER-Kelas-${safeName || student.bsi}.jpg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function exportCombinedHerBoardingPassPdf(
  students: SantriRecord[],
  settings: HerBoardingPassSettings,
  options?: {
    filterLabel?: string;
    onProgress?: (completed: number, total: number) => void;
  }
): Promise<void> {
  if (students.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
  const cardsPerPage = 3;
  const cardWidthMm = 186;
  const cardHeightMm = (cardWidthMm * 740) / 1600; // ~86.025 mm
  const marginX = (pageWidth - cardWidthMm) / 2; // 12 mm
  const startY = 11;
  const gapY = 7;
  const totalPages = Math.ceil(students.length / cardsPerPage);

  const offscreen = document.createElement('canvas');
  const qrCanvas = document.createElement('canvas');

  for (let idx = 0; idx < students.length; idx++) {
    const slot = idx % cardsPerPage;
    if (idx > 0 && slot === 0) {
      doc.addPage();
    }

    const student = students[idx];
    await renderHerBoardingPassToCanvas(offscreen, student, settings, {
      qrCanvas,
      photoTimeoutMs: 1000,
    });

    const jpegDataUrl = offscreen.toDataURL('image/jpeg', 0.88);
    const cardY = startY + slot * (cardHeightMm + gapY);

    doc.addImage(jpegDataUrl, 'JPEG', marginX, cardY, cardWidthMm, cardHeightMm, undefined, 'FAST');

    // Subtle dashed cut line between cards on the page
    if (slot < cardsPerPage - 1 && idx + 1 < students.length) {
      const cutY = cardY + cardHeightMm + gapY / 2;
      doc.saveGraphicsState();
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.setLineDashPattern([2, 2], 0);
      doc.line(marginX, cutY, marginX + cardWidthMm, cutY);
      doc.restoreGraphicsState();
    }

    // Draw page footer once when finishing a page or the final card
    if (slot === cardsPerPage - 1 || idx === students.length - 1) {
      const currentPage = Math.floor(idx / cardsPerPage) + 1;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      const filterText = options?.filterLabel ? ` · Filter: ${options.filterLabel}` : '';
      doc.text(
        `${settings.institutionTitle} · HER Boarding Pass (${students.length} Santri)${filterText}`,
        marginX,
        291.5
      );
      doc.text(`Halaman ${currentPage} / ${totalPages}`, pageWidth - marginX, 291.5, {
        align: 'right',
      });
    }

    options?.onProgress?.(idx + 1, students.length);

    // Yield periodically to keep browser UI responsive during large batches
    if (idx % 4 === 3) {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  }

  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  doc.save(`HER-Boarding-Pass-Gabungan-${stamp}.pdf`);
}
