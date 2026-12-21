/**
 * PC health score (pure module, unit-tested).
 *
 * Input values come from manual entry and/or actually-readable detected
 * values (labelled by `source` on the snapshot). Missing values are simply
 * not scored — never invented. Warnings/recommendations are plain French.
 */

export type OsUpdateStatus = "UP_TO_DATE" | "UPDATE_AVAILABLE" | "OUTDATED" | "UNKNOWN";

export type MetricSource = "DETECTED" | "MANUAL" | "UNAVAILABLE";

export type MetricKey =
  | "cpu"
  | "ram"
  | "disk"
  | "battery"
  | "temperature"
  | "windowsUpdate";

export type MetricSourcesInput = Partial<Record<MetricKey, MetricSource>>;
export type MetricSources = Record<MetricKey, MetricSource>;

export interface HealthInput {
  cpuUsagePercent?: number | null;
  storageTotalGb?: number | null;
  storageFreeGb?: number | null;
  ramTotalGb?: number | null;
  ramUsedGb?: number | null;
  batteryHealthPercent?: number | null;
  batteryCycles?: number | null;
  temperatureC?: number | null;
  osUpdateStatus?: string | null;
  metricSources?: MetricSourcesInput | null;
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

  // CPU usage, only when a value was actually provided/detected.
  if (input.cpuUsagePercent != null) {
    scored.push("processeur");
    if (input.cpuUsagePercent > 90) {
      score -= 15;
      warnings.push(
        `Processeur saturé : ${input.cpuUsagePercent} % d'utilisation. Le PC va ramer, chauffer et vider la batterie.`,
      );
      recommendations.push("Ouvrez le gestionnaire des tâches pour repérer le programme qui sature le processeur, fermez-le ou mettez-le à jour ; si c'est permanent, créez un ticket gratuit.");
    } else if (input.cpuUsagePercent > 75) {
      score -= 8;
      warnings.push(
        `Processeur très sollicité : ${input.cpuUsagePercent} % d'utilisation.`,
      );
      recommendations.push("Limitez les programmes lourds ouverts en même temps et vérifiez les programmes au démarrage.");
    }
  }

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
  const label = healthLabel(score);
  if (warnings.length === 0 && scored.length > 0) {
    recommendations.push("Rien d'alarmant : continuez les mises à jour et une sauvegarde régulière de vos projets.");
  }
  return { score, label, warnings, recommendations, scoredFactors: scored };
}

export function healthLabel(score: number): string {
  return score >= 85 ? "Excellent" : score >= 70 ? "Bon" : score >= 50 ? "À surveiller" : "Critique";
}

const METRIC_KEYS: MetricKey[] = [
  "cpu", "ram", "disk", "battery", "temperature", "windowsUpdate",
];

/** Whether a real value exists for each metric (never invented). */
function metricHasValue(input: HealthInput, key: MetricKey): boolean {
  switch (key) {
    case "cpu":
      return input.cpuUsagePercent != null;
    case "ram":
      return input.ramTotalGb != null && input.ramTotalGb > 0 && input.ramUsedGb != null;
    case "disk":
      return (
        input.storageTotalGb != null && input.storageTotalGb > 0 &&
        input.storageFreeGb != null
      );
    case "battery":
      return input.batteryHealthPercent != null;
    case "temperature":
      return input.temperatureC != null;
    case "windowsUpdate":
      return Boolean(input.osUpdateStatus) && input.osUpdateStatus !== "UNKNOWN";
  }
}

/**
 * Server-side source labelling, never trusting the client blindly:
 * a metric with no value is UNAVAILABLE whatever was claimed; a value
 * with no claimed source is MANUAL (we never claim it was detected);
 * a claimed DETECTED/MANUAL is kept only when a value really exists.
 */
export function normalizeMetricSources(input: HealthInput): MetricSources {
  const claimed = input.metricSources ?? {};
  const result = {} as MetricSources;
  for (const key of METRIC_KEYS) {
    if (!metricHasValue(input, key)) {
      result[key] = "UNAVAILABLE";
    } else if (claimed[key] === "DETECTED" || claimed[key] === "MANUAL") {
      result[key] = claimed[key] as MetricSource;
    } else {
      result[key] = "MANUAL";
    }
  }
  return result;
}

export interface HealthMetric {
  key: "cpuUsage" | "ramUsage" | "diskUsage" | "batteryHealth" | "temperature" | "windowsUpdate";
  label: string;
  value: number | string | null;
  unit: string;
  status: string; // Bon | À surveiller | Critique | Non disponible
  source: MetricSource;
  sourceLabel: string;
}

const SOURCE_LABELS: Record<MetricSource, string> = {
  DETECTED: "Détecté automatiquement",
  MANUAL: "Saisi manuellement",
  UNAVAILABLE: "Non disponible",
};

const WINDOWS_UPDATE_VALUES: Record<string, { value: string; status: string }> = {
  UP_TO_DATE: { value: "À jour", status: "Bon" },
  UPDATE_AVAILABLE: { value: "Mise à jour disponible", status: "À surveiller" },
  OUTDATED: { value: "Obsolète", status: "Critique" },
};

/**
 * Metrics dashboard for a snapshot. Percentages are computed only from
 * real total/used/free values; anything missing is value=null,
 * status "Non disponible", source UNAVAILABLE. No example/fake values.
 */
export function buildHealthMetrics(input: HealthInput): HealthMetric[] {
  const sources = normalizeMetricSources(input);
  const metric = (
    key: HealthMetric["key"],
    label: string,
    sourceKey: MetricKey,
    value: number | string | null,
    unit: string,
    status: string,
  ): HealthMetric => {
    const source = value === null ? "UNAVAILABLE" : sources[sourceKey];
    return {
      key,
      label,
      value,
      unit: value === null ? "" : unit,
      status: value === null ? "Non disponible" : status,
      source,
      sourceLabel: SOURCE_LABELS[source],
    };
  };
  const usageStatus = (pct: number, warn: number, crit: number) =>
    pct > crit ? "Critique" : pct > warn ? "À surveiller" : "Bon";

  const ramPct =
    input.ramTotalGb && input.ramTotalGb > 0 && input.ramUsedGb != null
      ? Math.round((input.ramUsedGb / input.ramTotalGb) * 100)
      : null;
  const diskPct =
    input.storageTotalGb && input.storageTotalGb > 0 && input.storageFreeGb != null
      ? Math.round(((input.storageTotalGb - input.storageFreeGb) / input.storageTotalGb) * 100)
      : null;
  const windows =
    input.osUpdateStatus && input.osUpdateStatus !== "UNKNOWN"
      ? WINDOWS_UPDATE_VALUES[input.osUpdateStatus] ?? null
      : null;

  return [
    metric(
      "cpuUsage", "Utilisation du processeur", "cpu",
      input.cpuUsagePercent ?? null, "%",
      input.cpuUsagePercent != null ? usageStatus(input.cpuUsagePercent, 75, 90) : "Non disponible",
    ),
    metric(
      "ramUsage", "Utilisation de la mémoire RAM", "ram",
      ramPct, "%",
      ramPct != null ? usageStatus(ramPct, 75, 90) : "Non disponible",
    ),
    metric(
      "diskUsage", "Utilisation du disque", "disk",
      diskPct, "%",
      diskPct != null ? usageStatus(diskPct, 85, 95) : "Non disponible",
    ),
    metric(
      "batteryHealth", "Santé de la batterie", "battery",
      input.batteryHealthPercent ?? null, "%",
      input.batteryHealthPercent == null
        ? "Non disponible"
        : input.batteryHealthPercent < 60
          ? "Critique"
          : input.batteryHealthPercent < 80
            ? "À surveiller"
            : "Bon",
    ),
    metric(
      "temperature", "Température", "temperature",
      input.temperatureC ?? null, "°C",
      input.temperatureC == null
        ? "Non disponible"
        : input.temperatureC >= 90
          ? "Critique"
          : input.temperatureC >= 80
            ? "À surveiller"
            : "Bon",
    ),
    metric(
      "windowsUpdate", "Mises à jour Windows", "windowsUpdate",
      windows?.value ?? null, "",
      windows?.status ?? "Non disponible",
    ),
  ];
}
