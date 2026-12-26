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
    roll_label: "Reg No (1) *",
    stu_pwd_label: "Mobile Number (Password) *",
    enter_exam_portal: "Enter Exam Portal",
    forgot_note: "Forgot Reg No (1) or Mobile Number? Ask your teacher / admin.",
    prev_q: "← Previous",
    clear_q: "Clear",
    next_q: "Next →",
    submit_exam: "Submit Exam",
    skip_q_title: "Skip Question?",
    skip_q_msg: "You haven't selected an answer for this question. Are you sure you want to skip it?",
    hero_badge: "Interactive Assessment & Lab Suite",
    hero_title: "Smart Computerized Exams & Skill Evaluation",
    hero_sub: "Run timed MCQ assessments online across your institute, track student mastery, generate AI question banks, and issue verified certificates.",
    hero_cta_exam: "Conduct Exam",
    hero_cta_ai: "AI Question Generator",
    wf_title: "4-Step Exam Lifecycle",
    wf_sub: "Everything needed to run an institute examination",
    wf_1_title: "Register Students",
    wf_1_desc: "Manage profiles, batches & registration numbers",
    wf_2_title: "Build Question Bank",
    wf_2_desc: "Manual entry, AI Generator & File Extractor",
    wf_3_title: "Conduct Exam",
    wf_3_desc: "Timed test with anti-cheat monitoring",
    wf_4_title: "Review & Certify",
    wf_4_desc: "Instant answer review & printable certificates",
    dash_analytics_title: "Exam Performance & Pass Ratio",
    dash_coverage_title: "Subject Bank & Course Distribution",
    dash_catalog_title: "Subject Assessment Catalog",
    dash_recent_title: "Recent Exam Results",
    stu_welcome_sub: "Select a subject below to begin your timed MCQ assessment.",
    stu_history_title: "My Exam History",
    stu_history_sub: "Click Review to inspect your answers and mistakes",
  },
};

export function getLang() {
  return "en";
}

export function t(key) {
  return I18N.en[key] || key;
}

export function applyLanguage() {
  document.documentElement.setAttribute("lang", "en");
  localStorage.removeItem("dt_lang");
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    if (key) el.textContent = t(key);
  });
}

export function initLanguage() {
  applyLanguage();
}
