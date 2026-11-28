import type { AppLang } from '../shared/toolsContract';

export interface LedgerCopy {
  unknownUnit: (validUnits: string) => string;
  unsupportedAction: string;
  ownerPinRequired: string;
  readbackRequired: string;
  confirmationWindowExpired: string;
  periodToday: string;
  periodThisWeek: string;
  periodThisMonth: string;
  routineEveningLabel: string;
  routineMorningLabel: string;
  routineBriefingMsg: (
    slotLabel: string,
    overdueInr: number,
    topPartyName: string | null,
    topPartyAmount: number | null,
    payablesInr: number
  ) => string;
  itemNotFound: string;
  partyNotFoundById: string;
  partyNotFoundByName: (query: string) => string;
  multipleParties: (names: string) => string;
  locationNotFound: string;
  duplicateWrite: (qty: number, unit: string, secondsAgo: number) => string;
  insufficientStock: (locName: string, availableQty: number, baseUnit: string) => string;
  stockReceiptFull: (
    sign: string,
    deltaQty: number,
    resolvedUnit: string,
    baseDeltaAbs: number,
    baseUnit: string,
    itemName: string,
    locName: string,
    newTotal: number
  ) => string;
  stockReceiptShort: (
    sign: string,
    deltaQty: number,
    resolvedUnit: string,
    baseDeltaAbs: number,
    baseUnit: string,
    itemName: string,
    locName: string,
    newTotal: number
  ) => string;
  differentBranchesRequired: string;
  transferInsufficientHint: (altLocName: string, availQty: number, baseUnit: string) => string;
  transferInsufficient: (srcLocName: string, srcQty: number, baseUnit: string, hint: string) => string;
  transferReceipt: (
    qty: number,
    resolvedUnit: string,
    itemName: string,
    srcName: string,
    newSrcQty: number,
    dstName: string,
    newDstQty: number
  ) => string;
  udhaarReceipt: (partyName: string, breakdown: string, newBalance: number) => string;
  whatsappReminder: (partyName: string, balanceInr: number, shopName: string) => string;
  nothingToUndo: string;
  undoExpired: string;
  undoSummary: (qty: number, unit: string, skuName: string, locName: string) => string;
  undoReceipt: (summary: string) => string;
  readbackAddWord: string;
  readbackDeductWord: string;
  readbackUpdateSummary: (
    sign: string,
    qty: number,
    unit: string,
    baseTotal: number,
    baseUnit: string,
    skuName: string,
    locName: string
  ) => string;
  readbackUpdateSpoken: (
    locName: string,
    spacedQty: string,
    unit: string,
    skuName: string,
    baseTotal: number,
    baseUnit: string,
    actionWord: string
  ) => string;
  readbackTransferInvalidSku: string;
  readbackTransferSummary: (
    qty: number,
    unit: string,
    baseTotal: number,
    baseUnit: string,
    skuName: string,
    srcName: string,
    dstName: string
  ) => string;
  readbackTransferSpoken: (
    srcName: string,
    dstName: string,
    spacedQty: string,
    unit: string,
    skuName: string
  ) => string;
  readbackUdhaarSummary: (partyName: string, totalInr: number, modes: string) => string;
  readbackUdhaarSpoken: (partyName: string, spacedTotal: string, breakdown: string) => string;
  readbackReminderSummary: (partyName: string, balInr: number) => string;
  readbackReminderSpoken: (partyName: string, spacedBal: string) => string;
  validationFormatError: string;
  confirmationInactive: string;
  confirmation25sExpired: string;
  invalidTool: string;
  genericToolError: string;
  invalidOwnerPin: string;
  inviteFieldsRequired: string;
  inviteInvalidOrMissing: string;
  inviteAlreadyUsed: string;
  inviteExpired: string;
  inviteWrongContact: (expected: string) => string;
  excelSummary: (
    fileName: string,
    skus: number,
    stockRows: number,
    sales: number,
    parties: number
  ) => string;
  welcomeSeedReceipt: (shopName: string, city: string) => string;
  welcomeInviteReceipt: (shopName: string, planLabel: string, inviteCode: string) => string;
  paymentModeLabel: (mode: string) => string;
}

const PAYMENT_MODES: Record<AppLang, Record<string, string>> = {
  hi: { cash: 'नकद', upi: 'UPI', credit_note: 'क्रेडिट नोट' },
  mr: { cash: 'रोख', upi: 'UPI', credit_note: 'क्रेडिट नोट' },
  gu: { cash: 'રોકડ', upi: 'UPI', credit_note: 'ક્રેડિટ નોટ' },
  te: { cash: 'నగదు', upi: 'UPI', credit_note: 'క్రెడిట్ నోట్' },
  kn: { cash: 'ನಗದು', upi: 'UPI', credit_note: 'ಕ್ರೆಡಿಟ್ ನೋಟ್' },
  bn: { cash: 'নগদ', upi: 'UPI', credit_note: 'ক্রেডিট নোট' },
  ta: { cash: 'ரொக்கம்', upi: 'UPI', credit_note: 'கிரெடிட் நோட்' },
  en: { cash: 'cash', upi: 'UPI', credit_note: 'credit note' },
};

const fmtInr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export const LEDGER_COPY: Record<AppLang, LedgerCopy> = {
  hi: {
    unknownUnit: (valid) => `इस सामान के लिए केवल ${valid} इकाई मान्य है।`,
    unsupportedAction: 'यह कार्य अभी समर्थित नहीं है।',
    ownerPinRequired: 'यह वित्तीय जानकारी केवल मालिक PIN से ही खुलती है।',
    readbackRequired: 'बदलाव सेव करने से पहले कृपया उपयोगकर्ता से पुष्टि लें।',
    confirmationWindowExpired: 'पुष्टि करने का 25 सेकंड का समय समाप्त हो गया, कृपया दोबारा पुष्टि करें।',
    periodToday: 'आज',
    periodThisWeek: 'इस हफ्ते',
    periodThisMonth: 'इस महीने',
    routineEveningLabel: '9:00 PM शाम',
    routineMorningLabel: '9:30 AM सुबह',
    routineBriefingMsg: (slot, overdue, topName, topAmt, payables) =>
      `${slot} हिसाब सारांश: ${fmtInr(overdue)} बकाया उधार${topName && topAmt !== null ? ` (${topName} ${fmtInr(topAmt)})` : ''} · अगले 48 घंटे में ${fmtInr(payables)} बिल देय।`,
    itemNotFound: 'यह सामान सूची में नहीं मिला।',
    partyNotFoundById: 'यह ग्राहक या पार्टी खाते में नहीं मिली।',
    partyNotFoundByName: (q) => `${q} नाम से कोई ग्राहक या पार्टी नहीं मिली।`,
    multipleParties: (names) => `कृपया बताएं इनमें से कौन-सी पार्टी — ${names}?`,
    locationNotFound: 'यह शाखा दुकान की सूची में नहीं मिली।',
    duplicateWrite: (qty, unit, sec) => `${qty} ${unit} अभी ${sec} सेकंड पहले ही जोड़ा गया था — क्या एक बार और जोड़ें?`,
    insufficientStock: (loc, avail, unit) => `${loc} में केवल ${avail} ${unit} उपलब्ध हैं।`,
    stockReceiptFull: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim अपडेट: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · नया कुल: ${total} ${bUnit}। वापस लेने के लिए 5 मिनट के भीतर UNDO लिखें।`,
    stockReceiptShort: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim अपडेट: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · नया कुल: ${total} ${bUnit}।`,
    differentBranchesRequired: 'भेजने और पाने वाली शाखा अलग-अलग होनी चाहिए।',
    transferInsufficientHint: (alt, avail, unit) => ` लेकिन ${alt} में ${avail} ${unit} उपलब्ध हैं — क्या ${alt} से भेजें?`,
    transferInsufficient: (src, qty, unit, hint) => `${src} में केवल ${qty} ${unit} बचे हैं।${hint}`,
    transferReceipt: (qty, rUnit, item, src, srcQty, dst, dstQty) =>
      `VoiceMunim ट्रांसफर: ${qty} ${rUnit} | ${item} · ${src} (${srcQty}) -> ${dst} (${dstQty})।`,
    udhaarReceipt: (party, breakdown, bal) => `उधार अपडेट | ${party}: ${breakdown}। शेष बकाया: ${fmtInr(bal)}।`,
    whatsappReminder: (party, bal, shop) =>
      `नमस्ते ${party}, आपका ${fmtInr(bal)} का भुगतान बाकी है। कृपया जल्द जमा करें। - ${shop} (VoiceMunim)`,
    nothingToUndo: 'वापस लेने के लिए कोई हालिया बदलाव नहीं मिला।',
    undoExpired: '5 मिनट से ज़्यादा समय हो गया है, अब कृपया स्टॉक सुधार अलग से दर्ज करें।',
    undoSummary: (qty, unit, sku, loc) => `${qty} ${unit} ${sku} (${loc}) वापस लिया गया`,
    undoReceipt: (summary) => `वापसी लागू: ${summary}`,
    readbackAddWord: 'जोड़ें',
    readbackDeductWord: 'घटाएं',
    readbackUpdateSummary: (sign, qty, unit, baseTotal, baseUnit, sku, loc) =>
      `${sign}${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${loc}`,
    readbackUpdateSpoken: (loc, spaced, unit, sku, baseTotal, baseUnit, action) =>
      `${loc} में ${spaced} ${unit} ${sku} (${baseTotal} ${baseUnit}) ${action}?`,
    readbackTransferInvalidSku: 'ट्रांसफर के लिए सही सामान नहीं मिला।',
    readbackTransferSummary: (qty, unit, baseTotal, baseUnit, sku, src, dst) =>
      `ट्रांसफर ${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${src} -> ${dst}`,
    readbackTransferSpoken: (src, dst, spaced, unit, sku) =>
      `${src} से ${dst} में ${spaced} ${unit} ${sku} भेजें?`,
    readbackUdhaarSummary: (party, total, modes) => `${party}: ${fmtInr(total)} (${modes})`,
    readbackUdhaarSpoken: (party, spacedTotal, breakdown) =>
      `${party} के लिए ₹${spacedTotal} (${breakdown}) खाते में सेव करें?`,
    readbackReminderSummary: (party, bal) => `WhatsApp रिमाइंडर -> ${party} (${fmtInr(bal)} बकाया)`,
    readbackReminderSpoken: (party, spacedBal) =>
      `${party} को ₹${spacedBal} का WhatsApp भुगतान रिमाइंडर भेजें?`,
    validationFormatError: 'जानकारी सही प्रारूप में नहीं है।',
    confirmationInactive: 'यह पुष्टि अब सक्रिय नहीं है, कृपया दोबारा बोलें।',
    confirmation25sExpired: '25 सेकंड का समय समाप्त हो गया, कृपया दोबारा पुष्टि करें।',
    invalidTool: 'यह कार्य मान्य नहीं है।',
    genericToolError: 'अभी अनुरोध पूरा करने में समस्या आई, कृपया फिर से कोशिश करें।',
    invalidOwnerPin: 'गलत मालिक PIN। डेमो PIN: 1234',
    inviteFieldsRequired: 'आमंत्रण कोड और मालिक का फ़ोन या ईमेल दोनों दर्ज करें।',
    inviteInvalidOrMissing: 'आमंत्रण कोड गलत है या नहीं मिला।',
    inviteAlreadyUsed: 'यह आमंत्रण कोड पहले ही उपयोग हो चुका है।',
    inviteExpired: 'यह आमंत्रण कोड 48 घंटे के बाद समाप्त हो गया है।',
    inviteWrongContact: (expected) => `यह आमंत्रण कोड केवल ${expected} के लिए मान्य है।`,
    excelSummary: (file, skus, stock, sales, parties) =>
      `Excel आयात (${file}): ${skus} सामान, ${stock} स्टॉक पंक्तियां, ${sales} बिक्री, ${parties} उधार खाते लाइव स्टोर में जुड़े।`,
    welcomeSeedReceipt: (shop, city) => `VoiceMunim ${shop} (${city}) के लिए तैयार है। मालिक PIN: 1234 · स्टाफ PIN: 0000।`,
    welcomeInviteReceipt: (shop, plan, code) =>
      `${shop} के लिए VoiceMunim तैयार है! प्लान: ${plan} (कोड: ${code})।`,
    paymentModeLabel: (m) => PAYMENT_MODES.hi[m] || m,
  },
  mr: {
    unknownUnit: (valid) => `या वस्तूसाठी फक्त ${valid} एककच वैध आहे.`,
    unsupportedAction: 'ही कृती सध्या समर्थित नाही.',
    ownerPinRequired: 'ही आर्थिक माहिती फक्त मालक PIN नेच उघडते.',
    readbackRequired: 'बदल जतन करण्यापूर्वी कृपया वापरकर्त्याची खात्री घ्या.',
    confirmationWindowExpired: 'खात्री करण्याचा 25 सेकंदांचा वेळ संपला आहे, कृपया पुन्हा प्रयत्न करा.',
    periodToday: 'आज',
    periodThisWeek: 'या आठवड्यात',
    periodThisMonth: 'या महिन्यात',
    routineEveningLabel: '9:00 PM संध्याकाळ',
    routineMorningLabel: '9:30 AM सकाळ',
    routineBriefingMsg: (slot, overdue, topName, topAmt, payables) =>
      `${slot} हिशोब सारांश: ${fmtInr(overdue)} थकीत उधार${topName && topAmt !== null ? ` (${topName} ${fmtInr(topAmt)})` : ''} · पुढील 48 तासांत ${fmtInr(payables)} बिले देय.`,
    itemNotFound: 'ही वस्तू यादीत सापडली नाही.',
    partyNotFoundById: 'हा ग्राहक किंवा पार्टी खात्यात सापडली नाही.',
    partyNotFoundByName: (q) => `${q} नावाने कोणताही ग्राहक सापडला नाही.`,
    multipleParties: (names) => `कृपया यापैकी कोणती पार्टी ते सांगा — ${names}?`,
    locationNotFound: 'ही शाखा दुकानाच्या यादीत सापडली नाही.',
    duplicateWrite: (qty, unit, sec) => `${qty} ${unit} आत्ताच ${sec} सेकंदांपूर्वी जोडले होते — पुन्हा एकदा जोडू का?`,
    insufficientStock: (loc, avail, unit) => `${loc} मध्ये फक्त ${avail} ${unit} उपलब्ध आहेत.`,
    stockReceiptFull: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim अपडेट: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · नवीन एकूण: ${total} ${bUnit}. परत घेण्यासाठी 5 मिनिटांत UNDO लिहा.`,
    stockReceiptShort: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim अपडेट: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · नवीन एकूण: ${total} ${bUnit}.`,
    differentBranchesRequired: 'पाठवणारी आणि मिळवणारी शाखा वेगवेगळी असायला हवी.',
    transferInsufficientHint: (alt, avail, unit) => ` पण ${alt} मध्ये ${avail} ${unit} आहेत — ${alt} मधून पाठवू का?`,
    transferInsufficient: (src, qty, unit, hint) => `${src} मध्ये फक्त ${qty} ${unit} शिल्लक आहेत.${hint}`,
    transferReceipt: (qty, rUnit, item, src, srcQty, dst, dstQty) =>
      `VoiceMunim ट्रान्सफर: ${qty} ${rUnit} | ${item} · ${src} (${srcQty}) -> ${dst} (${dstQty}).`,
    udhaarReceipt: (party, breakdown, bal) => `उधार अपडेट | ${party}: ${breakdown}. शिल्लक बाकी: ${fmtInr(bal)}.`,
    whatsappReminder: (party, bal, shop) =>
      `नमस्कार ${party}, तुमचे ${fmtInr(bal)} देणे बाकी आहे. कृपया लवकर जमा करा. - ${shop} (VoiceMunim)`,
    nothingToUndo: 'मागे घेण्यासाठी कोणतीही अलीकडील नोंद सापडली नाही.',
    undoExpired: '5 मिनिटांपेक्षा जास्त वेळ झाला आहे, कृपया स्टॉक बदल वेगळा नोंदवा.',
    undoSummary: (qty, unit, sku, loc) => `${qty} ${unit} ${sku} (${loc}) परत घेतले`,
    undoReceipt: (summary) => `परत घेतले: ${summary}`,
    readbackAddWord: 'जोडू का',
    readbackDeductWord: 'कमी करू का',
    readbackUpdateSummary: (sign, qty, unit, baseTotal, baseUnit, sku, loc) =>
      `${sign}${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${loc}`,
    readbackUpdateSpoken: (loc, spaced, unit, sku, baseTotal, baseUnit, action) =>
      `${loc} मध्ये ${spaced} ${unit} ${sku} (${baseTotal} ${baseUnit}) ${action}?`,
    readbackTransferInvalidSku: 'ट्रान्सफरसाठी योग्य वस्तू सापडली नाही.',
    readbackTransferSummary: (qty, unit, baseTotal, baseUnit, sku, src, dst) =>
      `ट्रान्सफर ${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${src} -> ${dst}`,
    readbackTransferSpoken: (src, dst, spaced, unit, sku) =>
      `${src} मधून ${dst} मध्ये ${spaced} ${unit} ${sku} पाठवू का?`,
    readbackUdhaarSummary: (party, total, modes) => `${party}: ${fmtInr(total)} (${modes})`,
    readbackUdhaarSpoken: (party, spacedTotal, breakdown) =>
      `${party} साठी ₹${spacedTotal} (${breakdown}) खात्यात जतन करू का?`,
    readbackReminderSummary: (party, bal) => `WhatsApp आठवण -> ${party} (${fmtInr(bal)} बाकी)`,
    readbackReminderSpoken: (party, spacedBal) =>
      `${party} यांना ₹${spacedBal} चा WhatsApp पेमेंट रिमाइंडर पाठवू का?`,
    validationFormatError: 'दिलेली माहिती योग्य स्वरूपात नाही.',
    confirmationInactive: 'ही खात्री आता सक्रिय नाही, कृपया पुन्हा बोला.',
    confirmation25sExpired: '25 सेकंदांचा वेळ संपला आहे, कृपया पुन्हा खात्री करा.',
    invalidTool: 'ही कृती वैध नाही.',
    genericToolError: 'सध्या विनंती पूर्ण करताना अडचण आली, कृपया पुन्हा प्रयत्न करा.',
    invalidOwnerPin: 'चुकीचा मालक PIN. डेमो PIN: 1234',
    inviteFieldsRequired: 'निमंत्रण कोड आणि मालकाचा फोन किंवा ईमेल दोन्ही टाका.',
    inviteInvalidOrMissing: 'निमंत्रण कोड चुकीचा आहे किंवा सापडला नाही.',
    inviteAlreadyUsed: 'हा निमंत्रण कोड आधीच वापरला गेला आहे.',
    inviteExpired: 'हा निमंत्रण कोड 48 तासांनंतर कालबाह्य झाला आहे.',
    inviteWrongContact: (expected) => `हा निमंत्रण कोड फक्त ${expected} साठी वैध आहे.`,
    excelSummary: (file, skus, stock, sales, parties) =>
      `Excel आयात (${file}): ${skus} वस्तू, ${stock} स्टॉक नोंदी, ${sales} विक्री, ${parties} उधार खाती थेट स्टोअरमध्ये जोडली.`,
    welcomeSeedReceipt: (shop, city) => `VoiceMunim ${shop} (${city}) साठी सज्ज आहे. मालक PIN: 1234 · स्टाफ PIN: 0000.`,
    welcomeInviteReceipt: (shop, plan, code) =>
      `${shop} साठी VoiceMunim सज्ज आहे! प्लान: ${plan} (कोड: ${code}).`,
    paymentModeLabel: (m) => PAYMENT_MODES.mr[m] || m,
  },
  gu: {
    unknownUnit: (valid) => `આ વસ્તુ માટે માત્ર ${valid} એકમ જ માન્ય છે.`,
    unsupportedAction: 'આ ક્રિયા હાલમાં સમર્થિત નથી.',
    ownerPinRequired: 'આ નાણાકીય માહિતી માત્ર માલિક PIN થી જ ખુલે છે.',
    readbackRequired: 'ફેરફાર સેવ કરતા પહેલા કૃપા કરીને ગ્રાહક/માલિકની ખાતરી લો.',
    confirmationWindowExpired: 'ખાતરી કરવાનો 25 સેકન્ડનો સમય પૂરો થઈ ગયો છે, કૃપા કરીને ફરી પ્રયાસ કરો.',
    periodToday: 'આજ',
    periodThisWeek: 'આ અઠવાડિયે',
    periodThisMonth: 'આ મહિને',
    routineEveningLabel: '9:00 PM સાંજ',
    routineMorningLabel: '9:30 AM સવાર',
    routineBriefingMsg: (slot, overdue, topName, topAmt, payables) =>
      `${slot} હિસાબ સારાંશ: ${fmtInr(overdue)} બાકી ઉધાર${topName && topAmt !== null ? ` (${topName} ${fmtInr(topAmt)})` : ''} · આગામી 48 કલાકમાં ${fmtInr(payables)} બિલ ચૂકવવાના છે.`,
    itemNotFound: 'આ વસ્તુ યાદીમાં મળી નથી.',
    partyNotFoundById: 'આ ગ્રાહક કે પાર્ટી ખાતામાં મળી નથી.',
    partyNotFoundByName: (q) => `${q} નામથી કોઈ પાર્ટી મળી નથી.`,
    multipleParties: (names) => `કૃપા કરીને જણાવો કઈ પાર્ટી — ${names}?`,
    locationNotFound: 'આ શાખા દુકાનની યાદીમાં મળી નથી.',
    duplicateWrite: (qty, unit, sec) => `${qty} ${unit} હમણાં જ ${sec} સેકન્ડ પહેલાં ઉમેર્યું હતું — ફરી એકવાર ઉમેરું?`,
    insufficientStock: (loc, avail, unit) => `${loc} માં માત્ર ${avail} ${unit} ઉપલબ્ધ છે.`,
    stockReceiptFull: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim અપડેટ: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · નવું કુલ: ${total} ${bUnit}. પાછું લેવા માટે 5 મિનિટમાં UNDO લખો.`,
    stockReceiptShort: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim અપડેટ: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · નવું કુલ: ${total} ${bUnit}.`,
    differentBranchesRequired: 'મોકલનાર અને મેળવનાર શાખા અલગ હોવી જોઈએ.',
    transferInsufficientHint: (alt, avail, unit) => ` પરંતુ ${alt} માં ${avail} ${unit} છે — શું ${alt} થી મોકલું?`,
    transferInsufficient: (src, qty, unit, hint) => `${src} માં માત્ર ${qty} ${unit} બાકી છે.${hint}`,
    transferReceipt: (qty, rUnit, item, src, srcQty, dst, dstQty) =>
      `VoiceMunim ટ્રાન્સફર: ${qty} ${rUnit} | ${item} · ${src} (${srcQty}) -> ${dst} (${dstQty}).`,
    udhaarReceipt: (party, breakdown, bal) => `ઉધાર અપડેટ | ${party}: ${breakdown}. બાકી રકમ: ${fmtInr(bal)}.`,
    whatsappReminder: (party, bal, shop) =>
      `નમસ્તે ${party}, તમારું ${fmtInr(bal)} પેમેન્ટ બાકી છે. કૃપા કરીને જલ્દી જમા કરાવો. - ${shop} (VoiceMunim)`,
    nothingToUndo: 'પાછું લેવા માટે કોઈ તાજેતરની નોંધ મળી નથી.',
    undoExpired: '5 મિનિટથી વધુ સમય થઈ ગયો છે, હવે કૃપા કરીને સ્ટોક ફેરફાર અલગથી નોંધો.',
    undoSummary: (qty, unit, sku, loc) => `${qty} ${unit} ${sku} (${loc}) પાછું લીધું`,
    undoReceipt: (summary) => `પાછું લીધું: ${summary}`,
    readbackAddWord: 'ઉમેરું',
    readbackDeductWord: 'ઘટાડું',
    readbackUpdateSummary: (sign, qty, unit, baseTotal, baseUnit, sku, loc) =>
      `${sign}${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${loc}`,
    readbackUpdateSpoken: (loc, spaced, unit, sku, baseTotal, baseUnit, action) =>
      `${loc} માં ${spaced} ${unit} ${sku} (${baseTotal} ${baseUnit}) ${action}?`,
    readbackTransferInvalidSku: 'ટ્રાન્સફર માટે યોગ્ય વસ્તુ મળી નથી.',
    readbackTransferSummary: (qty, unit, baseTotal, baseUnit, sku, src, dst) =>
      `ટ્રાન્સફર ${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${src} -> ${dst}`,
    readbackTransferSpoken: (src, dst, spaced, unit, sku) =>
      `${src} થી ${dst} માં ${spaced} ${unit} ${sku} મોકલું?`,
    readbackUdhaarSummary: (party, total, modes) => `${party}: ${fmtInr(total)} (${modes})`,
    readbackUdhaarSpoken: (party, spacedTotal, breakdown) =>
      `${party} માટે ₹${spacedTotal} (${breakdown}) ખાતામાં સેવ કરું?`,
    readbackReminderSummary: (party, bal) => `WhatsApp રિમાઇન્ડર -> ${party} (${fmtInr(bal)} બાકી)`,
    readbackReminderSpoken: (party, spacedBal) =>
      `${party} ને ₹${spacedBal} નો WhatsApp રિમાઇન્ડર મોકલું?`,
    validationFormatError: 'માહિતી યોગ્ય ફોર્મેટમાં નથી.',
    confirmationInactive: 'આ ખાતરી હવે સક્રિય નથી, કૃપા કરીને ફરીથી બોલો.',
    confirmation25sExpired: '25 સેકન્ડનો સમય પૂરો થઈ ગયો, કૃપા કરીને ફરી ખાતરી કરો.',
    invalidTool: 'આ ક્રિયા માન્ય નથી.',
    genericToolError: 'વિનંતી પૂર્ણ કરવામાં મુશ્કેલી આવી, કૃપા કરીને ફરી પ્રયાસ કરો.',
    invalidOwnerPin: 'ખોટો માલિક PIN. ડેમો PIN: 1234',
    inviteFieldsRequired: 'આમંત્રણ કોડ અને માલિકનો ફોન અથવા ઈમેલ બંને દાખલ કરો.',
    inviteInvalidOrMissing: 'આમંત્રણ કોડ ખોટો છે અથવા મળ્યો નથી.',
    inviteAlreadyUsed: 'આ આમંત્રણ કોડ પહેલાથી જ વપરાઈ ગયો છે.',
    inviteExpired: 'આ આમંત્રણ કોડ 48 કલાક પછી સમાપ્ત થઈ ગયો છે.',
    inviteWrongContact: (expected) => `આ આમંત્રણ કોડ માત્ર ${expected} માટે જ માન્ય છે.`,
    excelSummary: (file, skus, stock, sales, parties) =>
      `Excel આયાત (${file}): ${skus} વસ્તુઓ, ${stock} સ્ટોક, ${sales} વેચાણ, ${parties} ઉધાર ખાતા લાઈવ સ્ટોરમાં ઉમેરાયા.`,
    welcomeSeedReceipt: (shop, city) => `VoiceMunim ${shop} (${city}) માટે તૈયાર છે. માલિક PIN: 1234 · સ્ટાફ PIN: 0000.`,
    welcomeInviteReceipt: (shop, plan, code) =>
      `${shop} માટે VoiceMunim તૈયાર છે! પ્લાન: ${plan} (કોડ: ${code}).`,
    paymentModeLabel: (m) => PAYMENT_MODES.gu[m] || m,
  },
  te: {
    unknownUnit: (valid) => `ఈ వస్తువుకు కేవలం ${valid} యూనిట్ మాత్రమే చెల్లుతుంది.`,
    unsupportedAction: 'ఈ చర్యకు ప్రస్తుతం మద్దతు లేదు.',
    ownerPinRequired: 'ఈ ఆర్థిక వివరాలు యజమాని PIN తో మాత్రమే తెరుచుకుంటాయి.',
    readbackRequired: 'మార్పు సేవ్ చేసే ముందు దయచేసి నిర్ధారణ తీసుకోండి.',
    confirmationWindowExpired: 'నిర్ధారించే 25 సెకన్ల సమయం ముగిసింది, దయచేసి మళ్లీ ప్రయత్నించండి.',
    periodToday: 'ఈరోజు',
    periodThisWeek: 'ఈ వారం',
    periodThisMonth: 'ఈ నెల',
    routineEveningLabel: '9:00 PM సాయంత్రం',
    routineMorningLabel: '9:30 AM ఉదయం',
    routineBriefingMsg: (slot, overdue, topName, topAmt, payables) =>
      `${slot} ఖాతా సారాంశం: ${fmtInr(overdue)} బకాయి ఉధార్${topName && topAmt !== null ? ` (${topName} ${fmtInr(topAmt)})` : ''} · రాబోయే 48 గంటల్లో ${fmtInr(payables)} బిల్లులు చెల్లించాలి.`,
    itemNotFound: 'ఈ వస్తువు జాబితాలో దొరకలేదు.',
    partyNotFoundById: 'ఈ కస్టమర్ లేదా పార్టీ ఖాతాలో లేదు.',
    partyNotFoundByName: (q) => `${q} పేరుతో ఏ పార్టీ దొరకలేదు.`,
    multipleParties: (names) => `వీటిలో ఏ పార్టీ కావాలో చెప్పండి — ${names}?`,
    locationNotFound: 'ఈ బ్రాంచ్ దుకాణం జాబితాలో లేదు.',
    duplicateWrite: (qty, unit, sec) => `${qty} ${unit} ఇప్పుడే ${sec} సెకన్ల క్రితం జోడించాము — మళ్లీ జోడించాలా?`,
    insufficientStock: (loc, avail, unit) => `${loc} లో కేవలం ${avail} ${unit} మాత్రమే ఉన్నాయి.`,
    stockReceiptFull: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim అప్‌డేట్: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · కొత్త మొత్తం: ${total} ${bUnit}. వెనక్కి తీసుకోవడానికి 5 నిమిషాల్లో UNDO రాయండి.`,
    stockReceiptShort: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim అప్‌డేట్: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · కొత్త మొత్తం: ${total} ${bUnit}.`,
    differentBranchesRequired: 'పంపే బ్రాంచ్ మరియు పొందే బ్రాంచ్ వేర్వేరుగా ఉండాలి.',
    transferInsufficientHint: (alt, avail, unit) => ` కానీ ${alt} లో ${avail} ${unit} ఉన్నాయి — ${alt} నుండి పంపాలా?`,
    transferInsufficient: (src, qty, unit, hint) => `${src} లో కేవలం ${qty} ${unit} మాత్రమే ఉన్నాయి.${hint}`,
    transferReceipt: (qty, rUnit, item, src, srcQty, dst, dstQty) =>
      `VoiceMunim బదిలీ: ${qty} ${rUnit} | ${item} · ${src} (${srcQty}) -> ${dst} (${dstQty}).`,
    udhaarReceipt: (party, breakdown, bal) => `ఉధార్ అప్‌డేట్ | ${party}: ${breakdown}. మిగిలిన బకాయి: ${fmtInr(bal)}.`,
    whatsappReminder: (party, bal, shop) =>
      `నమస్కారం ${party}, మీ ${fmtInr(bal)} బకాయి ఉంది. దయచేసి త్వరగా చెల్లించండి. - ${shop} (VoiceMunim)`,
    nothingToUndo: 'వెనక్కి తీసుకోవడానికి ఇటీవలి మార్పు ఏదీ లేదు.',
    undoExpired: '5 నిమిషాలు దాటిపోయింది, దయచేసి స్టాక్ మార్పును విడిగా నమోదు చేయండి.',
    undoSummary: (qty, unit, sku, loc) => `${qty} ${unit} ${sku} (${loc}) వెనక్కి తీసుకోబడింది`,
    undoReceipt: (summary) => `వెనక్కి తీసుకోబడింది: ${summary}`,
    readbackAddWord: 'జోడించాలా',
    readbackDeductWord: 'తగ్గించాలా',
    readbackUpdateSummary: (sign, qty, unit, baseTotal, baseUnit, sku, loc) =>
      `${sign}${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${loc}`,
    readbackUpdateSpoken: (loc, spaced, unit, sku, baseTotal, baseUnit, action) =>
      `${loc} లో ${spaced} ${unit} ${sku} (${baseTotal} ${baseUnit}) ${action}?`,
    readbackTransferInvalidSku: 'బదిలీకి సరైన వస్తువు దొరకలేదు.',
    readbackTransferSummary: (qty, unit, baseTotal, baseUnit, sku, src, dst) =>
      `బదిలీ ${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${src} -> ${dst}`,
    readbackTransferSpoken: (src, dst, spaced, unit, sku) =>
      `${src} నుండి ${dst} కు ${spaced} ${unit} ${sku} పంపాలా?`,
    readbackUdhaarSummary: (party, total, modes) => `${party}: ${fmtInr(total)} (${modes})`,
    readbackUdhaarSpoken: (party, spacedTotal, breakdown) =>
      `${party} కోసం ₹${spacedTotal} (${breakdown}) ఖాతాలో సేవ్ చేయాలా?`,
    readbackReminderSummary: (party, bal) => `WhatsApp రిమైండర్ -> ${party} (${fmtInr(bal)} బకాయి)`,
    readbackReminderSpoken: (party, spacedBal) =>
      `${party} కు ₹${spacedBal} WhatsApp చెల్లింపు రిమైండర్ పంపాలా?`,
    validationFormatError: 'ఇచ్చిన వివరాలు సరైన ఫార్మాట్‌లో లేవు.',
    confirmationInactive: 'ఈ నిర్ధారణ ఇప్పుడు యాక్టివ్‌గా లేదు, దయచేసి మళ్లీ చెప్పండి.',
    confirmation25sExpired: '25 సెకన్ల సమయం ముగిసింది, దయచేసి మళ్లీ నిర్ధారించండి.',
    invalidTool: 'ఈ చర్య చెల్లుబాటు కాదు.',
    genericToolError: 'ప్రస్తుతం అభ్యర్థన పూర్తి చేయడంలో సమస్య వచ్చింది, దయచేసి మళ్లీ ప్రయత్నించండి.',
    invalidOwnerPin: 'తప్పు యజమాని PIN. డెమో PIN: 1234',
    inviteFieldsRequired: 'ఆహ్వాన కోడ్ మరియు యజమాని ఫోన్ లేదా ఇమెయిల్ రెండూ నమోదు చేయండి.',
    inviteInvalidOrMissing: 'ఆహ్వాన కోడ్ తప్పుగా ఉంది లేదా దొరకలేదు.',
    inviteAlreadyUsed: 'ఈ ఆహ్వాన కోడ్ ఇప్పటికే ఉపయోగించబడింది.',
    inviteExpired: 'ఈ ఆహ్వాన కోడ్ 48 గంటల తర్వాత గడువు ముగిసింది.',
    inviteWrongContact: (expected) => `ఈ ఆహ్వాన కోడ్ కేవలం ${expected} కు మాత్రమే చెల్లుతుంది.`,
    excelSummary: (file, skus, stock, sales, parties) =>
      `Excel దిగుమతి (${file}): ${skus} వస్తువులు, ${stock} స్టాక్ వరుసలు, ${sales} అమ్మకాలు, ${parties} ఉధార్ ఖాతాలు లైవ్ స్టోర్‌లో చేర్చబడ్డాయి.`,
    welcomeSeedReceipt: (shop, city) => `VoiceMunim ${shop} (${city}) కోసం సిద్ధంగా ఉంది. యజమాని PIN: 1234 · స్టాఫ్ PIN: 0000.`,
    welcomeInviteReceipt: (shop, plan, code) =>
      `${shop} కోసం VoiceMunim సిద్ధంగా ఉంది! ప్లాన్: ${plan} (కోడ్: ${code}).`,
    paymentModeLabel: (m) => PAYMENT_MODES.te[m] || m,
  },
  kn: {
    unknownUnit: (valid) => `ಈ ವಸ್ತುವಿಗೆ ಕೇವಲ ${valid} ಘಟಕ ಮಾತ್ರ ಮಾನ್ಯವಾಗಿದೆ.`,
    unsupportedAction: 'ಈ ಕ್ರಿಯೆಗೆ ಪ್ರಸ್ತುತ ಬೆಂಬಲವಿಲ್ಲ.',
    ownerPinRequired: 'ಈ ಹಣಕಾಸು ವಿವರಗಳು ಮಾಲೀಕ PIN ನಿಂದ ಮಾತ್ರ ತೆರೆಯುತ್ತವೆ.',
    readbackRequired: 'ಬದಲಾವಣೆ ಉಳಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.',
    confirmationWindowExpired: 'ಖಚಿತಪಡಿಸುವ 25 ಸೆಕೆಂಡುಗಳ ಸಮಯ ಮುಗಿದಿದೆ, ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    periodToday: 'ಇಂದು',
    periodThisWeek: 'ಈ ವಾರ',
    periodThisMonth: 'ಈ ತಿಂಗಳು',
    routineEveningLabel: '9:00 PM ಸಂಜೆ',
    routineMorningLabel: '9:30 AM ಬೆಳಿಗ್ಗೆ',
    routineBriefingMsg: (slot, overdue, topName, topAmt, payables) =>
      `${slot} ಲೆಕ್ಕ ಸಾರಾಂಶ: ${fmtInr(overdue)} ಬಾಕಿ ಉಧಾರ್${topName && topAmt !== null ? ` (${topName} ${fmtInr(topAmt)})` : ''} · ಮುಂದಿನ 48 ಗಂಟೆಗಳಲ್ಲಿ ${fmtInr(payables)} ಬಿಲ್ ಪಾವತಿಸಬೇಕು.`,
    itemNotFound: 'ಈ ವಸ್ತು ಪಟ್ಟಿಯಲ್ಲಿ ಕಂಡುಬಂದಿಲ್ಲ.',
    partyNotFoundById: 'ಈ ಗ್ರಾಹಕ ಅಥವಾ ಪಾರ್ಟಿ ಖಾತೆಯಲ್ಲಿ ಕಂಡುಬಂದಿಲ್ಲ.',
    partyNotFoundByName: (q) => `${q} ಹೆಸರಿನಲ್ಲಿ ಯಾವುದೇ ಪಾರ್ಟಿ ಸಿಗಲಿಲ್ಲ.`,
    multipleParties: (names) => `ಇವುಗಳಲ್ಲಿ ಯಾವ ಪಾರ್ಟಿ — ${names}?`,
    locationNotFound: 'ಈ ಶಾಖೆ ಅಂಗಡಿ ಪಟ್ಟಿಯಲ್ಲಿ ಸಿಗಲಿಲ್ಲ.',
    duplicateWrite: (qty, unit, sec) => `${qty} ${unit} ಈಗತಾನೆ ${sec} ಸೆಕೆಂಡುಗಳ ಹಿಂದೆ ಸೇರಿಸಲಾಗಿದೆ — ಮತ್ತೊಮ್ಮೆ ಸೇರಿಸಲೇ?`,
    insufficientStock: (loc, avail, unit) => `${loc} ನಲ್ಲಿ ಕೇವಲ ${avail} ${unit} ಮಾತ್ರ ಲಭ್ಯವಿದೆ.`,
    stockReceiptFull: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim ಅಪ್‌ಡೇಟ್: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · ಹೊಸ ಒಟ್ಟು: ${total} ${bUnit}. ಹಿಂಪಡೆಯಲು 5 ನಿಮಿಷಗಳಲ್ಲಿ UNDO ಬರೆಯಿರಿ.`,
    stockReceiptShort: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim ಅಪ್‌ಡೇಟ್: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · ಹೊಸ ಒಟ್ಟು: ${total} ${bUnit}.`,
    differentBranchesRequired: 'ಕಳುಹಿಸುವ ಮತ್ತು ಪಡೆಯುವ ಶಾಖೆಗಳು ಬೇರೆ ಬೇರೆಯಾಗಿರಬೇಕು.',
    transferInsufficientHint: (alt, avail, unit) => ` ಆದರೆ ${alt} ನಲ್ಲಿ ${avail} ${unit} ಇವೆ — ${alt} ನಿಂದ ಕಳುಹಿಸಲೇ?`,
    transferInsufficient: (src, qty, unit, hint) => `${src} ನಲ್ಲಿ ಕೇವಲ ${qty} ${unit} ಮಾತ್ರ ಉಳಿದಿವೆ.${hint}`,
    transferReceipt: (qty, rUnit, item, src, srcQty, dst, dstQty) =>
      `VoiceMunim ವರ್ಗಾವಣೆ: ${qty} ${rUnit} | ${item} · ${src} (${srcQty}) -> ${dst} (${dstQty}).`,
    udhaarReceipt: (party, breakdown, bal) => `ಉಧಾರ್ ಅಪ್‌ಡೇಟ್ | ${party}: ${breakdown}. ಉಳಿದ ಬಾಕಿ: ${fmtInr(bal)}.`,
    whatsappReminder: (party, bal, shop) =>
      `ನಮಸ್ಕಾರ ${party}, ನಿಮ್ಮ ${fmtInr(bal)} ಪಾವತಿ ಬಾಕಿ ಇದೆ. ದಯವಿಟ್ಟು ಬೇಗ ಪಾವತಿಸಿ. - ${shop} (VoiceMunim)`,
    nothingToUndo: 'ಹಿಂಪಡೆಯಲು ಇತ್ತೀಚಿನ ಯಾವುದೇ ದಾಖಲೆ ಕಂಡುಬಂದಿಲ್ಲ.',
    undoExpired: '5 ನಿಮಿಷಗಳು ಮೀರಿದೆ, ದಯವಿಟ್ಟು ಸ್ಟಾಕ್ ಬದಲಾವಣೆಯನ್ನು ಪ್ರತ್ಯೇಕವಾಗಿ ನಮೂದಿಸಿ.',
    undoSummary: (qty, unit, sku, loc) => `${qty} ${unit} ${sku} (${loc}) ಹಿಂಪಡೆಯಲಾಗಿದೆ`,
    undoReceipt: (summary) => `ಹಿಂಪಡೆಯಲಾಗಿದೆ: ${summary}`,
    readbackAddWord: 'ಸೇರಿಸಲೇ',
    readbackDeductWord: 'ಕಳೆಯಲೇ',
    readbackUpdateSummary: (sign, qty, unit, baseTotal, baseUnit, sku, loc) =>
      `${sign}${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${loc}`,
    readbackUpdateSpoken: (loc, spaced, unit, sku, baseTotal, baseUnit, action) =>
      `${loc} ನಲ್ಲಿ ${spaced} ${unit} ${sku} (${baseTotal} ${baseUnit}) ${action}?`,
    readbackTransferInvalidSku: 'ವರ್ಗಾವಣೆಗೆ ಸರಿಯಾದ ವಸ್ತು ಸಿಗಲಿಲ್ಲ.',
    readbackTransferSummary: (qty, unit, baseTotal, baseUnit, sku, src, dst) =>
      `ವರ್ಗಾವಣೆ ${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${src} -> ${dst}`,
    readbackTransferSpoken: (src, dst, spaced, unit, sku) =>
      `${src} ನಿಂದ ${dst} ಗೆ ${spaced} ${unit} ${sku} ಕಳುಹಿಸಲೇ?`,
    readbackUdhaarSummary: (party, total, modes) => `${party}: ${fmtInr(total)} (${modes})`,
    readbackUdhaarSpoken: (party, spacedTotal, breakdown) =>
      `${party} ಗಾಗಿ ₹${spacedTotal} (${breakdown}) ಖಾತೆಯಲ್ಲಿ ಉಳಿಸಲೇ?`,
    readbackReminderSummary: (party, bal) => `WhatsApp ಜ್ಞಾಪನೆ -> ${party} (${fmtInr(bal)} ಬಾಕಿ)`,
    readbackReminderSpoken: (party, spacedBal) =>
      `${party} ಗೆ ₹${spacedBal} WhatsApp ಪಾವತಿ ಜ್ಞಾಪನೆ ಕಳುಹಿಸಲೇ?`,
    validationFormatError: 'ಮಾಹಿತಿ ಸರಿಯಾದ ರೂಪದಲ್ಲಿಲ್ಲ.',
    confirmationInactive: 'ಈ ದೃಢೀಕರಣ ಈಗ ಸಕ್ರಿಯವಾಗಿಲ್ಲ, ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಿ.',
    confirmation25sExpired: '25 ಸೆಕೆಂಡುಗಳ ಸಮಯ ಮುಗಿದಿದೆ, ದಯವಿಟ್ಟು ಮತ್ತೆ ದೃಢೀಕರಿಸಿ.',
    invalidTool: 'ಈ ಕ್ರಿಯೆ ಮಾನ್ಯವಾಗಿಲ್ಲ.',
    genericToolError: 'ವಿನಂತಿ ಪೂರ್ಣಗೊಳಿಸಲು ಸಮಸ್ಯೆ ಉಂಟಾಯಿತು, ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    invalidOwnerPin: 'ತಪ್ಪಾದ ಮಾಲೀಕ PIN. ಡೆಮೊ PIN: 1234',
    inviteFieldsRequired: 'ಆಹ್ವಾನ ಕೋಡ್ ಮತ್ತು ಮಾಲೀಕರ ಫೋನ್ ಅಥವಾ ಇಮೇಲ್ ಎರಡನ್ನೂ ನಮೂದಿಸಿ.',
    inviteInvalidOrMissing: 'ಆಹ್ವಾನ ಕೋಡ್ ತಪ್ಪಾಗಿದೆ ಅಥವಾ ಸಿಗಲಿಲ್ಲ.',
    inviteAlreadyUsed: 'ಈ ಆಹ್ವಾನ ಕೋಡ್ ಈಗಾಗಲೇ ಬಳಸಲಾಗಿದೆ.',
    inviteExpired: 'ಈ ಆಹ್ವಾನ ಕೋಡ್ 48 ಗಂಟೆಗಳ ನಂತರ ಅವಧಿ ಮೀರಿದೆ.',
    inviteWrongContact: (expected) => `ಈ ಆಹ್ವಾನ ಕೋಡ್ ಕೇವಲ ${expected} ಗಾಗಿ ಮಾತ್ರ ಮಾನ್ಯವಾಗಿದೆ.`,
    excelSummary: (file, skus, stock, sales, parties) =>
      `Excel ಆಮದು (${file}): ${skus} ವಸ್ತುಗಳು, ${stock} ಸ್ಟಾಕ್ ಸಾಲುಗಳು, ${sales} ಮಾರಾಟ, ${parties} ಉಧಾರ್ ಖಾತೆಗಳು ಲೈವ್ ಸ್ಟೋರ್‌ಗೆ ಸೇರಿವೆ.`,
    welcomeSeedReceipt: (shop, city) => `VoiceMunim ${shop} (${city}) ಗಾಗಿ ಸಿದ್ಧವಾಗಿದೆ. ಮಾಲೀಕ PIN: 1234 · ಸಿಬ್ಬಂದಿ PIN: 0000.`,
    welcomeInviteReceipt: (shop, plan, code) =>
      `${shop} ಗಾಗಿ VoiceMunim ಸಿದ್ಧವಾಗಿದೆ! ಪ್ಲಾನ್: ${plan} (ಕೋಡ್: ${code}).`,
    paymentModeLabel: (m) => PAYMENT_MODES.kn[m] || m,
  },
  bn: {
    unknownUnit: (valid) => `এই পণ্যের জন্য শুধুমাত্র ${valid} একক বৈধ।`,
    unsupportedAction: 'এই কাজটি বর্তমানে সমর্থিত নয়।',
    ownerPinRequired: 'এই আর্থিক তথ্য শুধুমাত্র মালিকের PIN দিয়ে দেখা যায়।',
    readbackRequired: 'পরিবর্তন সেভ করার আগে অনুগ্রহ করে নিশ্চিত করুন।',
    confirmationWindowExpired: 'নিশ্চিত করার 25 সেকেন্ড সময় শেষ হয়েছে, অনুগ্রহ করে আবার চেষ্টা করুন।',
    periodToday: 'আজ',
    periodThisWeek: 'এই সপ্তাহে',
    periodThisMonth: 'এই মাসে',
    routineEveningLabel: '9:00 PM সন্ধ্যা',
    routineMorningLabel: '9:30 AM সকাল',
    routineBriefingMsg: (slot, overdue, topName, topAmt, payables) =>
      `${slot} হিসাব সারাংশ: ${fmtInr(overdue)} বকেয়া উধার${topName && topAmt !== null ? ` (${topName} ${fmtInr(topAmt)})` : ''} · আগামী 48 ঘণ্টায় ${fmtInr(payables)} বিল বাকি।`,
    itemNotFound: 'এই পণ্যটি তালিকায় পাওয়া যায়নি।',
    partyNotFoundById: 'এই গ্রাহক বা পার্টি অ্যাকাউন্টে পাওয়া যায়নি।',
    partyNotFoundByName: (q) => `${q} নামে কোনো পার্টি পাওয়া যায়নি।`,
    multipleParties: (names) => `কোন পার্টি সেটি বলুন — ${names}?`,
    locationNotFound: 'এই শাখা দোকানের তালিকায় পাওয়া যায়নি।',
    duplicateWrite: (qty, unit, sec) => `${qty} ${unit} মাত্র ${sec} সেকেন্ড আগে যোগ হয়েছে — আবার যোগ করব?`,
    insufficientStock: (loc, avail, unit) => `${loc}-এ মাত্র ${avail} ${unit} মজুত আছে।`,
    stockReceiptFull: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim আপডেট: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · নতুন মোট: ${total} ${bUnit}। ফেরত নিতে 5 মিনিটের মধ্যে UNDO লিখুন।`,
    stockReceiptShort: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim আপডেট: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · নতুন মোট: ${total} ${bUnit}।`,
    differentBranchesRequired: 'প্রেরক এবং প্রাপক শাখা আলাদা হতে হবে।',
    transferInsufficientHint: (alt, avail, unit) => ` তবে ${alt}-এ ${avail} ${unit} আছে — ${alt} থেকে পাঠাব?`,
    transferInsufficient: (src, qty, unit, hint) => `${src}-এ মাত্র ${qty} ${unit} বাকি আছে।${hint}`,
    transferReceipt: (qty, rUnit, item, src, srcQty, dst, dstQty) =>
      `VoiceMunim ট্রান্সফার: ${qty} ${rUnit} | ${item} · ${src} (${srcQty}) -> ${dst} (${dstQty})।`,
    udhaarReceipt: (party, breakdown, bal) => `উধার আপডেট | ${party}: ${breakdown}। বাকি বকেয়া: ${fmtInr(bal)}।`,
    whatsappReminder: (party, bal, shop) =>
      `নমস্কার ${party}, আপনার ${fmtInr(bal)} পেমেন্ট বাকি আছে। অনুগ্রহ করে দ্রুত পরিশোধ করুন। - ${shop} (VoiceMunim)`,
    nothingToUndo: 'ফেরত নেওয়ার মতো সাম্প্রতিক কোনো এন্ট্রি পাওয়া যায়নি।',
    undoExpired: '5 মিনিটের বেশি হয়ে গেছে, এখন অনুগ্রহ করে আলাদাভাবে স্টক পরিবর্তন করুন।',
    undoSummary: (qty, unit, sku, loc) => `${qty} ${unit} ${sku} (${loc}) ফেরত নেওয়া হয়েছে`,
    undoReceipt: (summary) => `ফেরত নেওয়া হয়েছে: ${summary}`,
    readbackAddWord: 'যোগ করব',
    readbackDeductWord: 'বাদ দেব',
    readbackUpdateSummary: (sign, qty, unit, baseTotal, baseUnit, sku, loc) =>
      `${sign}${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${loc}`,
    readbackUpdateSpoken: (loc, spaced, unit, sku, baseTotal, baseUnit, action) =>
      `${loc}-এ ${spaced} ${unit} ${sku} (${baseTotal} ${baseUnit}) ${action}?`,
    readbackTransferInvalidSku: 'ট্রান্সফারের জন্য সঠিক পণ্য পাওয়া যায়নি।',
    readbackTransferSummary: (qty, unit, baseTotal, baseUnit, sku, src, dst) =>
      `ট্রান্সফার ${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${src} -> ${dst}`,
    readbackTransferSpoken: (src, dst, spaced, unit, sku) =>
      `${src} থেকে ${dst}-এ ${spaced} ${unit} ${sku} পাঠাব?`,
    readbackUdhaarSummary: (party, total, modes) => `${party}: ${fmtInr(total)} (${modes})`,
    readbackUdhaarSpoken: (party, spacedTotal, breakdown) =>
      `${party}-এর জন্য ₹${spacedTotal} (${breakdown}) খাতায় সেভ করব?`,
    readbackReminderSummary: (party, bal) => `WhatsApp রিমাইন্ডার -> ${party} (${fmtInr(bal)} বাকি)`,
    readbackReminderSpoken: (party, spacedBal) =>
      `${party}-কে ₹${spacedBal}-এর WhatsApp পেমেন্ট রিমাইন্ডার পাঠাব?`,
    validationFormatError: 'তথ্য সঠিক ফরম্যাটে নেই।',
    confirmationInactive: 'এই নিশ্চিতকরণ এখন সক্রিয় নেই, অনুগ্রহ করে আবার বলুন।',
    confirmation25sExpired: '25 সেকেন্ড সময় শেষ হয়েছে, অনুগ্রহ করে আবার নিশ্চিত করুন।',
    invalidTool: 'এই কাজটি বৈধ নয়।',
    genericToolError: 'অনুরোধ সম্পন্ন করতে সমস্যা হয়েছে, অনুগ্রহ করে আবার চেষ্টা করুন।',
    invalidOwnerPin: 'ভুল মালিক PIN। ডেমো PIN: 1234',
    inviteFieldsRequired: 'আমন্ত্রণ কোড এবং মালিকের ফোন বা ইমেল উভয়ই লিখুন।',
    inviteInvalidOrMissing: 'আমন্ত্রণ কোড ভুল বা পাওয়া যায়নি।',
    inviteAlreadyUsed: 'এই আমন্ত্রণ কোড ইতিমধ্যেই ব্যবহৃত হয়েছে।',
    inviteExpired: 'এই আমন্ত্রণ কোড 48 ঘণ্টা পর মেয়াদ শেষ হয়েছে।',
    inviteWrongContact: (expected) => `এই আমন্ত্রণ কোড শুধুমাত্র ${expected}-এর জন্য বৈধ।`,
    excelSummary: (file, skus, stock, sales, parties) =>
      `Excel আমদানি (${file}): ${skus} পণ্য, ${stock} স্টক, ${sales} বিক্রি, ${parties} উধার খাতা লাইভ স্টোরে যুক্ত হয়েছে।`,
    welcomeSeedReceipt: (shop, city) => `VoiceMunim ${shop} (${city})-এর জন্য প্রস্তুত। মালিক PIN: 1234 · স্টাফ PIN: 0000।`,
    welcomeInviteReceipt: (shop, plan, code) =>
      `${shop}-এর জন্য VoiceMunim প্রস্তুত! প্ল্যান: ${plan} (কোড: ${code})।`,
    paymentModeLabel: (m) => PAYMENT_MODES.bn[m] || m,
  },
  ta: {
    unknownUnit: (valid) => `இந்தப் பொருளுக்கு ${valid} அலகு மட்டுமே செல்லுபடியாகும்.`,
    unsupportedAction: 'இந்தச் செயல் தற்போது ஆதரிக்கப்படவில்லை.',
    ownerPinRequired: 'இந்த நிதி விவரங்கள் உரிமையாளர் PIN மூலம் மட்டுமே திறக்கப்படும்.',
    readbackRequired: 'மாற்றத்தைச் சேமிப்பதற்கு முன் உறுதிப்படுத்தவும்.',
    confirmationWindowExpired: 'உறுதிப்படுத்தும் 25 வினாடி நேரம் முடிந்தது, மீண்டும் முயற்சிக்கவும்.',
    periodToday: 'இன்று',
    periodThisWeek: 'இந்த வாரம்',
    periodThisMonth: 'இந்த மாதம்',
    routineEveningLabel: '9:00 PM மாலை',
    routineMorningLabel: '9:30 AM காலை',
    routineBriefingMsg: (slot, overdue, topName, topAmt, payables) =>
      `${slot} கணக்கு சுருக்கம்: ${fmtInr(overdue)} நிலுவை கடன்${topName && topAmt !== null ? ` (${topName} ${fmtInr(topAmt)})` : ''} · அடுத்த 48 மணி நேரத்தில் ${fmtInr(payables)} பில்கள் செலுத்த வேண்டும்.`,
    itemNotFound: 'இந்தப் பொருள் பட்டியலில் இல்லை.',
    partyNotFoundById: 'இந்த வாடிக்கையாளர் கணக்கில் இல்லை.',
    partyNotFoundByName: (q) => `${q} என்ற பெயரில் வாடிக்கையாளர் இல்லை.`,
    multipleParties: (names) => `இவர்களில் எந்த வாடிக்கையாளர் — ${names}?`,
    locationNotFound: 'இந்தக் கிளை கடைப் பட்டியலில் இல்லை.',
    duplicateWrite: (qty, unit, sec) => `${qty} ${unit} இப்போதுதான் ${sec} வினாடிகளுக்கு முன் சேர்க்கப்பட்டது — மீண்டும் சேர்க்கட்டுமா?`,
    insufficientStock: (loc, avail, unit) => `${loc} இல் ${avail} ${unit} மட்டுமே உள்ளன.`,
    stockReceiptFull: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim புதுப்பிப்பு: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · புதிய மொத்தம்: ${total} ${bUnit}. திரும்பப் பெற 5 நிமிடத்தில் UNDO என அனுப்பவும்.`,
    stockReceiptShort: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim புதுப்பிப்பு: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} · ${loc} · புதிய மொத்தம்: ${total} ${bUnit}.`,
    differentBranchesRequired: 'அனுப்பும் மற்றும் பெறும் கிளைகள் வெவ்வேறாக இருக்க வேண்டும்.',
    transferInsufficientHint: (alt, avail, unit) => ` ஆனால் ${alt} இல் ${avail} ${unit} உள்ளன — ${alt} இலிருந்து அனுப்பவா?`,
    transferInsufficient: (src, qty, unit, hint) => `${src} இல் ${qty} ${unit} மட்டுமே உள்ளன.${hint}`,
    transferReceipt: (qty, rUnit, item, src, srcQty, dst, dstQty) =>
      `VoiceMunim மாற்றம்: ${qty} ${rUnit} | ${item} · ${src} (${srcQty}) -> ${dst} (${dstQty}).`,
    udhaarReceipt: (party, breakdown, bal) => `கடன் புதுப்பிப்பு | ${party}: ${breakdown}. மீதி நிலுவை: ${fmtInr(bal)}.`,
    whatsappReminder: (party, bal, shop) =>
      `வணக்கம் ${party}, உங்கள் ${fmtInr(bal)} நிலுவையில் உள்ளது. தயவுசெய்து விரைவில் செலுத்தவும். - ${shop} (VoiceMunim)`,
    nothingToUndo: 'திரும்பப் பெற சமீபத்திய பதிவு எதுவும் இல்லை.',
    undoExpired: '5 நிமிடங்கள் கடந்துவிட்டன, தயவுசெய்து கைமுறையாக சரிசெய்யவும்.',
    undoSummary: (qty, unit, sku, loc) => `${qty} ${unit} ${sku} (${loc}) திரும்பப் பெறப்பட்டது`,
    undoReceipt: (summary) => `திரும்பப் பெறப்பட்டது: ${summary}`,
    readbackAddWord: 'சேர்க்கட்டுமா',
    readbackDeductWord: 'குறைக்கட்டுமா',
    readbackUpdateSummary: (sign, qty, unit, baseTotal, baseUnit, sku, loc) =>
      `${sign}${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${loc}`,
    readbackUpdateSpoken: (loc, spaced, unit, sku, baseTotal, baseUnit, action) =>
      `${loc} இல் ${spaced} ${unit} ${sku} (${baseTotal} ${baseUnit}) ${action}?`,
    readbackTransferInvalidSku: 'மாற்றுவதற்கு சரியான பொருள் கிடைக்கவில்லை.',
    readbackTransferSummary: (qty, unit, baseTotal, baseUnit, sku, src, dst) =>
      `மாற்றம் ${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${src} -> ${dst}`,
    readbackTransferSpoken: (src, dst, spaced, unit, sku) =>
      `${src} இலிருந்து ${dst} க்கு ${spaced} ${unit} ${sku} அனுப்பவா?`,
    readbackUdhaarSummary: (party, total, modes) => `${party}: ${fmtInr(total)} (${modes})`,
    readbackUdhaarSpoken: (party, spacedTotal, breakdown) =>
      `${party} க்கு ₹${spacedTotal} (${breakdown}) கணக்கில் சேமிக்கவா?`,
    readbackReminderSummary: (party, bal) => `WhatsApp நினைவூட்டல் -> ${party} (${fmtInr(bal)} நிலுவை)`,
    readbackReminderSpoken: (party, spacedBal) =>
      `${party} க்கு ₹${spacedBal} WhatsApp கட்டண நினைவூட்டல் அனுப்பவா?`,
    validationFormatError: 'தகவல் சரியான வடிவத்தில் இல்லை.',
    confirmationInactive: 'இந்த உறுதிப்படுத்தல் இப்போது செயலில் இல்லை, மீண்டும் சொல்லவும்.',
    confirmation25sExpired: '25 வினாடி நேரம் முடிந்தது, மீண்டும் உறுதிப்படுத்தவும்.',
    invalidTool: 'இந்தச் செயல் செல்லுபடியாகாது.',
    genericToolError: 'கோரிக்கையைச் செயல்படுத்த முடியவில்லை, மீண்டும் முயற்சிக்கவும்.',
    invalidOwnerPin: 'தவறான உரிமையாளர் PIN. டெமோ PIN: 1234',
    inviteFieldsRequired: 'அழைப்புக் குறியீடு மற்றும் உரிமையாளர் எண் அல்லது மின்னஞ்சலை உள்ளிடவும்.',
    inviteInvalidOrMissing: 'அழைப்புக் குறியீடு தவறானது அல்லது கிடைக்கவில்லை.',
    inviteAlreadyUsed: 'இந்த அழைப்புக் குறியீடு ஏற்கனவே பயன்படுத்தப்பட்டது.',
    inviteExpired: 'இந்த அழைப்புக் குறியீடு 48 மணி நேரத்திற்குப் பிறகு காலாவதியானது.',
    inviteWrongContact: (expected) => `இந்த அழைப்புக் குறியீடு ${expected} க்கு மட்டுமே செல்லுபடியாகும்.`,
    excelSummary: (file, skus, stock, sales, parties) =>
      `Excel இறக்குமதி (${file}): ${skus} பொருட்கள், ${stock} இருப்பு, ${sales} விற்பனை, ${parties} கடன் கணக்குகள் சேர்க்கப்பட்டன.`,
    welcomeSeedReceipt: (shop, city) => `${shop} (${city}) க்காக VoiceMunim தயாராக உள்ளது. உரிமையாளர் PIN: 1234 · ஊழியர் PIN: 0000.`,
    welcomeInviteReceipt: (shop, plan, code) =>
      `${shop} க்காக VoiceMunim தயாராக உள்ளது! திட்டம்: ${plan} (குறியீடு: ${code}).`,
    paymentModeLabel: (m) => PAYMENT_MODES.ta[m] || m,
  },
  en: {
    unknownUnit: (valid) => `Only ${valid} units are valid for this item.`,
    unsupportedAction: 'This action is not supported.',
    ownerPinRequired: 'These financial details are only accessible with the Owner PIN.',
    readbackRequired: 'Please confirm the read-back before saving changes.',
    confirmationWindowExpired: 'The 25-second confirmation window expired. Please confirm again.',
    periodToday: 'Today',
    periodThisWeek: 'This week',
    periodThisMonth: 'This month',
    routineEveningLabel: '9:00 PM Evening',
    routineMorningLabel: '9:30 AM Morning',
    routineBriefingMsg: (slot, overdue, topName, topAmt, payables) =>
      `${slot} Cash Flow Briefing: ${fmtInr(overdue)} overdue receivables${topName && topAmt !== null ? ` (${topName} ${fmtInr(topAmt)})` : ''} · ${fmtInr(payables)} payables due in 48h.`,
    itemNotFound: 'This item was not found in the catalog.',
    partyNotFoundById: 'This party was not found in your ledger.',
    partyNotFoundByName: (q) => `No party matching "${q}" was found.`,
    multipleParties: (names) => `Which party did you mean — ${names}?`,
    locationNotFound: 'This branch was not found in your store list.',
    duplicateWrite: (qty, unit, sec) => `${qty} ${unit} was just logged ${sec}s ago — log one more time?`,
    insufficientStock: (loc, avail, unit) => `Only ${avail} ${unit} available at ${loc}.`,
    stockReceiptFull: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim Update: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} at ${loc} · New Total: ${total} ${bUnit}. Reply UNDO within 5 mins to revert.`,
    stockReceiptShort: (sign, dq, rUnit, bAbs, bUnit, item, loc, total) =>
      `VoiceMunim Update: ${sign}${dq} ${rUnit} (${sign}${bAbs} ${bUnit}) | ${item} at ${loc} · New Total: ${total} ${bUnit}.`,
    differentBranchesRequired: 'Source and destination branches must be different.',
    transferInsufficientHint: (alt, avail, unit) => ` However, ${alt} has ${avail} ${unit} — transfer from ${alt}?`,
    transferInsufficient: (src, qty, unit, hint) => `Only ${qty} ${unit} remaining at ${src}.${hint}`,
    transferReceipt: (qty, rUnit, item, src, srcQty, dst, dstQty) =>
      `VoiceMunim Transfer: ${qty} ${rUnit} | ${item} · ${src} (${srcQty}) -> ${dst} (${dstQty}).`,
    udhaarReceipt: (party, breakdown, bal) => `Credit Update | ${party}: ${breakdown}. Remaining Balance: ${fmtInr(bal)}.`,
    whatsappReminder: (party, bal, shop) =>
      `Hello ${party}, you have a pending payment of ${fmtInr(bal)}. Please settle soon. - ${shop} (VoiceMunim)`,
    nothingToUndo: 'No recent entry found to undo.',
    undoExpired: 'More than 5 minutes have passed; please log a manual stock adjustment instead.',
    undoSummary: (qty, unit, sku, loc) => `Reverted ${qty} ${unit} ${sku} (${loc})`,
    undoReceipt: (summary) => `Undo Applied: ${summary}`,
    readbackAddWord: 'add',
    readbackDeductWord: 'deduct',
    readbackUpdateSummary: (sign, qty, unit, baseTotal, baseUnit, sku, loc) =>
      `${sign}${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${loc}`,
    readbackUpdateSpoken: (loc, spaced, unit, sku, baseTotal, baseUnit, action) =>
      `${action === 'add' ? 'Add' : 'Deduct'} ${spaced} ${unit} of ${sku} (${baseTotal} ${baseUnit}) at ${loc}?`,
    readbackTransferInvalidSku: 'Invalid item for transfer.',
    readbackTransferSummary: (qty, unit, baseTotal, baseUnit, sku, src, dst) =>
      `Transfer ${qty} ${unit} (${baseTotal} ${baseUnit}) ${sku} · ${src} -> ${dst}`,
    readbackTransferSpoken: (src, dst, spaced, unit, sku) =>
      `Transfer ${spaced} ${unit} of ${sku} from ${src} to ${dst}?`,
    readbackUdhaarSummary: (party, total, modes) => `${party}: ${fmtInr(total)} (${modes})`,
    readbackUdhaarSpoken: (party, spacedTotal, breakdown) =>
      `Save ₹${spacedTotal} (${breakdown}) entry for ${party}?`,
    readbackReminderSummary: (party, bal) => `WhatsApp Reminder -> ${party} (${fmtInr(bal)} due)`,
    readbackReminderSpoken: (party, spacedBal) =>
      `Send a WhatsApp payment reminder of ₹${spacedBal} to ${party}?`,
    validationFormatError: 'Input details are not in the right format.',
    confirmationInactive: 'This confirmation is no longer active. Please try again.',
    confirmation25sExpired: 'The 25-second confirmation window expired. Please try again.',
    invalidTool: 'This action is not valid.',
    genericToolError: 'Could not process the request right now. Please try again.',
    invalidOwnerPin: 'Incorrect Owner PIN. Demo PIN: 1234',
    inviteFieldsRequired: 'Please enter both the Invite Code and Owner Phone/Email.',
    inviteInvalidOrMissing: 'Invite code is invalid or not found.',
    inviteAlreadyUsed: 'This invite code has already been used (single-use only).',
    inviteExpired: 'This invite code expired after 48 hours.',
    inviteWrongContact: (expected) => `This invite code is only valid for ${expected}.`,
    excelSummary: (file, skus, stock, sales, parties) =>
      `Excel Import (${file}): ${skus} SKUs, ${stock} stock rows, ${sales} sales, ${parties} credit entries synced to live store.`,
    welcomeSeedReceipt: (shop, city) => `VoiceMunim ready for ${shop} (${city}). Owner PIN: 1234 · Staff PIN: 0000.`,
    welcomeInviteReceipt: (shop, plan, code) =>
      `Welcome to VoiceMunim, ${shop}! Activated with ${plan} plan via invite ${code}.`,
    paymentModeLabel: (m) => PAYMENT_MODES.en[m] || m,
  },
};
