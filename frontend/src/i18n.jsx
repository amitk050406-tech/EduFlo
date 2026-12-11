// Hindi for menus, headings and main actions. Add more lines to translate more.
import { createContext, useContext, useEffect, useState } from 'react';

const hi = {
  'Home': 'होम', 'Attendance': 'उपस्थिति', 'Marks': 'अंक', 'Assignments': 'असाइनमेंट', 'Study plan': 'पढ़ाई की योजना',
  'Portfolio': 'पोर्टफोलियो', 'Leave and gate pass': 'छुट्टी और गेट पास', 'Complaints': 'शिकायतें', 'Mentor': 'मार्गदर्शक',
  'Campus': 'कैंपस', 'Forum': 'चर्चा मंच', 'More': 'और', 'Sign out': 'साइन आउट', 'Sign in': 'साइन इन',
  'Create account': 'खाता बनाएँ', 'Approvals': 'स्वीकृति', 'Students': 'विद्यार्थी', 'Inbox': 'इनबॉक्स', 'Classwork': 'कक्षा कार्य',
  'Manage': 'प्रबंधन', 'Gate desk': 'गेट डेस्क', 'Your growth': 'आपकी प्रगति', 'Do this next': 'आगे यह करें',
  'Notices': 'सूचनाएँ', 'Badges': 'बैज', 'Alerts': 'अलर्ट', 'Password': 'पासवर्ड', 'Today': 'आज',
  'Download marksheet': 'मार्कशीट डाउनलोड करें', 'Internal marks trend': 'आंतरिक अंकों का रुझान',
  'See where you stand and what to do next.': 'जानिए आप कहाँ हैं और आगे क्या करना है।',
  'Registration number or staff ID': 'पंजीकरण संख्या या स्टाफ़ आईडी',
  'Entries and exits': 'आना और जाना', 'Upcoming exams': 'आने वाली परीक्षाएँ',
};

const Ctx = createContext(null);
const load = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

export function Settings({ children }) {
  const [lang, setLang] = useState(() => load('eduflo-lang', 'en'));
  const [theme, setTheme] = useState(() => load('eduflo-theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  useEffect(() => { document.documentElement.lang = lang; save('eduflo-lang', lang); }, [lang]);
  useEffect(() => { document.documentElement.dataset.theme = theme; save('eduflo-theme', theme); }, [theme]);
  const t = s => (lang === 'hi' && hi[s]) || s;
  return <Ctx.Provider value={{ lang, setLang, theme, setTheme, t }}>{children}</Ctx.Provider>;
}
export const useSettings = () => useContext(Ctx);

export function Toggles() {
  const { lang, setLang, theme, setTheme } = useSettings();
  return (
    <span className="toggles">
      <button className="chip" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}>{lang === 'en' ? 'हिन्दी' : 'English'}</button>
      <button className="chip" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light' : 'Dark'}</button>
    </span>
  );
}
