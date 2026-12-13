export function findClusters(reports: any[]) {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const groups = new Map<string, any[]>();
  for (const report of reports) {
    if (!report.escalate) continue;
    if (new Date(report.created_at).getTime() < cutoff) continue;
    for (const category of report.escalation_reasons || []) {
      const key = `${report.farmer?.village || "Unknown village"}|${category}`;
      groups.set(key, [...(groups.get(key) || []), report]);
    }
  }
  return [...groups.entries()].map(([key, reports]) => {
    const [village, category] = key.split("|");
    return { village, category, count: reports.length, alert: reports.length >= 3 };
  }).sort((a, b) => b.count - a.count);
}
