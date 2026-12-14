import { normalizeAppLang, type AppLang } from './toolsContract.ts';

export interface LocalizedRuntimeMessages {
  readbackSaleSummary: (
    qty: number,
    unit: string,
    skuName: string,
    amountInr: number,
    modeLabel: string,
    locName: string
  ) => string;
  readbackSaleSpoken: (
    locName: string,
    qty: number,
    unit: string,
    skuName: string,
    amountInr: number,
    modeLabel: string,
    isDelegate: boolean
  ) => string;
  delegatePendingApproval: (summary?: string) => string;
  delegatePendingTitle: string;
  delegateTrendingNamesOnly: (names: string) => string;
  delegateNoTrendingYet: string;
  stoppedNotice: (phrase: string) => string;
  itemStockBranches: (skuName: string, branchSummary: string) => string;
  lookupFailed: string;
  voiceAudioEnabled: string;
  voiceAudioBlocked: string;
  commandFailed: string;
  presetFailed: string;
  confirmationFailed: string;
  cancelFailed: string;
  stageFailed: string;
  undoExpiredFallback: string;
  nothingRecentToUndo: string;
  routineUpdateFailed: string;
  briefingTriggerFailed: string;
  languageSaveFailed: string;
  voicePrefsSaved: (wakeWord: string, voiceName: string) => string;
  micNetworkError: string;
  micLangUnsupported: string;
  micStoppedCode: (code: string) => string;
  liveWsUnavailable: string;
  browserVoiceUnavailable: string;
  geminiKeyNotSet: string;
  liveVoiceError: string;
  liveConnError: string;
  liveDisconnected: (codeOrReason: string) => string;
  micPermissionDenied: string;
  micNotFound: string;
  micBusy: string;
  googlePermCancelled: string;
  sheetCreateFailed: string;
  sheetConnectFailed: string;
  sheetSyncFailed: string;
  noSheetConnected: string;
  juryEnteredToast: string;
  juryResetToast: string;
  acceptTermsToast: string;
  sampleDataLoadedToast: (stores: number, items: number) => string;
  sampleDataLoadedSpoken: string;
  sampleDataFailed: string;
  planUpdatedToast: string;
  planUpdateFailed: string;
  statusUpdatedToast: (active: boolean) => string;
  statusUpdateFailed: string;
  inviteCreatedToast: (code: string, shopName: string) => string;
  adminLoadFailed: string;
  stockDelegateScopeBanner: string;
  stockMyPendingRequests: string;
  stockProposeUpdateBtn: string;
  stockProposeChangeTitle: string;
  stockDelegateStageSub: string;
  stockSubmitApprovalBtn: string;
  analyticsDelegateBanner: string;
  analyticsDelegateLockBody: string;
  logsNoAbuseRecorded: string;
}

const fmtInr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export const RUNTIME_MESSAGES: Record<AppLang, LocalizedRuntimeMessages> = {
  hi: {
    readbackSaleSummary: (qty, unit, sku, amt, mode, loc) =>
      `बिक्री: -${qty} ${unit} ${sku} · ${fmtInr(amt)} (${mode}) · ${loc}`,
    readbackSaleSpoken: (loc, qty, unit, sku, amt, mode, isDel) =>
      isDel
        ? `${loc}: ${qty} ${unit} ${sku} (${mode}) — क्या मालिक की मंजूरी के लिए भेजें?`
        : `${loc}: ${qty} ${unit} ${sku} (${fmtInr(amt)} ${mode}) सेव करें?`,
    delegatePendingApproval: (summary) =>
      `मालिक की मंजूरी के लिए भेजा गया${summary ? `: ${summary}` : ''}`,
    delegatePendingTitle: 'मालिक की मंजूरी लंबित',
    delegateTrendingNamesOnly: (names) =>
      `ट्रेंडिंग आइटम (केवल नाम — डेलीगेट व्यू): ${names}। आर्थिक आंकड़े केवल मालिक के लिए हैं।`,
    delegateNoTrendingYet: 'अभी कोई ट्रेंडिंग आइटम नहीं है। आर्थिक आंकड़े केवल मालिक के लिए हैं।',
    stoppedNotice: (p) => `रोक दिया गया ("${p}")`,
    itemStockBranches: (name, branches) => `${name} — ${branches}`,
    lookupFailed: 'जानकारी खोजने में समस्या आई।',
    voiceAudioEnabled: 'Munim Ji की आवाज़ चालू हो गई है।',
    voiceAudioBlocked: 'ब्राउज़र ने आवाज़ बंद की है — सुनने के लिए "सुनने हेतु टैप करें" दबाएं।',
    commandFailed: 'कमांड पूरा नहीं हो सका।',
    presetFailed: 'प्रीसेट चलाने में समस्या आई।',
    confirmationFailed: 'पुष्टि सेव नहीं हो सकी।',
    cancelFailed: 'रद्द करने में समस्या आई।',
    stageFailed: 'पुष्टि तैयार नहीं हो सकी।',
    undoExpiredFallback: 'वापसी का 5 मिनट का समय समाप्त हो गया है।',
    nothingRecentToUndo: 'वापस लेने के लिए कोई हालिया प्रविष्टि नहीं है।',
    routineUpdateFailed: 'नियमित अलर्ट अपडेट नहीं हो सका।',
    briefingTriggerFailed: 'सारांश प्रीव्यू चलाने में समस्या आई।',
    languageSaveFailed: 'भाषा सेव करने में समस्या आई।',
    voicePrefsSaved: (wake, voice) => `"${wake}" वेक वर्ड और आवाज़ (${voice}) सेव हो गई।`,
    micNetworkError: 'ब्राउज़र वॉइस सेवा से जुड़ नहीं पाया। इंटरनेट जांचें या नीचे लिखकर भेजें।',
    micLangUnsupported: 'यह ब्राउज़र इस भाषा की आवाज़ सपोर्ट नहीं करता। नीचे टाइप करें या दूसरी भाषा चुनें।',
    micStoppedCode: (code) => `ब्राउज़र वॉइस रुकी (${code})। नीचे कमांड लिखें या फिर प्रयास करें।`,
    liveWsUnavailable: 'लाइव वॉइस स्ट्रीम उपलब्ध नहीं है — कृपया नीचे लिखें या Chrome माइक का उपयोग करें।',
    browserVoiceUnavailable: 'इस डिवाइस पर ब्राउज़र माइक उपलब्ध नहीं है — कृपया नीचे लिखें।',
    geminiKeyNotSet: 'GEMINI_API_KEY सेट नहीं है — लाइव वॉइस के लिए कुंजी आवश्यक है।',
    liveVoiceError: 'लाइव वॉइस सत्र में समस्या आई।',
    liveConnError: 'लाइव वॉइस कनेक्शन में समस्या आई। नेटवर्क जांचें।',
    liveDisconnected: (r) => `लाइव वॉइस कनेक्शन बंद हुआ (${r})`,
    micPermissionDenied: 'माइक की अनुमति बंद है। ब्राउज़र सेटिंग में माइक्रोफ़ोन अनुमति चालू करें।',
    micNotFound: 'इस डिवाइस पर कोई माइक्रोफ़ोन नहीं मिला।',
    micBusy: 'माइक्रोफ़ोन किसी अन्य ऐप में व्यस्त है। उसे बंद करके फिर प्रयास करें।',
    googlePermCancelled: 'Google अनुमति रद्द की गई।',
    sheetCreateFailed: 'Google Sheet बनाने में समस्या आई।',
    sheetConnectFailed: 'Google Sheet जोड़ने में समस्या आई।',
    sheetSyncFailed: 'Google Sheet सिंक नहीं हो सका।',
    noSheetConnected: 'अभी कोई Google Sheet जुड़ी नहीं है। पहले शीट बनाएं या जोड़ें।',
    juryEnteredToast: 'Event Jury टेस्ट विंडो चालू — पूरा डेमो डेटा लोड हो गया।',
    juryResetToast: 'Jury डेमो डेटा रीसेट हो गया।',
    acceptTermsToast: 'आगे बढ़ने के लिए कृपया नियम व शर्तें स्वीकार करें।',
    sampleDataLoadedToast: (stores, items) => `${stores} दुकानों का सैंपल डेटा लोड हुआ (${items} रिकॉर्ड सिंक)।`,
    sampleDataLoadedSpoken: 'सैंपल टेस्ट डेटा लोड हो गया है। आप सभी दुकानें, स्टॉक और वॉइस लॉग देख सकते हैं।',
    sampleDataFailed: 'सैंपल डेटा लोड नहीं हो सका।',
    planUpdatedToast: 'दुकान का प्लान अपडेट हो गया।',
    planUpdateFailed: 'प्लान अपडेट नहीं हो सका।',
    statusUpdatedToast: (active) => `दुकान की स्थिति अपडेट हुई: ${active ? 'सक्रिय' : 'रोका गया'}।`,
    statusUpdateFailed: 'स्थिति अपडेट नहीं हो सकी।',
    inviteCreatedToast: (code, shop) => `${shop} के लिए आमंत्रण कोड ${code} बन गया।`,
    adminLoadFailed: 'एडमिन डैशबोर्ड लोड नहीं हो सका।',
    stockDelegateScopeBanner: 'डेलीगेट एक्सेस: स्टॉक बदलाव मालिक की मंजूरी कतार में जाएंगे और मंजूरी के बाद ही अपडेट होंगे।',
    stockMyPendingRequests: 'मेरे लंबित अनुरोध',
    stockProposeUpdateBtn: 'स्टॉक बदलाव भेजें',
    stockProposeChangeTitle: 'स्टॉक बदलाव प्रस्ताव',
    stockDelegateStageSub: 'स्टॉक अपडेट से पहले यह प्रस्ताव मालिक की मंजूरी के लिए भेजा जाता है।',
    stockSubmitApprovalBtn: 'मंजूरी के लिए भेजें',
    analyticsDelegateBanner: 'डेलीगेट व्यू · केवल उत्पाद के नाम और स्टॉक स्थिति (सभी रुपये छिपे हैं)',
    analyticsDelegateLockBody: 'बिक्री के आंकड़े, कुल रुपये और उधार केवल मालिक के लिए हैं। आप नीचे टॉप और धीमे आइटम के नाम देख सकते हैं।',
    logsNoAbuseRecorded: 'कोई अनुचित भाषा घटना दर्ज नहीं हुई है। बहुभाषी सुरक्षा सक्रिय है।',
  },
  mr: {
    readbackSaleSummary: (qty, unit, sku, amt, mode, loc) =>
      `विक्री: -${qty} ${unit} ${sku} · ${fmtInr(amt)} (${mode}) · ${loc}`,
    readbackSaleSpoken: (loc, qty, unit, sku, amt, mode, isDel) =>
      isDel
        ? `${loc}: ${qty} ${unit} ${sku} (${mode}) — मालकाच्या मंजुरीसाठी पाठवू का?`
        : `${loc}: ${qty} ${unit} ${sku} (${fmtInr(amt)} ${mode}) जतन करू का?`,
    delegatePendingApproval: (summary) =>
      `मालकाच्या मंजुरीसाठी पाठवले${summary ? `: ${summary}` : ''}`,
    delegatePendingTitle: 'मालकाची मंजुरी प्रलंबित',
    delegateTrendingNamesOnly: (names) =>
      `ट्रेंडिंग वस्तू (फक्त नावे — डेलिगेट दृश्य): ${names}. आर्थिक आकडे फक्त मालकासाठी आहेत.`,
    delegateNoTrendingYet: 'सध्या ट्रेंडिंग वस्तू नाहीत. आर्थिक आकडे फक्त मालकासाठी आहेत.',
    stoppedNotice: (p) => `थांबवले ("${p}")`,
    itemStockBranches: (name, branches) => `${name} — ${branches}`,
    lookupFailed: 'माहिती शोधण्यात अडचण आली.',
    voiceAudioEnabled: 'Munim Ji चा आवाज सुरू झाला आहे.',
    voiceAudioBlocked: 'ब्राउझरने आवाज थांबवला आहे — ऐकण्यासाठी वरच्या बटणावर टॅप करा.',
    commandFailed: 'आदेश पूर्ण होऊ शकला नाही.',
    presetFailed: 'नमुना आदेश चालवताना अडचण आली.',
    confirmationFailed: 'खात्री जतन होऊ शकली नाही.',
    cancelFailed: 'रद्द करताना अडचण आली.',
    stageFailed: 'खात्री तयार होऊ शकली नाही.',
    undoExpiredFallback: 'मागे घेण्याची 5 मिनिटांची वेळ संपली आहे.',
    nothingRecentToUndo: 'मागे घेण्यासाठी कोणतीही अलीकडील नोंद नाही.',
    routineUpdateFailed: 'दैनिक सूचना बदलता आल्या नाहीत.',
    briefingTriggerFailed: 'सारांश दाखवताना अडचण आली.',
    languageSaveFailed: 'भाषा जतन करताना अडचण आली.',
    voicePrefsSaved: (wake, voice) => `"${wake}" आणि आवाज (${voice}) जतन केले.`,
    micNetworkError: 'ब्राउझर व्हॉइस सेवेशी संपर्क झाला नाही. इंटरनेट तपासा किंवा खाली लिहा.',
    micLangUnsupported: 'या ब्राउझरमध्ये निवडलेल्या भाषेचा व्हॉइस सपोर्ट नाही. खाली टाइप करा.',
    micStoppedCode: (code) => `व्हॉइस इनपुट थांबले (${code}). खाली लिहा किंवा पुन्हा प्रयत्न करा.`,
    liveWsUnavailable: 'लाइव्ह व्हॉइस उपलब्ध नाही — खाली कमांड टाइप करा.',
    browserVoiceUnavailable: 'ब्राउझर माइक उपलब्ध नाही — कृपया खाली टाइप करा.',
    geminiKeyNotSet: 'GEMINI_API_KEY सेट नाही — लाइव्ह व्हॉइससाठी की आवश्यक आहे.',
    liveVoiceError: 'लाइव्ह व्हॉइस सत्रात त्रुटी आली.',
    liveConnError: 'लाइव्ह व्हॉइस कनेक्शन त्रुटी. नेटवर्क तपासा.',
    liveDisconnected: (r) => `लाइव्ह व्हॉइस बंद झाले (${r})`,
    micPermissionDenied: 'माइकची परवानगी नाकारली आहे. ब्राउझर सेटिंगमध्ये माइक सुरू करा.',
    micNotFound: 'या डिव्हाइसवर मायक्रोफोन सापडला नाही.',
    micBusy: 'मायक्रोफोन दुसऱ्या अ‍ॅपमध्ये वापरात आहे.',
    googlePermCancelled: 'Google परवानगी रद्द केली.',
    sheetCreateFailed: 'Google Sheet तयार करताना अडचण आली.',
    sheetConnectFailed: 'Google Sheet जोडताना अडचण आली.',
    sheetSyncFailed: 'Google Sheet सिंक होऊ शकले नाही.',
    noSheetConnected: 'अजून Google Sheet जोडलेली नाही. आधी शीट तयार करा किंवा जोडा.',
    juryEnteredToast: 'Event Jury टेस्ट विंडो सुरू — पूर्ण डेमो डेटा लोड झाला.',
    juryResetToast: 'Jury डेमो डेटा रीसेट झाला.',
    acceptTermsToast: 'पुढे जाण्यासाठी कृपया अटी व शर्ती स्वीकारा.',
    sampleDataLoadedToast: (stores, items) => `${stores} दुकानांचा नमुना डेटा लोड झाला (${items} नोंदी).`,
    sampleDataLoadedSpoken: 'नमुना डेटा लोड झाला आहे. तुम्ही सर्व दुकाने, स्टॉक आणि व्हॉइस नोंदी तपासू शकता.',
    sampleDataFailed: 'नमुना डेटा लोड होऊ शकला नाही.',
    planUpdatedToast: 'दुकानाचा प्लॅन अपडेट झाला.',
    planUpdateFailed: 'प्लॅन अपडेट होऊ शकला नाही.',
    statusUpdatedToast: (active) => `दुकानाची स्थिती अपडेट झाली: ${active ? 'सक्रिय' : 'थांबवले'}.`,
    statusUpdateFailed: 'स्थिती अपडेट होऊ शकली नाही.',
    inviteCreatedToast: (code, shop) => `${shop} साठी निमंत्रण कोड ${code} तयार झाला.`,
    adminLoadFailed: 'अ‍ॅडमिन डॅशबोर्ड लोड होऊ शकला नाही.',
    stockDelegateScopeBanner: 'डेलिगेट प्रवेश: स्टॉक बदल मालकाच्या मंजुरी रांगेत जातात आणि मंजुरीनंतरच अपडेट होतात.',
    stockMyPendingRequests: 'माझ्या प्रलंबित विनंत्या',
    stockProposeUpdateBtn: 'स्टॉक बदल सुचवा',
    stockProposeChangeTitle: 'स्टॉक बदल प्रस्ताव',
    stockDelegateStageSub: 'अधिकृत स्टॉक अपडेट होण्यापूर्वी हा प्रस्ताव मालकाच्या मंजुरीसाठी पाठवला जातो.',
    stockSubmitApprovalBtn: 'मालकाच्या मंजुरीसाठी पाठवा',
    analyticsDelegateBanner: 'डेलिगेट दृश्य · फक्त वस्तूंची नावे आणि स्टॉक स्थिती (रक्कम लपवली आहे)',
    analyticsDelegateLockBody: 'विक्रीची रक्कम, एकूण उत्पन्न आणि उधार फक्त मालकासाठी आहे. तुम्ही खाली टॉप आणि मंद वस्तूंची नावे पाहू शकता.',
    logsNoAbuseRecorded: 'कोणतीही अयोग्य भाषा नोंदवली गेली नाही. बहुभाषी संरक्षण सक्रिय आहे.',
  },
  gu: {
    readbackSaleSummary: (qty, unit, sku, amt, mode, loc) =>
      `વેચાણ: -${qty} ${unit} ${sku} · ${fmtInr(amt)} (${mode}) · ${loc}`,
    readbackSaleSpoken: (loc, qty, unit, sku, amt, mode, isDel) =>
      isDel
        ? `${loc}: ${qty} ${unit} ${sku} (${mode}) — માલિકની મંજૂરી માટે મોકલું?`
        : `${loc}: ${qty} ${unit} ${sku} (${fmtInr(amt)} ${mode}) સેવ કરું?`,
    delegatePendingApproval: (summary) =>
      `માલિકની મંજૂરી માટે મોકલ્યું${summary ? `: ${summary}` : ''}`,
    delegatePendingTitle: 'માલિકની મંજૂરી બાકી',
    delegateTrendingNamesOnly: (names) =>
      `ટ્રેન્ડિંગ વસ્તુઓ (માત્ર નામ — ડેલિગેટ વ્યુ): ${names}. નાણાકીય આંકડા માત્ર માલિક માટે છે.`,
    delegateNoTrendingYet: 'હજી સુધી કોઈ ટ્રેન્ડિંગ વસ્તુઓ નથી. નાણાકીય આંકડા માત્ર માલિક માટે છે.',
    stoppedNotice: (p) => `રોકી દીધું ("${p}")`,
    itemStockBranches: (name, branches) => `${name} — ${branches}`,
    lookupFailed: 'માહિતી શોધવામાં મુશ્કેલી આવી.',
    voiceAudioEnabled: 'Munim Ji નો અવાજ ચાલુ થયો છે.',
    voiceAudioBlocked: 'બ્રાઉઝરે અવાજ બંધ કર્યો છે — સાંભળવા માટે ઉપર ક્લિક કરો.',
    commandFailed: 'આદેશ પૂર્ણ થઈ શક્યો નહીં.',
    presetFailed: 'નમૂના આદેશ ચલાવવામાં મુશ્કેલી આવી.',
    confirmationFailed: 'ખાતરી સેવ થઈ શકી નહીં.',
    cancelFailed: 'રદ કરવામાં મુશ્કેલી આવી.',
    stageFailed: 'ખાતરી તૈયાર થઈ શકી નહીં.',
    undoExpiredFallback: 'પાછું લેવાનો 5 મિનિટનો સમય પૂરો થયો છે.',
    nothingRecentToUndo: 'પાછું લેવા માટે કોઈ તાજેતરની નોંધ નથી.',
    routineUpdateFailed: 'દૈનિક સૂચના અપડેટ થઈ શકી નહીં.',
    briefingTriggerFailed: 'સારાંશ બતાવવામાં મુશ્કેલી આવી.',
    languageSaveFailed: 'ભાષા સેવ કરવામાં મુશ્કેલી આવી.',
    voicePrefsSaved: (wake, voice) => `"${wake}" અને અવાજ (${voice}) સેવ થયા.`,
    micNetworkError: 'બ્રાઉઝર વૉઇસ સેવા જોડાઈ શકી નહીં. નીચે ટાઇપ કરો.',
    micLangUnsupported: 'આ બ્રાઉઝર પસંદ કરેલી ભાષાનો અવાજ સપોર્ટ કરતું નથી.',
    micStoppedCode: (code) => `બ્રાઉઝર વૉઇસ બંધ થઈ (${code}). નીચે લખો અથવા ફરી પ્રયાસ કરો.`,
    liveWsUnavailable: 'લાઇવ વૉઇસ ઉપલબ્ધ નથી — નીચે કમાન્ડ લખો.',
    browserVoiceUnavailable: 'બ્રાઉઝર માઇક ઉપલબ્ધ નથી — કૃપા કરીને નીચે લખો.',
    geminiKeyNotSet: 'GEMINI_API_KEY સેટ નથી — લાઇવ વૉઇસ માટે કી જરૂરી છે.',
    liveVoiceError: 'લાઇવ વૉઇસ સત્રમાં ભૂલ આવી.',
    liveConnError: 'લાઇવ વૉઇસ કનેક્શન ભૂલ. નેટવર્ક તપાસો.',
    liveDisconnected: (r) => `લાઇવ વૉઇસ બંધ થયું (${r})`,
    micPermissionDenied: 'માઇકની પરવાનગી બંધ છે. બ્રાઉઝર સેટિંગમાં માઇક ચાલુ કરો.',
    micNotFound: 'આ ડિવાઇસ પર માઇક્રોફોન મળ્યો નથી.',
    micBusy: 'માઇક્રોફોન અન્ય એપમાં વ્યસ્ત છે.',
    googlePermCancelled: 'Google પરવાનગી રદ થઈ.',
    sheetCreateFailed: 'Google Sheet બનાવવામાં મુશ્કેલી આવી.',
    sheetConnectFailed: 'Google Sheet જોડવામાં મુશ્કેલી આવી.',
    sheetSyncFailed: 'Google Sheet સિંક થઈ શક્યું નહીં.',
    noSheetConnected: 'હજી કોઈ Google Sheet જોડાયેલ નથી.',
    juryEnteredToast: 'Event Jury ટેસ્ટ વિન્ડો ચાલુ — સંપૂર્ણ ડેમો ડેટા લોડ થયો.',
    juryResetToast: 'Jury ડેમો ડેટા રીસેટ થયો.',
    acceptTermsToast: 'આગળ વધવા માટે કૃપા કરીને નિયમો અને શરતો સ્વીકારો.',
    sampleDataLoadedToast: (stores, items) => `${stores} દુકાનોનો નમૂના ડેટા લોડ થયો (${items} રેકોર્ડ).`,
    sampleDataLoadedSpoken: 'નમૂના ડેટા લોડ થઈ ગયો છે. તમે બધી દુકાનો અને સ્ટોક ચકાસી શકો છો.',
    sampleDataFailed: 'નમૂના ડેટા લોડ થઈ શક્યો નહીં.',
    planUpdatedToast: 'દુકાનનો પ્લાન અપડેટ થયો.',
    planUpdateFailed: 'પ્લાન અપડેટ થઈ શક્યો નહીં.',
    statusUpdatedToast: (active) => `દુકાનની સ્થિતિ અપડેટ થઈ: ${active ? 'સક્રિય' : 'રોકાયેલ'}.`,
    statusUpdateFailed: 'સ્થિતિ અપડેટ થઈ શકી નહીં.',
    inviteCreatedToast: (code, shop) => `${shop} માટે આમંત્રણ કોડ ${code} બન્યો.`,
    adminLoadFailed: 'એડમિન ડેશબોર્ડ લોડ થઈ શક્યો નહીં.',
    stockDelegateScopeBanner: 'ડેલિગેટ એક્સેસ: સ્ટોક ફેરફાર માલિકની મંજૂરી કતારમાં જશે અને મંજૂરી પછી જ અપડેટ થશે.',
    stockMyPendingRequests: 'મારી બાકી વિનંતીઓ',
    stockProposeUpdateBtn: 'સ્ટોક ફેરફાર મોકલો',
    stockProposeChangeTitle: 'સ્ટોક ફેરફાર પ્રસ્તાવ',
    stockDelegateStageSub: 'આ પ્રસ્તાવ સત્તાવાર સ્ટોક અપડેટ પહેલાં માલિકની મંજૂરી માટે જશે.',
    stockSubmitApprovalBtn: 'મંજૂરી માટે મોકલો',
    analyticsDelegateBanner: 'ડેલિગેટ વ્યુ · માત્ર વસ્તુના નામ અને સ્ટોક સ્થિતિ (રકમ છુપાયેલી છે)',
    analyticsDelegateLockBody: 'વેચાણના આંકડા અને ઉધાર માત્ર માલિક માટે છે. નીચે ટોપ અને ધીમી વસ્તુઓના નામ જોઈ શકો છો.',
    logsNoAbuseRecorded: 'કોઈ અયોગ્ય ભાષા નોંધાઈ નથી. બહુભાષી સુરક્ષા સક્રિય છે.',
  },
  te: {
    readbackSaleSummary: (qty, unit, sku, amt, mode, loc) =>
      `అమ్మకం: -${qty} ${unit} ${sku} · ${fmtInr(amt)} (${mode}) · ${loc}`,
    readbackSaleSpoken: (loc, qty, unit, sku, amt, mode, isDel) =>
      isDel
        ? `${loc}: ${qty} ${unit} ${sku} (${mode}) — యజమాని ఆమోదం కోసం పంపాలా?`
        : `${loc}: ${qty} ${unit} ${sku} (${fmtInr(amt)} ${mode}) సేవ్ చేయాలా?`,
    delegatePendingApproval: (summary) =>
      `యజమాని ఆమోదం కోసం పంపబడింది${summary ? `: ${summary}` : ''}`,
    delegatePendingTitle: 'యజమాని ఆమోదం పెండింగ్‌లో ఉంది',
    delegateTrendingNamesOnly: (names) =>
      `ట్రెండింగ్ వస్తువులు (పేర్లు మాత్రమే — డెలిగేట్ వ్యూ): ${names}. ఆర్థిక గణాంకాలు యజమానికి మాత్రమే.`,
    delegateNoTrendingYet: 'ఇంకా ట్రెండింగ్ వస్తువులు లేవు. ఆర్థిక గణాంకాలు యజమానికి మాత్రమే.',
    stoppedNotice: (p) => `ఆపివేయబడింది ("${p}")`,
    itemStockBranches: (name, branches) => `${name} — ${branches}`,
    lookupFailed: 'సమాచారం వెతకడంలో సమస్య వచ్చింది.',
    voiceAudioEnabled: 'Munim Ji వాయిస్ ఆన్ చేయబడింది.',
    voiceAudioBlocked: 'బ్రౌజర్ ఆడియోను ఆపింది — వినడానికి పై బటన్‌పై నొక్కండి.',
    commandFailed: 'ఆదేశం పూర్తి కాలేదు.',
    presetFailed: 'నమూనా ఆదేశం అమలు కాలేదు.',
    confirmationFailed: 'నిర్ధారణ సేవ్ కాలేదు.',
    cancelFailed: 'రద్దు చేయడంలో సమస్య వచ్చింది.',
    stageFailed: 'నిర్ధారణ సిద్ధం కాలేదు.',
    undoExpiredFallback: 'వెనక్కి తీసుకునే 5 నిమిషాల సమయం ముగిసింది.',
    nothingRecentToUndo: 'వెనక్కి తీసుకోవడానికి ఇటీవలి నమోదు లేదు.',
    routineUpdateFailed: 'రోజువారీ అలర్ట్ అప్‌డేట్ కాలేదు.',
    briefingTriggerFailed: 'సారాంశం చూపడంలో సమస్య వచ్చింది.',
    languageSaveFailed: 'భాష సేవ్ చేయడంలో సమస్య వచ్చింది.',
    voicePrefsSaved: (wake, voice) => `"${wake}" మరియు వాయిస్ (${voice}) సేవ్ అయ్యాయి.`,
    micNetworkError: 'బ్రౌజర్ వాయిస్ సేవకు కనెక్ట్ కాలేదు. కింద టైప్ చేయండి.',
    micLangUnsupported: 'ఎంచుకున్న భాషకు ఈ బ్రౌజర్‌లో వాయిస్ సపోర్ట్ లేదు.',
    micStoppedCode: (code) => `వాయిస్ ఆగిపోయింది (${code}). కింద టైప్ చేయండి లేదా మళ్లీ ప్రయత్నించండి.`,
    liveWsUnavailable: 'లైవ్ వాయిస్ అందుబాటులో లేదు — కింద టైప్ చేయండి.',
    browserVoiceUnavailable: 'బ్రౌజర్ మైక్ అందుబాటులో లేదు — దయచేసి కింద టైప్ చేయండి.',
    geminiKeyNotSet: 'GEMINI_API_KEY సెట్ కాలేదు — లైవ్ వాయిస్‌కు కీ అవసరం.',
    liveVoiceError: 'లైవ్ వాయిస్ సెషన్ లోపం.',
    liveConnError: 'లైవ్ వాయిస్ కనెక్షన్ లోపం. నెట్‌వర్క్ తనిఖీ చేయండి.',
    liveDisconnected: (r) => `లైవ్ వాయిస్ నిలిచిపోయింది (${r})`,
    micPermissionDenied: 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది. సెట్టింగ్‌లలో అనుమతించండి.',
    micNotFound: 'ఈ పరికరంలో మైక్రోఫోన్ కనబడలేదు.',
    micBusy: 'మైక్రోఫోన్ మరొక యాప్‌లో ఉపయోగంలో ఉంది.',
    googlePermCancelled: 'Google అనుమతి రద్దు చేయబడింది.',
    sheetCreateFailed: 'Google Sheet సృష్టించడంలో విఫలమైంది.',
    sheetConnectFailed: 'Google Sheet కనెక్ట్ చేయడంలో విఫలమైంది.',
    sheetSyncFailed: 'Google Sheet సింక్ విఫలమైంది.',
    noSheetConnected: 'ఇంకా Google Sheet కనెక్ట్ కాలేదు.',
    juryEnteredToast: 'Event Jury టెస్ట్ విండో యాక్టివ్ — పూర్తి డెమో డేటా లోడ్ అయింది.',
    juryResetToast: 'Jury డెమో డేటా రీసెట్ అయింది.',
    acceptTermsToast: 'కొనసాగడానికి దయచేసి నిబంధనలు & షరతులను అంగీకరించండి.',
    sampleDataLoadedToast: (stores, items) => `${stores} దుకాణాల నమూనా డేటా లోడ్ అయింది (${items} రికార్డులు).`,
    sampleDataLoadedSpoken: 'నమూనా డేటా లోడ్ అయింది. మీరు అన్ని దుకాణాలు మరియు స్టాక్ వివరాలు చూడవచ్చు.',
    sampleDataFailed: 'నమూనా డేటా లోడ్ కాలేదు.',
    planUpdatedToast: 'దుకాణం ప్లాన్ అప్‌డేట్ అయింది.',
    planUpdateFailed: 'ప్లాన్ అప్‌డేట్ విఫలమైంది.',
    statusUpdatedToast: (active) => `దుకాణం స్థితి అప్‌డేట్ అయింది: ${active ? 'యాక్టివ్' : 'ఆపబడింది'}.`,
    statusUpdateFailed: 'స్థితి అప్‌డేట్ విఫలమైంది.',
    inviteCreatedToast: (code, shop) => `${shop} కోసం ఆహ్వాన కోడ్ ${code} సృష్టించబడింది.`,
    adminLoadFailed: 'అడ్మిన్ డ్యాష్‌బోర్డ్ లోడ్ కాలేదు.',
    stockDelegateScopeBanner: 'డెలిగేట్ యాక్సెస్: స్టాక్ మార్పులు యజమాని ఆమోదం క్యూకు వెళ్తాయి.',
    stockMyPendingRequests: 'నా పెండింగ్ అభ్యర్థనలు',
    stockProposeUpdateBtn: 'స్టాక్ మార్పు పంపండి',
    stockProposeChangeTitle: 'స్టాక్ మార్పు ప్రతిపాదన',
    stockDelegateStageSub: 'స్టాక్ అప్‌డేట్ అయ్యే ముందు యజమాని ఆమోదానికి పంపబడుతుంది.',
    stockSubmitApprovalBtn: 'ఆమోదం కోసం పంపండి',
    analyticsDelegateBanner: 'డెలిగేట్ వ్యూ · వస్తువుల పేర్లు & స్టాక్ స్థితి మాత్రమే (విలువలు దాచబడ్డాయి)',
    analyticsDelegateLockBody: 'అమ్మకాల మొత్తాలు మరియు ఉధార్ యజమానికి మాత్రమే. కింద టాప్ మరియు స్లో వస్తువుల పేర్లు చూడవచ్చు.',
    logsNoAbuseRecorded: 'అసభ్య భాష సంఘటనలు ఏవీ నమోదు కాలేదు. బహుభాషా రక్షణ సక్రియంగా ఉంది.',
  },
  kn: {
    readbackSaleSummary: (qty, unit, sku, amt, mode, loc) =>
      `ಮಾರಾಟ: -${qty} ${unit} ${sku} · ${fmtInr(amt)} (${mode}) · ${loc}`,
    readbackSaleSpoken: (loc, qty, unit, sku, amt, mode, isDel) =>
      isDel
        ? `${loc}: ${qty} ${unit} ${sku} (${mode}) — ಮಾಲೀಕರ ಅನುಮೋದನೆಗೆ ಕಳುಹಿಸಲೇ?`
        : `${loc}: ${qty} ${unit} ${sku} (${fmtInr(amt)} ${mode}) ಉಳಿಸಲೇ?`,
    delegatePendingApproval: (summary) =>
      `ಮಾಲೀಕರ ಅನುಮೋದನೆಗೆ ಕಳುಹಿಸಲಾಗಿದೆ${summary ? `: ${summary}` : ''}`,
    delegatePendingTitle: 'ಮಾಲೀಕರ ಅನುಮೋದನೆ ಬಾಕಿ ಇದೆ',
    delegateTrendingNamesOnly: (names) =>
      `ಟ್ರೆಂಡಿಂಗ್ ವಸ್ತುಗಳು (ಹೆಸರುಗಳು ಮಾತ್ರ — ಡೆಲಿಗೇಟ್ ನೋಟ): ${names}. ಹಣಕಾಸು ಅಂಕಿಅಂಶಗಳು ಮಾಲೀಕರಿಗೆ ಮಾತ್ರ.`,
    delegateNoTrendingYet: 'ಇನ್ನೂ ಟ್ರೆಂಡಿಂಗ್ ವಸ್ತುಗಳಿಲ್ಲ. ಹಣಕಾಸು ವಿವರಗಳು ಮಾಲೀಕರಿಗೆ ಮಾತ್ರ.',
    stoppedNotice: (p) => `ನಿಲ್ಲಿಸಲಾಗಿದೆ ("${p}")`,
    itemStockBranches: (name, branches) => `${name} — ${branches}`,
    lookupFailed: 'ಮಾಹಿತಿ ಹುಡುಕುವಲ್ಲಿ ದೋಷ ಉಂಟಾಯಿತು.',
    voiceAudioEnabled: 'Munim Ji ಧ್ವನಿ ಆನ್ ಆಗಿದೆ.',
    voiceAudioBlocked: 'ಬ್ರೌಸರ್ ಆಡಿಯೊವನ್ನು ನಿಲ್ಲಿಸಿದೆ — ಕೇಳಲು ಮೇಲಿನ ಬಟನ್ ಒತ್ತಿರಿ.',
    commandFailed: 'ಆದೇಶ ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
    presetFailed: 'ಮಾದರಿ ಆದೇಶ ವಿಫಲವಾಯಿತು.',
    confirmationFailed: 'ದೃಢೀಕರಣ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
    cancelFailed: 'ರದ್ದುಗೊಳಿಸುವಲ್ಲಿ ದೋಷ ಉಂಟಾಯಿತು.',
    stageFailed: 'ದೃಢೀಕರಣ ಸಿದ್ಧಪಡಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
    undoExpiredFallback: 'ಹಿಂಪಡೆಯುವ 5 ನಿಮಿಷಗಳ ಸಮಯ ಮುಗಿದಿದೆ.',
    nothingRecentToUndo: 'ಹಿಂಪಡೆಯಲು ಇತ್ತೀಚಿನ ದಾಖಲೆಗಳಿಲ್ಲ.',
    routineUpdateFailed: 'ದೈನಂದಿನ ಎಚ್ಚರಿಕೆ ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
    briefingTriggerFailed: 'ಸಾರಾಂಶ ತೋರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
    languageSaveFailed: 'ಭಾಷೆ ಉಳಿಸುವಲ್ಲಿ ದೋಷ ಉಂಟಾಯಿತು.',
    voicePrefsSaved: (wake, voice) => `"${wake}" ಮತ್ತು ಧ್ವನಿ (${voice}) ಉಳಿಸಲಾಗಿದೆ.`,
    micNetworkError: 'ಬ್ರೌಸರ್ ಧ್ವನಿ ಸೇವೆಗೆ ಸಂಪರ್ಕ ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
    micLangUnsupported: 'ಆಯ್ಕೆ ಮಾಡಿದ ಭಾಷೆಗೆ ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಬೆಂಬಲವಿಲ್ಲ.',
    micStoppedCode: (code) => `ಧ್ವನಿ ನಿಂತಿದೆ (${code}). ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.`,
    liveWsUnavailable: 'ಲೈವ್ ಧ್ವನಿ ಲಭ್ಯವಿಲ್ಲ — ಕೆಳಗೆ ಆದೇಶ ಟೈಪ್ ಮಾಡಿ.',
    browserVoiceUnavailable: 'ಬ್ರೌಸರ್ ಮೈಕ್ ಲಭ್ಯವಿಲ್ಲ — ದಯವಿಟ್ಟು ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.',
    geminiKeyNotSet: 'GEMINI_API_KEY ಸೆಟ್ ಆಗಿಲ್ಲ — ಲೈವ್ ಧ್ವನಿಗೆ ಕೀ ಅಗತ್ಯವಿದೆ.',
    liveVoiceError: 'ಲೈವ್ ಧ್ವನಿ ಸೆಷನ್ ದೋಷ.',
    liveConnError: 'ಲೈವ್ ಧ್ವನಿ ಸಂಪರ್ಕ ದೋಷ. ನೆಟ್‌ವರ್ಕ್ ಪರಿಶೀಲಿಸಿ.',
    liveDisconnected: (r) => `ಲೈವ್ ಧ್ವನಿ ಕಡಿತಗೊಂಡಿದೆ (${r})`,
    micPermissionDenied: 'ಮೈಕ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಅನುಮತಿಸಿ.',
    micNotFound: 'ಈ ಸಾಧನದಲ್ಲಿ ಮೈಕ್ರೊಫೋನ್ ಕಂಡುಬಂದಿಲ್ಲ.',
    micBusy: 'ಮೈಕ್ರೊಫೋನ್ ಬೇರೆ ಅಪ್ಲಿಕೇಶನ್‌ನಲ್ಲಿ ಬಳಕೆಯಲ್ಲಿದೆ.',
    googlePermCancelled: 'Google ಅನುಮತಿ ರದ್ದುಗೊಂಡಿದೆ.',
    sheetCreateFailed: 'Google Sheet ರಚಿಸಲು ವಿಫಲವಾಗಿದೆ.',
    sheetConnectFailed: 'Google Sheet ಸಂಪರ್ಕಿಸಲು ವಿಫಲವಾಗಿದೆ.',
    sheetSyncFailed: 'Google Sheet ಸಿಂಕ್ ವಿಫಲವಾಗಿದೆ.',
    noSheetConnected: 'ಇನ್ನೂ ಯಾವುದೇ Google Sheet ಸಂಪರ್ಕವಾಗಿಲ್ಲ.',
    juryEnteredToast: 'Event Jury ಟೆಸ್ಟ್ ವಿಂಡೋ ಸಕ್ರಿಯ — ಪೂರ್ಣ ಡೆಮೊ ಡೇಟಾ ಲೋಡ್ ಆಗಿದೆ.',
    juryResetToast: 'Jury ಡೆಮೊ ಡೇಟಾ ಮರುಹೊಂದಿಸಲಾಗಿದೆ.',
    acceptTermsToast: 'ಮುಂದುವರಿಯಲು ದಯವಿಟ್ಟು ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳನ್ನು ಒಪ್ಪಿಕೊಳ್ಳಿ.',
    sampleDataLoadedToast: (stores, items) => `${stores} ಅಂಗಡಿಗಳ ಮಾದರಿ ಡೇಟಾ ಲೋಡ್ ಆಗಿದೆ (${items} ದಾಖಲೆಗಳು).`,
    sampleDataLoadedSpoken: 'ಮಾದರಿ ಡೇಟಾ ಲೋಡ್ ಆಗಿದೆ. ನೀವು ಎಲ್ಲಾ ಅಂಗಡಿಗಳು ಮತ್ತು ಸ್ಟಾಕ್ ಪರಿಶೀಲಿಸಬಹುದು.',
    sampleDataFailed: 'ಮಾದರಿ ಡೇಟಾ ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
    planUpdatedToast: 'ಅಂಗಡಿ ಯೋಜನೆ ನವೀಕರಿಸಲಾಗಿದೆ.',
    planUpdateFailed: 'ಯೋಜನೆ ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.',
    statusUpdatedToast: (active) => `ಅಂಗಡಿ ಸ್ಥಿತಿ ನವೀಕರಿಸಲಾಗಿದೆ: ${active ? 'ಸಕ್ರಿಯ' : 'ತಡೆಹಿಡಿಯಲಾಗಿದೆ'}.`,
    statusUpdateFailed: 'ಸ್ಥಿತಿ ನವೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.',
    inviteCreatedToast: (code, shop) => `${shop} ಗಾಗಿ ಆಹ್ವಾನ ಕೋಡ್ ${code} ರಚಿಸಲಾಗಿದೆ.`,
    adminLoadFailed: 'ಅಡ್ಮಿನ್ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ.',
    stockDelegateScopeBanner: 'ಡೆಲಿಗೇಟ್ ಪ್ರವೇಶ: ಸ್ಟಾಕ್ ಬದಲಾವಣೆಗಳು ಮಾಲೀಕರ ಅನುಮೋದನೆ ಸರದಿಗೆ ಹೋಗುತ್ತವೆ.',
    stockMyPendingRequests: 'ನನ್ನ ಬಾಕಿ ವಿನಂತಿಗಳು',
    stockProposeUpdateBtn: 'ಸ್ಟಾಕ್ ಬದಲಾವಣೆ ಕಳುಹಿಸಿ',
    stockProposeChangeTitle: 'ಸ್ಟಾಕ್ ಬದಲಾವಣೆ ಪ್ರಸ್ತಾವ',
    stockDelegateStageSub: 'ಸ್ಟಾಕ್ ನವೀಕರಣದ ಮೊದಲು ಮಾಲೀಕರ ಅನುಮೋದನೆಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.',
    stockSubmitApprovalBtn: 'ಅನುಮೋದನೆಗೆ ಕಳುಹಿಸಿ',
    analyticsDelegateBanner: 'ಡೆಲಿಗೇಟ್ ನೋಟ · ವಸ್ತುಗಳ ಹೆಸರು ಮತ್ತು ಸ್ಟಾಕ್ ಸ್ಥಿತಿ ಮಾತ್ರ (ಮೊತ್ತ ಮರೆಮಾಡಲಾಗಿದೆ)',
    analyticsDelegateLockBody: 'ಮಾರಾಟದ ಮೊತ್ತ ಮತ್ತು ಉಧಾರ್ ಮಾಲೀಕರಿಗೆ ಮಾತ್ರ. ಕೆಳಗೆ ಟಾಪ್ ಮತ್ತು ನಿಧಾನ ವಸ್ತುಗಳ ಹೆಸರುಗಳನ್ನು ನೋಡಬಹುದು.',
    logsNoAbuseRecorded: 'ಯಾವುದೇ ಅಸಭ್ಯ ಭಾಷೆ ಘಟನೆ ದಾಖಲಾಗಿಲ್ಲ. ಬಹುಭಾಷಾ ರಕ್ಷಣೆ ಸಕ್ರಿಯವಾಗಿದೆ.',
  },
  bn: {
    readbackSaleSummary: (qty, unit, sku, amt, mode, loc) =>
      `বিক্রি: -${qty} ${unit} ${sku} · ${fmtInr(amt)} (${mode}) · ${loc}`,
    readbackSaleSpoken: (loc, qty, unit, sku, amt, mode, isDel) =>
      isDel
        ? `${loc}: ${qty} ${unit} ${sku} (${mode}) — মালিকের অনুমোদনের জন্য পাঠাব?`
        : `${loc}: ${qty} ${unit} ${sku} (${fmtInr(amt)} ${mode}) সেভ করব?`,
    delegatePendingApproval: (summary) =>
      `মালিকের অনুমোদনের জন্য পাঠানো হয়েছে${summary ? `: ${summary}` : ''}`,
    delegatePendingTitle: 'মালিকের অনুমোদন বাকি',
    delegateTrendingNamesOnly: (names) =>
      `ট্রেন্ডিং পণ্য (শুধুমাত্র নাম — ডেলিগেট ভিউ): ${names}। আর্থিক হিসাব শুধুমাত্র মালিকের জন্য।`,
    delegateNoTrendingYet: 'এখনো কোনো ট্রেন্ডিং পণ্য নেই। আর্থিক হিসাব শুধুমাত্র মালিকের জন্য।',
    stoppedNotice: (p) => `থামানো হয়েছে ("${p}")`,
    itemStockBranches: (name, branches) => `${name} — ${branches}`,
    lookupFailed: 'তথ্য খুঁজতে সমস্যা হয়েছে।',
    voiceAudioEnabled: 'Munim Ji-র ভয়েস চালু হয়েছে।',
    voiceAudioBlocked: 'ব্রাউজার অডিও বন্ধ করেছে — শুনতে ওপরের বোতামে ট্যাপ করুন।',
    commandFailed: 'কমান্ড সম্পন্ন করা যায়নি।',
    presetFailed: 'নমুনা কমান্ড চালানো যায়নি।',
    confirmationFailed: 'নিশ্চিতকরণ সেভ করা যায়নি।',
    cancelFailed: 'বাতিল করতে সমস্যা হয়েছে।',
    stageFailed: 'নিশ্চিতকরণ তৈরি করা যায়নি।',
    undoExpiredFallback: 'ফেরত নেওয়ার 5 মিনিটের সময় শেষ হয়েছে।',
    nothingRecentToUndo: 'ফেরত নেওয়ার মতো সাম্প্রতিক এন্ট্রি নেই।',
    routineUpdateFailed: 'দৈনিক অ্যালার্ট আপডেট করা যায়নি।',
    briefingTriggerFailed: 'সারাংশ প্রিভিউ চালানো যায়নি।',
    languageSaveFailed: 'ভাষা সেভ করতে সমস্যা হয়েছে।',
    voicePrefsSaved: (wake, voice) => `"${wake}" এবং ভয়েস (${voice}) সেভ হয়েছে।`,
    micNetworkError: 'ব্রাউজার ভয়েস পরিষেবায় সংযোগ করা যায়নি। নিচে টাইপ করুন।',
    micLangUnsupported: 'নির্বাচিত ভাষার ভয়েস এই ব্রাউজারে সমর্থিত নয়।',
    micStoppedCode: (code) => `ভয়েস বন্ধ হয়েছে (${code})। নিচে টাইপ করুন বা আবার চেষ্টা করুন।`,
    liveWsUnavailable: 'লাইভ ভয়েস অনুপলব্ধ — নিচে কমান্ড টাইপ করুন।',
    browserVoiceUnavailable: 'ব্রাউজার মাইক উপলব্ধ নয় — অনুগ্রহ করে নিচে টাইপ করুন।',
    geminiKeyNotSet: 'GEMINI_API_KEY সেট করা নেই — লাইভ ভয়েসের জন্য কী প্রয়োজন।',
    liveVoiceError: 'লাইভ ভয়েস সেশনে ত্রুটি হয়েছে।',
    liveConnError: 'লাইভ ভয়েস সংযোগে ত্রুটি। নেটওয়ার্ক পরীক্ষা করুন।',
    liveDisconnected: (r) => `লাইভ ভয়েস বিচ্ছিন্ন হয়েছে (${r})`,
    micPermissionDenied: 'মাইক্রোফোনের অনুমতি বন্ধ আছে। ব্রাউজার সেটিংস থেকে অনুমতি দিন।',
    micNotFound: 'এই ডিভাইসে কোনো মাইক্রোফোন পাওয়া যায়নি।',
    micBusy: 'মাইক্রোফোন অন্য অ্যাপে ব্যবহৃত হচ্ছে।',
    googlePermCancelled: 'Google অনুমতি বাতিল করা হয়েছে।',
    sheetCreateFailed: 'Google Sheet তৈরি করতে ব্যর্থ হয়েছে।',
    sheetConnectFailed: 'Google Sheet সংযুক্ত করতে ব্যর্থ হয়েছে।',
    sheetSyncFailed: 'Google Sheet সিঙ্ক করা যায়নি।',
    noSheetConnected: 'এখনো কোনো Google Sheet সংযুক্ত নেই।',
    juryEnteredToast: 'Event Jury টেস্ট উইন্ডো সক্রিয় — সম্পূর্ণ ডেমো ডেটা লোড হয়েছে।',
    juryResetToast: 'Jury ডেমো ডেটা রিসেট হয়েছে।',
    acceptTermsToast: 'এগিয়ে যেতে অনুগ্রহ করে শর্তাবলী স্বীকার করুন।',
    sampleDataLoadedToast: (stores, items) => `${stores}টি দোকানের নমুনা ডেটা লোড হয়েছে (${items}টি রেকর্ড)।`,
    sampleDataLoadedSpoken: 'নমুনা টেস্ট ডেটা লোড হয়েছে। আপনি সব দোকান ও স্টক দেখতে পারেন।',
    sampleDataFailed: 'নমুনা ডেটা লোড করা যায়নি।',
    planUpdatedToast: 'দোকানের প্ল্যান আপডেট হয়েছে।',
    planUpdateFailed: 'প্ল্যান আপডেট করা যায়নি।',
    statusUpdatedToast: (active) => `দোকানের স্থিতি আপডেট হয়েছে: ${active ? 'সক্রিয়' : 'স্থগিত'}।`,
    statusUpdateFailed: 'স্থিতি আপডেট করা যায়নি।',
    inviteCreatedToast: (code, shop) => `${shop}-এর জন্য আমন্ত্রণ কোড ${code} তৈরি হয়েছে।`,
    adminLoadFailed: 'অ্যাডমিন ড্যাশবোর্ড লোড করা যায়নি।',
    stockDelegateScopeBanner: 'ডেলিগেট অ্যাক্সেস: স্টক পরিবর্তন মালিকের অনুমোদনের জন্য পাঠানো হয়।',
    stockMyPendingRequests: 'আমার মুলতুবি অনুরোধ',
    stockProposeUpdateBtn: 'স্টক পরিবর্তনের প্রস্তাব',
    stockProposeChangeTitle: 'স্টক পরিবর্তনের প্রস্তাব',
    stockDelegateStageSub: 'স্টক আপডেটের আগে এটি মালিকের অনুমোদনের জন্য পাঠানো হয়।',
    stockSubmitApprovalBtn: 'অনুমোদনের জন্য পাঠান',
    analyticsDelegateBanner: 'ডেলিগেট ভিউ · শুধুমাত্র পণ্যের নাম এবং স্টক অবস্থা (টাকার অঙ্ক গোপন)',
    analyticsDelegateLockBody: 'বিক্রির অঙ্ক এবং উধার শুধুমাত্র মালিকের জন্য। নিচে শীর্ষ ও ধীর গতির পণ্যের নাম দেখতে পারেন।',
    logsNoAbuseRecorded: 'কোনো অশালীন ভাষার ঘটনা নথিভুক্ত হয়নি। বহুভাষিক সুরক্ষা সক্রিয় আছে।',
  },
  ta: {
    readbackSaleSummary: (qty, unit, sku, amt, mode, loc) =>
      `விற்பனை: -${qty} ${unit} ${sku} · ${fmtInr(amt)} (${mode}) · ${loc}`,
    readbackSaleSpoken: (loc, qty, unit, sku, amt, mode, isDel) =>
      isDel
        ? `${loc}: ${qty} ${unit} ${sku} (${mode}) — உரிமையாளர் ஒப்புதலுக்கு அனுப்பவா?`
        : `${loc}: ${qty} ${unit} ${sku} (${fmtInr(amt)} ${mode}) சேமிக்கவா?`,
    delegatePendingApproval: (summary) =>
      `உரிமையாளர் ஒப்புதலுக்கு அனுப்பப்பட்டது${summary ? `: ${summary}` : ''}`,
    delegatePendingTitle: 'உரிமையாளர் ஒப்புதல் நிலுவையில் உள்ளது',
    delegateTrendingNamesOnly: (names) =>
      `பிரபல பொருட்கள் (பெயர்கள் மட்டும் — டெலிகேட் பார்வை): ${names}. நிதி விவரங்கள் உரிமையாளருக்கு மட்டுமே.`,
    delegateNoTrendingYet: 'இன்னும் பிரபல பொருட்கள் இல்லை. நிதி விவரங்கள் உரிமையாளருக்கு மட்டுமே.',
    stoppedNotice: (p) => `நிறுத்தப்பட்டது ("${p}")`,
    itemStockBranches: (name, branches) => `${name} — ${branches}`,
    lookupFailed: 'தகவலைத் தேடுவதில் சிக்கல் ஏற்பட்டது.',
    voiceAudioEnabled: 'Munim Ji குரல் இயக்கப்பட்டது.',
    voiceAudioBlocked: 'உலாவி ஒலியைத் தடுத்துள்ளது — கேட்க மேலே தட்டவும்.',
    commandFailed: 'கட்டளை நிறைவேற்ற முடியவில்லை.',
    presetFailed: 'மாதிரி கட்டளை இயக்க முடியவில்லை.',
    confirmationFailed: 'உறுதிப்படுத்தல் சேமிக்க முடியவில்லை.',
    cancelFailed: 'ரத்து செய்வதில் சிக்கல்.',
    stageFailed: 'உறுதிப்படுத்தல் தயார் செய்ய முடியவில்லை.',
    undoExpiredFallback: 'திரும்பப் பெறும் 5 நிமிட நேரம் முடிந்தது.',
    nothingRecentToUndo: 'திரும்பப் பெற சமீபத்திய பதிவுகள் இல்லை.',
    routineUpdateFailed: 'தினசரி அறிவிப்பை மாற்ற முடியவில்லை.',
    briefingTriggerFailed: 'சுருக்கத்தைக் காட்ட முடியவில்லை.',
    languageSaveFailed: 'மொழியைச் சேமிப்பதில் சிக்கல்.',
    voicePrefsSaved: (wake, voice) => `"${wake}" மற்றும் குரல் (${voice}) சேமிக்கப்பட்டது.`,
    micNetworkError: 'உலாவி குரல் சேவையை இணைக்க முடியவில்லை. கீழே தட்டச்சு செய்யவும்.',
    micLangUnsupported: 'தேர்ந்தெடுத்த மொழிக்கு இந்த உலாவியில் குரல் ஆதரவு இல்லை.',
    micStoppedCode: (code) => `குரல் நிறுத்தப்பட்டது (${code}). கீழே தட்டச்சு செய்யவும் அல்லது மீண்டும் முயலவும்.`,
    liveWsUnavailable: 'நேரடி குரல் கிடைக்கவில்லை — கீழே தட்டச்சு செய்யவும்.',
    browserVoiceUnavailable: 'உலாவி மைக் கிடைக்கவில்லை — கீழே தட்டச்சு செய்யவும்.',
    geminiKeyNotSet: 'GEMINI_API_KEY அமைக்கப்படவில்லை — நேரடி குரலுக்கு விசை தேவை.',
    liveVoiceError: 'நேரடி குரல் அமர்வில் பிழை.',
    liveConnError: 'நேரடி குரல் இணைப்புப் பிழை. இணையத்தைச் சரிபார்க்கவும்.',
    liveDisconnected: (r) => `நேரடி குரல் துண்டிக்கப்பட்டது (${r})`,
    micPermissionDenied: 'மைக் அனுமதி மறுக்கப்பட்டது. உலாவி அமைப்புகளில் அனுமதிக்கவும்.',
    micNotFound: 'இந்தச் சாதனத்தில் மைக்ரோஃபோன் இல்லை.',
    micBusy: 'மைக்ரோஃபோன் வேறு செயலியில் பயன்பாட்டில் உள்ளது.',
    googlePermCancelled: 'Google அனுமதி ரத்து செய்யப்பட்டது.',
    sheetCreateFailed: 'Google Sheet உருவாக்க முடியவில்லை.',
    sheetConnectFailed: 'Google Sheet இணைக்க முடியவில்லை.',
    sheetSyncFailed: 'Google Sheet ஒத்திசைக்க முடியவில்லை.',
    noSheetConnected: 'இன்னும் எந்த Google Sheet-உம் இணைக்கப்படவில்லை.',
    juryEnteredToast: 'Event Jury சோதனைச் சாளரம் தயார் — முழு டெமோ தரவு ஏற்றப்பட்டது.',
    juryResetToast: 'Jury டெமோ தரவு மீட்டமைக்கப்பட்டது.',
    acceptTermsToast: 'தொடர விதிமுறைகள் மற்றும் நிபந்தனைகளை ஏற்கவும்.',
    sampleDataLoadedToast: (stores, items) => `${stores} கடைகளின் மாதிரி தரவு ஏற்றப்பட்டது (${items} பதிவுகள்).`,
    sampleDataLoadedSpoken: 'மாதிரி தரவு ஏற்றப்பட்டது. அனைத்து கடைகளையும் சரக்கையும் பார்க்கலாம்.',
    sampleDataFailed: 'மாதிரி தரவை ஏற்ற முடியவில்லை.',
    planUpdatedToast: 'கடைத் திட்டம் புதுப்பிக்கப்பட்டது.',
    planUpdateFailed: 'திட்டத்தைப் புதுப்பிக்க முடியவில்லை.',
    statusUpdatedToast: (active) => `கடை நிலை புதுப்பிக்கப்பட்டது: ${active ? 'செயலில்' : 'நிறுத்தப்பட்டது'}.`,
    statusUpdateFailed: 'நிலையைப் புதுப்பிக்க முடியவில்லை.',
    inviteCreatedToast: (code, shop) => `${shop} க்கான அழைப்புக் குறியீடு ${code} உருவாக்கப்பட்டது.`,
    adminLoadFailed: 'நிர்வாகப் பலகையை ஏற்ற முடியவில்லை.',
    stockDelegateScopeBanner: 'டெலிகேட் அணுகல்: சரக்கு மாற்றங்கள் உரிமையாளர் ஒப்புதல் வரிசைக்குச் செல்லும்.',
    stockMyPendingRequests: 'எனது நிலுவை கோரிக்கைகள்',
    stockProposeUpdateBtn: 'மாற்றம் பரிந்துரைக்கவும்',
    stockProposeChangeTitle: 'சரக்கு மாற்றப் பரிந்துரை',
    stockDelegateStageSub: 'சரக்கு புதுப்பிக்கப்படுவதற்கு முன் உரிமையாளர் ஒப்புதலுக்கு அனுப்பப்படும்.',
    stockSubmitApprovalBtn: 'ஒப்புதலுக்கு அனுப்பு',
    analyticsDelegateBanner: 'டெலிகேட் பார்வை · பொருள் பெயர்கள் & சரக்கு நிலை மட்டும் (தொகை மறைக்கப்பட்டது)',
    analyticsDelegateLockBody: 'விற்பனைத் தொகை மற்றும் கடன் உரிமையாளருக்கு மட்டுமே. கீழே டாப் மற்றும் மெதுவான பொருட்களின் பெயர்களைப் பார்க்கலாம்.',
    logsNoAbuseRecorded: 'தகாத மொழி நிகழ்வுகள் எதுவும் பதிவாகவில்லை. பன்மொழி பாதுகாப்பு செயலில் உள்ளது.',
  },
  en: {
    readbackSaleSummary: (qty, unit, sku, amt, mode, loc) =>
      `Sale: -${qty} ${unit} ${sku} · ${fmtInr(amt)} (${mode}) · ${loc}`,
    readbackSaleSpoken: (loc, qty, unit, sku, amt, mode, isDel) =>
      isDel
        ? `${loc}: ${qty} ${unit} ${sku} (${mode}) — send for owner approval?`
        : `${loc}: save sale of ${qty} ${unit} ${sku} (${fmtInr(amt)} ${mode})?`,
    delegatePendingApproval: (summary) =>
      `Submitted for Owner Approval${summary ? `: ${summary}` : ''}`,
    delegatePendingTitle: 'Pending Owner Approval',
    delegateTrendingNamesOnly: (names) =>
      `Trending items (names only — delegate view): ${names}. Financial figures remain owner-only.`,
    delegateNoTrendingYet: 'No trending product names yet. Financial totals remain owner-only.',
    stoppedNotice: (p) => `Stopped ("${p}")`,
    itemStockBranches: (name, branches) => `${name} — ${branches}`,
    lookupFailed: 'Lookup failed.',
    voiceAudioEnabled: 'Munim Ji voice audio enabled.',
    voiceAudioBlocked: 'Browser muted speaker audio — tap "Tap to Hear Munim Ji" to enable voice.',
    commandFailed: 'Command failed.',
    presetFailed: 'Preset execution failed.',
    confirmationFailed: 'Confirmation failed.',
    cancelFailed: 'Cancel failed.',
    stageFailed: 'Could not stage confirmation.',
    undoExpiredFallback: 'Undo window expired.',
    nothingRecentToUndo: 'Nothing recent to undo.',
    routineUpdateFailed: 'Failed to update routine.',
    briefingTriggerFailed: 'Failed to trigger briefing.',
    languageSaveFailed: 'Failed to save language.',
    voicePrefsSaved: (wake, voice) => `Saved "${wake}" & human voice (${voice}).`,
    micNetworkError: 'Browser voice could not reach its speech service. Check internet or type below.',
    micLangUnsupported: 'This browser does not support voice for the selected language. Try another language or type below.',
    micStoppedCode: (code) => `Browser voice stopped (${code}). Type a command below or try again.`,
    liveWsUnavailable: 'Live WebSocket streaming unavailable — type a command or use Chrome voice input.',
    browserVoiceUnavailable: 'Browser voice unavailable here — use Sample Presets or type a command below.',
    geminiKeyNotSet: 'GEMINI_API_KEY key not set — live voice requires GEMINI_API_KEY.',
    liveVoiceError: 'Live voice session error.',
    liveConnError: 'Live voice connection error. Check network or API key.',
    liveDisconnected: (r) => `Live voice disconnected (${r})`,
    micPermissionDenied: 'Microphone access blocked. Allow microphone permission in browser settings and retry.',
    micNotFound: 'No microphone detected on this device.',
    micBusy: 'Microphone is busy in another app or tab.',
    googlePermCancelled: 'Google permission cancelled.',
    sheetCreateFailed: 'Failed to create Google Sheet.',
    sheetConnectFailed: 'Failed to connect sheet.',
    sheetSyncFailed: 'Sheet sync failed.',
    noSheetConnected: 'No Google Sheet connected yet. Create or connect a sheet first.',
    juryEnteredToast: 'Event Jury Test Window active — full predefined dataset loaded.',
    juryResetToast: 'Jury demo dataset reset cleanly.',
    acceptTermsToast: 'Please accept the Terms of Use & Proprietary IP Policy to continue.',
    sampleDataLoadedToast: (stores, items) => `Loaded full sample data across ${stores} stores (${items} records synced).`,
    sampleDataLoadedSpoken: 'Sample test data has been loaded. You can inspect all stores, stock, and voice logs.',
    sampleDataFailed: 'Failed to load sample data.',
    planUpdatedToast: 'Shop subscription plan updated.',
    planUpdateFailed: 'Failed to update plan.',
    statusUpdatedToast: (active) => `Shop status updated to ${active ? 'Active' : 'Paused'}.`,
    statusUpdateFailed: 'Failed to update status.',
    inviteCreatedToast: (code, shop) => `Invite ${code} created for ${shop}.`,
    adminLoadFailed: 'Failed to load Admin dashboard.',
    stockDelegateScopeBanner: 'Delegate Scope: Stock updates are submitted to the Owner Approval Queue and only update inventory after approval.',
    stockMyPendingRequests: 'My Pending Requests',
    stockProposeUpdateBtn: 'Propose Stock Update',
    stockProposeChangeTitle: 'Propose Stock Change',
    stockDelegateStageSub: 'This proposal goes to the owner approval queue before updating official stock.',
    stockSubmitApprovalBtn: 'Submit for Owner Approval',
    analyticsDelegateBanner: 'Delegate view · Product names & qualitative stock status only (all values hidden)',
    analyticsDelegateLockBody: 'Financial figures, revenue totals, unit counts, and Hisab/Udhaar are permanently owner-only. You can view top trending and slow-moving item names below.',
    logsNoAbuseRecorded: 'No abusive or profane language incidents recorded. Multilingual guardrail protection is active.',
  },
};

export function getRuntimeMessages(lang?: AppLang | string | null): LocalizedRuntimeMessages {
  return RUNTIME_MESSAGES[normalizeAppLang(lang)];
}
