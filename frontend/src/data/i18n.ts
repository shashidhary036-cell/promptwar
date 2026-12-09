import { LanguageCode } from '../types/domain';

export const UI_COPY: Record<
  LanguageCode,
  {
    brandTagline: string;
    heroBadge: string;
    heroTitle: string;
    heroSubtitle: string;
    ctaLost: string;
    ctaFound: string;
    ctaGuest: string;
    navHowItWorks: string;
    navAbout: string;
    navLogin: string;
    navRegister: string;
    blindTrustTitle: string;
    blindTrustDesc: string;
    voiceHint: string;
    teluguLabel: string;
  }
> = {
  en: {
    brandTagline: 'Privacy-First Campus Lost & Found',
    heroBadge: 'Built for 10,000+ Campus Students, Staff & Security Desks',
    heroTitle: 'Recover lost belongings without exposing private clues.',
    heroSubtitle:
      'ReclaimAI pairs blind AI matching with verified campus security custody—connecting English & Telugu reports in seconds while blocking fraudulent claims and PII leaks.',
    ctaLost: 'I Lost Something',
    ctaFound: 'I Found Something',
    ctaGuest: 'Quick Visitor Drop (No Login)',
    navHowItWorks: 'How It Works',
    navAbout: 'About',
    navLogin: 'Sign In',
    navRegister: 'Get Started',
    blindTrustTitle: 'Zero-Leak Blind Matching',
    blindTrustDesc:
      'Valuable items are never publicly photo-listed. Ownership is proven through encrypted sealed attributes and physical security desk verification.',
    voiceHint: 'Speak in English, Telugu, or Tenglish — AI fills the form automatically.',
    teluguLabel: 'తెలుగు',
  },
  te: {
    brandTagline: 'సురక్షిత క్యాంపస్ లాస్ట్ & ఫౌండ్ ప్లాట్‌ఫారమ్',
    heroBadge: '10,000+ విద్యార్థులు, సిబ్బంది & సెక్యూరిటీ డెస్క్‌ల కోసం',
    heroTitle: 'మీ పోయిన వస్తువులను సురక్షితంగా తిరిగి పొందండి.',
    heroSubtitle:
      'ReclaimAI మీ తెలుగు మరియు ఇంగ్లీష్ రిపోర్టులను ప్రైవేట్ AI ద్వారా జతచేసి, క్యాంపస్ సెక్యూరిటీ డెస్క్ ద్వారా నిజమైన యజమానికి సురక్షితంగా అందిస్తుంది.',
    ctaLost: 'నా వస్తువు పోయింది',
    ctaFound: 'నాకు ఒక వస్తువు దొరికింది',
    ctaGuest: 'అతిథి త్వరిత రిపోర్ట్ (లాగిన్ అవసరం లేదు)',
    navHowItWorks: 'ఇది ఎలా పనిచేస్తుంది',
    navAbout: 'మా గురించి',
    navLogin: 'లాగిన్',
    navRegister: 'నమోదు చేసుకోండి',
    blindTrustTitle: 'జీరో-లీక్ బ్లైండ్ మ్యాచింగ్',
    blindTrustDesc:
      'విలువైన వస్తువుల ఫోటోలు బహిరంగంగా చూపబడవు. రహస్య ఆధారాలు మరియు సెక్యూరిటీ ఐడీ తనిఖీ ద్వారా మాత్రమే అప్పగించబడతాయి.',
    voiceHint: 'తెలుగు లేదా ఇంగ్లీష్‌లో మాట్లాడండి — AI ఫారమ్‌ను ఆటోమేటిక్‌గా నింపుతుంది.',
    teluguLabel: 'English',
  },
};
