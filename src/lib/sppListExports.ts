import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import { formatRupiahClient } from './transaksiSummary.ts';

export interface SppStatusListItem {
  bsi: string;
  rekBsiva: string;
  nama: string;
  kelas: string;
  sppNominal: string;
  bulanCount: number;
  amountRp: number;
  sppSudahDibayarkanKet: string;
  wa?: string;
}

export const DEFAULT_TUNGGAKAN_WA_TEMPLATE = [
  "Assalamu'alaikum Wr. Wb.",
  'Yth. Bapak/Ibu Wali Santri *{nama}* ({kelas}),',
  '',
  'Kami informasikan secara hormat mengenai status administrasi SPP:',
  '- Nomor BSI / VA: {bsi} ({bsiva})',
  '- Jumlah Tunggakan: *{bulan} bulan*',
  '- Total Nominal: *{nominal}*',
  '- Status Terbayar: {terbayar}',
  '',
  'Mohon kiranya dapat segera melakukan pelunasan melalui rekening BSI-VA di atas. Jika sudah melakukan pembayaran, silakan abaikan pesan ini atau konfirmasi ke Staf Administrasi.',
  "Terima kasih atas perhatian dan kerja samanya. Wassalamu'alaikum Wr. Wb.",
].join('\n');

export const DEFAULT_KELEBIHAN_WA_TEMPLATE = [
  "Assalamu'alaikum Wr. Wb.",
  'Yth. Bapak/Ibu Wali Santri *{nama}* ({kelas}),',
  '',
  'Terima kasih atas ketepatan pembayaran SPP ananda. Kami informasikan terdapat kelebihan bayar / deposit untuk bulan berikutnya:',
  '- Nomor BSI / VA: {bsi} ({bsiva})',
  '- Total Deposit: *{nominal}*',
  '- Status Terbayar: {terbayar}',
  '',
  "Semoga senantiasa diberikan keberkahan rezeki. Wassalamu'alaikum Wr. Wb.",
].join('\n');

export function normalizeWaNumber(raw?: string): string {
  if (!raw) return '';
  let digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  return digits.length >= 9 && digits.length <= 16 ? digits : '';
}

export function applyWaTemplate(template: string, item: SppStatusListItem): string {
  return template
    .replace(/\{nama\}/g, item.nama || '-')
    .replace(/\{kelas\}/g, item.kelas || '-')
    .replace(/\{bsi\}/g, item.bsi || '-')
    .replace(/\{bsiva\}/g, item.rekBsiva || item.bsi || '-')
    .replace(/\{bulan\}/g, String(Math.abs(item.bulanCount)))
    .replace(/\{nominal\}/g, formatRupiahClient(item.amountRp))
    .replace(/\{terbayar\}/g, item.sppSudahDibayarkanKet || '-');
}

export function buildWaSendUrl(phoneRaw: string | undefined, message: string): string {
  const phone = normalizeWaNumber(phoneRaw);
  const encoded = encodeURIComponent(message);
  return phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildOfficialReportWaMessage(
  items: SppStatusListItem[],
  mode: 'tunggakan' | 'kelebihan',
  filterLabel: string
): string {
  const totalAmount = items.reduce((acc, item) => acc + item.amountRp, 0);
  const dateLabel = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const heading =
    mode === 'tunggakan'
      ? '*LAPORAN RESMI TUNGGAKAN SPP BERJALAN*'
      : '*LAPORAN RESMI KELEBIHAN BAYAR (DEPOSIT) SPP*';

  const lines: string[] = [
    heading,
    `Tanggal: ${dateLabel}`,
    `Filter: ${filterLabel}`,
    `Jumlah Santri: ${items.length} santri`,
    mode === 'tunggakan'
      ? `Total Tunggakan: *${formatRupiahClient(totalAmount)}*`
      : `Total Deposit: *${formatRupiahClient(totalAmount)}*`,
    '',
  ];

  items.slice(0, 60).forEach((item, idx) => {
    const labelCount =
      mode === 'tunggakan'
        ? `${item.bulanCount} bln`
        : `${Math.abs(item.bulanCount)} bln di muka`;
    lines.push(
      `${idx + 1}. *${item.nama}* (${item.kelas}) | BSI: ${item.bsi} | ${labelCount} | *${formatRupiahClient(
        item.amountRp
      )}*`
    );
  });

  if (items.length > 60) {
    lines.push(`... dan ${items.length - 60} santri lainnya (lihat file Excel/JPEG terlampir).`);
  }

  lines.push(
    '',
    mode === 'tunggakan'
      ? 'Mohon tindak lanjut koordinasi bersama wali santri terkait untuk penyelesaian SPP melalui BSI-VA masing-masing.'
      : 'Data deposit ini otomatis diperhitungkan untuk pembayaran SPP bulan berikutnya.',
    '— Panel Manajemen Admin SPP'
  );

  return lines.join('\n');
}

export async function exportSppListXlsx(
  items: SppStatusListItem[],
  mode: 'tunggakan' | 'kelebihan',
  filterLabel: string
): Promise<void> {
  const totalAmount = items.reduce((acc, item) => acc + item.amountRp, 0);
  const title =
    mode === 'tunggakan'
      ? 'LAPORAN RESMI TUNGGAKAN SPP BERJALAN'
      : 'LAPORAN RESMI KELEBIHAN BAYAR (DEPOSIT) SPP';
  const amountColLabel = mode === 'tunggakan' ? 'Nominal Tunggakan (Rp)' : 'Nominal Deposit (Rp)';
  const countColLabel = mode === 'tunggakan' ? 'Jumlah Nunggak (bln)' : 'Bayar di Muka (bln)';
  const headerBg = mode === 'tunggakan' ? '#9F1239' : '#0F766E';

  const sheetData: Row[] = [
    [
      {
        value: title,
        type: String,
        fontWeight: 'bold',
        fontSize: 13,
        textColor: '#0F172A',
        columnSpan: 8,
        height: 24,
        alignVertical: 'center',
      },
    ],
    [
      {
        value: `Dicetak: ${new Date().toLocaleString('id-ID')} | Filter: ${filterLabel} | Jumlah: ${items.length} santri | Total: ${formatRupiahClient(totalAmount)}`,
        type: String,
        fontSize: 10,
        textColor: '#475569',
        columnSpan: 8,
        height: 20,
        alignVertical: 'center',
      },
    ],
    [null],
    ['No', 'Nama Santri', 'Kelas', 'Nomor BSI', 'REK. BSIVA', countColLabel, amountColLabel, 'Status Terbayar'].map(
      (label) => ({
        value: label,
        type: String,
        fontWeight: 'bold' as const,
        textColor: '#FFFFFF',
        backgroundColor: headerBg,
        alignVertical: 'center' as const,
        borderStyle: 'thin' as const,
        borderColor: '#CBD5E1',
        height: 22,
      })
    ),
    ...items.map((item, idx) => {
      const bg = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      return [
        { value: idx + 1, type: Number, align: 'center' as const, backgroundColor: bg, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
        { value: item.nama || '-', type: String, backgroundColor: bg, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
        { value: item.kelas || '-', type: String, backgroundColor: bg, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
        { value: item.bsi || '-', type: String, backgroundColor: bg, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
        { value: item.rekBsiva || '-', type: String, backgroundColor: bg, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
        { value: Math.abs(item.bulanCount), type: Number, align: 'center' as const, backgroundColor: bg, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
        { value: item.amountRp, type: Number, format: '#,##0', backgroundColor: bg, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
        { value: item.sppSudahDibayarkanKet || '-', type: String, backgroundColor: bg, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
      ];
    }),
    [
      {
        value: 'TOTAL',
        type: String,
        fontWeight: 'bold',
        columnSpan: 6,
        backgroundColor: '#F1F5F9',
        borderStyle: 'thin',
        borderColor: '#94A3B8',
      },
      null,
      null,
      null,
      null,
      null,
      {
        value: totalAmount,
        type: Number,
        format: '#,##0',
        fontWeight: 'bold',
        backgroundColor: '#F1F5F9',
        borderStyle: 'thin',
        borderColor: '#94A3B8',
      },
      {
        value: `${items.length} santri`,
        type: String,
        fontWeight: 'bold',
        backgroundColor: '#F1F5F9',
        borderStyle: 'thin',
        borderColor: '#94A3B8',
      },
    ],
  ];

  const fileSlug = mode === 'tunggakan' ? 'laporan-tunggakan-spp' : 'laporan-kelebihan-deposit-spp';
  await writeXlsxFile(
    sheetData,
    {
      sheet: mode === 'tunggakan' ? 'Tunggakan SPP' : 'Kelebihan Deposit',
      orientation: 'landscape',
      stickyRowsCount: 4,
      columns: [
        { width: 6 },
        { width: 30 },
        { width: 18 },
        { width: 16 },
        { width: 16 },
        { width: 18 },
        { width: 22 },
        { width: 28 },
      ],
    },
    { worker: false }
  ).toFile(`${fileSlug}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function exportSppListJpeg(
  items: SppStatusListItem[],
  mode: 'tunggakan' | 'kelebihan',
  filterLabel: string
): Promise<void> {
  const totalAmount = items.reduce((acc, item) => acc + item.amountRp, 0);
  const maxRows = Math.min(items.length, 45);
  const width = 1200;
  const pad = 44;
  const innerW = width - pad * 2;
  const headerH = 128;
  const tableHeaderH = 38;
  const rowH = 34;
  const extraNoteH = items.length > maxRows ? 30 : 0;
  const height = headerH + 34 + tableHeaderH + Math.max(1, maxRows) * rowH + extraNoteH + 64;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  const grad = ctx.createLinearGradient(0, 0, width, headerH);
  if (mode === 'tunggakan') {
    grad.addColorStop(0, '#9F1239');
    grad.addColorStop(1, '#BE123C');
  } else {
    grad.addColorStop(0, '#0F766E');
    grad.addColorStop(1, '#115E59');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, headerH);

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('LAPORAN RESMI ADMINISTRASI SPP', pad, 38);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    mode === 'tunggakan'
      ? 'Daftar Tunggakan SPP Berjalan'
      : 'Daftar Kelebihan Bayar (Deposit) SPP',
    pad,
    74
  );

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '14px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Filter: ${filterLabel}  |  Jumlah: ${items.length} santri  |  Total: ${formatRupiahClient(totalAmount)}  |  ${new Date().toLocaleDateString('id-ID')}`,
    pad,
    104
  );

  let y = headerH + 28;
  // Table Header
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(pad, y, innerW, tableHeaderH);
  ctx.fillStyle = '#334155';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('NO', pad + 12, y + 24);
  ctx.fillText('NAMA SANTRI', pad + 56, y + 24);
  ctx.fillText('KELAS', pad + 380, y + 24);
  ctx.fillText('NOMOR BSI', pad + 545, y + 24);
  ctx.fillText(mode === 'tunggakan' ? 'BLN' : 'MUKA', pad + 715, y + 24);
  ctx.fillText('STATUS TERBAYAR', pad + 780, y + 24);
  ctx.textAlign = 'right';
  ctx.fillText('NOMINAL', width - pad - 14, y + 24);
  ctx.textAlign = 'left';

  y += tableHeaderH;

  if (items.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '14px system-ui, -apple-system, sans-serif';
    ctx.fillText('Tidak ada data santri yang dipilih.', pad + 16, y + 22);
  } else {
    items.slice(0, maxRows).forEach((item, idx) => {
      if (idx % 2 === 1) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(pad, y, innerW, rowH);
      }
      ctx.fillStyle = '#475569';
      ctx.font = '12px monospace';
      ctx.fillText(String(idx + 1), pad + 12, y + 22);

      ctx.fillStyle = '#0F172A';
      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      ctx.fillText((item.nama || '-').slice(0, 38), pad + 56, y + 22);

      ctx.fillStyle = '#334155';
      ctx.font = '12px system-ui, -apple-system, sans-serif';
      ctx.fillText((item.kelas || '-').slice(0, 20), pad + 380, y + 22);

      ctx.font = '12px monospace';
      ctx.fillText(item.bsi || '-', pad + 545, y + 22);

      ctx.fillStyle = mode === 'tunggakan' ? '#B45309' : '#0F766E';
      ctx.font = '700 12px monospace';
      ctx.fillText(`${Math.abs(item.bulanCount)}`, pad + 720, y + 22);

      ctx.fillStyle = '#475569';
      ctx.font = '11px system-ui, -apple-system, sans-serif';
      ctx.fillText((item.sppSudahDibayarkanKet || '-').slice(0, 24), pad + 780, y + 22);

      ctx.textAlign = 'right';
      ctx.fillStyle = mode === 'tunggakan' ? '#BE123C' : '#0F766E';
      ctx.font = '700 12px monospace';
      ctx.fillText(formatRupiahClient(item.amountRp), width - pad - 14, y + 22);
      ctx.textAlign = 'left';

      ctx.strokeStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(pad, y + rowH);
      ctx.lineTo(width - pad, y + rowH);
      ctx.stroke();

      y += rowH;
    });
  }

  if (items.length > maxRows) {
    ctx.fillStyle = '#64748B';
    ctx.font = 'italic 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `* Menampilkan ${maxRows} dari ${items.length} santri. Unduh file XLSX untuk daftar lengkap.`,
      pad,
      y + 20
    );
  }

  ctx.fillStyle = '#94A3B8';
  ctx.font = '12px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Dokumen resmi dibuat otomatis dari Panel Manajemen Admin — Laporan Terkini.',
    pad,
    height - 20
  );

  const fileSlug = mode === 'tunggakan' ? 'laporan-tunggakan-spp' : 'laporan-kelebihan-deposit-spp';
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = `${fileSlug}-${new Date().toISOString().slice(0, 10)}.jpg`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
