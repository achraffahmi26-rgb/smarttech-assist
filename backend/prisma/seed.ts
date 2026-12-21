/**
 * Seed SmartTech Assist (idempotent-ish: upserts reference data and demo
 * users; demo tickets/appointments are only created once).
 * Demo accounts (local dev only):
 *   admin@smarttech.local   / Admin123!
 *   tech@smarttech.local    / Tech123!
 *   tech2@smarttech.local   / Tech123!
 *   student@smarttech.local / Student123!
 *   student2@smarttech.local/ Student123!
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/prisma";
import { createTicket } from "../src/ticketHelpers";
import { slugify } from "../src/helpers";
import { assessHealth } from "../src/health";

const CATEGORIES = [
  { name: "Wi-Fi & réseau", slug: "wifi-reseau", kind: "CONNECTIVITY", icon: "wifi" },
  { name: "Écran & affichage", slug: "ecran-affichage", kind: "HARDWARE", icon: "monitor" },
  { name: "Batterie & charge", slug: "batterie-charge", kind: "HARDWARE", icon: "battery" },
  { name: "Disque & stockage", slug: "disque-stockage", kind: "HARDWARE", icon: "hard-drive" },
  { name: "Clavier, souris & périphériques", slug: "peripheriques", kind: "HARDWARE", icon: "keyboard" },
  { name: "Système & démarrage", slug: "systeme-demarrage", kind: "SOFTWARE", icon: "power" },
  { name: "Logiciels & installation", slug: "logiciels-installation", kind: "SOFTWARE", icon: "app-window" },
  { name: "Lenteur & performance", slug: "lenteur-performance", kind: "SOFTWARE", icon: "gauge" },
  { name: "Sécurité & comptes", slug: "securite-comptes", kind: "SOFTWARE", icon: "shield" },
  { name: "Imprimante & impression", slug: "imprimante-impression", kind: "CONNECTIVITY", icon: "printer" },
];

const ARTICLES = [
  {
    title: "Wi-Fi qui se déconnecte ou réseau introuvable",
    categoryKind: "CONNECTIVITY",
    keywords: "wifi,wi-fi,connexion,internet,reseau,deconnecte,deconnexion",
    description: "Votre PC ne voit plus le Wi-Fi, se déconnecte souvent ou affiche « pas d'internet ».",
    difficulty: "FACILE",
    steps: [
      "Vérifiez que le mode avion est désactivé (icône réseau dans la barre des tâches).",
      "Oubliez le réseau : Paramètres > Réseau et Internet > Wi-Fi > Gérer les réseaux connus > Oublier, puis reconnectez-vous en ressaisissant le mot de passe.",
      "Redémarrez complètement le PC (pas une simple mise en veille).",
      "Si le problème persiste, réinitialisez la pile réseau : ouvrez l'invite de commandes en administrateur et tapez « netsh winsock reset » puis « ipconfig /flushdns », puis redémarrez.",
      "Mettez à jour le pilote Wi-Fi depuis le gestionnaire de périphériques (clic droit sur la carte réseau > Mettre à jour le pilote).",
      "Testez avec un partage de connexion de votre téléphone : si ça fonctionne, le souci vient du réseau/box, pas de votre PC.",
    ],
  },
  {
    title: "Écran noir au démarrage",
    categoryKind: "HARDWARE",
    keywords: "ecran noir,ne demarre plus,ne s allume plus,affichage,ecran",
    description: "Le PC semble démarrer (voyants, ventilateur) mais l'écran reste noir.",
    difficulty: "MOYEN",
    steps: [
      "Branchez le chargeur et attendez 10 minutes si la batterie était vide, puis réessayez.",
      "Forcez l'arrêt : maintenez le bouton d'alimentation 15 secondes, puis rallumez.",
      "Augmentez la luminosité avec les touches Fn + touche soleil : l'écran est parfois simplement au minimum.",
      "Branchez un écran externe ou une TV en HDMI : si l'image s'affiche, le problème vient de l'écran du portable (dalle ou nappe).",
      "Débranchez tous les périphériques USB et retirez cartes SD/disques externes, puis redémarrez.",
      "Si rien ne s'affiche même en externe, ne démontez pas : créez un ticket, le diagnostic est gratuit.",
    ],
  },
  {
    title: "PC très lent : les vérifications de base",
    categoryKind: "SOFTWARE",
    keywords: "lent,lenteur,rame,freeze,performance,bloque,fige",
    description: "Démarrage interminable, logiciels qui rament, ventilateur à fond.",
    difficulty: "FACILE",
    steps: [
      "Ouvrez le gestionnaire des tâches (Ctrl+Maj+Échap) et regardez ce qui sature : processeur, mémoire ou disque à 100 % ?",
      "Désactivez les programmes au démarrage inutiles : gestionnaire des tâches > onglet Démarrage.",
      "Libérez de l'espace : gardez au moins 15 % du disque libre (Paramètres > Système > Stockage).",
      "Désinstallez les logiciels que vous n'utilisez plus et lancez une analyse antivirus complète.",
      "Installez les mises à jour Windows en attente, puis redémarrez.",
      "Si le disque est un HDD mécanique, un passage au SSD change tout : demandez un devis pièce (main-d'œuvre gratuite).",
    ],
  },
  {
    title: "Pilote manquant ou périphérique non reconnu",
    categoryKind: "SOFTWARE",
    keywords: "pilote,driver,peripherique non reconnu,point exclamation",
    description: "Point d'exclamation jaune dans le gestionnaire de périphériques, son ou Wi-Fi disparu après une mise à jour.",
    difficulty: "MOYEN",
    steps: [
      "Ouvrez le gestionnaire de périphériques et repérez l'appareil en erreur (triangle jaune).",
      "Clic droit > Mettre à jour le pilote > Rechercher automatiquement.",
      "Si Windows ne trouve rien, téléchargez le pilote depuis le site officiel du fabricant de votre PC (jamais depuis un site tiers).",
      "Après une mise à jour qui a cassé un pilote : clic droit > Propriétés > Pilote > Restaurer le pilote précédent.",
      "Redémarrez et vérifiez que le périphérique fonctionne.",
    ],
  },
  {
    title: "Imprimante qui n'imprime pas",
    categoryKind: "CONNECTIVITY",
    keywords: "imprimante,imprimer,impression,spooler",
    description: "L'impression reste bloquée dans la file d'attente ou l'imprimante est « hors ligne ».",
    difficulty: "FACILE",
    steps: [
      "Vérifiez que l'imprimante est allumée, connectée au même Wi-Fi et qu'il y a du papier/encre.",
      "Annulez les documents bloqués : Paramètres > Bluetooth et appareils > Imprimantes > file d'attente > tout annuler.",
      "Redémarrez le service d'impression : touche Windows + R, tapez « services.msc », redémarrez « Spouleur d'impression ».",
      "Supprimez puis rajoutez l'imprimante dans les paramètres.",
      "Réinstallez le pilote officiel depuis le site du fabricant si le problème persiste.",
    ],
  },
  {
    title: "Mot de passe oublié ou compte bloqué",
    categoryKind: "SOFTWARE",
    keywords: "mot de passe,password,compte bloque,session,connexion refusee",
    description: "Vous ne pouvez plus ouvrir votre session Windows ou votre compte étudiant.",
    difficulty: "FACILE",
    steps: [
      "Vérifiez que Verr. Maj. n'est pas activé et que la disposition du clavier est la bonne (AZERTY/QWERTY).",
      "Compte Microsoft : utilisez « J'ai oublié mon mot de passe » sur l'écran de connexion (connexion internet requise).",
      "Compte étudiant EMSI : passez par la procédure de réinitialisation officielle de l'école, ne partagez jamais votre mot de passe.",
      "Après récupération, activez une méthode de secours (e-mail/téléphone de récupération) et choisissez un mot de passe unique.",
      "Si vous soupçonnez un piratage, changez aussi le mot de passe de votre e-mail et activez la double authentification.",
    ],
  },
  {
    title: "Surchauffe et ventilateur bruyant",
    categoryKind: "HARDWARE",
    keywords: "surchauffe,chauffe,ventilateur,bruit,temperature,chaud",
    description: "Le PC chauffe fort, le ventilateur tourne à fond, parfois il s'éteint tout seul.",
    difficulty: "MOYEN",
    steps: [
      "Utilisez le PC sur une surface dure et plane, jamais sur un lit ou un coussin qui bouche les grilles d'aération.",
      "Fermez les logiciels gourmands et vérifiez dans le gestionnaire des tâches ce qui fait travailler le processeur.",
      "Nettoyez les grilles d'aération à l'air comprimé, PC éteint et débranché.",
      "Mettez à jour le BIOS et les pilotes depuis le site du fabricant (les profils de ventilation sont parfois corrigés).",
      "Si le PC a plus de 3 ans, la pâte thermique et le nettoyage interne peuvent être nécessaires : créez un ticket, le diagnostic est gratuit.",
    ],
  },
  {
    title: "Batterie qui ne charge plus ou autonomie effondrée",
    categoryKind: "HARDWARE",
    keywords: "batterie,chargeur,charge,autonomie,ne charge plus",
    description: "La batterie reste bloquée à un pourcentage ou se vide en une heure.",
    difficulty: "FACILE",
    steps: [
      "Essayez une autre prise et vérifiez le câble/chargeur (voyant, connecteur tordu, chargeur d'origine ou équivalent certifié).",
      "Générez le rapport batterie : invite de commandes, « powercfg /batteryreport », puis ouvrez le fichier HTML généré pour comparer capacité de conception et capacité actuelle.",
      "Si la capacité actuelle est inférieure à 60 % de l'originale, la batterie est en fin de vie : demandez un devis pièce (main-d'œuvre gratuite).",
      "Calibrez une fois : chargez à 100 %, utilisez jusqu'à ~10 %, rechargez complètement.",
      "Évitez les chargeurs bas de gamme : ils peuvent endommager la batterie et la carte mère.",
    ],
  },
];

async function upsertUser(data: {
  email: string; password: string; firstName: string; lastName: string; role: string;
  filiere?: string; yearLevel?: number; studentCode?: string; specialties?: string;
}) {
  const passwordHash = await bcrypt.hash(data.password, 10);
  const user = await prisma.user.upsert({
    where: { email: data.email },
    update: { firstName: data.firstName, lastName: data.lastName, role: data.role, isActive: true },
    create: {
      email: data.email, passwordHash,
      firstName: data.firstName, lastName: data.lastName, role: data.role,
    },
  });
  if (data.role === "STUDENT") {
    await prisma.studentProfile.upsert({
      where: { userId: user.id },
      update: { filiere: data.filiere ?? "", yearLevel: data.yearLevel ?? 1, studentCode: data.studentCode ?? null },
      create: { userId: user.id, filiere: data.filiere ?? "", yearLevel: data.yearLevel ?? 1, studentCode: data.studentCode ?? null },
    });
  }
  if (data.role === "TECHNICIAN") {
    await prisma.technicianProfile.upsert({
      where: { userId: user.id },
      update: { specialties: data.specialties ?? "", isAvailable: true },
      create: { userId: user.id, specialties: data.specialties ?? "", isAvailable: true },
    });
  }
  return user;
}

async function main() {
  // Priority rule (single row, weights 30/25/20/15/10 + SLA hours)
  const rule = await prisma.priorityRule.findFirst();
  if (!rule) await prisma.priorityRule.create({ data: {} });

  const categories = new Map<string, number>();
  for (const c of CATEGORIES) {
    const cat = await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name, kind: c.kind, icon: c.icon },
      create: c,
    });
    categories.set(c.slug, cat.id);
  }

  const admin = await upsertUser({
    email: "admin@smarttech.local", password: "Admin123!",
    firstName: "Admin", lastName: "SmartTech", role: "ADMIN",
  });
  const tech = await upsertUser({
    email: "tech@smarttech.local", password: "Tech123!",
    firstName: "Yasmine", lastName: "El Amrani", role: "TECHNICIAN",
    specialties: "RESEAU,SYSTEME,LOGICIEL,SECURITE",
  });
  const tech2 = await upsertUser({
    email: "tech2@smarttech.local", password: "Tech123!",
    firstName: "Omar", lastName: "Benali", role: "TECHNICIAN",
    specialties: "MATERIEL,PERIPHERIQUE,PERFORMANCE",
  });
  const student = await upsertUser({
    email: "student@smarttech.local", password: "Student123!",
    firstName: "Sara", lastName: "Idrissi", role: "STUDENT",
    filiere: "IIR - AI & DM", yearLevel: 4, studentCode: "EMSI-2023-1042",
  });
  const student2 = await upsertUser({
    email: "student2@smarttech.local", password: "Student123!",
    firstName: "Mehdi", lastName: "Tazi", role: "STUDENT",
    filiere: "IIR", yearLevel: 2, studentCode: "EMSI-2025-2210",
  });
  const student3 = await upsertUser({
    email: "student3@smarttech.local", password: "Student123!",
    firstName: "Lina", lastName: "Berrada", role: "STUDENT",
    filiere: "IIR - AI & DM", yearLevel: 3, studentCode: "EMSI-2024-3175",
  });

  for (const a of ARTICLES) {
    await prisma.knowledgeArticle.upsert({
      where: { slug: slugify(a.title) },
      update: {
        title: a.title, categoryKind: a.categoryKind, keywords: a.keywords,
        description: a.description, steps: a.steps.join("\n"),
        difficulty: a.difficulty, status: "VALIDATED",
      },
      create: {
        title: a.title, slug: slugify(a.title), categoryKind: a.categoryKind,
        keywords: a.keywords, description: a.description, steps: a.steps.join("\n"),
        difficulty: a.difficulty, status: "VALIDATED", authorId: admin.id,
      },
    });
  }
  // One draft, to demonstrate the validation workflow.
  await prisma.knowledgeArticle.upsert({
    where: { slug: "activer-le-mode-sombre" },
    update: {},
    create: {
      title: "Activer le mode sombre (brouillon)",
      slug: "activer-le-mode-sombre",
      categoryKind: "SOFTWARE",
      keywords: "mode sombre,theme",
      description: "Article en attente de validation par un administrateur.",
      steps: "Paramètres > Personnalisation > Couleurs > Choisir le mode sombre.",
      difficulty: "FACILE",
      status: "DRAFT",
      authorId: tech.id,
    },
  });

  // Devices
  const existingDevices = await prisma.studentDevice.count({ where: { studentId: student.id } });
  let deviceId: number | undefined;
  if (existingDevices === 0) {
    const d = await prisma.studentDevice.create({
      data: {
        studentId: student.id, brand: "Lenovo", model: "ThinkPad T14",
        cpu: "Intel Core i5-1245U", ram: "16 Go", storage: "SSD 512 Go", os: "Windows 11",
      },
    });
    deviceId = d.id;
    await prisma.studentDevice.create({
      data: {
        studentId: student2.id, brand: "HP", model: "Pavilion 15",
        cpu: "AMD Ryzen 5 5600H", ram: "8 Go", storage: "HDD 1 To", os: "Windows 11",
      },
    });
  } else {
    deviceId = (await prisma.studentDevice.findFirst({ where: { studentId: student.id } }))?.id;
  }

  // Demo tickets (only once)
  const demoExists = await prisma.ticket.count({ where: { title: { startsWith: "[Démo]" } } });
  if (demoExists === 0) {
    const tomorrow = new Date(Date.now() + 24 * 3600_000);

    // 1. Urgent Wi-Fi (critical priority, auto-assigned to network tech)
    await createTicket({
      studentId: student.id,
      title: "[Démo] Wi-Fi déconnecté en permanence avant un examen",
      description: "Le wifi se déconnecte toutes les 5 minutes, impossible de suivre les révisions en ligne. Examen demain matin.",
      categoryId: categories.get("wifi-reseau")!,
      deviceId,
      severity: 4, academicUrgency: 5, studyImpact: 5, hasAlternative: false,
      deadlineAt: tomorrow,
    });

    // 2. Similar Wi-Fi ticket from another student (incident-group candidate)
    await createTicket({
      studentId: student2.id,
      title: "[Démo] Connexion wifi instable, déconnexion fréquente",
      description: "Même souci : le wifi se déconnecte sans arrêt depuis hier, la connexion internet coupe pendant les cours en ligne.",
      categoryId: categories.get("wifi-reseau")!,
      severity: 3, academicUrgency: 3, studyImpact: 4, hasAlternative: true,
    });

    // 3. Hardware: failing disk + pending part quote (student pays part only)
    const diskTicket = await createTicket({
      studentId: student.id,
      title: "[Démo] Disque dur lent et bruits de cliquetis",
      description: "Le disque fait des bruits de cliquetis et Windows met 10 minutes à démarrer. Données de projet à sauvegarder d'urgence.",
      categoryId: categories.get("disque-stockage")!,
      deviceId,
      severity: 5, academicUrgency: 4, studyImpact: 4, hasAlternative: false,
    });
    await prisma.ticket.update({
      where: { id: diskTicket.id },
      data: { technicianId: tech2.id, status: "EN_ATTENTE_APPROBATION" },
    });
    await prisma.partQuote.create({
      data: {
        ticketId: diskTicket.id, technicianId: tech2.id,
        partName: "SSD NVMe 512 Go",
        description: "Remplacement du disque défaillant par un SSD NVMe 512 Go. Diagnostic, clonage des données et main-d'œuvre gratuits : vous ne payez que la pièce, après votre accord.",
        priceMad: 549, isEstimate: true, status: "PENDING",
      },
    });
    await prisma.notification.create({
      data: {
        userId: student.id, type: "QUOTE_PENDING",
        title: `Devis à approuver (${diskTicket.code})`,
        body: "SSD NVMe 512 Go : 549 MAD (estimation). Main-d'œuvre gratuite.",
        relatedTicketId: diskTicket.id,
      },
    });

    // 4. Resolved slowness ticket with feedback
    const slowTicket = await createTicket({
      studentId: student2.id,
      title: "[Démo] PC très lent au démarrage",
      description: "Le PC rame énormément, 8 minutes pour ouvrir un navigateur.",
      categoryId: categories.get("lenteur-performance")!,
      severity: 2, academicUrgency: 2, studyImpact: 3, hasAlternative: true,
    });
    await prisma.ticket.update({
      where: { id: slowTicket.id },
      data: { status: "RESOLU", resolvedAt: new Date(), technicianId: tech2.id },
    });
    await prisma.feedback.create({
      data: {
        ticketId: slowTicket.id, studentId: student2.id, rating: 5,
        comment: "Nettoyage + désactivation des programmes au démarrage, PC comme neuf. Merci !",
      },
    });

    // 5. Unassigned printer ticket (for claim demo)
    const printerTicket = await createTicket({
      studentId: student2.id,
      title: "[Démo] Imprimante personnelle non détectée",
      description: "Mon imprimante Wi-Fi n'apparaît plus dans Windows depuis la dernière mise à jour.",
      categoryId: categories.get("imprimante-impression")!,
      severity: 2, academicUrgency: 2, studyImpact: 2, hasAlternative: true,
    });
    await prisma.ticket.update({ where: { id: printerTicket.id }, data: { technicianId: null } });

    // 6. Black screen waiting for student reply
    const screenTicket = await createTicket({
      studentId: student.id,
      title: "[Démo] Écran noir après mise à jour",
      description: "Après la mise à jour Windows, écran noir au démarrage, le ventilateur tourne.",
      categoryId: categories.get("ecran-affichage")!,
      deviceId,
      severity: 5, academicUrgency: 3, studyImpact: 4, hasAlternative: false,
    });
    await prisma.ticket.update({
      where: { id: screenTicket.id },
      data: { status: "EN_ATTENTE_ETUDIANT", technicianId: tech2.id },
    });
    await prisma.ticketMessage.create({
      data: {
        ticketId: screenTicket.id, authorId: tech2.id,
        body: "Bonjour, pouvez-vous brancher un écran externe en HDMI et me dire si une image s'affiche ? Cela nous dira si c'est la dalle ou le système.",
      },
    });

    // 7. Resolved hardware repair with accepted quote (PDF report demo)
    const batteryTicket = await createTicket({
      studentId: student.id,
      title: "[Démo] Batterie qui ne tient plus la charge",
      description: "La batterie se vide en 40 minutes, capacité à 52 % de l'origine (rapport powercfg).",
      categoryId: categories.get("batterie-charge")!,
      deviceId,
      severity: 3, academicUrgency: 2, studyImpact: 3, hasAlternative: true,
    });
    const batteryQuote = await prisma.partQuote.create({
      data: {
        ticketId: batteryTicket.id, technicianId: tech2.id,
        partName: "Batterie 57 Wh d'origine",
        description: "Batterie de remplacement 57 Wh. Diagnostic et main-d'œuvre gratuits : vous ne payez que la pièce, après votre accord.",
        priceMad: 420, isEstimate: false, status: "ACCEPTED", decisionAt: new Date(),
      },
    });
    void batteryQuote;
    await prisma.repairRecord.create({
      data: {
        ticketId: batteryTicket.id, technicianId: tech2.id,
        summary: "Batterie remplacée, calibrage effectué, autonomie vérifiée (5 h en usage bureautique).",
        partReplaced: "Batterie 57 Wh d'origine",
      },
    });
    await prisma.ticket.update({
      where: { id: batteryTicket.id },
      data: { status: "RESOLU", resolvedAt: new Date(), technicianId: tech2.id },
    });
    await prisma.feedback.create({
      data: {
        ticketId: batteryTicket.id, studentId: student.id, rating: 5,
        comment: "Devis clair, prix respecté, PC récupéré le jour même.",
      },
    });
    // Repair record for the resolved slowness ticket (software, 0 MAD report)
    await prisma.repairRecord.create({
      data: {
        ticketId: slowTicket.id, technicianId: tech2.id,
        summary: "Nettoyage système, désactivation des programmes au démarrage, mises à jour installées.",
      },
    });

    // Appointments
    await prisma.appointment.create({
      data: {
        studentId: student.id, technicianId: tech.id,
        startsAt: tomorrow, endsAt: new Date(tomorrow.getTime() + 45 * 60_000),
        status: "CONFIRMED", note: "Diagnostic Wi-Fi au local SmartTech.",
      },
    });
    const inTwoDays = new Date(Date.now() + 48 * 3600_000);
    await prisma.appointment.create({
      data: {
        studentId: student2.id, technicianId: tech2.id,
        startsAt: inTwoDays, endsAt: new Date(inTwoDays.getTime() + 30 * 60_000),
        status: "PENDING", note: "Vérification imprimante.",
      },
    });

    await prisma.notification.create({
      data: {
        userId: student.id, type: "INFO",
        title: "Bienvenue sur SmartTech Assist",
        body: "Diagnostic et main-d'œuvre gratuits pour votre PC personnel. Vous ne payez que la pièce de remplacement, après devis et accord explicite.",
      },
    });
  }

  // --- Features 2026-12-21 demo data (idempotent) ---
  // Collective incident from the two demo Wi-Fi tickets + one "moi aussi".
  const wifiTickets = await prisma.ticket.findMany({
    where: { categoryId: categories.get("wifi-reseau")!, status: { in: ["NOUVEAU", "EN_COURS", "EN_ATTENTE_ETUDIANT", "EN_ATTENTE_APPROBATION"] } },
    orderBy: { createdAt: "asc" },
    take: 2,
  });
  if (wifiTickets.length >= 2) {
    let group = await prisma.incidentGroup.findFirst({
      where: { title: { startsWith: "[Démo] Incident collectif Wi-Fi" } },
    });
    if (!group) {
      group = await prisma.incidentGroup.create({
        data: {
          title: "[Démo] Incident collectif Wi-Fi — déconnexions fréquentes",
          categoryId: categories.get("wifi-reseau")!,
          status: "VALIDATED",
          tickets: { create: wifiTickets.map((t) => ({ ticketId: t.id })) },
        },
      });
    }
    await prisma.incidentMember.upsert({
      where: { groupId_studentId: { groupId: group.id, studentId: student3.id } },
      update: {},
      create: { groupId: group.id, studentId: student3.id, note: "Même souci en salle de TP." },
    });
  }

  // PC health snapshots (manual values, labelled as such) with a trend.
  const saraDevice = await prisma.studentDevice.findFirst({ where: { studentId: student.id } });
  if (saraDevice && (await prisma.deviceHealthSnapshot.count({ where: { deviceId: saraDevice.id } })) === 0) {
    const snapshots = [
      {
        daysAgo: 30, storageTotalGb: 512, storageFreeGb: 38, ramTotalGb: 16, ramUsedGb: 13.5,
        batteryHealthPercent: 74, batteryCycles: 812, temperatureC: 82,
        osUpdateStatus: "UPDATE_AVAILABLE", source: "MANUAL",
      },
      {
        daysAgo: 0, storageTotalGb: 512, storageFreeGb: 96, ramTotalGb: 16, ramUsedGb: 9.2,
        batteryHealthPercent: 96, batteryCycles: 12, temperatureC: 64,
        osUpdateStatus: "UP_TO_DATE", source: "MANUAL",
      },
    ];
    for (const snap of snapshots) {
      const { daysAgo, ...values } = snap;
      const assessment = assessHealth(values);
      const at = new Date(Date.now() - daysAgo * 24 * 3600_000);
      await prisma.deviceHealthSnapshot.create({
        data: {
          deviceId: saraDevice.id, studentId: student.id, consentAt: at,
          ...values,
          score: assessment.score,
          warnings: JSON.stringify(assessment.warnings),
          recommendations: JSON.stringify(assessment.recommendations),
          createdAt: at,
        },
      });
    }
  }

  console.log("Seed terminé.");
  console.log("Comptes démo : admin@smarttech.local/Admin123! · tech@smarttech.local/Tech123! · student@smarttech.local/Student123!");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
