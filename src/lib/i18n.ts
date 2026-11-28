export type AppLang = 'hinglish' | 'en';

export interface UiCopy {
  nav: {
    counter: string;
    stock: string;
    cashflow: string;
    analytics: string;
    logs: string;
  };
  header: {
    ownerMode: string;
    staffMode: string;
    ownerShort: string;
    staffShort: string;
    switchRole: string;
    signOut: string;
    settings: string;
  };
  counter: {
    title: string;
    subtitle: string;
    ptt: string;
    handsFree: string;
    orbIdleTitle: string;
    orbIdleSub: string;
    orbConnectingTitle: string;
    orbConnectingSub: string;
    orbListeningTitle: string;
    orbListeningSub: string;
    orbSpeakingTitle: string;
    orbSpeakingSub: string;
    orbProcessingTitle: string;
    orbProcessingSub: string;
    inputPlaceholder: string;
    send: string;
    working: string;
    quickPromptsTitle: string;
    conversationTitle: string;
    conversationEmpty: string;
    undoLast: string;
    thisWeeksSales: string;
    topMovingTitle: string;
    cashLabel: string;
    upiLabel: string;
    udhaarLabel: string;
    staffLockTitle: string;
    staffLockBody: string;
    unlockOwnerPin: string;
    todaysReceipts: (count: number) => string;
    noReceiptsYet: string;
    shareOnWhatsapp: string;
    whatsappShort: string;
    confirmBtn: string;
    undoBtn: string;
    cancelBtn: string;
    savedBadge: string;
    cancelledBadge: string;
    revertedBadge: string;
    pausedNoticeTitle: string;
    pausedNoticeBody: string;
    fullReportLink: string;
    inlineSalesTitle: string;
    inlineCashflowTitle: string;
    inlineStockTitle: string;
    receivablesLabel: string;
    payablesLabel: string;
    inStockLabel: string;
    lowLabel: string;
    criticalLabel: string;
    formatDeltaSubtext: (absDiffInr: number, isUp: boolean, absPct: number | null) => string;
  };
  analytics: {
    title: string;
    subtitle: string;
    weeklyTrendTitle: string;
    weeklyTrendSub: string;
    paymentSplitTitle: string;
    paymentSplitSub: string;
    fastMovingTitle: string;
    fastMovingSub: string;
    slowDeadTitle: string;
    slowDeadSub: string;
    branchValueTitle: string;
    branchValueSub: string;
    noSalesYet: string;
    noSlowAlerts: string;
    zeroSalesTag: string;
    lowStockTag: string;
    criticalStockTag: string;
    totalValueLabel: string;
    unitsLabel: string;
    ownerLockTitle: string;
    ownerLockBody: string;
    unlockBtn: string;
  };
  stock: {
    title: string;
    searchPlaceholder: string;
    allItems: string;
    lowAlerts: string;
    emptyState: string;
    adjustBtn: string;
    transferBtn: string;
    priceLabel: string;
  };
  cashflow: {
    overdueTitle: string;
    overdueSub: (count: number) => string;
    upcomingTitle: string;
    upcomingSub: (count: number) => string;
    partiesTitle: string;
    partiesSub: string;
    partPaymentBtn: string;
    remindBtn: string;
    payablesTitle: string;
    routinesTitle: string;
    ownerLockTitle: string;
    ownerLockBody: string;
    unlockBtn: string;
  };
  logs: {
    title: string;
    subtitle: string;
    emptyState: string;
    simulateUndo: string;
    syncedLabel: string;
    pendingLabel: string;
    undoBtn: string;
    revertedTag: string;
  };
  settings: {
    title: string;
    excelTitle: string;
    excelDesc: string;
    uploadExcelBtn: string;
    sheetsTitle: string;
    sheetsDesc: string;
    authorizeSheets: string;
    createSheet: string;
    openSheet: string;
    appendRows: (count: number) => string;
    connectSheetPlaceholder: string;
    connectSheetBtn: string;
    accountTitle: string;
    switchShopBtn: string;
    adminTitle: string;
    adminDesc: string;
    adminBtn: string;
    closeBtn: string;
  };
}

export const UI_COPY: Record<AppLang, UiCopy> = {
  hinglish: {
    nav: {
      counter: 'Counter',
      stock: 'Stock',
      cashflow: 'Hisaab',
      analytics: 'Report',
      logs: 'History',
    },
    header: {
      ownerMode: 'Owner Mode',
      staffMode: 'Staff Mode',
      ownerShort: 'Owner',
      staffShort: 'Staff',
      switchRole: 'Badlein',
      signOut: 'Sign Out',
      settings: 'Settings',
    },
    counter: {
      title: 'Bolne Wala Counter',
      subtitle: 'Apni Bharatiya bhasha mein bolein · 20s silent par auto-band',
      ptt: 'Tap-to-Talk',
      handsFree: 'Hands-free',
      orbIdleTitle: 'Boliye 🎤',
      orbIdleSub: 'Apni bhasha mein bikri, stock ya udhaar poochiye',
      orbConnectingTitle: 'Connecting...',
      orbConnectingSub: 'Aapki aawaz sunne ki taiyari ho rahi hai',
      orbListeningTitle: 'Listening...',
      orbListeningSub: 'Ab bolein · Band karne ke liye mic tap karein',
      orbSpeakingTitle: 'Speaking...',
      orbSpeakingSub: 'Rokne ke liye mic par tap karein',
      orbProcessingTitle: 'Hisaab check ho raha hai...',
      orbProcessingSub: 'Item, branch aur pakke numbers verify ho rahe hain',
      inputPlaceholder: 'Apni baat likhein (jaise: Godown mein 10 carton tel add karo)...',
      send: 'Bhejein',
      working: 'Rukiye...',
      quickPromptsTitle: 'Jaldee poochiye',
      conversationTitle: 'Baatcheet',
      conversationEmpty: 'Mic dabayein ya neeche diye sawal par tap karein.',
      undoLast: 'Pichla Undo',
      thisWeeksSales: 'Is Hafte ki Bikri',
      topMovingTitle: 'Sabse Zyada Bikne Wale Items',
      cashLabel: 'Cash',
      upiLabel: 'UPI',
      udhaarLabel: 'Udhaar',
      staffLockTitle: 'Staff Mode Chalu Hai',
      staffLockBody:
        'Bikri totals, udhaar aur branch transfer Owner PIN se surakshit hain. Aap item ka stock check aur update kar sakte hain.',
      unlockOwnerPin: 'Owner PIN Daalein',
      todaysReceipts: (count) => `Aaj ki Receipts (${count})`,
      noReceiptsYet: 'Aaj abhi tak koi receipt nahi bani.',
      shareOnWhatsapp: 'WhatsApp par Bhejein',
      whatsappShort: 'WhatsApp',
      confirmBtn: 'Pakka Karein',
      undoBtn: 'Undo',
      cancelBtn: 'Radd Karein',
      savedBadge: 'Save Ho Gaya',
      cancelledBadge: 'Radd',
      revertedBadge: 'Wapas Liya',
      pausedNoticeTitle: 'Voice Counter Abhi Paused Hai',
      pausedNoticeBody:
        'Admin Panel se is dukaan ka voice mic pause kiya gaya hai. Resume karne ke liye Settings -> Admin kholein.',
      fullReportLink: 'Full Report dekhein →',
      inlineSalesTitle: '4-Hafte ki Bikri aur Payment Split',
      inlineCashflowTitle: 'Udhaar vs. Dene Wale Bills',
      inlineStockTitle: 'Dukaan Stock Health',
      receivablesLabel: 'Lene Hain (Udhaar)',
      payablesLabel: 'Dene Hain (Bills)',
      inStockLabel: 'In Stock',
      lowLabel: 'Kam',
      criticalLabel: 'Critical',
      formatDeltaSubtext: (absDiffInr, isUp, absPct) => {
        const amt = `₹${Math.round(absDiffInr).toLocaleString('en-IN')}`;
        const pctStr = absPct !== null ? ` (${isUp ? '↑' : '↓'} ${Math.round(absPct)}%)` : '';
        return isUp
          ? `Pichle hafte se ${amt} zyada${pctStr}`
          : `Pichle hafte se ${amt} kam${pctStr}`;
      },
    },
    analytics: {
      title: 'Dukaan Report aur Analytics',
      subtitle: '4-hafte ki bikri trend, payment mode, tez bikne wale items aur branch stock value',
      weeklyTrendTitle: 'Hafte-dar-Hafte Bikri (Pichle 4 Hafte)',
      weeklyTrendSub: 'Har hafte ki kul bikri ₹ mein',
      paymentSplitTitle: 'Payment Mode Split',
      paymentSplitSub: 'UPI vs. Cash vs. Udhaar hissa',
      fastMovingTitle: 'Top 5 Tez Bikne Wale Items',
      fastMovingSub: 'Sabse zyada revenue dene wale SKUs',
      slowDeadTitle: 'Slow / Kam Stock Alerts',
      slowDeadSub: 'Dheemi bikri ya kam stock wale items',
      branchValueTitle: 'Branch-wise Stock Value (₹)',
      branchValueSub: 'Main Store, Godown aur Branch 2 ka kul stock moolya',
      noSalesYet: 'Abhi tak koi sales entry record nahi hui hai.',
      noSlowAlerts: 'Sabhi items acchi speed se bik rahe hain aur stock mein hain.',
      zeroSalesTag: 'No recent sale',
      lowStockTag: 'Kam Stock',
      criticalStockTag: 'Critical Stock',
      totalValueLabel: 'Kul Value',
      unitsLabel: 'units',
      ownerLockTitle: 'Sales Report ke liye Owner PIN Chahiye',
      ownerLockBody:
        'Hafte-dar-hafte bikri aur payment split sirf Shop Owner dekh sakte hain. Neeche branch stock details dekhein.',
      unlockBtn: 'Owner PIN Se Kholein',
    },
    stock: {
      title: 'Dukaan aur Godown Stock',
      searchPlaceholder: 'Item dhoondhein...',
      allItems: 'Sabhi Items',
      lowAlerts: 'Kam Stock Alerts',
      emptyState: 'Koi item nahi mila.',
      adjustBtn: 'Adjust Stock',
      transferBtn: 'Transfer Branch',
      priceLabel: 'Rate',
    },
    cashflow: {
      overdueTitle: 'Lene Wale Paise (Udhaar)',
      overdueSub: (count) => `${count} grahakon ka payment overdue ya aaj due hai`,
      upcomingTitle: 'Dene Wale Bills (48h)',
      upcomingSub: (count) => `${count} bills agle 48 ghante mein due hain`,
      partiesTitle: 'Grahak Udhaar Khata',
      partiesSub: 'Reminder bhejein ya part jama karein',
      partPaymentBtn: 'Part Payment',
      remindBtn: 'Remind',
      payablesTitle: 'Aane Wale Bills aur Kharch',
      routinesTitle: 'Rozana Hisaab Alerts',
      ownerLockTitle: 'Hisaab Ke Liye Owner PIN Chahiye',
      ownerLockBody:
        'Grahak udhaar balance, aane wale bills aur WhatsApp reminders sirf Shop Owner dekh sakte hain.',
      unlockBtn: 'Owner PIN (1234) Se Kholein',
    },
    logs: {
      title: 'History',
      subtitle: 'Har stock badlav ki timeline · 5 minute ke andar Undo karein',
      emptyState: 'Abhi tak koi stock badlav nahi hua hai.',
      simulateUndo: 'Simulate WhatsApp UNDO',
      syncedLabel: 'Synced',
      pendingLabel: 'Pending',
      undoBtn: 'Undo',
      revertedTag: 'Wapas liya gaya',
    },
    settings: {
      title: 'Dukaan Settings',
      excelTitle: 'Excel / CSV Stock Import',
      excelDesc: 'Apni purani Excel ya CSV list se items aur udhaar turant load karein.',
      uploadExcelBtn: 'Upload Excel (.xlsx / .csv)',
      sheetsTitle: 'Google Sheets Sync',
      sheetsDesc:
        'Master tab surakshit rehta hai. Har naya update sirf Voice_Logs tab mein judta hai.',
      authorizeSheets: 'Google Sheets Authorize Karein',
      createSheet: 'Naya VoiceMunim Sheet Banayein',
      openSheet: 'Sheet Kholein',
      appendRows: (count) => `${count} Pending Rows Bhejein`,
      connectSheetPlaceholder: 'Ya maujooda Sheet ID paste karein...',
      connectSheetBtn: 'Sheet Jodein',
      accountTitle: 'Account, Shop aur Role',
      switchShopBtn: 'Switch Shop / Invite Code',
      adminTitle: 'Admin Panel',
      adminDesc: 'Dukaan plans, invite codes, voice usage aur IVR session logs dekhein (PIN protected).',
      adminBtn: 'Admin',
      closeBtn: 'Band Karein',
    },
  },
  en: {
    nav: {
      counter: 'Counter',
      stock: 'Stock',
      cashflow: 'Cash Flow',
      analytics: 'Analytics',
      logs: 'History',
    },
    header: {
      ownerMode: 'Owner Mode',
      staffMode: 'Staff Mode',
      ownerShort: 'Owner',
      staffShort: 'Staff',
      switchRole: 'Switch',
      signOut: 'Sign Out',
      settings: 'Settings',
    },
    counter: {
      title: 'Counter Voice Assistant',
      subtitle: 'Speak in any Indian language · 20s idle auto-stop',
      ptt: 'Push-to-Talk',
      handsFree: 'Hands-free',
      orbIdleTitle: 'Boliye 🎤',
      orbIdleSub: 'Ask in any Indian language for sales, stock or udhaar',
      orbConnectingTitle: 'Connecting...',
      orbConnectingSub: 'Preparing live voice connection',
      orbListeningTitle: 'Listening...',
      orbListeningSub: 'Speak now · Tap orb to stop',
      orbSpeakingTitle: 'Speaking...',
      orbSpeakingSub: 'Tap orb anytime to interrupt or stop',
      orbProcessingTitle: 'Checking your store data...',
      orbProcessingSub: 'Verifying SKU, branch & exact numbers',
      inputPlaceholder: 'Type a command (e.g., Add 10 carton Fortune oil to Godown)...',
      send: 'Send',
      working: 'Working...',
      quickPromptsTitle: 'Quick prompts',
      conversationTitle: 'Counter Conversation',
      conversationEmpty: 'Tap the mic orb or pick a quick prompt below to start.',
      undoLast: 'Undo Last',
      thisWeeksSales: "This Week's Sales",
      topMovingTitle: 'Top 3 Selling Items',
      cashLabel: 'Cash',
      upiLabel: 'UPI',
      udhaarLabel: 'Udhaar',
      staffLockTitle: 'Staff Counter Mode Active',
      staffLockBody:
        'Sales totals, cash flow, and branch transfers are protected by Owner PIN. You can check and update item stock cleanly.',
      unlockOwnerPin: 'Unlock Owner PIN',
      todaysReceipts: (count) => `Today's Receipts (${count})`,
      noReceiptsYet: 'No receipts recorded today yet.',
      shareOnWhatsapp: 'Share on WhatsApp',
      whatsappShort: 'WhatsApp',
      confirmBtn: 'Confirm',
      undoBtn: 'Undo',
      cancelBtn: 'Cancel',
      savedBadge: 'Saved',
      cancelledBadge: 'Cancelled',
      revertedBadge: 'Undone',
      pausedNoticeTitle: 'Voice Counter Paused',
      pausedNoticeBody:
        'Voice mic has been paused from the Admin Panel. Open Settings -> Admin to reactivate this shop.',
      fullReportLink: 'View Full Report →',
      inlineSalesTitle: '4-Week Sales & Payment Split',
      inlineCashflowTitle: 'Receivables vs. Payables',
      inlineStockTitle: 'Store Stock Health',
      receivablesLabel: 'Receivables',
      payablesLabel: 'Payables',
      inStockLabel: 'In Stock',
      lowLabel: 'Low',
      criticalLabel: 'Critical',
      formatDeltaSubtext: (absDiffInr, isUp, absPct) => {
        const amt = `₹${Math.round(absDiffInr).toLocaleString('en-IN')}`;
        const pctStr = absPct !== null ? ` (${isUp ? '↑' : '↓'} ${Math.round(absPct)}%)` : '';
        return isUp
          ? `${amt} more than last week${pctStr}`
          : `${amt} less than last week${pctStr}`;
      },
    },
    analytics: {
      title: 'Store Analytics & Reports',
      subtitle: '4-week sales trend, payment split, top movers, slow stock alerts, and branch inventory value',
      weeklyTrendTitle: 'Weekly Sales Trend (Last 4 Weeks)',
      weeklyTrendSub: 'Total weekly sales in ₹',
      paymentSplitTitle: 'Payment Mode Split',
      paymentSplitSub: 'UPI vs. Cash vs. Udhaar breakdown',
      fastMovingTitle: 'Top 5 Fast-Moving Items',
      fastMovingSub: 'Highest-revenue SKUs across recent sales',
      slowDeadTitle: 'Dead / Slow Stock Alerts',
      slowDeadSub: 'Items with zero recent sales or low/critical stock',
      branchValueTitle: 'Branch-wise Inventory Value (₹)',
      branchValueSub: 'Estimated stock value across Main Store, Godown, and Branch 2',
      noSalesYet: 'No sales recorded yet for this store.',
      noSlowAlerts: 'All items are moving steadily with healthy stock.',
      zeroSalesTag: 'Zero recent sales',
      lowStockTag: 'Low Stock',
      criticalStockTag: 'Critical Stock',
      totalValueLabel: 'Total Value',
      unitsLabel: 'units',
      ownerLockTitle: 'Owner PIN Required for Sales Analytics',
      ownerLockBody:
        'Weekly sales trends and payment splits are restricted to the Shop Owner. Branch inventory health remains visible below.',
      unlockBtn: 'Unlock with Owner PIN',
    },
    stock: {
      title: 'Shop & Godown Stock',
      searchPlaceholder: 'Search items...',
      allItems: 'All Items',
      lowAlerts: 'Low Stock Alerts',
      emptyState: 'No matching items found.',
      adjustBtn: 'Adjust Stock',
      transferBtn: 'Transfer Branch',
      priceLabel: 'Price',
    },
    cashflow: {
      overdueTitle: 'Money to Collect (Udhaar)',
      overdueSub: (count) => `${count} customers overdue or due today`,
      upcomingTitle: 'Bills Due Soon (48h)',
      upcomingSub: (count) => `${count} bills due within 48 hours`,
      partiesTitle: 'Customer Udhaar Ledger',
      partiesSub: '1-tap reminder or part payment',
      partPaymentBtn: 'Part Payment',
      remindBtn: 'Remind',
      payablesTitle: 'Upcoming Bills & Payables',
      routinesTitle: 'Daily Cash Flow Alerts',
      ownerLockTitle: 'Owner PIN Required for Cash Flow',
      ownerLockBody:
        'Customer udhaar balances, overdue payables, and WhatsApp reminder controls are restricted to the Shop Owner.',
      unlockBtn: 'Unlock with Owner PIN (1234)',
    },
    logs: {
      title: 'History',
      subtitle: 'Stock movement timeline · 5-minute Undo window',
      emptyState: 'No stock movements recorded yet.',
      simulateUndo: 'Simulate WhatsApp UNDO',
      syncedLabel: 'Synced',
      pendingLabel: 'Pending',
      undoBtn: 'Undo',
      revertedTag: 'Undone',
    },
    settings: {
      title: 'Store Settings',
      excelTitle: 'Excel / CSV Import',
      excelDesc: 'Load inventory or udhaar rows from your spreadsheet directly into live stock.',
      uploadExcelBtn: 'Upload Excel (.xlsx / .csv)',
      sheetsTitle: 'Google Sheets Sync',
      sheetsDesc:
        'VoiceMunim never overwrites your Master tab. Updates append cleanly to Voice_Logs.',
      authorizeSheets: 'Authorize Google Sheets Access',
      createSheet: 'Create VoiceMunim Google Sheet',
      openSheet: 'Open Sheet',
      appendRows: (count) => `Append ${count} Unsynced Rows`,
      connectSheetPlaceholder: 'Or paste an existing Google Sheet ID...',
      connectSheetBtn: 'Connect Sheet ID',
      accountTitle: 'Account, Shop & Role',
      switchShopBtn: 'Switch Shop / Invite Code',
      adminTitle: 'Admin Panel',
      adminDesc: 'Monitor store plans, invite codes, voice usage, API costs, and IVR logs (PIN protected).',
      adminBtn: 'Admin',
      closeBtn: 'Close',
    },
  },
};
