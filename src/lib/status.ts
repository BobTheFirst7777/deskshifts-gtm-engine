/** One plain answer to "where are we with this person?", from the lead's own fields. */
export function contactStatus(lead: { stage: string; linkedinStatus: string | null; lastTouchAt: Date | null }) {
  if (["replied", "meeting", "won"].includes(lead.stage)) return { key: "replied", label: "Replied" } as const;
  if (lead.stage === "lost") return { key: "closed", label: "Closed" } as const;
  if (lead.linkedinStatus === "connected") return { key: "connected", label: "Connected" } as const;
  if (lead.linkedinStatus === "pending") return { key: "pending", label: "Request pending" } as const;
  if (lead.lastTouchAt) return { key: "contacted", label: "Contacted" } as const;
  return { key: "not_contacted", label: "Not contacted" } as const;
}
