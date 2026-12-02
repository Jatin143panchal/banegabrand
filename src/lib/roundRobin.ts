export function distributeLeadsRoundRobin(
  leadIds: readonly string[],
  eligibleUserIds: readonly string[],
): Map<string, string[]> {
  const assignments = new Map<string, string[]>();
  if (leadIds.length === 0 || eligibleUserIds.length === 0) {
    return assignments;
  }

  for (const userId of eligibleUserIds) {
    assignments.set(userId, []);
  }

  leadIds.forEach((leadId, index) => {
    const recipient = eligibleUserIds[index % eligibleUserIds.length];
    assignments.get(recipient)!.push(leadId);
  });

  return assignments;
}

