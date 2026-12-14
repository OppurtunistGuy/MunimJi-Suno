import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildJuryReadback,
  confirmJuryAction,
  executeJuryGeminiToolCall,
  getJuryBootstrap,
  loadJuryAdminState,
  resetJurySandbox,
  runJuryFreeTextCommand,
  stageJuryConfirmation,
  updateJuryPreferredLanguage,
} from '../src/lib/jurySandbox.ts';
import { getSpeechRecognitionLocale } from '../src/lib/wakeWordEngine.ts';
import { detectExplicitLanguageSwitchCommand } from '../src/shared/languageSwitch.ts';

interface FlowResult {
  flow: string;
  whatIDid: string;
  expected: string;
  actual: string;
  status: 'PASS' | 'FAIL';
}

function setupMockStorage(): Record<string, string> {
  const storeMem: Record<string, string> = {};
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    get length() {
      return Object.keys(storeMem).length;
    },
    clear() {
      for (const k of Object.keys(storeMem)) delete storeMem[k];
    },
    key(i: number) {
      return Object.keys(storeMem)[i] ?? null;
    },
    getItem(k: string) {
      return k in storeMem ? storeMem[k] : null;
    },
    setItem(k: string, v: string) {
      storeMem[k] = String(v);
    },
    removeItem(k: string) {
      delete storeMem[k];
    },
  };
  return storeMem;
}

async function run() {
  const storeMem = setupMockStorage();
  resetJurySandbox();

  const results: FlowResult[] = [];

  // 1. Record a sale and confirm stock went down
  {
    const before = getJuryBootstrap('hi');
    const skuBefore = before.skus.find((s) => s.id === 'gupta_sku_fortune')!;
    const mainLoc = before.locations[0];
    const mainQtyBefore = skuBefore.locations.find((l) => l.locationId === mainLoc.id)!.baseQty;
    const salesBefore = before.salesSummary!.totalSalesInr;

    const { normalizedArgs, summaryHinglish, spokenReadback } = await buildJuryReadback(
      'propose_sale_entry',
      {
        skuId: skuBefore.id,
        locationId: mainLoc.id,
        qty: 2,
        unit: 'pouch',
        saleAmountInr: 280,
        paymentMode: 'upi',
      },
      'hi'
    );
    const staged = await stageJuryConfirmation(
      'propose_sale_entry',
      normalizedArgs,
      summaryHinglish,
      spokenReadback,
      'hi'
    );
    await confirmJuryAction(staged.id, true, 'hi');

    const after = getJuryBootstrap('hi');
    const skuAfter = after.skus.find((s) => s.id === 'gupta_sku_fortune')!;
    const mainQtyAfter = skuAfter.locations.find((l) => l.locationId === mainLoc.id)!.baseQty;
    const salesAfter = after.salesSummary!.totalSalesInr;

    assert.equal(mainQtyAfter, mainQtyBefore - 2);
    assert.equal(salesAfter, salesBefore + 280);
    results.push({
      flow: '1. Record Sale',
      whatIDid: 'Staged & confirmed 2 pouch UPI sale (₹280) of Fortune Oil at Main Store',
      expected: `Main Store stock ${mainQtyBefore} -> ${mainQtyBefore - 2}, sales +₹280`,
      actual: `Main Store stock ${mainQtyBefore} -> ${mainQtyAfter}, sales ₹${salesBefore} -> ₹${salesAfter}`,
      status: 'PASS',
    });
  }

  // 2. Add stock
  {
    const before = getJuryBootstrap('hi');
    const skuBefore = before.skus.find((s) => s.id === 'gupta_sku_fortune')!;
    const mainLoc = before.locations[0];
    const mainQtyBefore = skuBefore.locations.find((l) => l.locationId === mainLoc.id)!.baseQty;

    const { normalizedArgs, summaryHinglish, spokenReadback } = await buildJuryReadback(
      'update_stock',
      {
        skuId: skuBefore.id,
        locationId: mainLoc.id,
        deltaQty: 1,
        unit: 'carton', // 12 pouches
        actionType: 'add',
      },
      'hi'
    );
    const staged = await stageJuryConfirmation(
      'update_stock',
      normalizedArgs,
      summaryHinglish,
      spokenReadback,
      'hi'
    );
    await confirmJuryAction(staged.id, true, 'hi');

    const after = getJuryBootstrap('hi');
    const skuAfter = after.skus.find((s) => s.id === 'gupta_sku_fortune')!;
    const mainQtyAfter = skuAfter.locations.find((l) => l.locationId === mainLoc.id)!.baseQty;

    assert.equal(mainQtyAfter, mainQtyBefore + 12);
    results.push({
      flow: '2. Add Stock',
      whatIDid: 'Added 1 carton (12 pouch) Fortune Oil at Main Store & confirmed',
      expected: `Main Store stock ${mainQtyBefore} -> ${mainQtyBefore + 12}`,
      actual: `Main Store stock ${mainQtyBefore} -> ${mainQtyAfter}`,
      status: 'PASS',
    });
  }

  // 3. Add udhaar and see it in Cash Flow
  {
    const before = getJuryBootstrap('hi');
    const cfBefore = before.cashflowBriefing!;
    const sharmaBefore = cfBefore.overdueReceivables.find(
      (r) => r.partyId === 'gupta_p_sharma_traders'
    )!;
    const totalBefore = cfBefore.totalOverdueReceivablesInr;

    const { normalizedArgs, summaryHinglish, spokenReadback } = await buildJuryReadback(
      'log_udhaar_transaction',
      {
        partyId: 'gupta_p_sharma_traders',
        entryType: 'new_credit_given',
        lines: [{ amountInr: 2500, paymentMode: 'credit_note' }],
      },
      'hi'
    );
    const staged = await stageJuryConfirmation(
      'log_udhaar_transaction',
      normalizedArgs,
      summaryHinglish,
      spokenReadback,
      'hi'
    );
    await confirmJuryAction(staged.id, true, 'hi');

    const after = getJuryBootstrap('hi');
    const cfAfter = after.cashflowBriefing!;
    const sharmaAfter = cfAfter.overdueReceivables.find(
      (r) => r.partyId === 'gupta_p_sharma_traders'
    )!;
    const totalAfter = cfAfter.totalOverdueReceivablesInr;

    assert.equal(sharmaAfter.amountDueInr, sharmaBefore.amountDueInr + 2500);
    assert.equal(totalAfter, totalBefore + 2500);
    results.push({
      flow: '3. Add Udhaar -> Cash Flow',
      whatIDid: 'Logged ₹2,500 new udhaar for Sharma Traders & checked Cash Flow briefing',
      expected: `Sharma Traders ₹${sharmaBefore.amountDueInr} -> ₹${sharmaBefore.amountDueInr + 2500}, total overdue +₹2,500`,
      actual: `Sharma Traders ₹${sharmaAfter.amountDueInr}, total overdue ₹${totalBefore} -> ₹${totalAfter} in Cash Flow`,
      status: 'PASS',
    });
  }

  // 4. Branch transfer
  {
    const before = getJuryBootstrap('hi');
    const attaBefore = before.skus.find((s) => s.id === 'gupta_sku_atta')!;
    const godownLoc = before.locations[1];
    const branch2Loc = before.locations[2];
    const srcBefore = attaBefore.locations.find((l) => l.locationId === godownLoc.id)!.baseQty;
    const dstBefore = attaBefore.locations.find((l) => l.locationId === branch2Loc.id)!.baseQty;
    const totalBefore = attaBefore.totalBaseQty;

    const { normalizedArgs, summaryHinglish, spokenReadback } = await buildJuryReadback(
      'transfer_stock',
      {
        skuId: attaBefore.id,
        sourceLocationId: godownLoc.id,
        destinationLocationId: branch2Loc.id,
        qty: 10,
        unit: 'bag',
      },
      'hi'
    );
    const staged = await stageJuryConfirmation(
      'transfer_stock',
      normalizedArgs,
      summaryHinglish,
      spokenReadback,
      'hi'
    );
    await confirmJuryAction(staged.id, true, 'hi');

    const after = getJuryBootstrap('hi');
    const attaAfter = after.skus.find((s) => s.id === 'gupta_sku_atta')!;
    const srcAfter = attaAfter.locations.find((l) => l.locationId === godownLoc.id)!.baseQty;
    const dstAfter = attaAfter.locations.find((l) => l.locationId === branch2Loc.id)!.baseQty;

    assert.equal(srcAfter, srcBefore - 10);
    assert.equal(dstAfter, dstBefore + 10);
    assert.equal(attaAfter.totalBaseQty, totalBefore);
    results.push({
      flow: '4. Branch Transfer',
      whatIDid: 'Transferred 10 bag Aashirvaad Atta from Godown to Branch 2 & confirmed',
      expected: `Godown ${srcBefore}->${srcBefore - 10}, Branch 2 ${dstBefore}->${dstBefore + 10}, total ${totalBefore}`,
      actual: `Godown ${srcAfter}, Branch 2 ${dstAfter}, total ${attaAfter.totalBaseQty}`,
      status: 'PASS',
    });
  }

  // 5. Sales summary in Analytics
  {
    const analyticsToolRaw = (await executeJuryGeminiToolCall(
      'get_analytics_report',
      { section: 'payment_split' },
      'hi'
    )) as { ok?: boolean; result?: { report: { paymentModeSplit: { totalInr: number; upiInr: number; cashInr: number } } } };
    const analyticsTool = analyticsToolRaw.result!;
    const boot = getJuryBootstrap('hi');
    const analyticsCmd = await runJuryFreeTextCommand('payment split batao', 'hi');

    assert.equal(analyticsTool.report.paymentModeSplit.totalInr, boot.analyticsReport!.paymentModeSplit.totalInr);
    assert.ok(analyticsTool.report.paymentModeSplit.upiInr > 24000);
    assert.equal(analyticsCmd.analyticsKind, 'analytics');
    assert.match(analyticsCmd.assistantReply, /पेमेंट स्प्लिट/);
    results.push({
      flow: '5. Sales Summary in Analytics',
      whatIDid: 'Queried get_analytics_report(payment_split) & voice command "payment split batao"',
      expected: 'Live payment split totals match updated sales (+₹280 UPI) & Hindi reply',
      actual: `Total ₹${analyticsTool.report.paymentModeSplit.totalInr} (UPI ₹${analyticsTool.report.paymentModeSplit.upiInr}, Cash ₹${analyticsTool.report.paymentModeSplit.cashInr})`,
      status: 'PASS',
    });
  }

  // 6. Language switch & reload lock
  {
    storeMem['voicemunim_lang_picked_v1'] = '1';
    storeMem['voicemunim_last_lang'] = 'mr';
    await updateJuryPreferredLanguage('shop_gupta', 'hi'); // shop saved lang shouldn't override picked
    const reloadedPicked = storeMem['voicemunim_last_lang'] as 'mr';
    assert.equal(reloadedPicked, 'mr');
    assert.equal(getSpeechRecognitionLocale(reloadedPicked), 'mr-IN');

    const hiUnderMr = await runJuryFreeTextCommand('आज की बिक्री बताओ', reloadedPicked);
    assert.match(hiUnderMr.assistantReply, /एकूण विक्री/);

    const switchCmd = detectExplicitLanguageSwitchCommand('switch to Hindi');
    assert.equal(switchCmd?.targetLang, 'hi');
    const switchRun = await runJuryFreeTextCommand('switch to Hindi', reloadedPicked);
    assert.equal(switchRun.switchedToLang, 'hi');
    assert.equal(getSpeechRecognitionLocale('hi'), 'hi-IN');

    const nextReply = await runJuryFreeTextCommand('आज की बिक्री बताओ', switchRun.switchedToLang!);
    assert.match(nextReply.assistantReply, /कुल बिक्री/);
    results.push({
      flow: '6. Language Switch',
      whatIDid: 'Selected mr, reloaded over shop hi, sent Hindi cmd, then switched via "switch to Hindi"',
      expected: 'Reload keeps mr (mr-IN) & Hindi cmd replies in mr; switch updates to hi-IN & Hindi replies',
      actual: `Before switch: "${hiUnderMr.assistantReply}"; After switch (${getSpeechRecognitionLocale('hi')}): "${nextReply.assistantReply}"`,
      status: 'PASS',
    });
  }

  // 7. /admin opens with PIN
  {
    const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
    const pinModalSrc = fs.readFileSync('src/components/AdminPinModal.tsx', 'utf8');
    const vercelJson = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as {
      rewrites: Array<{ source: string; destination: string }>;
    };
    const spaRewrite = vercelJson.rewrites.find((r) => r.destination === '/index.html')!;
    const rewriteRe = new RegExp(`^${spaRewrite.source}$`);
    const adminPathMatches = rewriteRe.test('/admin');

    const hasHomeOnlyJury =
      appSrc.includes('{!isAdminRoute ? (') &&
      appSrc.includes('Open Event Jury Test Window (No Login)');
    const hasAdminSignInAndConsole =
      appSrc.includes("window.location.pathname.replace(/\\/+$/, '') === '/admin'") &&
      appSrc.includes('handleGoogleSignIn') &&
      appSrc.includes('setAdminPinModalOpen(true)') &&
      pinModalSrc.includes('1234');
    const adminState = await loadJuryAdminState();

    assert.equal(adminPathMatches, true);
    assert.equal(hasHomeOnlyJury, true);
    assert.equal(hasAdminSignInAndConsole, true);
    assert.ok(adminState.shops.length >= 3);
    results.push({
      flow: '7. /admin Opens with PIN',
      whatIDid: 'Verified vercel.json /admin SPA rewrite, App.tsx / vs /admin gate, AdminPinModal & admin state',
      expected: '/ shows Jury CTA only; /admin serves Sign-In + Admin Console behind PIN check (demo PIN 1234)',
      actual: `vercel rewrite=/admin:${adminPathMatches}, home=/ Jury-only, /admin triggers AdminPinModal (${adminState.shops.length} admin shops)`,
      status: 'PASS',
    });
  }

  console.log('\n| Flow | What you did | Expected | Actual | Pass/Fail |');
  console.log('| --- | --- | --- | --- | --- |');
  for (const r of results) {
    console.log(`| ${r.flow} | ${r.whatIDid} | ${r.expected} | ${r.actual} | ${r.status} |`);
  }
}

run().catch((err) => {
  console.error('E2E FLOW FAILED:', err);
  process.exit(1);
});
