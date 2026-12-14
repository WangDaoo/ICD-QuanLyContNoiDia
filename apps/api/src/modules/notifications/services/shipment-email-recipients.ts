export function shipmentEmailRecipients(consignee?: string | null, agent?: string | null) {
  const customerEmail = consignee?.trim().toLowerCase();
  const agentEmail = agent?.trim().toLowerCase();
  const recipients: { role: 'CONSIGNEE' | 'AGENT'; email: string }[] = [];
  if (customerEmail) recipients.push({ role: 'CONSIGNEE', email: customerEmail });
  if (agentEmail && agentEmail !== customerEmail)
    recipients.push({ role: 'AGENT', email: agentEmail });
  return recipients;
}
