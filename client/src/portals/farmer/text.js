import { create } from 'zustand';
/**
 * The portal in Hindi. The English text is the key, also for answers from the
 * server; anything missing here is shown in English.
 */
const hindi = {
  Home: 'होम',
  Bookings: 'बुकिंग',
  Request: 'मंगाएं',
  Bills: 'बिल',
  Account: 'खाता',
  'Main navigation': 'मुख्य मेनू',
  'Skip to content': 'सीधे सामग्री पर जाएं',
  Call: 'फ़ोन करें',
  'Call the office': 'ऑफ़िस को फ़ोन करें',
  Hello: 'नमस्ते',
  // Signing in
  'Farmer sign-in': 'किसान लॉगिन',
  'See your bookings and bills, and ask for a machine.':
    'अपनी बुकिंग और बिल देखें, और मशीन मंगाएं।',
  'Mobile number': 'मोबाइल नंबर',
  'The number you gave our office': 'वही नंबर जो आपने ऑफ़िस में दिया है',
  'Send me a code': 'कोड भेजें',
  'Sending…': 'भेजा जा रहा है…',
  'Enter the code': 'कोड डालें',
  'If this number is registered with an email address, a 6-digit code is on its way to that email.':
    'अगर यह नंबर ईमेल के साथ दर्ज है, तो 6 अंकों का कोड उसी ईमेल पर भेजा गया है।',
  '6-digit code': '6 अंकों का कोड',
  'Sign in': 'लॉगिन करें',
  'Checking…': 'जांच हो रही है…',
  'Send a new code': 'नया कोड भेजें',
  'New code in': 'नया कोड',
  seconds: 'सेकंड में',
  'Use another number': 'दूसरा नंबर डालें',
  'No email address?': 'ईमेल नहीं है?',
  'Ask our office for a sign-in link. It opens your account without a code.':
    'हमारे ऑफ़िस से लॉगिन लिंक मांगें। उससे बिना कोड के खाता खुल जाता है।',
  'Open your account': 'अपना खाता खोलें',
  'This link signs you in on this phone. It works once.':
    'इस लिंक से आप इस फ़ोन पर लॉगिन हो जाएंगे। यह एक ही बार चलता है।',
  'Open my account': 'मेरा खाता खोलें',
  'Sign in with a code instead': 'कोड से लॉगिन करें',
  'Back to website': 'वेबसाइट पर वापस',
  'New here? Create an account': 'नए हैं? अपना खाता बनाएँ',
  'Sign in with email and password': 'ईमेल और पासवर्ड से लॉगिन करें',
  // Home
  'Please confirm the work': 'कृपया काम की पुष्टि करें',
  'Check and confirm': 'देखें और पुष्टि करें',
  'To pay': 'बाकी रकम',
  'Nothing to pay': 'कुछ बाकी नहीं',
  'See and pay': 'देखें और भुगतान करें',
  'See bills': 'बिल देखें',
  'Request a machine': 'मशीन मंगाएं',
  'Coming up': 'आने वाली बुकिंग',
  'No machine is booked. Ask for one whenever you need it.':
    'अभी कोई मशीन बुक नहीं है। जब ज़रूरत हो, मंगाएं।',
  'open bill': 'बिल बाकी',
  'open bills': 'बिल बाकी',
  due: 'अंतिम तारीख',
  // Bookings
  'All bookings': 'सभी बुकिंग',
  Current: 'चालू',
  Past: 'पुरानी',
  'No bookings here yet.': 'यहां अभी कोई बुकिंग नहीं है।',
  Requested: 'अनुरोध किया',
  Confirmed: 'पक्की',
  Working: 'काम चालू',
  Done: 'पूरा',
  'Waiting list': 'प्रतीक्षा सूची',
  Cancelled: 'रद्द',
  'Please confirm': 'पुष्टि करें',
  'Being checked': 'जांच हो रही है',
  'We look for a machine and tell you when it is reserved. This is not a confirmed time yet.':
    'हम मशीन देख रहे हैं। तय होते ही आपको बताएंगे। समय अभी पक्का नहीं है।',
  'No machine is free at this time yet. Your request keeps its place.':
    'इस समय अभी कोई मशीन खाली नहीं है। आपका क्रम सुरक्षित है।',
  'Your booking is confirmed. Please keep the field ready.':
    'आपकी बुकिंग पक्की है। कृपया खेत तैयार रखें।',
  'The machine is working in your field.': 'मशीन आपके खेत में काम कर रही है।',
  'The office checks the work before the bill is made.':
    'बिल बनाने से पहले ऑफ़िस काम की जांच कर रहा है।',
  'This booking was cancelled.': 'यह बुकिंग रद्द हो गई है।',
  Start: 'शुरू',
  End: 'समाप्त',
  Field: 'खेत',
  Machine: 'मशीन',
  Operator: 'ऑपरेटर',
  Booked: 'बुक किया',
  Price: 'दर',
  'Estimated cost': 'अनुमानित खर्च',
  'per hour': 'प्रति घंटा',
  hour: 'घंटा',
  hours: 'घंटे',
  acre: 'एकड़',
  acres: 'एकड़',
  day: 'दिन',
  days: 'दिन',
  'Work done': 'हुआ काम',
  'Meter at start': 'शुरू में मीटर',
  'Meter at end': 'अंत में मीटर',
  'Is this correct?': 'क्या यह सही है?',
  'When you confirm, the bill is made from this work.':
    'पुष्टि करने पर इसी काम का बिल बनेगा।',
  'Yes, this is correct': 'हां, यह सही है',
  'No, there is a problem': 'नहीं, समस्या है',
  'Thank you. The work is confirmed.': 'धन्यवाद। काम की पुष्टि हो गई।',
  'Cancel this booking': 'यह बुकिंग रद्द करें',
  'Cancel booking?': 'बुकिंग रद्द करें?',
  'Reason (optional)': 'कारण (ज़रूरी नहीं)',
  'Yes, cancel it': 'हां, रद्द करें',
  'Keep booking': 'बुकिंग रखें',
  'The booking is cancelled.': 'बुकिंग रद्द हो गई।',
  'To change or cancel this booking, please call the office.':
    'इस बुकिंग को बदलने या रद्द करने के लिए ऑफ़िस को फ़ोन करें।',
  'Ask about this booking': 'इस बुकिंग के बारे में पूछें',
  Back: 'वापस',
  // Request
  'Which work?': 'कौन सा काम?',
  'With operator': 'ऑपरेटर के साथ',
  'Without operator': 'बिना ऑपरेटर',
  'No machine can be requested online now. Please call the office.':
    'अभी ऑनलाइन मशीन नहीं मंगाई जा सकती। कृपया ऑफ़िस को फ़ोन करें।',
  'Choose other work': 'दूसरा काम चुनें',
  'Choose the field': 'खेत चुनें',
  Date: 'तारीख',
  'Start time': 'शुरू का समय',
  'How many hours?': 'कितने घंटे?',
  'Fewer hours': 'कम घंटे',
  'More hours': 'ज़्यादा घंटे',
  'About this much': 'लगभग इतना खर्च',
  'The bill follows the work measured in your field.':
    'बिल आपके खेत में हुए असली काम के हिसाब से बनेगा।',
  'Send request': 'अनुरोध भेजें',
  'Choose a future time.': 'आने वाला समय चुनें।',
  'Request received': 'अनुरोध मिल गया',
  'See my request': 'मेरा अनुरोध देखें',
  'Your fields are not registered yet. The office will ask where to send the machine.':
    'आपके खेत अभी दर्ज नहीं हैं। ऑफ़िस आपसे जगह पूछेगा।',
  // Bills
  'No bills yet.': 'अभी कोई बिल नहीं है।',
  Paid: 'चुकाया',
  'Not paid': 'बाकी',
  'Partly paid': 'कुछ चुकाया',
  'Open a bill to pay it or save it as a PDF.':
    'भुगतान करने या PDF सेव करने के लिए बिल खोलें।',
  Bill: 'बिल',
  // Account
  Village: 'गांव',
  Phone: 'फ़ोन',
  Email: 'ईमेल',
  'Your details': 'आपकी जानकारी',
  'Something wrong? Send us a message and we correct it.':
    'कुछ गलत है? हमें संदेश भेजें, हम ठीक कर देंगे।',
  'Your fields': 'आपके खेत',
  'No fields registered yet.': 'अभी कोई खेत दर्ज नहीं है।',
  Language: 'भाषा',
  'Messages from us use this language too.': 'हमारे संदेश भी इसी भाषा में आएंगे।',
  Help: 'मदद',
  'Write to the office': 'ऑफ़िस को लिखें',
  'Your message': 'आपका संदेश',
  'What is wrong?': 'क्या गलत है?',
  Send: 'भेजें',
  Close: 'बंद करें',
  'The office has your message and will call you.':
    'ऑफ़िस को आपका संदेश मिल गया है। हम आपको फ़ोन करेंगे।',
  'Sign out': 'लॉगआउट',
  'This signs you out on every phone.': 'आप हर फ़ोन से लॉगआउट हो जाएंगे।',
  // General
  'Try again': 'फिर कोशिश करें',
  'This page does not exist.': 'यह पेज नहीं है।',
  'Unable to reach the server. Please try again.':
    'सर्वर से संपर्क नहीं हो पाया। फिर कोशिश करें।',
  // Answers from the server
  'Codes cannot be sent now. Please ask the office for a sign-in link.':
    'अभी कोड नहीं भेजा जा सकता। कृपया ऑफ़िस से लॉगिन लिंक मांगें।',
  'Please check the form fields.': 'कृपया भरी हुई जानकारी जांचें।',
  'This code is wrong or has expired. Ask for a new one.':
    'यह कोड गलत है या पुराना हो गया है। नया कोड मंगाएं।',
  'This link has expired or was already used. Ask the office for a new one.':
    'यह लिंक पुराना है या पहले इस्तेमाल हो चुका है। ऑफ़िस से नया लिंक मांगें।',
  'Too many attempts. Try again in 15 minutes.':
    'बहुत बार कोशिश हुई। 15 मिनट बाद फिर कोशिश करें।',
  'You already asked for this machine at this time.':
    'आपने इस समय के लिए यह मशीन पहले ही मंगाई है।',
  'You already have five open requests. Please call the office.':
    'आपके पांच अनुरोध पहले से बाकी हैं। कृपया ऑफ़िस को फ़ोन करें।',
  'Choose a time within the next six months.': 'अगले छह महीनों का समय चुनें।',
  'This booking starts soon. Please call the office to cancel it.':
    'यह बुकिंग जल्द शुरू होने वाली है। रद्द करने के लिए ऑफ़िस को फ़ोन करें।',
  'This booking can no longer be cancelled.': 'यह बुकिंग अब रद्द नहीं हो सकती।',
  'This work is already confirmed.': 'इस काम की पुष्टि हो चुकी है।',
  'The office corrected this measurement. Please check it again.':
    'ऑफ़िस ने माप ठीक किया है। कृपया फिर से देखें।',
  'You sent several messages today. Please call the office.':
    'आपने आज कई संदेश भेजे हैं। कृपया ऑफ़िस को फ़ोन करें।',
};
const key = 'agridesk-farmer-language';
const saved = () => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
export const useLanguage = create((set) => ({
  language: saved() === 'Hindi' ? 'Hindi' : 'English',
  setLanguage: (language) => {
    try {
      localStorage.setItem(key, language);
    } catch {
      // The choice then lasts for this visit only.
    }
    set({ language });
  },
}));
/** The texts and dates of the chosen language. */
export function useText() {
  const isHindi = useLanguage((s) => s.language) === 'Hindi';
  const t = (text) => (isHindi && hindi[text]) || text;
  const locale = isHindi ? 'hi-IN' : 'en-IN';
  // The work happens in India, wherever the phone thinks it is.
  const format = (options) => (value) =>
    new Date(value)
      .toLocaleString(locale, { timeZone: 'Asia/Kolkata', ...options })
      // “8:00 am” stays on one line.
      .replace(/\s(?=[ap]m$)/i, '\u00a0');
  const day = { day: 'numeric', month: 'short' };
  return {
    t,
    when: format({
      weekday: 'short',
      ...day,
      hour: 'numeric',
      minute: '2-digit',
    }),
    date: format({ ...day, year: 'numeric' }),
    /** “2 hours”, “1.5 acres”. */
    amount: (quantity, unit = 'Hour') => {
      const one = unit.toLowerCase();
      return `${Number(quantity.toFixed(2))} ${t(quantity === 1 ? one : one + 's')}`;
    },
  };
}
