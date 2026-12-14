export const I18N = {
  en: {
    nav_dashboard: "Dashboard",
    nav_students: "Students",
    nav_questions: "Question Bank",
    nav_exam: "Conduct Exam",
    nav_results: "Result Reports",
    nav_certificates: "Certificates",
    nav_settings: "Exam Settings",
    sign_out: "Sign Out",
    stu_tab_exam: "Take Exam",
    stu_tab_results: "My Results",
    stu_tab_profile: "My Profile",
    tab_stu_login: "Student Login",
    tab_stu_reg: "Register Student",
    tab_admin_login: "Admin / Teacher",
    roll_label: "Student Roll Number *",
    stu_pwd_label: "Student Password *",
    enter_exam_portal: "Enter Exam Portal",
    forgot_note: "Forgot Roll No or Password? Ask your teacher / admin.",
    prev_q: "← Previous",
    clear_q: "Clear",
    next_q: "Next →",
    submit_exam: "Submit Exam",
    skip_q_title: "Skip Question?",
    skip_q_msg: "You haven't selected an answer for this question. Are you sure you want to skip it?",
  },
  hi: {
    nav_dashboard: "डैशबोर्ड",
    nav_students: "स्टूडेंट्स",
    nav_questions: "सवाल बैंक",
    nav_exam: "एग्जाम लें",
    nav_results: "रिज़ल्ट रिपोर्ट",
    nav_certificates: "सर्टिफिकेट",
    nav_settings: "एग्जाम सेटिंग्स",
    sign_out: "लॉग आउट",
    stu_tab_exam: "एग्जाम दें",
    stu_tab_results: "मेरे रिज़ल्ट",
    stu_tab_profile: "मेरी प्रोफाइल",
    tab_stu_login: "स्टूडेंट लॉगिन",
    tab_stu_reg: "नया रजिस्ट्रेशन",
    tab_admin_login: "एडमिन / टीचर",
    roll_label: "स्टूडेंट रोल नंबर *",
    stu_pwd_label: "पासवर्ड *",
    enter_exam_portal: "एग्जाम पोर्टल खोलें",
    forgot_note: "रोल नंबर या पासवर्ड भूल गए? अपने टीचर / एडमिन से पूछें।",
    prev_q: "← पिछला सवाल",
    clear_q: "हटाएं",
    next_q: "अगला सवाल →",
    submit_exam: "एग्जाम सबमिट करें",
    skip_q_title: "सवाल छोड़ें?",
    skip_q_msg: "आपने अभी कोई ऑप्शन नहीं चुना है। क्या आप पक्का यह सवाल छोड़ना चाहते हैं?",
  },
};

export function getLang() {
  return localStorage.getItem("dt_lang") || "en";
}

export function t(key) {
  const lang = getLang();
  return (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
}

export function applyLanguage(lang) {
  const mode = lang === "hi" ? "hi" : "en";
  localStorage.setItem("dt_lang", mode);
  document.documentElement.setAttribute("lang", mode);
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.langSet === mode);
  });
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    if (key) el.textContent = t(key);
  });
}

export function initLanguage() {
  applyLanguage(getLang());
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyLanguage(btn.dataset.langSet));
  });
}
