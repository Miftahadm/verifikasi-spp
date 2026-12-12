import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import type { SantriRecord } from '../types/adm.ts';

export function isHerSettledClient(
  student: Pick<SantriRecord, 'sudahHer' | 'herNaikKelas'>
): boolean {
  const primary = student.sudahHer.trim().toLowerCase();
  const secondary = student.herNaikKelas.trim().toLowerCase();
  const isSettledText = (val: string) =>
    val.length > 0 && val !== '-' && !val.includes('belum');
  return isSettledText(primary) || isSettledText(secondary);
}

export function formatHerNominal(val: string): string {
  const cleaned = val.trim();
  if (!cleaned) return '-';
  return cleaned;
}

function todayIsoStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function todayFormattedId(): string {
  return new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export async function exportHerExcelReport(
  students: SantriRecord[],
  filterLabel: string,
  institutionTitle = 'TRUBUS IMAN Boarding School'
): Promise<void> {
  const sudahCount = students.filter(isHerSettledClient).length;
  const belumCount = students.length - sudahCount;

  const titleRow: Row = [
    {
      value: `LAPORAN RESMI HER SEMESTER - ${institutionTitle.toUpperCase()}`,
      type: String,
      fontWeight: 'bold',
      fontSize: 13,
      textColor: '#0F172A',
      columnSpan: 9,
      height: 24,
      alignVertical: 'center',
    },
  ];

  const metaRow: Row = [
    {
      value: `Tanggal Cetak: ${todayFormattedId()} | Filter: ${filterLabel} | Total: ${students.length} Santri (Sudah HER: ${sudahCount}, Belum HER: ${belumCount})`,
      type: String,
      fontSize: 10,
      textColor: '#475569',
      columnSpan: 9,
      height: 20,
      alignVertical: 'center',
    },
  ];

  const spacerRow: Row = [null];

  const headerLabels = [
    'No',
    'Kelas',
    'Nomor BSI',
    'Nama Santri',
    'HER Kelas',
    'Status HER',
    'HER Naik Kelas',
    'SPP Terbayar',
    'Akumulasi SPP',
  ];

  const headerRow: Row = headerLabels.map((label) => ({
    value: label,
    type: String,
    fontWeight: 'bold',
    textColor: '#FFFFFF',
    backgroundColor: '#0F766E',
    align: label === 'No' ? 'center' : 'left',
    alignVertical: 'center',
    borderColor: '#0D9488',
    borderStyle: 'thin',
    height: 22,
  }));

  const bodyRows: Row[] = students.map((student, index) => {
    const settled = isHerSettledClient(student);
    const statusText = settled
      ? student.sudahHer.trim() || 'Sudah HER'
      : student.sudahHer.trim() || 'Belum HER';
    const stripeBg = index % 2 === 1 ? '#F8FAFC' : '#FFFFFF';

    return [
      {
        value: index + 1,
        type: Number,
        align: 'center',
        backgroundColor: stripeBg,
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
      },
      {
        value: student.kelas || '-',
        type: String,
        backgroundColor: stripeBg,
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
      },
      {
        value: student.bsi,
        type: String,
        backgroundColor: stripeBg,
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
      },
      {
        value: student.nama,
        type: String,
        backgroundColor: stripeBg,
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
      },
      {
        value: formatHerNominal(student.herKelas),
        type: String,
        align: 'right',
        backgroundColor: stripeBg,
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
      },
      {
        value: statusText,
        type: String,
        fontWeight: 'bold',
        textColor: settled ? '#15803D' : '#B45309',
        backgroundColor: stripeBg,
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
      },
      {
        value: student.herNaikKelas.trim() || '-',
        type: String,
        backgroundColor: stripeBg,
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
      },
      {
        value: student.sppSudahDibayarkanKet.trim() || '-',
        type: String,
        backgroundColor: stripeBg,
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
      },
      {
        value: student.sppSudahDibayarkan.trim() || '-',
        type: String,
        align: 'right',
        backgroundColor: stripeBg,
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
      },
    ];
  });

  const summaryRow: Row = [
    {
      value: 'RINGKASAN',
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#F1F5F9',
      borderColor: '#94A3B8',
      borderStyle: 'thin',
      columnSpan: 4,
    },
    null,
    null,
    null,
    {
      value: `Total: ${students.length}`,
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#F1F5F9',
      borderColor: '#94A3B8',
      borderStyle: 'thin',
    },
    {
      value: `Sudah HER: ${sudahCount}`,
      type: String,
      fontWeight: 'bold',
      textColor: '#15803D',
      backgroundColor: '#F1F5F9',
      borderColor: '#94A3B8',
      borderStyle: 'thin',
    },
    {
      value: `Belum HER: ${belumCount}`,
      type: String,
      fontWeight: 'bold',
      textColor: '#B45309',
      backgroundColor: '#F1F5F9',
      borderColor: '#94A3B8',
      borderStyle: 'thin',
    },
    {
      value: '',
      type: String,
      backgroundColor: '#F1F5F9',
      borderColor: '#94A3B8',
      borderStyle: 'thin',
    },
    {
      value: '',
      type: String,
      backgroundColor: '#F1F5F9',
      borderColor: '#94A3B8',
      borderStyle: 'thin',
    },
  ];

  const rows: Row[] = [titleRow, metaRow, spacerRow, headerRow, ...bodyRows, summaryRow];

  await writeXlsxFile(
    rows,
    {
      sheet: 'Laporan HER Semester',
      orientation: 'landscape',
      stickyRowsCount: 4,
      columns: [
        { width: 6 },
        { width: 16 },
        { width: 16 },
        { width: 32 },
        { width: 15 },
        { width: 18 },
        { width: 18 },
        { width: 26 },
        { width: 18 },
      ],
    },
    { worker: false }
  ).toFile(`Laporan-HER-Semester-${todayIsoStamp()}.xlsx`);
}

export function exportHerPdfReport(
  students: SantriRecord[],
  filterLabel: string,
  institutionTitle = 'TRUBUS IMAN Boarding School'
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const sudahCount = students.filter(isHerSettledClient).length;
  const belumCount = students.length - sudahCount;

  // Official Letterhead Banner
  doc.setFillColor(15, 118, 110); // Teal-700
  doc.rect(14, 12, pageWidth - 28, 16, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`LAPORAN RESMI HER SEMESTER`, 18, 19.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(institutionTitle.toUpperCase(), 18, 24.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Dicetak: ${todayFormattedId()}`, pageWidth - 18, 22, { align: 'right' });

  // Filter & Summary Info Bar
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, 30, pageWidth - 28, 11, 'FD');

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Filter Data: ${filterLabel}`, 18, 37);

  doc.setFont('helvetica', 'bold');
  doc.text(
    `Total: ${students.length} Santri   |   Sudah HER: ${sudahCount}   |   Belum HER: ${belumCount}`,
    pageWidth - 18,
    37,
    { align: 'right' }
  );

  const tableRows = students.map((student, index) => {
    const settled = isHerSettledClient(student);
    const statusText = settled
      ? student.sudahHer.trim() || 'Sudah HER'
      : student.sudahHer.trim() || 'Belum HER';

    return [
      String(index + 1),
      student.kelas || '-',
      student.bsi,
      student.nama,
      formatHerNominal(student.herKelas),
      statusText,
      student.herNaikKelas.trim() || '-',
      student.sppSudahDibayarkanKet.trim() || '-',
    ];
  });

  autoTable(doc, {
    startY: 44,
    margin: { left: 14, right: 14, bottom: 24 },
    head: [
      ['No', 'Kelas', 'Nomor BSI', 'Nama Santri', 'HER Kelas', 'Status HER', 'HER Naik Kelas', 'SPP Terbayar'],
    ],
    body: tableRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.3,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 11 },
      1: { cellWidth: 28 },
      2: { cellWidth: 28 },
      3: { cellWidth: 58 },
      4: { halign: 'right', cellWidth: 26 },
      5: { cellWidth: 28, fontStyle: 'bold' },
      6: { cellWidth: 32 },
      7: { cellWidth: 'auto' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.column.index === 5) {
        const val = String(hookData.cell.raw ?? '').toLowerCase();
        if (val.includes('belum') || val === '-') {
          hookData.cell.styles.textColor = [180, 83, 9];
        } else {
          hookData.cell.styles.textColor = [21, 128, 61];
        }
      }
    },
    didDrawPage: (data) => {
      const currentPage = doc.getNumberOfPages();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${institutionTitle} · Laporan Resmi Administrasi HER Semester`,
        14,
        pageHeight - 9
      );
      doc.text(`Halaman ${data.pageNumber} / ${currentPage}`, pageWidth - 14, pageHeight - 9, {
        align: 'right',
      });
    },
  });

  // Add signature area on the last page if space permits
  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  const finalY = docWithTable.lastAutoTable?.finalY ?? 60;
  let sigY = finalY + 10;
  if (sigY + 26 > pageHeight - 14) {
    doc.addPage();
    sigY = 22;
  }

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Disahkan pada ${todayFormattedId()}`, pageWidth - 74, sigY);
  doc.text('Bagian Administrasi & Keuangan', pageWidth - 74, sigY + 5);
  doc.line(pageWidth - 74, sigY + 21, pageWidth - 20, sigY + 21);
  doc.setFont('helvetica', 'bold');
  doc.text('Staf Administrasi Pondok', pageWidth - 74, sigY + 25.5);

  doc.save(`Laporan-HER-Semester-${todayIsoStamp()}.pdf`);
}
