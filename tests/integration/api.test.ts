import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app.ts';
import { clearSheetsCache } from '../../server/services/sheetsService.ts';

describe('adm 2027 API Integration Tests (Walsan & Admin)', () => {
  let tmpDir: string;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adm2027-test-'));
    process.env.ADM_DATA_DIR = tmpDir;
    clearSheetsCache();
    app = createApp();
  });

  afterAll(() => {
    clearSheetsCache();
    delete process.env.ADM_DATA_DIR;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns healthy status and initial public UI config', async () => {
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.ok).toBe(true);

    const cfgRes = await request(app).get('/api/config');
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.appName).toBe('Validator SPP');
    expect(cfgRes.body.contactWhatsapp).toBe('6281532920683');
    expect(cfgRes.body.quickActions).toHaveLength(1);
    expect(cfgRes.body.quickActions[0].label).toBe('Konfirmasi Staf Adm');
  });

  it('enforces strictly Read-Only Walsan BSI search and rejects write methods', async () => {
    const badRes = await request(app).get('/api/walsan/search?bsi=12');
    expect(badRes.status).toBe(400);

    const notFoundRes = await request(app).get('/api/walsan/search?bsi=99999999999');
    expect(notFoundRes.status).toBe(404);

    const foundRes = await request(app).get('/api/walsan/search?bsi=00220111120');
    expect(foundRes.status).toBe(200);
    expect(foundRes.body.student.nama).toBe('Farel Athalizz Calief');
    expect(foundRes.body.student.bsi).toBe('00220111120');
    expect(foundRes.body.student.jumlahNunggak).toBe('0');
    expect(foundRes.body.student.nunggakBulanCount).toBe(0);
    expect(foundRes.body.student.sppSudahDibayarkanKet).toBe('Juli (7) - Januari');
    expect(foundRes.body.student.payments.JAN).toBe('2026/12/29');
    expect(foundRes.body.student.saldoCashless).toBe('280500');
    expect(foundRes.body.student.siCashless).toBe('01100984');
    expect(foundRes.body.student).not.toHaveProperty('wa');

    const writeBlockRes = await request(app)
      .post('/api/walsan/search')
      .send({ bsi: '00220111120' });
    expect(writeBlockRes.status).toBe(403);
  });

  it('blocks unauthenticated Admin access and enforces default passcode 2011 login + change-password flow', async () => {
    const unauthStudents = await request(app).get('/api/admin/students');
    expect(unauthStudents.status).toBe(401);

    const unauthPatch = await request(app)
      .patch('/api/admin/students/00220111120/payments')
      .send({ payments: { JAN: '2027.01.10' } });
    expect(unauthPatch.status).toBe(401);

    const statusBefore = await request(app).get('/api/admin/auth-status');
    expect(statusBefore.status).toBe(200);
    expect(statusBefore.body.needsSetup).toBe(false);

    // Initial setup endpoint must be rejected since default passcode is already active
    const setupRes = await request(app)
      .post('/api/admin/setup')
      .send({ passcode: '9999' });
    expect(setupRes.status).toBe(409);

    // Wrong password rejected
    const badLogin = await request(app)
      .post('/api/admin/login')
      .send({ passcode: 'wrong' });
    expect(badLogin.status).toBe(401);

    // Default password 2011 succeeds immediately
    const goodLogin = await request(app)
      .post('/api/admin/login')
      .send({ passcode: '2011' });
    expect(goodLogin.status).toBe(200);
    adminToken = goodLogin.body.token;

    // Change password from 2011 -> 2027 and verify
    const changeRes = await request(app)
      .post('/api/admin/change-password')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ currentPasscode: '2011', newPasscode: '2027' });
    expect(changeRes.status).toBe(200);
    expect(changeRes.body.updated).toBe(true);

    const oldLogin = await request(app)
      .post('/api/admin/login')
      .send({ passcode: '2011' });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/admin/login')
      .send({ passcode: '2027' });
    expect(newLogin.status).toBe(200);
    adminToken = newLogin.body.token;
  });

  it('allows authenticated Admin Read-Write on SPP and UI config customization', async () => {
    const patchRes = await request(app)
      .patch('/api/admin/students/00220111120/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        payments: {
          JAN: '2027.01.15',
          FEB: '2027.02.14',
        },
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.student.payments.JAN).toBe('2027.01.15');
    expect(patchRes.body.student.payments.FEB).toBe('2027.02.14');

    // Verify Walsan search immediately reflects Admin update (still strictly Read-Only & no wa leak)
    const walsanVerify = await request(app).get('/api/walsan/search?bsi=00220111120');
    expect(walsanVerify.status).toBe(200);
    expect(walsanVerify.body.student.payments.JAN).toBe('2027.01.15');
    expect(walsanVerify.body.student).not.toHaveProperty('wa');

    // Restore original spreadsheet JAN/FEB values for subsequent tests
    await request(app)
      .patch('/api/admin/students/00220111120/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        payments: {
          JAN: '2026/12/29',
          FEB: '',
        },
      });

    // Update UI config + Look toggle + menuVisibility and verify public config endpoint reflects update
    const cfgPut = await request(app)
      .put('/api/admin/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        appName: 'adm 2027 Custom',
        buttonLayout: 'grid-cards',
        showWalsanBoardingPass: false,
        menuVisibility: {
          tahsin: false,
          perizinan: false,
        },
      });
    expect(cfgPut.status).toBe(200);
    expect(cfgPut.body.config.appName).toBe('adm 2027 Custom');
    expect(cfgPut.body.config.buttonLayout).toBe('grid-cards');
    expect(cfgPut.body.config.showWalsanBoardingPass).toBe(false);
    expect(cfgPut.body.config.menuVisibility.tahsin).toBe(false);
    expect(cfgPut.body.config.menuVisibility.tahfidz).toBe(true);

    const cfgPublic = await request(app).get('/api/config');
    expect(cfgPublic.body.appName).toBe('adm 2027 Custom');
    expect(cfgPublic.body.showWalsanBoardingPass).toBe(false);
    expect(cfgPublic.body.menuVisibility.tahsin).toBe(false);
    expect(cfgPublic.body.menuVisibility.perizinan).toBe(false);
    expect(cfgPublic.body.menuVisibility.pembelajaran).toBe(true);
  });

  it('blocks unauthenticated (401) and allows authenticated Admin Read-Write HER Semester updates', async () => {
    const unauthHer = await request(app)
      .patch('/api/admin/students/00220111045/her')
      .send({ sudahHer: 'Sudah HER' });
    expect(unauthHer.status).toBe(401);

    const patchHerRes = await request(app)
      .patch('/api/admin/students/00220111045/her')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sudahHer: 'Sudah HER',
        herKelas: '4,020,000',
        herNaikKelas: 'Sudah',
      });

    expect(patchHerRes.status).toBe(200);
    expect(patchHerRes.body.student.sudahHer).toBe('Sudah HER');
    expect(patchHerRes.body.student.herKelas).toBe('4,020,000');
  });

  it('provides read-only Portal Santri data on BSI lookup and allows authenticated Admin updates', async () => {
    const publicContentRes = await request(app).get('/api/portal/content');
    expect(publicContentRes.status).toBe(200);
    expect(publicContentRes.body.welcomeHeadline).toBeTruthy();

    const walsanPortalRes = await request(app).get('/api/walsan/portal?bsi=00220111120');
    expect(walsanPortalRes.status).toBe(200);
    expect(walsanPortalRes.body.profile.bsi).toBe('00220111120');
    expect(walsanPortalRes.body.profile.juzStatuses).toHaveLength(30);
    expect(Array.isArray(walsanPortalRes.body.content.announcements)).toBe(true);

    const walsanPortalWriteBlock = await request(app)
      .post('/api/walsan/portal')
      .send({ bsi: '00220111120' });
    expect(walsanPortalWriteBlock.status).toBe(403);

    const unauthPortalPut = await request(app)
      .put('/api/admin/portal/content')
      .send({ welcomeHeadline: 'Unauthorized' });
    expect(unauthPortalPut.status).toBe(401);

    const updateContentRes = await request(app)
      .put('/api/admin/portal/content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        welcomeHeadline: 'Ahlan Wa Sahlan — Semester Genap 2027',
      });
    expect(updateContentRes.status).toBe(200);
    expect(updateContentRes.body.content.welcomeHeadline).toBe(
      'Ahlan Wa Sahlan — Semester Genap 2027'
    );

    const customJuz = Array.from({ length: 30 }, (_, idx) => ({
      juz: idx + 1,
      status: idx === 0 ? ('tasmi' as const) : idx < 7 ? ('full' as const) : ('empty' as const),
    }));

    const updateStudentPortalRes = await request(app)
      .put('/api/admin/portal/student/00220111120')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        tahfidzPercent: 25,
        tahfidzJuzCompleted: 7,
        juzStatuses: customJuz,
        setoranHistory: [
          {
            id: 'st-test-1',
            date: '15 Des 2026',
            type: "Tasmi'",
            surahRange: 'Juz 30 Lengkap',
            ayatCount: 564,
            score: 'Mumtaz (98)',
            note: 'Selesai tasmi',
          },
        ],
      });
    expect(updateStudentPortalRes.status).toBe(200);
    expect(updateStudentPortalRes.body.profile.tahfidzPercent).toBe(25);
    expect(updateStudentPortalRes.body.profile.tahfidzJuzCompleted).toBe(7);
    expect(updateStudentPortalRes.body.profile.juzStatuses[0].status).toBe('tasmi');
    expect(updateStudentPortalRes.body.profile.setoranHistory[0].surahRange).toBe('Juz 30 Lengkap');

    const verifyPortalAfter = await request(app).get('/api/walsan/portal?bsi=00220111120');
    expect(verifyPortalAfter.status).toBe(200);
    expect(verifyPortalAfter.body.content.welcomeHeadline).toBe(
      'Ahlan Wa Sahlan — Semester Genap 2027'
    );
    expect(verifyPortalAfter.body.profile.tahfidzPercent).toBe(25);
    expect(verifyPortalAfter.body.profile.tahfidzJuzCompleted).toBe(7);
    expect(verifyPortalAfter.body.profile.juzStatuses[0].status).toBe('tasmi');
    expect(verifyPortalAfter.body.profile.setoranHistory[0].score).toBe('Mumtaz (98)');
  });

  it('resets and empties portal data to defaults on admin reset while preserving financial and boarding pass data', async () => {
    const unauthReset = await request(app).post('/api/admin/portal/reset');
    expect(unauthReset.status).toBe(401);

    const resetRes = await request(app)
      .post('/api/admin/portal/reset')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.reset).toBe(true);
    expect(resetRes.body.content.announcements).toEqual([]);
    expect(resetRes.body.content.news).toEqual([]);
    expect(resetRes.body.content.agenda).toEqual([]);
    expect(resetRes.body.content.leadershipQuote).toBe('');
    expect(resetRes.body.config.menuVisibility.tahsin).toBe(true);
    expect(resetRes.body.config.menuVisibility.perizinan).toBe(true);

    // Verify per-student portal profile is now emptied
    const portalAfterReset = await request(app).get('/api/walsan/portal?bsi=00220111120');
    expect(portalAfterReset.status).toBe(200);
    expect(portalAfterReset.body.profile.schoolAttendanceDone).toBe(0);
    expect(portalAfterReset.body.profile.tahfidzPercent).toBe(0);
    expect(portalAfterReset.body.profile.tahfidzJuzCompleted).toBe(0);
    expect(portalAfterReset.body.profile.setoranHistory).toEqual([]);
    expect(portalAfterReset.body.profile.prestasi).toEqual([]);
    expect(portalAfterReset.body.profile.perizinan).toEqual([]);
    expect(portalAfterReset.body.profile.dailySchedule).toEqual([]);

    // Verify financial (SPP, SiCashless) and HER Boarding Pass data remained strictly from spreadsheet
    const walsanFinancial = await request(app).get('/api/walsan/search?bsi=00220111120');
    expect(walsanFinancial.status).toBe(200);
    expect(walsanFinancial.body.student.payments.JAN).toBe('2026/12/29');
    expect(walsanFinancial.body.student.siCashless).toBe('01100984');
  });

  it('imports JSON Disiplin from Adm. Ngajar into Buku Konseling, Adab, Prestasi & Tahfidz Santri', async () => {
    const unauthImport = await request(app)
      .post('/api/admin/portal/import-disiplin')
      .send({ students: [] });
    expect(unauthImport.status).toBe(401);

    const badImport = await request(app)
      .post('/api/admin/portal/import-disiplin')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ students: [] });
    expect(badImport.status).toBe(400);

    const importRes = await request(app)
      .post('/api/admin/portal/import-disiplin')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sourceApp: 'Adm. Ngajar',
        students: [
          {
            bsi: '00220111120',
            adabNote: 'Sangat santun dan tertib salat berjamaah.',
            konselingAdab: [
              {
                date: '19 Des 2026',
                category: 'Apresiasi',
                title: 'Teladan Adab Halaqah',
                points: 10,
                status: 'Aktif',
                counselor: 'Ustadz Ahmad',
                note: 'Konsisten membantu teman murajaah.',
              },
              {
                date: '18 Des 2026',
                category: 'Disiplin',
                title: 'Terlambat Apel Pagi',
                points: -2,
                status: 'Pembinaan',
                note: 'Sudah diberi arahan & berkomitmen tepat waktu.',
              },
            ],
            prestasi: [
              {
                title: 'Juara 1 Musabaqah Hifdzil Qur\'an',
                level: 'Pesantren',
                date: 'Desember 2026',
                organizer: 'Panitia PHBI',
              },
            ],
            tahfidz: {
              percent: 33.3,
              juzCompleted: 10,
              totalAyat: 1850,
              lastSurah: 'Al-Anfal · Ayat 1–20',
              nextTarget: 'Juz 11',
            },
            tahsin: {
              level: 'Level 3 (Gharib & Waqaf)',
              completedModules: 7,
              totalModules: 8,
              note: 'Makhraj huruf sudah sangat baik.',
            },
          },
          {
            bsi: '00000000000',
            adabNote: 'Tidak ada di daftar santri',
          },
        ],
      });

    expect(importRes.status).toBe(200);
    expect(importRes.body.summary.sourceApp).toBe('Adm. Ngajar');
    expect(importRes.body.summary.importedCount).toBe(2);
    expect(importRes.body.summary.matchedCount).toBe(1);
    expect(importRes.body.summary.unmatchedBsi).toEqual(['00000000000']);

    // Verify Walsan read-only portal reflects all imported data
    const verifyRes = await request(app).get('/api/walsan/portal?bsi=00220111120');
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.profile.adabNote).toBe('Sangat santun dan tertib salat berjamaah.');
    expect(verifyRes.body.profile.konselingAdab).toHaveLength(2);
    expect(verifyRes.body.profile.konselingAdab[0].title).toBe('Teladan Adab Halaqah');
    expect(verifyRes.body.profile.konselingAdab[1].points).toBe(-2);
    expect(verifyRes.body.profile.prestasi[0].title).toBe("Juara 1 Musabaqah Hifdzil Qur'an");
    expect(verifyRes.body.profile.tahfidzJuzCompleted).toBe(10);
    expect(verifyRes.body.profile.tahsinLevel).toBe('Level 3 (Gharib & Waqaf)');
  });

  it('uses BSI-VA placeholder default and persists sanitized agendaCountdown via admin config', async () => {
    const initialRes = await request(app).get('/api/config');
    expect(initialRes.status).toBe(200);
    expect(initialRes.body.searchPlaceholder).toBe('BSI-VA (contoh: 00220111120)');

    const saveRes = await request(app)
      .put('/api/admin/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        agendaCountdown: {
          enabled: true,
          title: 'Penilaian Akhir Semester Genap',
          startDate: '2027-06-07',
          endDate: '2027-06-14',
          circularUrl: 'https://drive.google.com/file/d/contoh-edaran/view',
        },
      });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.config.agendaCountdown).toEqual({
      enabled: true,
      title: 'Penilaian Akhir Semester Genap',
      startDate: '2027-06-07',
      endDate: '2027-06-14',
      circularUrl: 'https://drive.google.com/file/d/contoh-edaran/view',
    });

    const badUrlRes = await request(app)
      .put('/api/admin/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        agendaCountdown: {
          enabled: false,
          title: 'Agenda Tanpa Edaran',
          startDate: '2027-07-01',
          endDate: '',
          circularUrl: 'javascript:alert(1)',
        },
      });
    expect(badUrlRes.status).toBe(200);
    expect(badUrlRes.body.config.agendaCountdown.enabled).toBe(false);
    expect(badUrlRes.body.config.agendaCountdown.circularUrl).toBe('');

    const verifyPublicRes = await request(app).get('/api/config');
    expect(verifyPublicRes.status).toBe(200);
    expect(verifyPublicRes.body.agendaCountdown.title).toBe('Agenda Tanpa Edaran');
    expect(verifyPublicRes.body.agendaCountdown.circularUrl).toBe('');
  });

  it('enforces baseline security headers, URL sanitization, and BSI param validation', async () => {
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.headers['x-powered-by']).toBeUndefined();
    expect(healthRes.headers['x-frame-options']).toBeUndefined();
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
    expect(healthRes.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(healthRes.headers['cross-origin-opener-policy']).toBe('same-origin-allow-popups');

    // Long query strings rejected on public search
    const longBsiRes = await request(app).get(`/api/walsan/search?bsi=${'1'.repeat(60)}`);
    expect(longBsiRes.status).toBe(400);

    // Unsafe / malformed :bsi params rejected on admin routes
    const protoPortalRes = await request(app)
      .get('/api/admin/portal/student/__proto__')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(protoPortalRes.status).toBe(400);

    const shortPayRes = await request(app)
      .patch('/api/admin/students/ab/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ payments: { JAN: '2027.01.01' } });
    expect(shortPayRes.status).toBe(400);

    // Protocol-relative and javascript: URLs neutralized in quickActions
    const cfgRes = await request(app)
      .put('/api/admin/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        quickActions: [
          { id: 'qa-bad-1', label: 'Proto', description: '', url: '//evil.example/phish' },
          { id: 'qa-bad-2', label: 'Js', description: '', url: 'javascript:alert(1)' },
          { id: 'qa-good', label: 'WA', description: '', url: 'https://wa.me/6281532920683' },
        ],
      });
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.config.quickActions[0].url).toBe('#');
    expect(cfgRes.body.config.quickActions[1].url).toBe('#');
    expect(cfgRes.body.config.quickActions[2].url).toBe('https://wa.me/6281532920683');

    // Malformed JSON body returns clean 400
    const badJsonRes = await request(app)
      .post('/api/admin/login')
      .set('Content-Type', 'application/json')
      .send('{invalid-json');
    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.body.error).toBe('Format JSON tidak valid.');
  });

  it('locks Admin login after 2 failed attempts with the exact warning message', async () => {
    const isolatedApp = createApp();

    const firstFail = await request(isolatedApp)
      .post('/api/admin/login')
      .send({ passcode: 'salah1' });
    expect(firstFail.status).toBe(401);
    expect(firstFail.body.locked).toBe(false);
    expect(firstFail.body.remainingAttempts).toBe(1);

    const secondFail = await request(isolatedApp)
      .post('/api/admin/login')
      .send({ passcode: 'salah2' });
    expect(secondFail.status).toBe(429);
    expect(secondFail.body.locked).toBe(true);
    expect(secondFail.body.remainingAttempts).toBe(0);
    expect(secondFail.body.error).toBe("Mohon ma'af, ini hanya untuk Admin. Terima kasih");
    expect(Number(secondFail.headers['retry-after'])).toBeGreaterThan(0);

    const statusLocked = await request(isolatedApp).get('/api/admin/auth-status');
    expect(statusLocked.status).toBe(200);
    expect(statusLocked.body.loginLocked).toBe(true);
    expect(statusLocked.body.lockoutMessage).toBe("Mohon ma'af, ini hanya untuk Admin. Terima kasih");

    // Even valid password must remain blocked while locked
    const blockedValid = await request(isolatedApp)
      .post('/api/admin/login')
      .send({ passcode: '2027' });
    expect(blockedValid.status).toBe(429);
    expect(blockedValid.body.locked).toBe(true);
    expect(blockedValid.body.error).toBe("Mohon ma'af, ini hanya untuk Admin. Terima kasih");
  });

  it('protects and returns realtime Laporan Terkini financial summary from BAYAR_SPP_09c2c46f', async () => {
    const unauthRes = await request(app).get('/api/admin/laporan-terkini');
    expect(unauthRes.status).toBe(401);

    const reportRes = await request(app)
      .get('/api/admin/laporan-terkini?refresh=1')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.activeSeedName).toBe('BAYAR_SPP_09c2c46f');
    expect(reportRes.body.summary.totalStudents).toBeGreaterThan(400);
    expect(reportRes.body.summary.totalAkumulasiSppRp).toBe(3096000000);
    expect(reportRes.body.summary.totalTunggakanRp).toBe(245200000);
    expect(reportRes.body.summary.totalSaldoCashlessRp).toBe(34387008);
    expect(reportRes.body.monthlyBreakdown).toHaveLength(12);
    expect(reportRes.body.classBreakdown.length).toBeGreaterThan(10);
    expect(reportRes.body.sheets.map((s: { name: string }) => s.name)).toEqual([
      'Sheet1',
      'Transaksi',
      'BSI',
    ]);
    expect(reportRes.body.recentTransactions.length).toBeGreaterThan(0);
    expect(reportRes.body.transaksiTerbaru.length).toBe(reportRes.body.totalDerivedTransactions);
    expect(reportRes.body.totalDerivedTransactions).toBeGreaterThan(2000);
    expect(reportRes.body.topTunggakan.length).toBeGreaterThan(0);
    expect(reportRes.body.allTunggakan.length).toBe(reportRes.body.summary.santriNunggakCount);
    expect(reportRes.body.allKelebihan.length).toBe(reportRes.body.summary.santriLebihBayarCount);
    expect(reportRes.headers['cache-control']).toBe('private, no-store');
  });

  it('allows authenticated Admin Read-Write CRUD on Transaksi Terbaru and manual BSI Column J fallback', async () => {
    const unauthPost = await request(app)
      .post('/api/admin/laporan-terkini/transaksi')
      .send({ date: '2026-12-30', type: 'pengeluaran', category: 'Operasional', label: 'Tes', nominalRp: 100000 });
    expect(unauthPost.status).toBe(401);

    const createRes = await request(app)
      .post('/api/admin/laporan-terkini/transaksi')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: '2026-12-30',
        type: 'pengeluaran',
        category: 'Listrik, Air & Internet',
        nama: 'PLN Asrama',
        label: 'Bayar listrik gedung utama',
        nominalRp: 4500000,
      });
    expect(createRes.status).toBe(201);
    const txId = createRes.body.item.id as string;
    expect(txId).toBeTruthy();

    const updateRes = await request(app)
      .put(`/api/admin/laporan-terkini/transaksi/${txId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nominalRp: 4750000 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.item.nominalRp).toBe(4750000);

    const saldoRes = await request(app)
      .put('/api/admin/laporan-terkini/saldo-bsi')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amountRp: 125000000, note: 'Saldo tes' });
    expect(saldoRes.status).toBe(200);
    expect(saldoRes.body.saldoBsiFallback.amountRp).toBe(125000000);

    const verifyReport = await request(app)
      .get('/api/admin/laporan-terkini')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(verifyReport.status).toBe(200);
    expect(verifyReport.body.manualSaldoColJFallback.amountRp).toBe(125000000);
    expect(verifyReport.body.manualTransactions.some((t: { id: string }) => t.id === txId)).toBe(true);

    const delRes = await request(app)
      .delete(`/api/admin/laporan-terkini/transaksi/${txId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(true);
  });

  it('enforces CSP header, blocks cross-origin mutations, monitors failed logins, and caps Disiplin uploads', async () => {
    const isolatedApp = createApp();

    // Baseline CSP header present without breaking iframe embedding
    const healthRes = await request(isolatedApp).get('/api/health');
    expect(healthRes.headers['content-security-policy']).toBe(
      "base-uri 'self'; object-src 'none'; form-action 'self';"
    );
    expect(healthRes.headers['x-frame-options']).toBeUndefined();

    // Cross-origin state-changing request rejected with 403
    const csrfRes = await request(isolatedApp)
      .post('/api/admin/login')
      .set('Origin', 'https://evil.example')
      .send({ passcode: '2011' });
    expect(csrfRes.status).toBe(403);

    // Trigger 2 failed logins to verify monitoring tracks counts without leaking passcodes
    await request(isolatedApp).post('/api/admin/login').send({ passcode: 'rahasia-salah-1' });
    await request(isolatedApp).post('/api/admin/login').send({ passcode: 'rahasia-salah-2' });

    const monRes = await request(isolatedApp)
      .get('/api/admin/monitoring')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(monRes.status).toBe(200);
    expect(monRes.body.failedLoginCount24h).toBeGreaterThanOrEqual(2);
    expect(monRes.body.lockedIpsCount).toBeGreaterThanOrEqual(1);
    expect(monRes.body.csrfBlockedCount24h).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(monRes.body.recentSecurityEvents)).not.toContain('rahasia-salah');

    // Reject oversized JSON Disiplin batch (> 2000 entries)
    const oversizedStudents = Array.from({ length: 2001 }, (_, i) => ({
      bsi: String(10000000000 + i),
      adabNote: 'Tes batas',
    }));
    const oversizedRes = await request(isolatedApp)
      .post('/api/admin/portal/import-disiplin')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ students: oversizedStudents });
    expect(oversizedRes.status).toBe(400);
  });
});
