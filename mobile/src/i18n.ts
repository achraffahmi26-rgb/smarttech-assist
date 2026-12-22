// i18n FR (défaut) / AR / EN — chaînes cœur de l'interface : navigation,
// accueil, boutons, statuts, notifications, rendez-vous, profil, recherche.
// Le contenu long (guides, diagnostic) reste dans la langue du serveur.
// Arabe : textAlign à droite appliqué là où c'est faisable ; le RTL complet
// natif (I18nManager) exige un redémarrage de l'app — signalé dans le profil.
import { useAuth } from './store';

export type Lang = 'fr' | 'ar' | 'en';

const fr = {
  back: 'Retour',
  home: 'Accueil', tickets: 'Demandes', myTickets: 'Mes demandes', ai: 'IA', profile: 'Compte',
  dashboard: 'Aujourd’hui', planning: 'Planning', knowledge: 'Connaissances',
  users: 'Utilisateurs', incidents: 'Incidents', settings: 'Paramètres', overview: "Vue d'ensemble",
  hello: 'Bonjour,', whatProblem: 'Quel problème\navez-vous ?',
  searchProblem: 'Rechercher un problème…', search: 'Rechercher',
  aiAssistant: 'ASSISTANT IA', smartDiagnosis: 'Diagnostic intelligent',
  startDiagnosis: 'Commencer le diagnostic',
  appointments: 'Rendez-vous', helpCenter: "Centre d'aide", myPc: 'Mon PC',
  bookSlot: 'Réserver un créneau', stepGuides: 'Guides pas à pas', repairHistory: 'Historique réparations',
  inProgress: 'en cours', overviewSection: "Vue d'ensemble", nextIntervention: 'Prochaine intervention',
  pcHealth: 'Santé du PC', importantNotifs: 'Notifications importantes', seeAll: 'Tout voir →',
  notifications: 'Notifications', markAllRead: 'Tout marquer lu', markRead: 'Marquer lu',
  unread: 'Non lues', all: 'Toutes', history: 'Historique',
  prioHigh: 'HAUTE', prioNormal: 'NORMALE', prioLow: 'BASSE',
  noNotif: 'Aucune notification',
  createTicket: 'Créer un ticket', send: 'Envoyer', cancel: 'Annuler', confirm: 'Confirmer',
  save: 'Enregistrer', retry: 'Réessayer', loading: 'Chargement…',
  login: 'Se connecter', register: "S'inscrire", email: 'E-mail', password: 'Mot de passe',
  firstName: 'Prénom', lastName: 'Nom', logout: 'Se déconnecter',
  language: 'Langue', appearance: 'Apparence', darkMode: 'Mode sombre',
  darkModeHint: 'Fond bleu nuit, texte perle — le mode clair reste le design approuvé',
  security: 'Sécurité', twoFactor: 'Double authentification (2FA)',
  waiting: 'En attente', resolved: 'Résolus',
  apptTypeDiagnostic: 'Diagnostic physique', apptTypePart: 'Remplacement de pièce',
  apptTypeCheck: 'Vérification post-réparation',
  upcomingAppts: 'Mes rendez-vous à venir', reschedule: 'Déplacer', bookThisSlot: 'Réserver ce créneau',
  confirmMove: 'Confirmer le déplacement', technician: 'Technicien', chooseDay: 'Jour',
  availableSlots: 'Créneaux disponibles (1 h)', apptType: 'Type de rendez-vous',
  helpedYes: "Cette solution m'a aidé", helpedNo: 'Non', thanksFeedback: 'Merci pour votre retour ✓',
  helpfulRate: 'de réussite signalée',
  advancedSearch: 'Recherche avancée', searchPlaceholder: 'Ticket, étudiant, guide… (2 caractères min.)',
  exportCsv: 'Exporter en CSV', exportTickets: 'Tickets (CSV)', exportUsers: 'Utilisateurs (CSV)',
  satisfaction: 'Satisfaction des étudiants', average: 'Moyenne', reviews: 'avis',
  byTechnician: 'Par technicien', distribution: 'Répartition des notes',
  offline: 'Hors ligne — données en cache affichées, elles peuvent être anciennes.',
  sessionExpired: 'Session expirée : reconnectez-vous pour continuer.',
  openByCode: 'Ouvrir par code QR', scanQr: 'Scanner le QR', enterCode: 'Saisir le code du ticket',
  open: 'Ouvrir', ticketQr: 'Code QR du ticket',
  status_NOUVEAU: 'Soumis', status_EN_ANALYSE: 'En analyse', status_ASSIGNE: 'Assigné',
  status_EN_COURS: 'En cours', status_EN_ATTENTE_ETUDIANT: "En attente de l'étudiant",
  status_EN_ATTENTE_APPROBATION: "En attente d'approbation", status_RESOLU: 'Résolu',
  status_CLOTURE: 'Clôturé', status_ANNULE: 'Annulé',
  prioUrgent: 'URGENT', prioMedium: 'MOYENNE', prioLowTicket: 'BASSE',
  chatTitle: 'Discuter avec l’assistant', chatHint: 'Problème simple : les étapes tout de suite. Problème fréquent : la solution commune. Sinon, je crée le ticket pour vous.',
  chatEasy: 'Problème simple : suivez ces étapes, pas besoin de ticket si ça marche.',
  chatRecurring: 'étudiant(s) ont signalé le même problème. Voici la solution commune pour tout le monde :',
  chatMeToo: 'Moi aussi, je suis concerné', chatJoined: 'Vous êtes compté comme concerné ✓',
  chatSolved: 'Oui, c’est résolu', chatNotSolved: 'Non, ça ne marche pas',
};

export type I18nKey = keyof typeof fr;

const ar: Record<I18nKey, string> = {
  back: 'رجوع',
  home: 'الرئيسية', tickets: 'الطلبات', myTickets: 'طلباتي', ai: 'الذكاء الاصطناعي', profile: 'الحساب',
  dashboard: 'اليوم', planning: 'الجدول', knowledge: 'المعرفة',
  users: 'المستخدمون', incidents: 'الحوادث', settings: 'الإعدادات', overview: 'نظرة عامة',
  hello: 'مرحباً،', whatProblem: 'ما هي\nمشكلتك؟',
  searchProblem: 'ابحث عن مشكلة…', search: 'بحث',
  aiAssistant: 'مساعد الذكاء الاصطناعي', smartDiagnosis: 'تشخيص ذكي',
  startDiagnosis: 'ابدأ التشخيص',
  appointments: 'المواعيد', helpCenter: 'مركز المساعدة', myPc: 'حاسوبي',
  bookSlot: 'احجز موعداً', stepGuides: 'أدلة خطوة بخطوة', repairHistory: 'سجل الإصلاحات',
  inProgress: 'قيد المعالجة', overviewSection: 'نظرة عامة', nextIntervention: 'التدخل القادم',
  pcHealth: 'صحة الحاسوب', importantNotifs: 'إشعارات مهمة', seeAll: 'عرض الكل ←',
  notifications: 'الإشعارات', markAllRead: 'تعليم الكل كمقروء', markRead: 'تعليم كمقروء',
  unread: 'غير مقروءة', all: 'الكل', history: 'السجل',
  prioHigh: 'عالية', prioNormal: 'عادية', prioLow: 'منخفضة',
  noNotif: 'لا توجد إشعارات',
  createTicket: 'إنشاء تذكرة', send: 'إرسال', cancel: 'إلغاء', confirm: 'تأكيد',
  save: 'حفظ', retry: 'إعادة المحاولة', loading: 'جارٍ التحميل…',
  login: 'تسجيل الدخول', register: 'إنشاء حساب', email: 'البريد الإلكتروني', password: 'كلمة المرور',
  firstName: 'الاسم الشخصي', lastName: 'الاسم العائلي', logout: 'تسجيل الخروج',
  language: 'اللغة', appearance: 'المظهر', darkMode: 'الوضع الليلي',
  darkModeHint: 'خلفية زرقاء ليلية ونص لؤلؤي — الوضع الفاتح يبقى التصميم المعتمد',
  security: 'الأمان', twoFactor: 'التحقق بخطوتين (2FA)',
  waiting: 'في الانتظار', resolved: 'تم حلها',
  apptTypeDiagnostic: 'تشخيص حضوري', apptTypePart: 'استبدال قطعة',
  apptTypeCheck: 'فحص بعد الإصلاح',
  upcomingAppts: 'مواعيدي القادمة', reschedule: 'تأجيل', bookThisSlot: 'حجز هذا الموعد',
  confirmMove: 'تأكيد التأجيل', technician: 'التقني', chooseDay: 'اليوم',
  availableSlots: 'المواعيد المتاحة (ساعة)', apptType: 'نوع الموعد',
  helpedYes: 'هذا الحل ساعدني', helpedNo: 'لا', thanksFeedback: 'شكراً على ملاحظتك ✓',
  helpfulRate: 'نسبة نجاح مُبلَّغ عنها',
  advancedSearch: 'بحث متقدم', searchPlaceholder: 'تذكرة، طالب، دليل… (حرفان على الأقل)',
  exportCsv: 'تصدير CSV', exportTickets: 'التذاكر (CSV)', exportUsers: 'المستخدمون (CSV)',
  satisfaction: 'رضا الطلاب', average: 'المعدل', reviews: 'تقييم',
  byTechnician: 'حسب التقني', distribution: 'توزيع التقييمات',
  offline: 'غير متصل — تُعرض البيانات المحفوظة وقد تكون قديمة.',
  sessionExpired: 'انتهت الجلسة: سجّل الدخول من جديد للمتابعة.',
  openByCode: 'الفتح برمز QR', scanQr: 'مسح رمز QR', enterCode: 'أدخل رمز التذكرة',
  open: 'فتح', ticketQr: 'رمز QR للتذكرة',
  status_NOUVEAU: 'تم الإرسال', status_EN_ANALYSE: 'قيد التحليل', status_ASSIGNE: 'تم التعيين',
  status_EN_COURS: 'قيد المعالجة', status_EN_ATTENTE_ETUDIANT: 'في انتظار الطالب',
  status_EN_ATTENTE_APPROBATION: 'في انتظار الموافقة', status_RESOLU: 'تم الحل',
  status_CLOTURE: 'مغلقة', status_ANNULE: 'ملغاة',
  prioUrgent: 'عاجل', prioMedium: 'متوسطة', prioLowTicket: 'منخفضة',
  chatTitle: 'تحدث مع المساعد', chatHint: 'مشكلة بسيطة: الخطوات فوراً. مشكلة متكررة: الحل المشترك. وإلا سأنشئ الطلب عنك.',
  chatEasy: 'مشكلة بسيطة: اتبع هذه الخطوات، لا حاجة لطلب إذا نجح الحل.',
  chatRecurring: 'طالب/طلاب أبلغوا عن نفس المشكلة. إليك الحل المشترك للجميع:',
  chatMeToo: 'أنا متضرر حتى أنا', chatJoined: 'تم احتسابك ضمن المتضررين ✓',
  chatSolved: 'نعم، تم الحل', chatNotSolved: 'لا، لم ينجح',
};

const en: Record<I18nKey, string> = {
  back: 'Back',
  home: 'Home', tickets: 'Requests', myTickets: 'My requests', ai: 'AI', profile: 'Account',
  dashboard: 'Today', planning: 'Schedule', knowledge: 'Knowledge',
  users: 'Users', incidents: 'Incidents', settings: 'Settings', overview: 'Overview',
  hello: 'Hello,', whatProblem: 'What problem\ndo you have?',
  searchProblem: 'Search a problem…', search: 'Search',
  aiAssistant: 'AI ASSISTANT', smartDiagnosis: 'Smart diagnosis',
  startDiagnosis: 'Start the diagnosis',
  appointments: 'Appointments', helpCenter: 'Help center', myPc: 'My PC',
  bookSlot: 'Book a slot', stepGuides: 'Step-by-step guides', repairHistory: 'Repair history',
  inProgress: 'open', overviewSection: 'Overview', nextIntervention: 'Next intervention',
  pcHealth: 'PC health', importantNotifs: 'Important notifications', seeAll: 'See all →',
  notifications: 'Notifications', markAllRead: 'Mark all read', markRead: 'Mark read',
  unread: 'Unread', all: 'All', history: 'History',
  prioHigh: 'HIGH', prioNormal: 'NORMAL', prioLow: 'LOW',
  noNotif: 'No notifications',
  createTicket: 'Create a ticket', send: 'Send', cancel: 'Cancel', confirm: 'Confirm',
  save: 'Save', retry: 'Retry', loading: 'Loading…',
  login: 'Log in', register: 'Sign up', email: 'Email', password: 'Password',
  firstName: 'First name', lastName: 'Last name', logout: 'Log out',
  language: 'Language', appearance: 'Appearance', darkMode: 'Dark mode',
  darkModeHint: 'Deep blue background, pearl text — light mode stays the approved design',
  security: 'Security', twoFactor: 'Two-factor authentication (2FA)',
  waiting: 'Waiting', resolved: 'Resolved',
  apptTypeDiagnostic: 'In-person diagnosis', apptTypePart: 'Part replacement',
  apptTypeCheck: 'Post-repair check',
  upcomingAppts: 'My upcoming appointments', reschedule: 'Reschedule', bookThisSlot: 'Book this slot',
  confirmMove: 'Confirm reschedule', technician: 'Technician', chooseDay: 'Day',
  availableSlots: 'Available slots (1 h)', apptType: 'Appointment type',
  helpedYes: 'This solution helped me', helpedNo: 'No', thanksFeedback: 'Thanks for your feedback ✓',
  helpfulRate: 'reported success rate',
  advancedSearch: 'Advanced search', searchPlaceholder: 'Ticket, student, guide… (2 chars min.)',
  exportCsv: 'Export CSV', exportTickets: 'Tickets (CSV)', exportUsers: 'Users (CSV)',
  satisfaction: 'Student satisfaction', average: 'Average', reviews: 'reviews',
  byTechnician: 'By technician', distribution: 'Rating distribution',
  offline: 'Offline — showing cached data, it may be stale.',
  sessionExpired: 'Session expired: please log in again to continue.',
  openByCode: 'Open by QR code', scanQr: 'Scan the QR', enterCode: 'Enter the ticket code',
  open: 'Open', ticketQr: 'Ticket QR code',
  status_NOUVEAU: 'Submitted', status_EN_ANALYSE: 'Being analysed', status_ASSIGNE: 'Assigned',
  status_EN_COURS: 'In progress', status_EN_ATTENTE_ETUDIANT: 'Waiting for student',
  status_EN_ATTENTE_APPROBATION: 'Waiting for approval', status_RESOLU: 'Resolved',
  status_CLOTURE: 'Closed', status_ANNULE: 'Cancelled',
  prioUrgent: 'URGENT', prioMedium: 'MEDIUM', prioLowTicket: 'LOW',
  chatTitle: 'Chat with the assistant', chatHint: 'Simple problem: steps right away. Frequent problem: the common solution. Otherwise I create the ticket for you.',
  chatEasy: 'Simple problem: follow these steps, no ticket needed if it works.',
  chatRecurring: 'student(s) reported the same problem. Here is the common solution for everyone:',
  chatMeToo: 'Me too, I am affected', chatJoined: 'You are counted as affected ✓',
  chatSolved: 'Yes, solved', chatNotSolved: 'No, it does not work',
};

const DICTS: Record<Lang, Record<I18nKey, string>> = { fr, ar, en };

export const t = (lang: Lang, key: I18nKey): string => DICTS[lang]?.[key] ?? fr[key] ?? key;

export function useT() {
  const language = useAuth((s) => s.language);
  return { lang: language, t: (key: I18nKey) => t(language, key) };
}

export const isRTL = (lang: Lang) => lang === 'ar';
/** Alignement RTL-ish pour l'arabe (le RTL natif complet demande un redémarrage). */
export const rtlAlign = (lang: Lang) =>
  isRTL(lang) ? ({ textAlign: 'right' as const, writingDirection: 'rtl' as const }) : undefined;

export function statusLabel(status: string | undefined, lang: Lang): string | null {
  const key = `status_${String(status || '').toUpperCase()}` as I18nKey;
  return key in fr ? t(lang, key) : null;
}
