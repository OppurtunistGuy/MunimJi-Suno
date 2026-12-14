import { normalizeAppLang, type AppLang } from './toolsContract.ts';

export interface LanguageSwitchDetection {
  targetLang: AppLang;
  confirmation: string;
}

const LANG_TOKEN_PATTERNS: Array<{ lang: AppLang; pattern: string }> = [
  {
    lang: 'hi',
    pattern: '(?:hindi|हिन्दी|हिंदी|हिन्दीत|हिंदीत|হিন্দি|హిందీ|ಹಿಂದಿ|இந்தி|હિન્દી)',
  },
  {
    lang: 'mr',
    pattern: '(?:marathi|मराठी|मराठीत|मराठित|மராத்தி|ಮರಾಠಿ|మరాఠీ|મરાઠી|মারাঠি)',
  },
  {
    lang: 'gu',
    pattern: '(?:gujarati|gujrati|गुजराती|गुजरातीत|ગુજરાતી|ગુજરાતીમાં|ગુજરાતીમા)',
  },
  {
    lang: 'te',
    pattern: '(?:telugu|तेलुगु|तेलुगू|తెలుగు|తెలుగులో)',
  },
  {
    lang: 'kn',
    pattern: '(?:kannada|कन्नड़|कन्नड|ಕನ್ನಡ|ಕನ್ನಡದಲ್ಲಿ)',
  },
  {
    lang: 'bn',
    pattern: '(?:bengali|bangla|बंगाली|बांग्ला|বাংলা|বাংলায়|বাংলায়|বাংলাতে)',
  },
  {
    lang: 'ta',
    pattern: '(?:tamil|तमिल|தமிழ்|தமிழில்)',
  },
  {
    lang: 'en',
    pattern: '(?:english|अंग्रेजी|अंग्रेज़ी|इंग्रजी|इंग्रजीत|इंग्लिश|અંગ્રેજી|ইংরেজি|ఆంగ్లం|ಇಂಗ್ಲಿಷ್|ஆங்கிலம்)',
  },
];

const SWITCH_VERBS_PREFIX =
  '(?:switch\\s+to|change\\s+(?:output\\s+|app\\s+|voice\\s+)?language\\s+to|set\\s+(?:output\\s+)?language\\s+to|speak\\s+(?:in|only\\s+in)?|reply\\s+(?:in|only\\s+in)?|talk\\s+(?:in|only\\s+in)?|answer\\s+(?:in|only\\s+in)?|respond\\s+(?:in|only\\s+in)?|use\\s+)';

const SWITCH_VERBS_SUFFIX =
  '(?:में|मे|मधे|मध्ये|मां|માં|లో|ದಲ್ಲಿ|তে|য়|য়|இல்|mein|me|m|madhe|madhye|ma|lo|bhasha mein|bhasha me|bhashet|language)?\\s*(?:बोलो|बोला|बोलिए|बोलिये|बताओ|बताइए|जवाब दो|उत्तर द्या|बात करो|बात कीजिए|समझाओ|करो|करा|कर दो|बदलो|बदल दो|બોલો|જવાબ આપો|વાત કરો|કરો|मातलाडु|మాట్లాడు|మాట్లాడండి|చెప్పండి|ಮಾತನಾಡಿ|ಹೇಳಿ|বলো|বলুন|কথা বলো|উত্তর দাও|பேசு|பேசுங்கள்|பதில் சொல்லு|bolo|bola|boliye|baat karo|bat karo|batao|bataiye|jawab do|uttar do|reply karo|samjhao|karo|kara|kardo|switch karo|badlo)';

export const LANGUAGE_SWITCH_CONFIRMATIONS: Record<AppLang, string> = {
  hi: 'ठीक है, अब से मैं हिन्दी में सुनूँगा और हिन्दी में ही जवाब दूँगा।',
  mr: 'ठीक आहे, आतापासून मी मराठीत ऐकेन आणि मराठीतच उत्तर देईन.',
  gu: 'બરાબર, હવેથી હું ગુજરાતીમાં સાંભળીશ અને ગુજરાતીમાં જ જવાબ આપીશ.',
  te: 'సరే, ఇకనుండి నేను తెలుగులో వింటాను మరియు తెలుగులోనే సమాధానం చెబుతాను.',
  kn: 'ಸರಿ, ಇನ್ನು ಮುಂದೆ ನಾನು ಕನ್ನಡದಲ್ಲಿ ಕೇಳುತ್ತೇನೆ ಮತ್ತು ಕನ್ನಡದಲ್ಲೇ ಉತ್ತರಿಸುತ್ತೇನೆ.',
  bn: 'ঠিক আছে, এখন থেকে আমি বাংলায় শুনব এবং বাংলাতেই উত্তর দেব।',
  ta: 'சரி, இனிமேல் நான் தமிழில் கேட்டு தமிழிலேயே பதில் சொல்வேன்.',
  en: 'Got it. From now on I will listen and reply in English.',
};

export function getLanguageSwitchConfirmation(lang: AppLang): string {
  return LANGUAGE_SWITCH_CONFIRMATIONS[normalizeAppLang(lang)];
}

export function detectExplicitLanguageSwitchCommand(text: string): LanguageSwitchDetection | null {
  const clean = text.trim();
  if (!clean || clean.length > 140) return null;

  for (const entry of LANG_TOKEN_PATTERNS) {
    const prefixRe = new RegExp(`(?:^|[\\s,.!?])${SWITCH_VERBS_PREFIX}\\s*${entry.pattern}(?:\\s+(?:please|pls|now|only))?(?:$|[\\s,.!?])`, 'iu');
    if (prefixRe.test(clean)) {
      return {
        targetLang: entry.lang,
        confirmation: LANGUAGE_SWITCH_CONFIRMATIONS[entry.lang],
      };
    }

    const suffixRe = new RegExp(`(?:^|[\\s,.!?])${entry.pattern}\\s*${SWITCH_VERBS_SUFFIX}(?:$|[\\s,.!?])`, 'iu');
    if (suffixRe.test(clean)) {
      return {
        targetLang: entry.lang,
        confirmation: LANGUAGE_SWITCH_CONFIRMATIONS[entry.lang],
      };
    }
  }

  return null;
}
