// Server-only. Fixed daily WhatsApp reminders to specific internal-business
// groups (accounts entries, room-availability updates) — distinct from the
// general "ops"/"leads" alert groups in ops-alerts.server.ts. Wired to Vercel
// Cron in routes.server.ts (GET /api/cron/vagator-availability-reminder,
// GET /api/cron/accounts-reminder), both registered in vercel.json's
// `crons` array (IST times converted to UTC there — Vercel Cron has no
// timezone option).
//
// Group JIDs are hardcoded, not env vars: unlike WHATSAPP_OPS_GROUP_JID/
// WHATSAPP_LEADS_GROUP_JID (which can legitimately point at different groups
// per environment), these are fixed, named business groups confirmed
// directly against GET /api/whatsapp/groups — if one of these groups is
// ever recreated (new JID), update it here.
import { queueToGroupJid, drainOpsOutbox } from "@/lib/whatsapp/ops-alerts.server";

export type ScheduledReminder = {
  id: string;
  groupName: string;
  groupJid: string;
  message: string;
};

export const HARBOR_COURT_VAGATOR_REMINDER: ScheduledReminder = {
  id: "harbor-court-vagator-availability",
  groupName: "Harbor Court Vagator",
  groupJid: "120363276511653895@g.us",
  message: "Good morning team! 🏨 Please submit today's room availability entry for *Harbor Court* (how many rooms are available today).",
};

export const ACCOUNTS_REMINDERS: ScheduledReminder[] = [
  {
    id: "harbor-court-accounts",
    groupName: "Harbor Court Account",
    groupJid: "120363273643862535@g.us",
    message: "Daily Accounts Reminder 📊: Please submit all *debit and credit* entries for today for *Harbor Court*.",
  },
  {
    id: "marina-villas-accounts",
    groupName: "Marina Villas Accounts",
    groupJid: "120363407164377834@g.us",
    message: "Daily Accounts Reminder 📊: Please submit all *debit and credit* entries for today for *Marina Villas* (Casa Marina, Casa Moana, Casa Meadows).",
  },
];

/** Queues one or more reminders and sends them (reuses ops-alerts.server.ts's
 * existing single-lease Baileys connect/retry guard — see drainOpsOutbox). */
export async function sendScheduledReminders(reminders: ScheduledReminder[]): Promise<{ sent: number; pending: number; skipped?: string; queued: string[] }> {
  const at = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  const queued: string[] = [];
  for (const r of reminders) {
    if (await queueToGroupJid(r.message, r.groupJid)) {
      console.log(`[whatsapp] queued "${r.id}" reminder for ${r.groupName} at ${at} IST`);
      queued.push(r.id);
    } else {
      console.error(`[whatsapp] failed to queue "${r.id}" reminder for ${r.groupName} at ${at} IST`);
    }
  }
  const result = await drainOpsOutbox();
  console.log(`[whatsapp] scheduled reminders drain: sent=${result.sent} pending=${result.pending}${result.skipped ? ` skipped=${result.skipped}` : ""}`);
  return { ...result, queued };
}
