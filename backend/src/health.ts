/**
 * PC health score (pure module, unit-tested).
 *
 * Input values come from manual entry and/or actually-readable detected
 * values (labelled by `source` on the snapshot). Missing values are simply
 * not scored — never invented. Warnings/recommendations are plain French.
 */

export type OsUpdateStatus = "UP_TO_DATE" | "UPDATE_AVAILABLE" | "OUTDATED" | "UNKNOWN";

export interface HealthInput {
  storageTotalGb?: number | null;
  storageFreeGb?: number | null;
  ramTotalGb?: number | null;
  ramUsedGb?: number | null;
  batteryHealthPercent?: number | null;
  batteryCycles?: number | null;
  temperatureC?: number | null;
  osUpdateStatus?: string | null;
}

export interface HealthAssessment {
  score: number; // 0..100
  label: string; // Excellent | Bon | À surveiller | Critique
  warnings: string[];
  recommendations: string[];
  scoredFactors: string[];
}

export function assessHealth(input: HealthInput): HealthAssessment {
  let score = 100;
  const warnings: string[] = [];
  const recommendations: string[] = [];
  const scored: string[] = [];

  // Storage: keep at least ~15% free for the OS and updates.
  if (input.storageTotalGb && input.storageFreeGb != null && input.storageTotalGb > 0) {
    scored.push("stockage");
    const freeRatio = input.storageFreeGb / input.storageTotalGb;
    if (freeRatio < 0.05) {
      score -= 30;
      warnings.push(
        `Stockage presque plein : ${input.storageFreeGb} Go libres sur ${input.storageTotalGb} Go. Le système peut ralentir et les mises à jour échouer.`,
      );
      recommendations.push("Libérez de l'espace (corbeille, téléchargements, gros fichiers) ou demandez un devis pour un disque plus grand — main-d'œuvre gratuite.");
    } else if (freeRatio < 0.15) {
      score -= 15;
      warnings.push(
        `Stockage faible : ${Math.round(freeRatio * 100)} % libres (${input.storageFreeGb} Go). En dessous de 15 %, le PC ralentit.`,
      );
      recommendations.push("Faites un tri dans vos fichiers et désinstallez les logiciels inutilisés.");
    } else if (freeRatio < 0.25) {
      score -= 5;
      recommendations.push("Stockage correct, mais surveillez-le avant les périodes de projet.");
    }
  }

  // RAM pressure at rest.
  if (input.ramTotalGb && input.ramUsedGb != null && input.ramTotalGb > 0) {
    scored.push("mémoire RAM");
    const usedRatio = input.ramUsedGb / input.ramTotalGb;
    if (usedRatio > 0.9) {
      score -= 20;
      warnings.push(
        `RAM saturée : ${input.ramUsedGb} Go utilisés sur ${input.ramTotalGb} Go. Le PC va ramer et utiliser le disque en secours.`,
      );
      recommendations.push("Fermez les programmes au démarrage inutiles ; si ça persiste, une barrette de RAM supplémentaire peut être devisée (main-d'œuvre gratuite).");
    } else if (usedRatio > 0.75) {
      score -= 10;
      warnings.push(`RAM très utilisée : ${Math.round(usedRatio * 100)} % (${input.ramUsedGb}/${input.ramTotalGb} Go).`);
      recommendations.push("Limitez les onglets et logiciels ouverts en même temps pendant les cours.");
    }
  }

  // Battery health / cycles.
  if (input.batteryHealthPercent != null) {
    scored.push("batterie");
    if (input.batteryHealthPercent < 60) {
      score -= 25;
      warnings.push(
        `Batterie en fin de vie : ${input.batteryHealthPercent} % de sa capacité d'origine. Autonomie très réduite, risque d'arrêt brutal.`,
      );
      recommendations.push("Demandez un devis de batterie : vous ne payez que la pièce, après votre accord. Sauvegardez vos projets régulièrement.");
    } else if (input.batteryHealthPercent < 80) {
      score -= 12;
      warnings.push(`Batterie vieillissante : ${input.batteryHealthPercent} % de capacité. L'autonomie baisse.`);
      recommendations.push("Évitez les décharges complètes et les chargeurs bas de gamme ; prévoyez le remplacement à moyen terme.");
    }
  }
  if (input.batteryCycles != null) {
    if (!scored.includes("batterie")) scored.push("batterie");
    if (input.batteryCycles > 1000) {
      score -= 10;
      warnings.push(`Batterie très sollicitée : ${input.batteryCycles} cycles de charge.`);
    } else if (input.batteryCycles > 700) {
      score -= 5;
      recommendations.push(`Batterie à ${input.batteryCycles} cycles : surveillez l'autonomie.`);
    }
  }

  // Temperature.
  if (input.temperatureC != null) {
    scored.push("température");
    if (input.temperatureC >= 90) {
      score -= 25;
      warnings.push(
        `Surchauffe : ${input.temperatureC} °C. Risque d'extinction et d'usure prématurée des composants.`,
      );
      recommendations.push("Utilisez le PC sur une surface dure, nettoyez les grilles d'aération, et créez un ticket gratuit si ça persiste (pâte thermique/ventilateur).");
    } else if (input.temperatureC >= 80) {
      score -= 12;
      warnings.push(`Température élevée : ${input.temperatureC} °C en usage normal.`);
      recommendations.push("Vérifiez les programmes qui font travailler le processeur et dégagez les aérations.");
    } else if (input.temperatureC >= 70) {
      score -= 5;
      recommendations.push(`Température de ${input.temperatureC} °C : acceptable en charge, à surveiller au repos.`);
    }
  }

  // OS updates.
  switch (input.osUpdateStatus) {
    case "OUTDATED":
      scored.push("mises à jour");
      score -= 15;
      warnings.push("Système non à jour depuis longtemps : failles de sécurité et pilotes anciens.");
      recommendations.push("Installez les mises à jour du système, puis redémarrez. C'est gratuit et ça corrige beaucoup de bugs.");
      break;
    case "UPDATE_AVAILABLE":
      scored.push("mises à jour");
      score -= 5;
      recommendations.push("Une mise à jour du système est disponible : installez-la quand vous n'avez pas cours.");
      break;
    case "UP_TO_DATE":
      scored.push("mises à jour");
      break;
    default:
      break; // UNKNOWN: not scored, never guessed
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const label = score >= 85 ? "Excellent" : score >= 70 ? "Bon" : score >= 50 ? "À surveiller" : "Critique";
  if (warnings.length === 0 && scored.length > 0) {
    recommendations.push("Rien d'alarmant : continuez les mises à jour et une sauvegarde régulière de vos projets.");
  }
  return { score, label, warnings, recommendations, scoredFactors: scored };
}
